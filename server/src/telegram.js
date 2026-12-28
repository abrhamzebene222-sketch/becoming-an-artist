// Telegram bot ⇄ web app integration (no extra packages: plain Bot API over fetch, webhook mode).
//
// Admin › Telegram bot: paste the BotFather token + channel username → the server calls getMe + setWebhook.
// Then open the "link admin chat" deep link once, so reward tickets and assignment PDFs reach the admin.
//
// Flow:
//  • Student (app, Board 3) → enters Telegram username (guard) → opens t.me/<bot>?start=link_<code> → account linked.
//  • Bot menu: Share App (APK) · Share Channel · Buy Artwork · Sell Artwork (see artwork.js) · Milestones & Rewards · My Progress.
//  • A share counts only when a NEW Telegram user opens the sharer's personal bot link, once per person:
//      app (APK) link  t.me/<bot>?start=r_<referralCode>_<campaign>  → counts when it is opened
//      channel link    t.me/<bot>?start=c_<referralCode>_<campaign>  → counts after the person has joined the channel (getChatMember)
//    Web sign-ups do not count.
//  • Milestone reached → ticket sent to the admin chat with [Approve] [Reject] (also visible in the web admin).
//  • Approve → credit (ETB) added to the student's account → student unlocks premium courses/groups with it.
import crypto from 'node:crypto';
import {
  User, ReferralCampaign, ReferralShare, RewardTicket, CreditTransaction, TelegramVisitor,
} from './models/index.js';
import { getSetting, setSetting } from './lib.js';
import { encrypt, decrypt } from './secret.js';
import { notifyUser, notifyAdmins } from './notify.js';
import { startForm, cancelForm, onFormMessage, isArtButton, onArtButton, sendPending, requestPurchase, startOrder, onVote, sendWinner, refreshPosts } from './artwork.js';

const API = 'https://api.telegram.org';
export const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// ---------- Settings ----------
let cfgCache = null;
let cfgAt = 0;
export async function botConfig() {
  if (cfgCache && Date.now() - cfgAt < 10_000) return cfgCache;
  cfgCache = {
    token: decrypt(await getSetting('telegramBotTokenEnc', '')),
    username: await getSetting('telegramBotUsername', ''),
    channel: await getSetting('telegramChannel', ''),
    adminChatId: await getSetting('telegramAdminChatId', ''),
    webhookSecret: await getSetting('telegramWebhookSecret', ''),
    adminLinkCode: await getSetting('telegramAdminLinkCode', ''),
    apkFileId: await getSetting('telegramApkFileId', ''),
    contact: await getSetting('telegramContact', ''),
  };
  cfgAt = Date.now();
  return cfgCache;
}
export const invalidateBotConfig = () => { cfgCache = null; };
export const isBotReady = async () => { const c = await botConfig(); return !!(c.token && c.username); };

