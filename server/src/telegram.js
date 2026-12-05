// Telegram bot ⇄ web app integration (no extra packages: plain Bot API over fetch, webhook mode).
//
// Admin › Telegram bot: paste the BotFather token + channel username → the server calls getMe + setWebhook.
// Then open the "link admin chat" deep link once, so reward tickets and assignment PDFs reach the admin.
//
// Flow:
//  • Student (web, Board 3) → enters Telegram username (guard) → opens t.me/<bot>?start=link_<code> → account linked.
//  • Bot menu: Open App · Share App · Telegram Channel · Share Channel · Get APK · Milestones & Rewards · My Progress.
//  • No website links anywhere: the official public link is the Telegram channel + the bot.
//  • Channel posts get buttons that open the bot (t.me/<bot>?start=apk|app|account|rewards|ch_<tag>); admin can post with /post.
//  • Every NEW Telegram user who opens t.me/<bot>?start=r_<referralCode>_<campaign> counts as one share
//    (old web sign-ups through ?ref=<code>&c=<campaign> still count, but no web link is handed out any more).
//  • Milestone reached → ticket sent to the admin chat with [Approve] [Reject] (also visible in the web admin).
//  • Approve → credit (ETB) added to the student's account → student unlocks premium courses/groups with it.
import crypto from 'node:crypto';
import {
  User, ReferralCampaign, ReferralShare, RewardTicket, CreditTransaction,
} from './models/index.js';
import { getSetting, setSetting } from './lib.js';
import { encrypt, decrypt } from './secret.js';
import { notifyUser, notifyAdmins } from './notify.js';

const API = 'https://api.telegram.org';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Official public identities (used when nothing else is configured in Admin › Telegram bot)
export const OFFICIAL_CHANNEL_URL = 'https://t.me/becominganartist';
export const OFFICIAL_BOT_USERNAME = 'Becoming_an_Artist_bot';
// Opens the installed Android app (scheme + host are declared in client/android/app/src/main/AndroidManifest.xml)
export const APP_DEEP_LINK = 'becominganartist://open';
const shareUrl = (url, text = '') => `https://t.me/share/url?url=${encodeURIComponent(url)}${text ? `&text=${encodeURIComponent(text)}` : ''}`;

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
    webUrl: (await getSetting('telegramWebUrl', '')) || (process.env.PUBLIC_ORIGIN || '').split(',')[0].trim(),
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
  if (!data.ok) throw new Error(data.description || 'Telegram error');
  return data.result;
}

const send = (chatId, text, extra = {}) =>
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
const channelRef = (c) => {
  const v = String(c || '').trim().replace(/^https?:\/\/t\.me\//, '');
  if (!v) return '';
  return /^-?\d+$/.test(v) ? v : `@${v.replace(/^@/, '')}`;
};
/** Public link of the configured channel (needs a public @username), or '' */
export const channelUrl = (cfg) => { const r = channelRef(cfg?.channel); return r.startsWith('@') ? `https://t.me/${r.slice(1)}` : OFFICIAL_CHANNEL_URL; };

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
export async function configureBot({ token, channel, webUrl, origin }) {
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
  if (webUrl !== undefined) await setSetting('telegramWebUrl', String(webUrl || '').trim().replace(/\/$/, ''));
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
    webUrl: cfg.webUrl,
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

export const botLink = (cfg, payload) => `https://t.me/${cfg?.username || OFFICIAL_BOT_USERNAME}${payload ? `?start=${payload}` : ''}`;
export const referralBotLink = (cfg, user, campaign) => botLink(cfg, `r_${user.referralCode}_${campaign.code}`);
// Website links are no longer handed out (kept so other files that import it still work). Share the bot link instead.
export const referralWebLink = () => '';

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

/** A web visitor signed up through someone's share link. */
export async function recordWebReferral(newUser, refCode, campCode) {
  if (!refCode || !campCode) return;
  const [referrer, campaign] = await Promise.all([
    User.findOne({ referralCode: String(refCode).toUpperCase() }),
    ReferralCampaign.findOne({ code: String(campCode), isActive: true }),
  ]);
  if (!referrer || !campaign || String(referrer._id) === String(newUser._id)) return;
  if (await ReferralShare.exists({ campaign: campaign._id, referredUser: newUser._id })) return;
  try {
    await ReferralShare.create({ campaign: campaign._id, referrer: referrer._id, referredUser: newUser._id, channel: 'web' });
  } catch (e) { if (e.code === 11000) return; throw e; }
  await afterShare(referrer, campaign);
}

async function recordTelegramReferral(refCode, campCode, from) {
  const [referrer, campaign] = await Promise.all([
    User.findOne({ referralCode: String(refCode).toUpperCase() }),
    ReferralCampaign.findOne({ code: String(campCode), isActive: true }),
  ]);
  if (!referrer || !campaign) return null;
  if (referrer.telegramId === String(from.id)) return campaign; // can't refer yourself
  // Each Telegram person counts once per campaign (unique index + explicit check)
  if (await ReferralShare.exists({ campaign: campaign._id, telegramId: String(from.id) })) return campaign;
  if (await User.exists({ telegramId: String(from.id), createdAt: { $lt: new Date(Date.now() - 24 * 3600 * 1000) } })) return campaign; // existing members don't count
  try {
    await ReferralShare.create({ campaign: campaign._id, referrer: referrer._id, telegramId: String(from.id), channel: 'telegram' });
    await afterShare(referrer, campaign);
  } catch (e) { if (e.code !== 11000) throw e; }
  return campaign;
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

// ---------- Channel posts → bot ----------
/** Buttons for a post in https://t.me/becominganartist: every one opens the bot, where the student gets the app/APK, links the account or tracks referrals. */
export const channelPostMarkup = (cfg, tag = 'post') => ({
  inline_keyboard: [
    [{ text: '🚀 Open in Bot', url: botLink(cfg, `ch_${String(tag).replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || 'post'}`) }],
    [{ text: '📥 Get the App (APK)', url: botLink(cfg, 'apk') }],
    [{ text: '🔗 Link account & referrals', url: botLink(cfg, 'account') }, { text: '🎁 Rewards', url: botLink(cfg, 'rewards') }],
  ],
});

/** Post text to the official channel with the bot buttons under it (the bot must be an admin of the channel). */
export async function postToChannel(text, { tag = 'post', buttons = true } = {}) {
  const cfg = await botConfig();
  if (!cfg.token) return { ok: false, status: 'not_configured' };
  const chat = channelRef(cfg.channel) || channelRef(OFFICIAL_CHANNEL_URL);
  try {
    const r = await send(chat, esc(text), buttons ? { reply_markup: channelPostMarkup(cfg, tag) } : {});
    return { ok: true, status: 'sent', messageId: r.message_id, url: chat.startsWith('@') ? `https://t.me/${chat.slice(1)}/${r.message_id}` : '' };
  } catch (e) {
    return { ok: false, status: 'failed', error: e.message };
  }
}

// ---------- Bot conversation ----------
const channelLink = (cfg) => channelUrl(cfg) || OFFICIAL_CHANNEL_URL;
const CHANNEL_SHARE_TEXT = 'Becoming an Artist 🎨 — join the official Telegram channel / ቻናላችንን ይቀላቀሉ';
const APP_SHARE_TEXT = 'Learn art with Becoming an Artist 🎨';

function menuKeyboard(cfg) {
  const ch = channelLink(cfg);
  return {
    inline_keyboard: [
      [{ text: '🚀 Open App', callback_data: 'open_app' }, { text: '📤 Share App', callback_data: 'share_app' }],
      [{ text: '📢 Telegram Channel', url: ch }, { text: '📤 Share Telegram Channel', url: shareUrl(ch, CHANNEL_SHARE_TEXT) }],
      [{ text: '📥 Get APK', callback_data: 'get_apk' }],
      [{ text: '🎯 Milestones & Rewards', callback_data: 'ms' }, { text: '📊 My Progress', callback_data: 'prog' }],
    ],
  };
}

const sendMenu = (chatId, cfg, user) => send(chatId,
  `🎨 <b>Becoming an Artist</b>\n${user ? `👋 ${esc(user.name)}\n` : ''}`
  + `${esc('ጓደኞችዎን ይጋብዙ፣ ግቦችን ይድረሱ እና የኮርስ ክሬዲት ያግኙ።')}\n${esc('Invite friends, reach milestones and earn course credit.')}`,
  { reply_markup: menuKeyboard(cfg) });

const sendNeedLink = (chatId, cfg) => send(chatId,
  `🔗 ${esc('መጀመሪያ መለያዎን ያገናኙ፦ መተግበሪያውን ይክፈቱ › ካታሎግ › የማጋሪያ ሰሌዳ › "በቴሌግራም አጋራ"።')}\n`
  + `${esc('Link your account first: open the app › Catalog › Referral board › "Share via Telegram".')}`,
  { reply_markup: { inline_keyboard: [[{ text: '🚀 Open App', callback_data: 'open_app' }, { text: '📢 Telegram Channel', url: channelLink(cfg) }]] } });

/** Send the stored APK (from /setapk). Returns false when no APK has been uploaded yet. */
async function sendApkDoc(chatId, cfg, caption, fileId) {
  const id = fileId || cfg.apkFileId;
  if (!id) return false;
  await tg('sendDocument', { chat_id: chatId, document: id, parse_mode: 'HTML', caption: String(caption || '').slice(0, 1024) });
  return true;
}

/** "Open App": try the installed app through the deep link; if it is not installed the APK is sent right away. */
async function sendOpenApp(chatId, cfg) {
  const body = `🚀 <b>Becoming an Artist</b>\n`
    + `${esc('መተግበሪያው ከተጫነ ይክፈቱት / If the app is installed, open it')}: <a href="${APP_DEEP_LINK}">${esc('መተግበሪያውን ክፈት / Open the app')}</a>\n\n`
    + `${esc('አልተጫነም? ከታች ያለውን APK ይጫኑ፣ ከዚያ እንደገና ይክፈቱ / Not installed? Install the APK below, then open it again.')}`;
  // Telegram may refuse a custom-scheme link in a message; the plain text must still go out.
  await send(chatId, body).catch(() => send(chatId, `🚀 ${esc('መተግበሪያውን ከስልክዎ ይክፈቱ / Open the app from your phone.')}`));
  const sent = await sendApkDoc(chatId, cfg,
    `📱 Becoming an Artist (APK)\n${esc('ከተጫነ በኋላ ከላይ ያለውን "Open the app" ይንኩ / After installing, tap "Open the app" above.')}\n${botLink(cfg, 'app')}`).catch(() => false);
  if (!sent) {
    await send(chatId, esc('APK ገና አልተጫነም — ቻናላችንን ይመልከቱ / The APK is not available here yet — check our channel.'),
      { reply_markup: { inline_keyboard: [[{ text: '📢 Telegram Channel', url: channelLink(cfg) }]] } });
  }
}

/** "Share App": a share button for the bot / referral link, and a button to get the APK to forward. */
async function sendShareApp(chatId, cfg, user, campaign) {
  let link = botLink(cfg, 'app');
  let title = '';
  if (user && campaign) { await ensureReferralCode(user); link = referralBotLink(cfg, user, campaign); title = campaign.title; }
  const text = campaign?.kind === 'sponsored' && campaign.sponsorName ? `${campaign.title} — ${campaign.sponsorName}` : APP_SHARE_TEXT;
  await send(chatId,
    `📤 <b>${esc(title || 'Becoming an Artist')}</b>\n${esc('ይህን ሊንክ ለጓደኞችዎ ያጋሩ / Share this link with your friends')}:\n${link}`,
    { reply_markup: { inline_keyboard: [
      [{ text: '📤 Share / አጋራ', url: shareUrl(link, text) }],
      [{ text: '📥 Share APK', callback_data: user && campaign ? `apk:${campaign.code}` : 'get_apk' }],
    ] } });
}

async function chooseCampaign(chatId, prefix, cfg, user, sendOne) {
  const list = await ReferralCampaign.find({ isActive: true }).sort({ createdAt: 1 });
  if (!list.length) return send(chatId, esc('ለጊዜው ንቁ ዘመቻ የለም / No active campaign right now.'));
  if (list.length === 1) return sendOne(chatId, cfg, user, list[0]);
  return send(chatId, esc('ዘመቻ ይምረጡ / Choose a campaign:'), {
    reply_markup: { inline_keyboard: list.map((c) => [{ text: `${c.kind === 'sponsored' ? '⭐ ' : ''}${c.title}`, callback_data: `${prefix}:${c.code}` }]) },
  });
}

async function sendApk(chatId, cfg, user, campaign) {
  await ensureReferralCode(user);
  const link = referralBotLink(cfg, user, campaign);
  const fileId = campaign.apkFileId || cfg.apkFileId;
  if (!fileId) {
    await send(chatId, esc('APK ገና አልተጫነም — የቦት ሊንኩን ያጋሩ / The APK is not uploaded yet — share the bot link instead.'));
    return sendLink(chatId, cfg, user, campaign);
  }
  await tg('sendDocument', {
    chat_id: chatId, document: fileId, parse_mode: 'HTML',
    caption: `🎨 Becoming an Artist — ${esc(campaign.title)}\n${esc('ይህን APK ለጓደኞችዎ ያስተላልፉ። እያንዳንዱ ጓደኛ በሊንክዎ ሲገባ ይቆጠራል፦')}\n${esc('Forward this APK. Each friend who opens your link counts:')}\n${link}`,
  });
}

async function sendLink(chatId, cfg, user, campaign) {
  await ensureReferralCode(user);
  const link = referralBotLink(cfg, user, campaign);
  const shareText = campaign.kind === 'sponsored' && campaign.sponsorName
    ? `${campaign.title} — ${campaign.sponsorName}` : APP_SHARE_TEXT;
  await send(chatId,
    `🔗 <b>${esc(campaign.title)}</b>\n${esc('የእርስዎ የግል ሊንክ / Your personal link')}:\n${link}`,
    { reply_markup: { inline_keyboard: [[{ text: '📤 Share / አጋራ', url: `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(shareText)}` }]] } });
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

async function onStart(m, payload, cfg) {
  const chatId = m.chat.id;
  const from = m.from || {};
  if (payload.startsWith('admin_')) {
    if (cfg.adminLinkCode && payload.slice(6) === cfg.adminLinkCode) {
      await setSetting('telegramAdminChatId', String(chatId));
      invalidateBotConfig();
      return send(chatId, '✅ This chat will now receive reward tickets and assignment PDFs.\n✅ ይህ ቻት የሽልማት ጥያቄዎችን እና የአሳይንመንት PDF ይቀበላል።\n\nTip: send the APK file here with the caption /setapk to share it from the bot.');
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
    await send(chatId, `✅ ${esc('መለያዎ ተገናኝቷል / Your account is linked')}, ${esc(user.name)}!`);
    return sendMenu(chatId, cfg, user);
  }
  // Buttons under channel posts land here (t.me/<bot>?start=apk | app | account | rewards | ch_<tag>)
  if (payload === 'apk' || payload === 'app') {
    const u = await User.findOne({ telegramId: String(from.id) });
    await sendMenu(chatId, cfg, u);
    return sendOpenApp(chatId, cfg);
  }
  if (payload === 'account') {
    const u = await User.findOne({ telegramId: String(from.id) });
    return u ? sendMenu(chatId, cfg, u) : sendNeedLink(chatId, cfg);
  }
  if (payload === 'rewards') {
    await sendMilestones(chatId);
    const u = await User.findOne({ telegramId: String(from.id) });
    return sendMenu(chatId, cfg, u);
  }
  const ref = payload.match(/^r_([A-Za-z0-9]+)_([A-Za-z0-9]+)$/);
  if (ref) {
    const campaign = await recordTelegramReferral(ref[1], ref[2], from);
    if (campaign?.kind === 'sponsored' && campaign.sponsorUrl) {
      await send(chatId, `⭐ <b>${esc(campaign.title)}</b>${campaign.sponsorName ? ` — ${esc(campaign.sponsorName)}` : ''}\n${esc(campaign.description)}`,
        { reply_markup: { inline_keyboard: [[{ text: '👉 Open', url: campaign.sponsorUrl }]] } }).catch(() => {});
    }
  }
  const user = await User.findOne({ telegramId: String(from.id) });
  return sendMenu(chatId, cfg, user);
}

async function onCallback(q, cfg) {
  const data = String(q.data || '');
  const chatId = q.message?.chat?.id;
  await tg('answerCallbackQuery', { callback_query_id: q.id }).catch(() => {});
  if (!chatId) return;

  if (data.startsWith('tk:')) {
    if (String(chatId) !== String(cfg.adminChatId)) return;
    const [, action, id] = data.split(':');
    const t = await decideTicket(id, action === 'a' ? 'approved' : 'rejected', 'telegram').catch(() => null);
    if (!t) await send(chatId, esc('This ticket was already reviewed.'));
    return;
  }
  if (data === 'ms') return sendMilestones(chatId);
  if (data === 'open_app') return sendOpenApp(chatId, cfg);
  if (data === 'get_apk' || data === 'share_app' || data === 'share_link' || data === 'share_apk') {
    const me = await User.findOne({ telegramId: String(q.from.id) });
    if (data === 'get_apk' && !me) {
      const ok = await sendApkDoc(chatId, cfg, `📱 Becoming an Artist (APK)\n${botLink(cfg, 'app')}`).catch(() => false);
      return ok ? undefined : send(chatId, esc('APK ገና አልተጫነም / The APK is not uploaded yet.'), { reply_markup: { inline_keyboard: [[{ text: '📢 Telegram Channel', url: channelLink(cfg) }]] } });
    }
    if (!me) return sendShareApp(chatId, cfg, null, null);
    if (data === 'get_apk' || data === 'share_apk') return chooseCampaign(chatId, 'apk', cfg, me, sendApk);
    return chooseCampaign(chatId, 'sh', cfg, me, sendShareApp);
  }

  const user = await User.findOne({ telegramId: String(q.from.id) });
  if (!user) return sendNeedLink(chatId, cfg);
  if (data === 'menu') return sendMenu(chatId, cfg, user);
  if (data === 'prog') return sendProgress(chatId, user);
  if (data === 'share_apk') return chooseCampaign(chatId, 'apk', cfg, user, sendApk);
  if (data === 'share_link') return chooseCampaign(chatId, 'lnk', cfg, user, sendLink);
  const [kind, code] = data.split(':');
  if (['apk', 'lnk', 'sh'].includes(kind) && code) {
    const c = await ReferralCampaign.findOne({ code, isActive: true });
    if (!c) return send(chatId, esc('Campaign ended.'));
    if (kind === 'apk') return sendApk(chatId, cfg, user, c);
    return kind === 'sh' ? sendShareApp(chatId, cfg, user, c) : sendLink(chatId, cfg, user, c);
  }
  return sendMenu(chatId, cfg, user);
}

/** Entry point for every webhook update. */
export async function handleUpdate(update) {
  const cfg = await botConfig();
  if (!cfg.token) return;
  if (update.callback_query) return onCallback(update.callback_query, cfg);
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

  // Admin chat only: /post <text> → post to the channel with the bot buttons · /channelbuttons → preview of those buttons
  if (isAdminChat && /^\/post\b/i.test(text)) {
    const body = text.replace(/^\/post(@\w+)?\s*/i, '');
    if (!body) return send(chatId, esc('Usage: /post your message — it is posted to the channel with the bot buttons.'));
    const r = await postToChannel(body, { tag: 'post' });
    return send(chatId, r.ok ? `✅ Posted${r.url ? `: ${r.url}` : ''}` : `⛔ ${esc(r.error || r.status)}\n${esc('Make sure the bot is an admin of the channel.')}`);
  }
  if (isAdminChat && /^\/channelbuttons\b/i.test(text)) {
    return send(chatId, esc('Preview of the buttons under channel posts (use /post <text> to publish):'), { reply_markup: channelPostMarkup(cfg, 'post') });
  }

  if (text.startsWith('/start')) return onStart(m, text.split(/\s+/)[1] || '', cfg);
  if (text.startsWith('/chatid')) return send(chatId, `chat id: <code>${chatId}</code>`);
  const user = await User.findOne({ telegramId: String(m.from?.id) });
  if (text.startsWith('/progress')) return user ? sendProgress(chatId, user) : sendNeedLink(chatId, cfg);
  if (m.chat.type === 'private') return sendMenu(chatId, cfg, user);
  return undefined;
}