// ---------- Bot API ----------
export async function tg(method, payload = {}, token) {
  const tk = token || (await botConfig()).token;
  if (!tk) throw new Error('Telegram bot is not configured');
  const res = await fetch(`${API}/bot${tk}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
  if (!data.ok) {
    const e = new Error(data.description || 'Telegram error');
    e.refused = data.error_code >= 400 && data.error_code < 500;   // a clear "no" from Telegram: nothing was sent
    throw e;
  }
  return data.result;
}

export const send = (chatId, text, extra = {}) =>
  tg('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true, ...extra });

/** Send a generated file (e.g. assignment PDF) to the admin chat. */
export async function sendAdminDocument(buffer, filename, caption, mimeType = 'application/pdf') {
  const cfg = await botConfig();
  if (!cfg.token || !cfg.adminChatId) return { ok: false, status: 'not_configured' };
  const fd = new FormData();
  fd.append('chat_id', String(cfg.adminChatId));
  fd.append('caption', String(caption || '').slice(0, 1024));
  fd.append('parse_mode', 'HTML');
  fd.append('document', new Blob([buffer], { type: mimeType }), filename);
  const res = await fetch(`${API}/bot${cfg.token}/sendDocument`, { method: 'POST', body: fd });
  const data = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
  return data.ok ? { ok: true, status: 'sent' } : { ok: false, status: 'failed', error: data.description };
}

// ---- Channel posts (app update APK) ----
/** Bot API upload limit for sendDocument (multipart). Bigger files must be posted in the channel by hand. */
export const TELEGRAM_UPLOAD_LIMIT = 50 * 1000 * 1000;
export const channelRef = (c) => {
  const v = String(c || '').trim().replace(/^https?:\/\/t\.me\//, '');
  if (!v) return '';
  return /^-?\d+$/.test(v) ? v : `@${v.replace(/^@/, '')}`;
};
/** Public link of the configured channel (needs a public @username), or '' */
export const channelUrl = (cfg) => { const r = channelRef(cfg?.channel); return r.startsWith('@') ? `https://t.me/${r.slice(1)}` : ''; };

/** Post a file to the configured channel (the bot must be an admin of the channel). Plain-text caption, no HTML. */
export async function sendChannelDocument(buffer, filename, caption, mimeType = 'application/vnd.android.package-archive') {
  const cfg = await botConfig();
  const chat = channelRef(cfg.channel);
  if (!cfg.token || !chat) return { ok: false, status: 'not_configured' };
  if (buffer.length > TELEGRAM_UPLOAD_LIMIT) return { ok: false, status: 'too_big' };
  try {
    const fd = new FormData();
    fd.append('chat_id', chat);
    fd.append('caption', String(caption || '').slice(0, 1024));
    fd.append('document', new Blob([buffer], { type: mimeType }), filename);
    const res = await fetch(`${API}/bot${cfg.token}/sendDocument`, { method: 'POST', body: fd, signal: AbortSignal.timeout(300_000) });
    const data = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
    if (!data.ok) return { ok: false, status: 'failed', error: data.description || 'Telegram error' };
    const id = data.result?.message_id;
    return { ok: true, status: 'sent', messageId: id, url: chat.startsWith('@') && id ? `https://t.me/${chat.slice(1)}/${id}` : '' };
  } catch (e) {
    return { ok: false, status: 'failed', error: e.message };
  }
}

export async function sendAdminMessage(text, extra) {
  const cfg = await botConfig();
  if (!cfg.token || !cfg.adminChatId) return null;
  return send(cfg.adminChatId, text, extra).catch((e) => { console.warn('Telegram admin message failed:', e.message); return null; });
}

/** Admin › Telegram bot › Save. `token` may be empty (keep the stored one). */
export async function configureBot({ token, channel, contact, origin }) {
  const current = await botConfig();
  const useToken = token && !token.includes('…') ? token.trim() : current.token;
  if (!useToken) throw Object.assign(new Error('telegramTokenInvalid'), { code: 'telegramTokenInvalid' });
  let me;
  try { me = await tg('getMe', {}, useToken); } catch { throw Object.assign(new Error('telegramTokenInvalid'), { code: 'telegramTokenInvalid' }); }

  const secret = current.webhookSecret || crypto.randomBytes(24).toString('hex');
  await setSetting('telegramBotTokenEnc', encrypt(useToken));
  await setSetting('telegramBotUsername', me.username);
  await setSetting('telegramWebhookSecret', secret);
  if (channel !== undefined) await setSetting('telegramChannel', String(channel || '').trim().replace(/^https?:\/\/t\.me\//, '@'));
  if (contact !== undefined) await setSetting('telegramContact', String(contact || '').trim().replace(/^https?:\/\/t\.me\//, '').replace(/^@/, '').replace(/[^A-Za-z0-9_]/g, ''));
  if (!current.adminLinkCode) await setSetting('telegramAdminLinkCode', crypto.randomBytes(9).toString('base64url'));
  invalidateBotConfig();

  let webhook = { ok: false };
  if (origin && origin.startsWith('https://')) {
    try {
      await tg('setWebhook', {
        url: `${origin}/api/telegram/webhook`, secret_token: secret,
        allowed_updates: ['message', 'callback_query'],
      }, useToken);
      webhook = { ok: true, url: `${origin}/api/telegram/webhook` };
    } catch (e) { webhook = { ok: false, error: e.message }; }
  } else webhook = { ok: false, error: 'Webhook needs a public https address (deploy on Render first).' };

  await tg('setMyCommands', {
    commands: [
      { command: 'start', description: 'Menu / ዋና ማውጫ' },
      { command: 'progress', description: 'My shares & rewards / የኔ ሂደት' },
      { command: 'buy', description: 'Buy Artwork / ስዕል ይግዙ' },
      { command: 'sell', description: 'Sell Artwork / ስዕል ይሽጡ' },
      { command: 'order', description: 'Order a Painting / ስዕል ይዘዙ' },
      { command: 'cancel', description: 'Cancel the form / ቅጹን ሰርዝ' },
    ],
  }, useToken).catch(() => {});
  return { username: me.username, webhook };
}

export async function botStatus() {
  const cfg = await botConfig();
  let webhook = null;
  if (cfg.token) webhook = await tg('getWebhookInfo').catch((e) => ({ error: e.message }));
  return {
    configured: !!cfg.token,
    tokenMasked: cfg.token ? `${cfg.token.slice(0, 6)}…${cfg.token.slice(-4)}` : '',
    username: cfg.username,
    channel: cfg.channel,
    contact: cfg.contact,
    adminChatLinked: !!cfg.adminChatId,
    adminLinkUrl: cfg.username && cfg.adminLinkCode ? `https://t.me/${cfg.username}?start=admin_${cfg.adminLinkCode}` : '',
    apkUploaded: !!cfg.apkFileId,
    webhook: webhook ? { url: webhook.url, pending: webhook.pending_update_count, lastError: webhook.last_error_message, error: webhook.error } : null,
  };
}

// ---------- Links ----------
export async function ensureReferralCode(user) {
  if (user.referralCode) return user.referralCode;
  for (let i = 0; i < 5; i += 1) {
    const code = crypto.randomBytes(6).toString('base64url').replace(/[-_]/g, '').slice(0, 8).toUpperCase();
    if (code.length < 6) continue;
    const r = await User.updateOne({ _id: user._id, referralCode: { $exists: false } }, { referralCode: code }).catch(() => ({ modifiedCount: 0 }));
    if (r.modifiedCount) { user.referralCode = code; return code; }
    const fresh = await User.findById(user._id, 'referralCode').lean();
    if (fresh?.referralCode) { user.referralCode = fresh.referralCode; return fresh.referralCode; }
  }
  throw new Error('Could not create referral code');
}

export const botLink = (cfg, payload) => `https://t.me/${cfg.username}${payload ? `?start=${payload}` : ''}`;
export const referralBotLink = (cfg, user, campaign) => botLink(cfg, `r_${user.referralCode}_${campaign.code}`);
/** Same as referralBotLink, but for channel sharing: it counts only after the friend has joined the channel. '' without a public channel. */
export const referralChannelLink = (cfg, user, campaign) => (channelUrl(cfg) ? botLink(cfg, `c_${user.referralCode}_${campaign.code}`) : '');

export const BUY_TEXT = 'ይሄን ስዕል መግዛት ፈልጋለሁ';
/** General "Buy" button (menu / app): opens the owner's Telegram chat with the message already typed. Posts use requestPurchase. */
export const buyLink = (cfg) => `https://t.me/${cfg.contact}?text=${encodeURIComponent('ስዕል መግዛት ፈልጋለሁ')}`;
/** Buy / Sell links for the app and the channel menu. Until the owner's username is saved, "Buy" opens the bot, which explains it. */
export const artLinks = (cfg) => ({
  buyUrl: cfg.contact ? buyLink(cfg) : (cfg.username ? botLink(cfg, 'buy') : ''),
  sellUrl: cfg.username ? botLink(cfg, 'sell') : '',
});

/** One-time deep link that connects the student's web account to their Telegram account. */
export async function createLinkUrl(userId) {
  const cfg = await botConfig();
  const code = crypto.randomBytes(12).toString('base64url');
  await User.updateOne({ _id: userId }, { telegramLinkCode: code, telegramLinkExpires: new Date(Date.now() + 30 * 60 * 1000) });
  return botLink(cfg, `link_${code}`);
}

// ---------- Referral tracking ----------
async function afterShare(referrer, campaign) {
  const count = await ReferralShare.countDocuments({ referrer: referrer._id, campaign: campaign._id });
  const next = campaign.milestones.filter((m) => m.shares > count).sort((a, b) => a.shares - b.shares)[0];
  if (referrer.telegramChatId) {
    await send(referrer.telegramChatId,
      `🎉 +1 · <b>${count}</b> ${esc('ማጋራቶች / shares')} — ${esc(campaign.title)}${next ? `\n${esc('ቀጣይ ግብ / Next goal')}: ${next.shares}` : ''}`).catch(() => {});
  }
  for (const m of campaign.milestones.filter((x) => count >= x.shares)) {
    let ticket;
    try {
      ticket = await RewardTicket.create({
        user: referrer._id, campaign: campaign._id, shares: m.shares, rewardEtb: m.rewardEtb || 0, rewardText: m.rewardText || '',
      });
    } catch (e) { if (e.code === 11000) continue; throw e; }
    await announceTicket(ticket, referrer, campaign);
  }
}

async function announceTicket(ticket, user, campaign) {
  const reward = [ticket.rewardEtb ? `${ticket.rewardEtb} ETB credit` : '', ticket.rewardText].filter(Boolean).join(' + ');
  const text = `🎫 <b>Reward request / የሽልማት ጥያቄ</b>\n`
    + `👤 ${esc(user.name)} (${esc(user.telegramUsername || user.email)})\n`
    + `📣 ${esc(campaign.title)}${campaign.sponsorName ? ` · ${esc(campaign.sponsorName)}` : ''}\n`
    + `🔢 ${ticket.shares} shares\n🎁 ${esc(reward || '—')}`;
  const msg = await sendAdminMessage(text, {
    reply_markup: { inline_keyboard: [[{ text: '✅ Approve', callback_data: `tk:a:${ticket.id}` }, { text: '❌ Reject', callback_data: `tk:r:${ticket.id}` }]] },
  });
  if (msg?.message_id) await RewardTicket.updateOne({ _id: ticket._id }, { adminMessageId: msg.message_id });
  await notifyAdmins({
    type: 'reward_ticket_new', params: { name: user.name, shares: ticket.shares, reward },
    title: 'New referral reward request', body: `${user.name} · ${ticket.shares} shares`, link: '/admin/telegram',
  });
  await notifyUser(user._id, {
    type: 'reward_ticket_sent', params: { shares: ticket.shares },
    title: 'Milestone reached!', body: `${ticket.shares} shares — waiting for admin approval`, link: '/rewards',
  });
}

/**
 * Remember everyone who uses the bot. Only the very first contact can become a referral, so people who already used the bot
 * (or already have a linked account) never count, and nobody counts twice.
 * `ref` = { via: 'app' | 'channel', code, campaign } when that first contact is a personal link.
 */
async function rememberVisitor(from, ref) {
  const telegramId = String(from.id);
  const seen = await TelegramVisitor.findOne({ telegramId });
  if (seen) return seen;
  const row = { telegramId, status: 'none' };
  if (ref && !from.is_bot) {
    const [referrer, campaign, known] = await Promise.all([
      User.findOne({ referralCode: ref.code.toUpperCase() }),
      ReferralCampaign.findOne({ code: ref.campaign, isActive: true }),
      // people from before this list existed
      Promise.all([User.exists({ telegramId }), ReferralShare.exists({ telegramId })]).then((r) => r.some(Boolean)),
    ]);
    if (referrer && campaign && !known) Object.assign(row, { referrer: referrer._id, campaign: campaign._id, via: ref.via, status: 'waiting' });
  }
  try { return await TelegramVisitor.create(row); } catch (e) {
    if (e.code === 11000) return TelegramVisitor.findOne({ telegramId });
    throw e;
  }
}

/** 'yes' | 'no' | 'unknown' (Telegram could not tell us, e.g. the bot is not an admin of the channel) */
async function channelMembership(telegramId, cfg) {
  const chat = channelRef(cfg.channel);
  if (!chat) return 'unknown';
  try {
    const m = await tg('getChatMember', { chat_id: chat, user_id: Number(telegramId) });
    return ['creator', 'administrator', 'member'].includes(m.status) || (m.status === 'restricted' && m.is_member) ? 'yes' : 'no';
  } catch (e) {
    if (/user not found|participant_id_invalid|user_not_participant/i.test(e.message)) return 'no';
    console.warn('getChatMember failed (is the bot an admin of the channel?):', e.message);
    return 'unknown';
  }
}

/** Count a waiting referral if everything is verified. Safe to call again and again. */
async function settleReferral(visitor, cfg) {
  if (visitor?.status !== 'waiting') return visitor?.status || 'none';
  const [referrer, campaign] = await Promise.all([User.findById(visitor.referrer), ReferralCampaign.findById(visitor.campaign)]);
  if (!referrer || !campaign?.isActive) return 'waiting';
  if (!referrer.telegramId) return 'waiting';                 // cannot rule out a self-referral until the sharer links Telegram
  if (referrer.telegramId === visitor.telegramId) {           // can't refer yourself
    await TelegramVisitor.updateOne({ _id: visitor._id }, { status: 'rejected' });
    return 'rejected';
  }
  if (visitor.via === 'channel') {
    const member = await channelMembership(visitor.telegramId, cfg);
    if (member !== 'yes') return member === 'no' ? 'not_joined' : 'unknown';
  }
  let created = true;
  try {
    // The unique index (campaign + telegramId) decides: the second try creates nothing
    await ReferralShare.create({ campaign: campaign._id, referrer: referrer._id, telegramId: visitor.telegramId, channel: visitor.via === 'channel' ? 'channel' : 'telegram' });
  } catch (e) { if (e.code !== 11000) throw e; created = false; }
  await TelegramVisitor.updateOne({ _id: visitor._id }, { status: 'counted', countedAt: new Date() });
  if (created) await afterShare(referrer, campaign);
  return 'counted';
}

/** The sharer has just linked Telegram: friends who opened the links before that can be counted now. */
async function settleWaitingFor(user, cfg) {
  const rows = await TelegramVisitor.find({ referrer: user._id, status: 'waiting' }).sort({ createdAt: 1 }).limit(300);
  for (const v of rows) await settleReferral(v, cfg).catch((e) => console.warn('referral', e.message));
}

/** Approve / reject a reward ticket — from the admin's Telegram buttons OR from the web admin. */
export async function decideTicket(ticketId, decision, via) {
  if (!['approved', 'rejected'].includes(decision)) return null;
  const t = await RewardTicket.findOneAndUpdate(
    { _id: ticketId, status: 'pending' }, { status: decision, decidedVia: via, decidedAt: new Date() }, { new: true },
  ).populate('campaign', 'title');
  if (!t) return null;
  const user = await User.findById(t.user);
  if (decision === 'approved' && t.rewardEtb > 0) {
    await User.updateOne({ _id: t.user }, { $inc: { creditEtb: t.rewardEtb } });
    await CreditTransaction.create({ user: t.user, amountEtb: t.rewardEtb, reason: 'referral_reward', ticket: t._id });
  }
  const reward = [t.rewardEtb ? `${t.rewardEtb} ETB` : '', t.rewardText].filter(Boolean).join(' + ');
  await notifyUser(t.user, decision === 'approved'
    ? { type: 'reward_approved', params: { amount: t.rewardEtb, reward }, title: 'Reward approved', body: reward, link: '/rewards' }
    : { type: 'reward_rejected', params: { reward }, title: 'Reward request rejected', body: reward, link: '/rewards' });
  if (user?.telegramChatId) {
    await send(user.telegramChatId, decision === 'approved'
      ? `✅ ${esc('ሽልማትዎ ጸድቋል / Your reward was approved')}: <b>${esc(reward)}</b>\n${esc('በመተግበሪያው ውስጥ ኮርስ ለመክፈት ይጠቀሙበት / Use it in the app to unlock a course.')}`
      : `❌ ${esc('የሽልማት ጥያቄዎ አልጸደቀም / Your reward request was not approved')}.`).catch(() => {});
  }
  const cfg = await botConfig();
  if (t.adminMessageId && cfg.adminChatId) {
    await tg('editMessageReplyMarkup', { chat_id: cfg.adminChatId, message_id: t.adminMessageId, reply_markup: { inline_keyboard: [] } }).catch(() => {});
    await send(cfg.adminChatId, `${decision === 'approved' ? '✅ APPROVED' : '❌ REJECTED'} (${via}) — ${esc(user?.name || '')} · ${t.shares} shares`,
      { reply_to_message_id: t.adminMessageId }).catch(() => {});
  }
  return t;
}

// ---------- Bot conversation ----------
const isAdminChatId = (chatId, cfg) => !!cfg.adminChatId && String(chatId) === String(cfg.adminChatId);
const BUTTON = {
  shareApp: '📱 መተግበሪያ ያጋሩ / Share App (APK)',
  shareChannel: '📣 ቻናል ያጋሩ / Share Channel',
  buy: '🖼 ስዕል ይግዙ / Buy Artwork',
  sell: '💰 ስዕል ይሽጡ / Sell Artwork',
  order: '🎨 የፈለጉትን ስዕል ያሰሩ / Custom Art',
};

function menuKeyboard(cfg, chatId) {
  const channel = channelUrl(cfg);
  return { inline_keyboard: [
    ...(isAdminChatId(chatId, cfg) ? [
      [{ text: '➕ የራሴን ስዕል ለጥፍ / Post my artwork', callback_data: 'own' }],
      [{ text: '🕓 የሚጠብቁ ስዕሎች / Pending artworks', callback_data: 'pending' }],
      [{ text: '🏆 የሳምንቱ አሸናፊ / Weekly winner', callback_data: 'winner' }],
      [{ text: '🔄 የድሮ ፖስቶችን አዘምን / Update old posts', callback_data: 'refresh' }],
    ] : []),
    [{ text: BUTTON.shareApp, callback_data: 'share_apk' }],
    [{ text: BUTTON.shareChannel, callback_data: 'share_ch' }],
    [cfg.contact ? { text: BUTTON.buy, url: buyLink(cfg) } : { text: BUTTON.buy, callback_data: 'buy' }],
    [{ text: BUTTON.sell, callback_data: 'sell' }],
    [{ text: BUTTON.order, callback_data: 'order' }],
    [{ text: '🎯 Milestones & Rewards', callback_data: 'ms' }, { text: '📊 My Progress', callback_data: 'prog' }],
    ...(channel ? [[{ text: '📢 Channel', url: channel }]] : []),
  ] };
}

// ---- Channel menu post: same text as the bot menu, but every button is a link that opens the bot (and starts it) ----
const START_ACTIONS = ['share_apk', 'share_ch', 'ms', 'prog', 'buy', 'sell', 'order'];   // /start payload → same action as the bot's inline button
const menuText = (user) => `🎨 <b>Becoming an Artist</b>\n${user ? `👋 ${esc(user.name)}\n` : ''}`
  + `${esc('ጓደኞችዎን ይጋብዙ፣ ግቦችን ይድረሱ እና የኮርስ ክሬዲት ያግኙ።')}\n${esc('Invite friends, reach milestones and earn course credit.')}`;

/** Post the menu to the configured channel. The bot must be an admin of the channel. */
export async function postChannelMenu() {
  const cfg = await botConfig();
  const chat = channelRef(cfg.channel);
  if (!cfg.token || !cfg.username || !chat) return { ok: false, status: 'not_configured' };
  const art = artLinks(cfg);
  const rows = [
    [{ text: BUTTON.shareApp, url: botLink(cfg, 'share_apk') }],
    [{ text: BUTTON.shareChannel, url: botLink(cfg, 'share_ch') }],
    [{ text: BUTTON.buy, url: art.buyUrl }],
    [{ text: BUTTON.sell, url: art.sellUrl }],
    [{ text: BUTTON.order, url: botLink(cfg, 'order') }],
    [{ text: '🎯 Milestones & Rewards', url: botLink(cfg, 'ms') }, { text: '📊 My Progress', url: botLink(cfg, 'prog') }],
  ];
  try {
    const r = await send(chat, menuText(null), { reply_markup: { inline_keyboard: rows } });
    const id = r?.message_id;
    return { ok: true, status: 'sent', messageId: id, url: chat.startsWith('@') && id ? `https://t.me/${chat.slice(1)}/${id}` : '' };
  } catch (e) {
    return { ok: false, status: 'failed', error: e.message };
  }
}

const sendMenu = (chatId, cfg, user) => send(chatId, menuText(user), { reply_markup: menuKeyboard(cfg, chatId) });

const sendNeedLink = (chatId, cfg) => send(chatId,
  `🔗 ${esc('መጀመሪያ መለያዎን ያገናኙ፦ መተግበሪያውን ይክፈቱ › ካታሎግ › የማጋሪያ ሰሌዳ › "በቴሌግራም አጋራ"።')}\n`
  + `${esc('Link your account first: open the app › Catalog › Referral board › "Share via Telegram".')}`,
  cfg.apkFileId ? { reply_markup: { inline_keyboard: [[{ text: '📥 መተግበሪያውን ያውርዱ / Get the app (APK)', callback_data: 'get_apk' }]] } } : {});

/** The app itself, for someone who does not have it yet. */
async function sendAppFile(chatId, fileId) {
  if (!fileId) return send(chatId, esc('መተግበሪያው (APK) ገና አልተጫነም፤ እባክዎ ቆይተው ይሞክሩ።\nThe app (APK) is not uploaded yet. Please try again later.'));
  return tg('sendDocument', { chat_id: chatId, document: fileId, caption: '🎨 Becoming an Artist\nመተግበሪያውን ይጫኑ / Install the app' });
}

async function chooseCampaign(chatId, prefix, cfg, user, sendOne) {
  const list = await ReferralCampaign.find({ isActive: true }).sort({ createdAt: 1 });
  if (!list.length) return send(chatId, esc('ለጊዜው ንቁ ዘመቻ የለም / No active campaign right now.'));
  if (list.length === 1) return sendOne(chatId, cfg, user, list[0]);
  return send(chatId, esc('ዘመቻ ይምረጡ / Choose a campaign:'), {
    reply_markup: { inline_keyboard: list.map((c) => [{ text: `${c.kind === 'sponsored' ? '⭐ ' : ''}${c.title}`, callback_data: `${prefix}:${c.code}` }]) },
  });
}

const shareButton = (link, text) => ({ inline_keyboard: [[{ text: '📤 Share / አጋራ', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}` }]] });

async function sendApk(chatId, cfg, user, campaign) {
  await ensureReferralCode(user);
  const link = referralBotLink(cfg, user, campaign);
  const fileId = campaign.apkFileId || cfg.apkFileId;
  if (!fileId) {
    return send(chatId, esc('መተግበሪያው (APK) ገና አልተጫነም። ለጊዜው ቻናሉን ያጋሩ።\nThe APK is not uploaded yet. For now, share the channel.'),
      { reply_markup: { inline_keyboard: [[{ text: BUTTON.shareChannel, callback_data: 'share_ch' }]] } });
  }
  const shareText = campaign.kind === 'sponsored' && campaign.sponsorName
    ? `${campaign.title} — ${campaign.sponsorName}` : 'Learn art with Becoming an Artist 🎨';
  return tg('sendDocument', {
    chat_id: chatId, document: fileId, parse_mode: 'HTML',
    caption: `🎨 Becoming an Artist — ${esc(campaign.title)}\n${esc('ይህን APK ለጓደኞችዎ ያስተላልፉ። በሊንክዎ ቦቱን ለመጀመሪያ ጊዜ የሚከፍት እያንዳንዱ ሰው ይቆጠራል፦')}\n${esc('Forward this APK. Each person who opens the bot for the first time with your link counts:')}\n${link}`,
    reply_markup: shareButton(link, shareText),
  });
}

async function sendChannelShare(chatId, cfg, user, campaign) {
  await ensureReferralCode(user);
  const link = referralChannelLink(cfg, user, campaign);
  if (!link) return send(chatId, esc('ቻናሉ ገና አልተዘጋጀም። / The channel is not set up yet.'));
  return send(chatId,
    `📣 <b>${esc(campaign.title)}</b>\n${esc('የቻናል ማጋሪያ ሊንክዎ / Your channel sharing link')}:\n${link}\n\n`
    + `${esc('አንድ ሰው የሚቆጠረው ቦቱን ለመጀመሪያ ጊዜ በሊንክዎ ሲከፍት እና ቻናሉን ሲቀላቀል ነው።')}\n`
    + `${esc('A person counts when they open the bot for the first time with your link and join the channel.')}`,
    { reply_markup: shareButton(link, 'የስዕል ቻናላችንን ይቀላቀሉ / Join our art channel 🎨') });
}

/** Shown to someone who opened a channel link: join, then let the bot check it. */
const sendJoinChannel = (chatId, cfg) => send(chatId,
  `📢 ${esc('ቻናላችንን ይቀላቀሉ፣ ከዚያ "ተቀላቅያለሁ" ይጫኑ።')}\n${esc('Join our channel, then tap "I joined".')}`,
  { reply_markup: { inline_keyboard: [
    [{ text: '📢 ቻናሉን ይቀላቀሉ / Join channel', url: channelUrl(cfg) }],
    [{ text: '✅ ተቀላቅያለሁ / I joined', callback_data: 'joined' }],
  ] } });

async function onJoined(chatId, from, cfg) {
  const member = await channelMembership(String(from.id), cfg);
  if (member === 'no') {
    await send(chatId, esc('ገና ቻናሉን አልተቀላቀሉም። / You have not joined the channel yet.'));
    return sendJoinChannel(chatId, cfg);
  }
  if (member === 'unknown') return send(chatId, esc('ማረጋገጥ አልተቻለም፤ እባክዎ ቆይተው "ተቀላቅያለሁ" ን እንደገና ይጫኑ።\nCould not check. Please tap "I joined" again later.'));
  await settleReferral(await rememberVisitor(from), cfg);
  return send(chatId, esc('✅ ቻናሉን ስለተቀላቀሉ እናመሰግናለን! / Thank you for joining the channel!'));
}

async function sendMilestones(chatId) {
  const list = await ReferralCampaign.find({ isActive: true }).sort({ createdAt: 1 });
  if (!list.length) return send(chatId, esc('ለጊዜው ንቁ ዘመቻ የለም / No active campaign right now.'));
  const text = list.map((c) => `<b>${c.kind === 'sponsored' ? '⭐ ' : ''}${esc(c.title)}</b>${c.sponsorName ? ` · ${esc(c.sponsorName)}` : ''}\n`
    + c.milestones.slice().sort((a, b) => a.shares - b.shares)
      .map((m) => `  • ${m.shares} ${esc('ሰዎች / people')} → ${[m.rewardEtb ? `${m.rewardEtb} ETB` : '', esc(m.rewardText)].filter(Boolean).join(' + ')}`).join('\n'))
    .join('\n\n');
  return send(chatId, `🎯 ${esc('ግቦች እና ሽልማቶች / Milestones & rewards')}\n\n${text}`);
}

async function sendProgress(chatId, user) {
  const [campaigns, tickets] = await Promise.all([
    ReferralCampaign.find({ isActive: true }).sort({ createdAt: 1 }),
    RewardTicket.find({ user: user._id }).sort({ createdAt: -1 }).limit(10).populate('campaign', 'title'),
  ]);
  const lines = await Promise.all(campaigns.map(async (c) => {
    const n = await ReferralShare.countDocuments({ referrer: user._id, campaign: c._id });
    const next = c.milestones.filter((m) => m.shares > n).sort((a, b) => a.shares - b.shares)[0];
    return `• ${esc(c.title)}: <b>${n}</b>${next ? ` / ${next.shares}` : ' ✅'}`;
  }));
  const tk = tickets.map((t) => `  ${t.status === 'approved' ? '✅' : t.status === 'rejected' ? '❌' : '⏳'} ${esc(t.campaign?.title || '')} · ${t.shares}`).join('\n');
  const fresh = await User.findById(user._id, 'creditEtb').lean();
  return send(chatId, `📊 <b>${esc('የእርስዎ ሂደት / Your progress')}</b>\n${lines.join('\n') || '—'}\n\n💳 Credit: <b>${fresh?.creditEtb || 0} ETB</b>${tk ? `\n\n🎫\n${tk}` : ''}`);
}

/** "r_CODE_CAMPAIGN" (app / APK link) or "c_CODE_CAMPAIGN" (channel link) */
function parseReferral(payload) {
  const r = String(payload || '').match(/^([rc])_([A-Za-z0-9]+)_([A-Za-z0-9]+)$/);
  return r ? { via: r[1] === 'c' ? 'channel' : 'app', code: r[2], campaign: r[3] } : null;
}

async function onStart(m, payload, cfg) {
  const chatId = m.chat.id;
  const from = m.from || {};
  if (payload.startsWith('admin_')) {
    if (cfg.adminLinkCode && payload.slice(6) === cfg.adminLinkCode) {
      await setSetting('telegramAdminChatId', String(chatId));
      invalidateBotConfig();
      return send(chatId, '✅ This chat will now receive reward tickets and assignment PDFs.\n✅ ይህ ቻት የሽልማት ጥያቄዎችን እና የአሳይንመንት PDF ይቀበላል።\n\nTip: send the APK file here with the caption /setapk to share it from the bot.\n➕ የራስዎን ስዕል ለመለጠፍ /start ይላኩ። / Send /start to post your own artwork.');
    }
    return send(chatId, '⛔ Invalid admin link.');
  }
  if (payload.startsWith('link_')) {
    const user = await User.findOne({ telegramLinkCode: payload.slice(5), telegramLinkExpires: { $gt: new Date() } });
    if (!user) return send(chatId, esc('ሊንኩ ጊዜው አልፎበታል — ከመተግበሪያው እንደገና ይሞክሩ / This link expired — try again from the app.'));
    await User.updateMany({ telegramId: String(from.id), _id: { $ne: user._id } }, { $unset: { telegramId: 1, telegramChatId: 1 } });
    user.telegramId = String(from.id);
    user.telegramChatId = String(chatId);
    if (from.username) user.telegramUsername = `@${from.username}`;
    user.telegramLinkCode = undefined;
    user.telegramLinkExpires = undefined;
    await user.save();
    await ensureReferralCode(user);
    await notifyUser(user._id, { type: 'telegram_linked', params: {}, title: 'Telegram linked', body: user.telegramUsername, link: '/rewards' });
    await settleWaitingFor(user, cfg);
    await send(chatId, `✅ ${esc('መለያዎ ተገናኝቷል / Your account is linked')}, ${esc(user.name)}!`);
    return sendMenu(chatId, cfg, user);
  }
  if (payload.startsWith('buy_')) return requestPurchase(payload.slice(4), chatId, from, cfg);   // "Buy Artwork" under a post
  if (START_ACTIONS.includes(payload)) {   // opened from a button under the channel post → run that action right away
    return onCallback({ data: payload, message: { chat: { id: chatId } }, from }, cfg);
  }
  const ref = parseReferral(payload);
  if (ref) {
    // handleUpdate has already stored this person (and the referral, if they are new)
    await settleReferral(await rememberVisitor(from, ref), cfg);
    const campaign = await ReferralCampaign.findOne({ code: ref.campaign, isActive: true });
    if (campaign?.kind === 'sponsored' && campaign.sponsorUrl) {
      await send(chatId, `⭐ <b>${esc(campaign.title)}</b>${campaign.sponsorName ? ` — ${esc(campaign.sponsorName)}` : ''}\n${esc(campaign.description)}`,
        { reply_markup: { inline_keyboard: [[{ text: '👉 Open', url: campaign.sponsorUrl }]] } }).catch(() => {});
    }
    if (ref.via === 'channel' && channelUrl(cfg)) await sendJoinChannel(chatId, cfg);
    const fileId = campaign?.apkFileId || cfg.apkFileId;
    if (ref.via === 'app' && fileId) await sendAppFile(chatId, fileId).catch((e) => console.warn('APK not sent:', e.message));
  } else if (!payload) {
    await cancelForm(chatId, from);   // a plain /start always leads back to the menu
  }
  const user = await User.findOne({ telegramId: String(from.id) });
  return sendMenu(chatId, cfg, user);
}

const sendBuy = (chatId, cfg) => (cfg.contact
  ? send(chatId, esc('ስዕል ለመግዛት ከታች ይጫኑ። / Tap below to buy artwork.'), { reply_markup: { inline_keyboard: [[{ text: BUTTON.buy, url: buyLink(cfg) }]] } })
  : send(chatId, esc('የሽያጭ አድራሻው ገና አልተዘጋጀም፤ እባክዎ ቆይተው ይሞክሩ።\nThe contact for buying is not set up yet. Please try again later.')));

async function onCallback(q, cfg) {
  const data = String(q.data || '');
  const chatId = q.message?.chat?.id;
  if (data.startsWith('vt:') && chatId) return onVote(q, cfg, channelMembership);   // answers with its own pop-up
  if (q.id) await tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  if (!chatId) return;

  if (data.startsWith('tk:')) {
    if (String(chatId) !== String(cfg.adminChatId)) return;
    const [, action, id] = data.split(':');
    const t = await decideTicket(id, action === 'a' ? 'approved' : 'rejected', 'telegram').catch(() => null);
    if (!t) await send(chatId, esc('This ticket was already reviewed.'));
    return;
  }
  if (data === 'ms') return sendMilestones(chatId);
  // Open to everybody, no linked account needed
  if (isArtButton(data)) return onArtButton(q, cfg);
  if (data === 'sell') return startForm('seller', chatId, q.from, cfg);
  if (data === 'order') return startOrder(chatId, q.from, cfg);
  if (data === 'own') return startForm('own', chatId, q.from, cfg);       // admin chat only (checked inside)
  if (data === 'pending') return sendPending(chatId, cfg);                // admin chat only (checked inside)
  if (data === 'winner') return sendWinner(chatId, cfg);                  // admin chat only (checked inside)
  if (data === 'refresh') return refreshPosts(chatId, cfg);              // admin chat only (checked inside)
  if (data === 'buy') return sendBuy(chatId, cfg);
  if (data === 'joined') return onJoined(chatId, q.from, cfg);
  if (data === 'get_apk') return sendAppFile(chatId, cfg.apkFileId);

  const user = await User.findOne({ telegramId: String(q.from.id) });
  if (!user) return sendNeedLink(chatId, cfg);
  if (data === 'menu') return sendMenu(chatId, cfg, user);
  if (data === 'prog') return sendProgress(chatId, user);
  if (data === 'share_apk') return chooseCampaign(chatId, 'apk', cfg, user, sendApk);
  if (data === 'share_ch') return chooseCampaign(chatId, 'chn', cfg, user, sendChannelShare);
  const [kind, code] = data.split(':');
  if (['apk', 'chn'].includes(kind) && code) {
    const c = await ReferralCampaign.findOne({ code, isActive: true });
    if (!c) return send(chatId, esc('Campaign ended.'));
    return kind === 'apk' ? sendApk(chatId, cfg, user, c) : sendChannelShare(chatId, cfg, user, c);
  }
  return sendMenu(chatId, cfg, user);
}

/** Entry point for every webhook update. */
export async function handleUpdate(update) {
  const cfg = await botConfig();
  if (!cfg.token) return;
  if (update.callback_query) {
    if (update.callback_query.message?.chat?.type === 'private') await rememberVisitor(update.callback_query.from);
    return onCallback(update.callback_query, cfg);
  }
  const m = update.message;
  if (!m) return;
  const chatId = m.chat.id;
  const isAdminChat = String(chatId) === String(cfg.adminChatId);
  if (m.chat.type !== 'private' && !isAdminChat) return; // ignore random groups

  // Admin uploads the APK once: send the file to the bot with caption "/setapk" (or "/setapk CAMPAIGNCODE")
  if (m.document && isAdminChat && /^\/setapk\b/i.test(m.caption || '')) {
    const code = (m.caption || '').split(/\s+/)[1];
    if (code) {
      const r = await ReferralCampaign.updateOne({ code }, { apkFileId: m.document.file_id });
      return send(chatId, r.matchedCount ? `✅ APK saved for campaign ${esc(code)}` : `⛔ No campaign with code ${esc(code)}`);
    }
    await setSetting('telegramApkFileId', m.document.file_id);
    invalidateBotConfig();
    return send(chatId, `✅ APK saved: ${esc(m.document.file_name || '')}`);
  }

  const text = String(m.text || '').trim();
  // Before anything else: is this person new, and did they come through someone's personal link?
  if (m.chat.type === 'private' && m.from) await rememberVisitor(m.from, parseReferral(text.match(/^\/start\s+(\S+)/)?.[1]));
  if (/^\/start\b/.test(text)) return onStart(m, text.split(/\s+/)[1] || '', cfg);
  if (text.startsWith('/chatid')) return send(chatId, `chat id: <code>${chatId}</code>`);
  if (text.startsWith('/sell')) return startForm('seller', chatId, m.from, cfg);
  if (text.startsWith('/order')) return startOrder(chatId, m.from, cfg);
  if (text.startsWith('/buy')) return sendBuy(chatId, cfg);
  if (text.startsWith('/cancel') && await cancelForm(chatId, m.from)) return send(chatId, '✖️ ተሰርዟል። / Cancelled.');
  if (!text.startsWith('/') && await onFormMessage(m, cfg)) return undefined;   // an answer in an artwork form
  const user = await User.findOne({ telegramId: String(m.from?.id) });
  if (text.startsWith('/progress')) return user ? sendProgress(chatId, user) : sendNeedLink(chatId, cfg);
  if (m.chat.type === 'private') return sendMenu(chatId, cfg, user);
  return undefined;
}
