// Artwork in the Telegram bot: the admin's own posts and the "Sell Artwork" form.
//
//  • Own artwork (admin chat only): photo → title → size → medium → price → description → preview → channel post. No commission.
//  • Seller: the same questions, NO phone / username → the form goes to the admin chat with [Approve] [Reject].
//    Approve → channel post with the seller's price + 5%. The admin is the broker: who the seller is shows only in the admin chat.
//  • Buy Artwork (under a channel post) → opens the bot → the post is forwarded to the admin chat with the buyer's name.
//  • Order (commission): a button under every post → one photo and/or a description → sent to the admin chat.
//  • Votes: every seller post has a ❤️ button (channel members, one vote each, tap again to take it back).
//    Weekly winner: the admin taps the button in the bot → most votes of the last 7 days → published to the app news.
//  • Forms are kept in MongoDB (ArtDraft), so a server restart in the middle of a form loses nothing.
//  • No double posting: an artwork must move "pending" → "posting" in the database before anything is sent, and only one tap can do that.
import { ArtDraft, Artwork, NewsItem } from './models/index.js';
import { uploadImage, destroyMedia } from './cloudinary.js';
import { tg, send, esc, channelRef, channelUrl, botLink, BUY_TEXT } from './telegram.js';

export const COMMISSION_PERCENT = 5;
/** Seller price + commission, rounded to cents (whole cents are used, so 0.1 + 0.2 style errors cannot appear). */
export const withCommission = (price) => Math.round(price * (100 + COMMISSION_PERCENT)) / 100;
export const money = (n) => `${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ብር / ETB`;

const STEPS = {
  own: ['photo', 'title', 'size', 'medium', 'price', 'description', 'review'],
  seller: ['photo', 'title', 'size', 'medium', 'price', 'description', 'review'],
  order: ['request'],
};
const FIELD = { photo: 'photoFileId', title: 'title', size: 'size', medium: 'medium', price: 'priceEtb', description: 'description' };
// Together these stay below Telegram's 1024-character limit for a photo caption
const MAX = { title: 80, size: 50, mediumOther: 40, description: 500 };
const MAX_PRICE = 100_000_000;
const MEDIUMS = { oil: 'የዘይት ቀለም / Oil', acrylic: 'አክሪሊክ / Acrylic' };
const STUCK_MS = 60_000;

const QUESTION = {
  photo: '📷 የስዕሉን ፎቶ ይላኩ (አንድ ፎቶ)።\nSend one photo of the artwork.',
  title: '🖼 የስዕሉ ርዕስ ምንድን ነው?\nWhat is the title of the artwork?',
  size: '📐 መጠኑ ስንት ነው? (ለምሳሌ 60 x 80 ሴ.ሜ)\nWhat is the size? (e.g. 60 x 80 cm)',
  medium: '🎨 በምን ተሳለ?\nWhat is the medium?',
  mediumOther: '🎨 የተሳለበትን ቁሳቁስ ይጻፉ (ለምሳሌ የውሃ ቀለም)።\nType the medium (e.g. watercolor).',
  price: '💰 ዋጋው በብር ስንት ነው? ቁጥር ብቻ ይጻፉ።\nWhat is the price in ETB? Type a number only.',
  description: '📝 ስለ ስዕሉ አጭር መግለጫ ይጻፉ።\nWrite a short description of the artwork.',
};
const COMMISSION_NOTE = `ℹ️ በዋጋዎ ላይ ${COMMISSION_PERCENT}% ኮሚሽን ይጨመራል።\n${COMMISSION_PERCENT}% commission will be added to your price.`;

const ownerOf = (chatId, from) => `${chatId}:${from?.id}`;
const isAdminChat = (chatId, cfg) => !!cfg.adminChatId && String(chatId) === String(cfg.adminChatId);
const say = (chatId, text, extra) => send(chatId, esc(text), extra);

// ---------- Captions ----------
const details = (a) => `🖼 <b>${esc(a.title)}</b>\n`
  + `📐 መጠን / Size: ${esc(a.size)}\n`
  + `🎨 የተሳለበት / Medium: ${esc(a.medium)}\n`;
const ORDER_HINT = '✍️ ከፎቶዎ ወይም ከሃሳብዎ፣ የሚፈልጉትን ማንኛውንም ስዕል ማሰራት ይችላሉ።';
/** The public post. It must never contain anything about the seller. */
export const postCaption = (a, price) => `${details(a)}💰 ዋጋ / Price: <b>${money(price)}</b>\n\n${esc(a.description)}\n\n${ORDER_HINT}`;

const sellerPrices = (a) => `💵 የሻጩ ዋጋ / Seller price: <b>${money(a.priceEtb)}</b>\n`
  + `💰 ከ${COMMISSION_PERCENT}% ጋር / Price +${COMMISSION_PERCENT}%: <b>${money(withCommission(a.priceEtb))}</b>\n`;

/** A tappable name (admin chat only). */
const person = (id, name, username) => `<a href="tg://user?id=${esc(id)}">${esc(name || id)}</a>${username ? ` (@${esc(username)})` : ''}`;
const fullName = (from) => oneLine([from.first_name, from.last_name].filter(Boolean).join(' ')).slice(0, 64);

const adminCaption = (a) => (a.kind === 'own'
  ? postCaption(a, a.finalPriceEtb)
  : `📥 <b>የሽያጭ ጥያቄ / Artwork for sale</b>\n${details(a)}${sellerPrices(a)}`
    + `👤 ${person(a.sellerTelegramId, a.sellerName, a.sellerUsername)}\n\n`
    + esc(a.description));

const buyButton = (cfg, a) => ({ text: '🛒 ስዕሉን ይግዙ / Buy Artwork', url: botLink(cfg, `buy_${a.id}`) });
const orderButton = (cfg) => ({ text: '🎨 የፈለጉትን ስዕል ያሰሩ / Custom Art', url: botLink(cfg, 'order') });
const voteButton = (a) => ({ text: `❤️ ድምጽ ይስጡ / Vote${a.votes?.length ? ` · ${a.votes.length}` : ''}`, callback_data: `vt:${a.id}` });
/** Buttons under a channel post. Only sellers' artworks take part in the vote. */
const postKeyboard = (cfg, a) => ({ inline_keyboard: [...(a.kind === 'seller' ? [[voteButton(a)]] : []), [buyButton(cfg, a)], [orderButton(cfg)]] });
const decisionButtons = (a) => ({ inline_keyboard: [a.kind === 'own'
  ? [{ text: '📢 ለጥፍ / Post', callback_data: `aw:a:${a.id}` }, { text: '🗑 ሰርዝ / Discard', callback_data: `aw:r:${a.id}` }]
  : [{ text: '✅ አጽድቅ / Approve', callback_data: `aw:a:${a.id}` }, { text: '❌ አትቀበል / Reject', callback_data: `aw:r:${a.id}` }]] });

// ---------- The form ----------
export async function startForm(kind, chatId, from, cfg) {
  if (kind === 'own' && !isAdminChat(chatId, cfg)) return undefined;
  if (kind === 'seller' && !cfg.adminChatId) {
    return say(chatId, 'ስዕል መሸጫው ገና አልተዘጋጀም። እባክዎ ቆይተው ይሞክሩ።\nSelling is not set up yet. Please try again later.');
  }
  const owner = ownerOf(chatId, from);
  await ArtDraft.deleteOne({ owner });
  const draft = await ArtDraft.create({ owner, kind, chatId: String(chatId), step: 'photo' });
  await say(chatId, kind === 'own'
    ? '➕ የራስዎን ስዕል ይለጥፉ (ያለ ኮሚሽን)\nPost your own artwork (no commission)'
    : '💰 ስዕልዎን ይሽጡ፦ ጥያቄዎቹን ይመልሱ፤ አስተዳዳሪው ካጸደቀው በቻናሉ ይለጠፋል።\nSell your artwork: answer the questions. It is posted to the channel after the admin approves it.');
  return ask(draft, from, cfg);
}

export const cancelForm = async (chatId, from) => (await ArtDraft.deleteOne({ owner: ownerOf(chatId, from) })).deletedCount > 0;

const prevStep = (d) => (d.step === 'mediumOther' ? 'medium' : STEPS[d.kind][STEPS[d.kind].indexOf(d.step) - 1]);
const nextStep = (d) => { const s = STEPS[d.kind]; return s[s.indexOf(d.step === 'mediumOther' ? 'medium' : d.step) + 1]; };

function navRows(d) {
  const row = [];
  if (prevStep(d)) row.push({ text: '⬅️ ተመለስ / Back', callback_data: `ar:b:${d.id}:${d.step}` });
  row.push({ text: '✖️ ሰርዝ / Cancel', callback_data: `ar:x:${d.id}` });
  return [row];
}

/** Send the question of the current step (or the preview at the end). `problem` is shown above it. */
async function ask(d, from, cfg, problem) {
  if (d.step === 'review') return sendReview(d, cfg);
  const rows = navRows(d);
  if (d.step === 'medium') {
    rows.unshift([
      { text: 'ዘይት / Oil', callback_data: `ar:m:${d.id}:oil` },
      { text: 'አክሪሊክ / Acrylic', callback_data: `ar:m:${d.id}:acrylic` },
      { text: 'ሌላ / Other', callback_data: `ar:m:${d.id}:other` },
    ]);
  }
  // After "Back": the answer given before can be kept with one tap
  if (d[FIELD[d.step]] != null) rows.unshift([{ text: '➡️ ያለውን አቆይ / Keep current', callback_data: `ar:k:${d.id}:${d.step}` }]);
  const text = [problem && `⚠️ ${problem}`, QUESTION[d.step], d.step === 'price' && d.kind === 'seller' && COMMISSION_NOTE].filter(Boolean).join('\n\n');
  return say(d.chatId, text, { reply_markup: { inline_keyboard: rows } });
}

async function sendReview(d, cfg) {
  const own = d.kind === 'own';
  const rows = [
    ...(own && cfg.contact ? [[buyButton(cfg, d)]] : []),
    [{ text: own ? '📢 ወደ ቻናሉ ለጥፍ / Post to channel' : '✅ ላክ / Submit', callback_data: `ar:ok:${d.id}` }],
    ...navRows(d),
  ];
  await say(d.chatId, '👀 ቅድመ እይታ / Preview:');
  return tg('sendPhoto', {
    chat_id: d.chatId, photo: d.photoFileId, parse_mode: 'HTML', reply_markup: { inline_keyboard: rows },
    caption: own ? postCaption(d, d.priceEtb) : `${details(d)}${sellerPrices(d)}\n${esc(d.description)}`,
  });
}

/** Move on only if the form is still at the step that was answered (a second tap on an old button does nothing). */
async function advance(d, set, step, from, cfg) {
  const next = await ArtDraft.findOneAndUpdate({ _id: d._id, step: d.step }, { $set: { ...set, step } }, { new: true });
  return next ? ask(next, from, cfg) : undefined;
}

// ---------- Checking the answers ----------
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
// Anything that looks like a way to reach the seller must not end up in the public post
const CONTACT_IN_TEXT = /(?:\+?251|\b0)[\s().-]*[79](?:[\s().-]*\d){8}|\b[79]\d{8}\b|\+\d(?:[\s().-]*\d){8,}|@[A-Za-z0-9_]{3,}|https?:\/\/|\b(?:www|t|telegram)\.[a-z]+|\b[a-z0-9-]+\.(?:com|net|org|et|me|io)\b/i;

export function parsePrice(text) {
  const s = String(text || '').replace(/ብር|birr|etb/gi, '').replace(/\s/g, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return n > 0 && n <= MAX_PRICE ? n : null;
}

/** A message from someone who is filling in a form. Returns false when there is no form (the bot then answers as usual). */
export async function onFormMessage(m, cfg) {
  const d = await ArtDraft.findOne({ owner: ownerOf(m.chat.id, m.from) });
  if (!d) return false;
  const again = (problem) => ask(d, m.from, cfg, problem);

  if (d.step === 'contact') { await advance(d, {}, 'review', m.from, cfg); return true; }   // a form started before the contact question was removed

  if (d.kind === 'order') { await onOrderMessage(d, m, cfg); return true; }

  if (d.step === 'photo') {
    if (!m.photo?.length) {
      await again(m.document
        ? 'እባክዎ እንደ ፋይል ሳይሆን እንደ ፎቶ ይላኩ።\nPlease send it as a photo, not as a file.'
        : 'እባክዎ ፎቶ ይላኩ።\nPlease send a photo.');
      return true;
    }
    await advance(d, { photoFileId: m.photo.at(-1).file_id, mediaGroupId: m.media_group_id || '' }, nextStep(d), m.from, cfg);
    return true;
  }
  if (m.media_group_id && m.media_group_id === d.mediaGroupId) return true; // the other pictures of the same album
  if (d.step === 'review') {
    await say(d.chatId, 'እባክዎ ከቅድመ እይታው በታች ያሉትን ቁልፎች ይጠቀሙ።\nPlease use the buttons under the preview.');
    return true;
  }

  const { text } = m;
  if (!text) { await again('እባክዎ በጽሑፍ ይመልሱ።\nPlease answer with text.'); return true; }

  if (d.step === 'price') {
    const price = parsePrice(text);
    if (!price) { await again('ትክክለኛ ዋጋ ይጻፉ፣ ለምሳሌ 5000።\nType a valid price, for example 5000.'); return true; }
    await advance(d, { priceEtb: price }, nextStep(d), m.from, cfg);
    return true;
  }

  // title, size, medium, description
  const typed = d.step === 'medium' ? 'mediumOther' : d.step;
  const value = typed === 'description' ? text.trim().replace(/\n{3,}/g, '\n\n') : oneLine(text);
  if (!value) { await again('እባክዎ በጽሑፍ ይመልሱ።\nPlease answer with text.'); return true; }
  if (value.length > MAX[typed]) {
    await again(`በጣም ረጅም ነው (ከ${MAX[typed]} ፊደል አይብለጥ፤ አሁን ${value.length})።\nToo long (at most ${MAX[typed]} characters, now ${value.length}).`);
    return true;
  }
  if (d.kind === 'seller' && CONTACT_IN_TEXT.test(value)) {
    await again('እዚህ ስልክ፣ @username ወይም ሊንክ አይጻፉ፤ ይህ ለሁሉም ይታያል። ገዢዎች የሚያነጋግሩት አስተዳዳሪውን ብቻ ነው።\nDo not write a phone number, @username or link here, because it is public. Buyers talk to the admin only.');
    return true;
  }
  await advance(d, { [typed === 'mediumOther' ? 'medium' : typed]: value }, nextStep(d), m.from, cfg);
  return true;
}

// ---------- Submit ----------
async function submit(d, from, cfg) {
  const own = d.kind === 'own';
  if (own && !(await readyToPost(d.chatId, cfg))) return undefined;   // the form stays, nothing is lost
  let art;
  try {
    art = await Artwork.create({
      _id: d._id,   // same id as the form → a second tap cannot create a second artwork
      kind: d.kind, photoFileId: d.photoFileId, title: d.title, size: d.size, medium: d.medium, priceEtb: d.priceEtb,
      description: d.description,
      finalPriceEtb: own ? d.priceEtb : withCommission(d.priceEtb),
      chatId: d.chatId, sellerTelegramId: String(from.id), sellerUsername: from.username || '',
      sellerName: fullName(from),
    });
  } catch (e) { if (e.code === 11000) return undefined; throw e; }
  await ArtDraft.deleteOne({ _id: d._id });
  if (own) return approve(art.id, d.chatId, cfg);

  await sendToAdmin(art, cfg).catch((e) => console.warn('Artwork form not delivered to the admin chat:', e.message)); // still listed under "Pending artworks"
  return say(d.chatId, `✅ ተልኳል! አስተዳዳሪው ሲወስን እናሳውቅዎታለን።\nSent! We will tell you when the admin decides.\n\n🖼 ${art.title}`);
}

const sendToAdmin = (a, cfg) => tg('sendPhoto', {
  chat_id: cfg.adminChatId, photo: a.photoFileId, caption: adminCaption(a), parse_mode: 'HTML', reply_markup: decisionButtons(a),
});

/** Admin chat › "Pending artworks": show everything that still needs a decision again. */
export async function sendPending(chatId, cfg) {
  if (!isAdminChat(chatId, cfg)) return undefined;
  const waiting = await Artwork.find({ $or: [{ status: 'pending' }, { status: 'posting', postingAt: { $lt: new Date(Date.now() - STUCK_MS) } }] })
    .sort({ createdAt: 1 }).limit(20);
  if (!waiting.length) return say(chatId, 'የሚጠብቅ ስዕል የለም።\nNo pending artworks.');
  for (const a of waiting) {
    if (a.status === 'posting') await askIfPosted(a, chatId);
    else await sendToAdmin(a, cfg).catch((e) => say(chatId, `⚠️ ${a.title}: ${e.message}`));
  }
  return undefined;
}

// ---------- Approve / reject / post ----------
async function readyToPost(chatId, cfg) {
  const missing = [
    !channelRef(cfg.channel) && 'የቻናል ስም / channel username',
    !cfg.contact && 'የእርስዎ የቴሌግራም ስም (ይግዙ ቁልፍ) / your Telegram username (Buy button)',
  ].filter(Boolean);
  if (!missing.length) return true;
  await say(chatId, `⚠️ መጀመሪያ በመተግበሪያው አድሚን › ቴሌግራም ቦት ውስጥ ይሙሉ፦\nFirst fill in Admin › Telegram bot in the app:\n• ${missing.join('\n• ')}`);
  return false;
}

const askIfPosted = (a, chatId) => say(chatId,
  `❓ "${a.title}" መለጠፉን ማረጋገጥ አልተቻለም። ቻናሉን ይመልከቱ።\nCould not confirm that "${a.title}" was posted. Please look at the channel.`,
  { reply_markup: { inline_keyboard: [
    [{ text: '✅ ተለጥፏል / It is posted', callback_data: `aw:y:${a.id}` }],
    [{ text: '🔁 አልተለጠፈም፣ ለጥፍ / Not posted, post it', callback_data: `aw:n:${a.id}` }],
  ] } });

const alreadyDone = (chatId) => say(chatId, 'ይህ ስዕል አስቀድሞ ታይቷል።\nThis artwork was already reviewed.');

async function tellSeller(a, text) {
  if (a.kind !== 'seller') return '';
  try { await say(a.chatId, text); return ''; } catch { return '\n⚠️ ሻጩን ማሳወቅ አልተቻለም / The seller could not be notified.'; }
}

async function finishPost(a, chatId, cfg) {
  const base = channelUrl(cfg);
  const url = base && a.channelMessageId ? `${base}/${a.channelMessageId}` : base;
  const note = await tellSeller(a, `🎉 ስዕልዎ "${a.title}" ጸድቆ በቻናሉ ተለጥፏል!\nYour artwork "${a.title}" was approved and posted to the channel!${url ? `\n${url}` : ''}`);
  return say(chatId, `✅ ተለጥፏል / Posted: ${a.title}${url ? `\n${url}` : ''}${note}`);
}

async function approve(id, chatId, cfg) {
  if (!(await readyToPost(chatId, cfg))) return false;
  // Only one tap can take the artwork out of "pending"
  const a = await Artwork.findOneAndUpdate({ _id: id, status: 'pending' }, { status: 'posting', postingAt: new Date() }, { new: true });
  if (!a) {
    const now = await Artwork.findById(id);
    if (now?.status === 'posting' && Date.now() - now.postingAt > STUCK_MS) await askIfPosted(now, chatId);
    else await alreadyDone(chatId);
    return false;
  }
  let msg;
  try {
    msg = await tg('sendPhoto', {
      chat_id: channelRef(cfg.channel), photo: a.photoFileId, caption: postCaption(a, a.finalPriceEtb), parse_mode: 'HTML',
      reply_markup: postKeyboard(cfg, a),
    });
  } catch (e) {
    if (!e.refused) { await askIfPosted(a, chatId); return false; }   // no clear answer: it may be posted, so never retry by itself
    await Artwork.updateOne({ _id: a._id }, { status: 'pending' });
    await say(chatId, `⚠️ ወደ ቻናሉ መለጠፍ አልተቻለም። ቦቱ የቻናሉ አድሚን መሆኑን ያረጋግጡ፣ ከዚያ እንደገና ይሞክሩ።\nCould not post to the channel. Check that the bot is an admin of the channel, then try again.\n(${e.message})`,
      { reply_markup: decisionButtons(a) });
    return false;
  }
  a.status = 'posted'; a.channelMessageId = msg.message_id; a.decidedAt = new Date();
  await a.save();
  await finishPost(a, chatId, cfg);
  return true;
}

async function reject(id, chatId) {
  const a = await Artwork.findOneAndUpdate({ _id: id, status: 'pending' }, { status: 'rejected', decidedAt: new Date() }, { new: true });
  if (!a) { await alreadyDone(chatId); return false; }
  const note = await tellSeller(a, `❌ ይቅርታ፣ ስዕልዎ "${a.title}" አልጸደቀም።\nSorry, your artwork "${a.title}" was not approved.`);
  await say(chatId, `❌ ${a.kind === 'own' ? 'ተሰርዟል / Discarded' : 'አልጸደቀም / Rejected'}: ${a.title}${note}`);
  return true;
}

// ---------- Buying ----------
const REPEAT_MS = 10 * 60_000;
const recentRequests = new Map();   // "artworkId:buyerId" → time, so tapping again does not flood the admin chat

/** The picture with all its details: the channel post itself, or a copy of it when it cannot be forwarded. */
async function forwardToAdmin(a, cfg) {
  if (a.channelMessageId) {
    try {
      return await tg('forwardMessage', { chat_id: cfg.adminChatId, from_chat_id: channelRef(cfg.channel), message_id: a.channelMessageId });
    } catch (e) { console.warn('Channel post not forwarded, sending a copy:', e.message); }
  }
  return tg('sendPhoto', { chat_id: cfg.adminChatId, photo: a.photoFileId, caption: postCaption(a, a.finalPriceEtb), parse_mode: 'HTML' });
}

/** Someone tapped "Buy Artwork" under a post: tell the admin (the broker) and confirm to the buyer. */
export async function requestPurchase(artId, chatId, from, cfg) {
  const a = /^[0-9a-f]{24}$/.test(artId) ? await Artwork.findById(artId) : null;
  if (!a || !['posted', 'posting'].includes(a.status)) {
    return say(chatId, 'ይህ ስዕል አልተገኘም።\nThis artwork was not found.');
  }
  const base = channelUrl(cfg);
  const url = base && a.channelMessageId ? `${base}/${a.channelMessageId}` : '';
  const contactRow = cfg.contact
    ? { reply_markup: { inline_keyboard: [[{ text: '💬 ያነጋግሩን / Message us', url: `https://t.me/${cfg.contact}?text=${encodeURIComponent(`${BUY_TEXT}: ${a.title}${url ? `\n${url}` : ''}`)}` }]] } }
    : {};

  const key = `${a.id}:${from.id}`;
  if (Date.now() - (recentRequests.get(key) || 0) < REPEAT_MS) {
    return say(chatId, `✅ ጥያቄዎ ቀድሞ ደርሶናል።\nWe already have your request.\n\n🖼 ${a.title}`, contactRow);
  }
  recentRequests.set(key, Date.now());
  try {
    const post = await forwardToAdmin(a, cfg);
    const seller = a.kind === 'seller'
      ? `\n\n🔒 ሻጭ / Seller: ${person(a.sellerTelegramId, a.sellerName, a.sellerUsername)}\n${sellerPrices(a)}`
      : '';
    await send(cfg.adminChatId,
      `🛒 <b>${esc(BUY_TEXT)}</b>\nI want to buy this artwork: ${esc(a.title)}\n\n`
      + `👤 ገዢ / Buyer: ${person(from.id, fullName(from), from.username)}${seller}`,
      { reply_to_message_id: post.message_id, allow_sending_without_reply: true });
  } catch (e) {
    recentRequests.delete(key);
    console.warn('Purchase request not delivered to the admin chat:', e.message);
    return say(chatId, `⚠️ ጥያቄውን መላክ አልተቻለም፤ እባክዎ ቆይተው እንደገና ይሞክሩ።\nCould not send your request. Please try again later.`, contactRow);
  }
  return say(chatId,
    `✅ ጥያቄዎ ተልኳል! በቅርቡ እናነጋግርዎታለን።\nYour request was sent! We will contact you soon.\n\n🖼 ${a.title}`
    + (cfg.contact && !from.username ? '\n\n👇 ምላሽ እንዲደርስዎ ከታች ያለውን ተጭነው መልእክት ይላኩልን።\nPlease also send us a message with the button below, so we can reply.' : ''),
    contactRow);
}

// ---------- Ordering a painting (commission) ----------
const MAX_ORDER = 700;   // with the header it stays below Telegram's 1024-character caption limit
const ORDER_QUESTION = '🎨 ምን እንዲሳልልዎ ይፈልጋሉ?\nለምሳሌ ከፎቶ የሚሳል የራስዎ ወይም የቤተሰብዎ ምስል፣ የግድግዳ ስዕል ወይም ሌላ ማንኛውም ሃሳብ።\nፎቶ ይላኩ ወይም በጽሑፍ ይግለጹ (መጠን፣ የቀለም አይነት፣ መቼ እንደሚፈልጉ)።\n\nWhat would you like painted? Send a photo or describe it (size, medium, when you need it).';
const cancelRow = (d) => ({ reply_markup: { inline_keyboard: [[{ text: '✖️ ሰርዝ / Cancel', callback_data: `ar:x:${d.id}` }]] } });

export async function startOrder(chatId, from, cfg) {
  if (!cfg.adminChatId) return say(chatId, 'ማዘዣው ገና አልተዘጋጀም። እባክዎ ቆይተው ይሞክሩ።\nOrdering is not set up yet. Please try again later.');
  const owner = ownerOf(chatId, from);
  await ArtDraft.deleteOne({ owner });
  const d = await ArtDraft.create({ owner, kind: 'order', chatId: String(chatId), step: 'request' });
  return say(chatId, ORDER_QUESTION, cancelRow(d));
}

/** The customer's answer: a photo, a text, or a photo with a caption. A photo alone waits for the description. */
async function onOrderMessage(d, m, cfg) {
  const photo = m.photo?.at(-1).file_id;
  const text = String((photo ? m.caption : m.text) || '').trim();
  if (!photo && !text) return say(d.chatId, 'እባክዎ ፎቶ (እንደ ፋይል ሳይሆን) ወይም ጽሑፍ ይላኩ።\nPlease send a photo (not as a file) or text.', cancelRow(d));
  if (text.length > MAX_ORDER) return say(d.chatId, `በጣም ረጅም ነው (ከ${MAX_ORDER} ፊደል አይብለጥ)።\nToo long (at most ${MAX_ORDER} characters).`, cancelRow(d));
  if (photo && !text) {
    await ArtDraft.findOneAndUpdate({ _id: d._id }, { $set: { photoFileId: photo, mediaGroupId: m.media_group_id || '' } });
    return say(d.chatId, '📝 ፎቶው ደርሶናል። አሁን ስለሚፈልጉት ስዕል ይጻፉ (መጠን፣ የቀለም አይነት፣ መቼ)።\nGot the photo. Now describe what you want (size, medium, when).', cancelRow(d));
  }
  const picture = photo || d.photoFileId;
  const order = `🖌 <b>ስዕል ማሰራት ፈልጋለሁ</b>\nI want to order a painting\n\n👤 ${person(m.from.id, fullName(m.from), m.from.username)}\n\n${esc(text)}`;
  try {
    if (picture) await tg('sendPhoto', { chat_id: cfg.adminChatId, photo: picture, caption: order, parse_mode: 'HTML' });
    else await send(cfg.adminChatId, order);
  } catch (e) {
    console.warn('Order not delivered to the admin chat:', e.message);
    return say(d.chatId, '⚠️ ትዕዛዙን መላክ አልተቻለም፤ እባክዎ ቆይተው መልእክቱን እንደገና ይላኩ።\nCould not send your order. Please send your message again later.', cancelRow(d));
  }
  await ArtDraft.deleteOne({ _id: d._id });
  const contactRow = cfg.contact
    ? { reply_markup: { inline_keyboard: [[{ text: '💬 ያነጋግሩን / Message us', url: `https://t.me/${cfg.contact}?text=${encodeURIComponent('ስዕል ማሰራት ፈልጋለሁ')}` }]] } }
    : {};
  return say(d.chatId, `✅ ትዕዛዝዎ ተልኳል! በቅርቡ እናነጋግርዎታለን።\nYour order was sent! We will contact you soon.${m.from.username ? '' : '\n\n👇 ምላሽ እንዲደርስዎ ከታች ያለውን ተጭነው መልእክት ይላኩልን።\nPlease also message us below, so we can reply.'}`, contactRow);
}

// ---------- Voting and the weekly winner ----------
const WEEK_MS = 7 * 24 * 3600 * 1000;
const weekVotes = (a) => (a.votes || []).filter((v) => Date.now() - new Date(v.at).getTime() < WEEK_MS).length;

/** ❤️ under a channel post. `isMember` is the channel check from telegram.js ('yes' | 'no' | 'unknown'). */
export async function onVote(q, cfg, isMember) {
  const answer = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, text, show_alert: true }).catch(() => {});
  const id = String(q.data).slice(3);
  const a = /^[0-9a-f]{24}$/.test(id) ? await Artwork.findById(id) : null;
  if (!a || a.kind !== 'seller' || !['posted', 'posting'].includes(a.status)) return answer('ይህ ስዕል አልተገኘም። / Artwork not found.');
  const by = String(q.from.id);
  if (by === a.sellerTelegramId) return answer('ለራስዎ ስዕል ድምጽ መስጠት አይቻልም። / You cannot vote for your own artwork.');
  if (await isMember(by, cfg) === 'no') return answer('ድምጽ ለመስጠት መጀመሪያ ቻናሉን ይቀላቀሉ። / Join the channel first to vote.');

  // The database condition makes a double tap harmless: a person can be in the list only once
  const added = await Artwork.updateOne({ _id: a._id, 'votes.by': { $ne: by } }, { $push: { votes: { by, at: new Date() } } });
  if (!added.modifiedCount) await Artwork.updateOne({ _id: a._id }, { $pull: { votes: { by } } });
  const fresh = await Artwork.findById(a._id);
  await tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: postKeyboard(cfg, fresh) })
    .catch((e) => console.warn('Vote count not shown:', e.message));
  return answer(added.modifiedCount ? '❤️ ድምጽዎ ተመዝግቧል! / Your vote is in!' : 'ድምጽዎ ተነስቷል። / Your vote was removed.');
}

/** Admin chat › "Weekly winner": the top three of the last 7 days and a button to publish the first one. */
export async function sendWinner(chatId, cfg) {
  if (!isAdminChat(chatId, cfg)) return undefined;
  const list = (await Artwork.find({ kind: 'seller', status: 'posted', wonAt: null }))
    .filter((a) => weekVotes(a) > 0)
    .sort((a, b) => weekVotes(b) - weekVotes(a) || new Date(a.decidedAt) - new Date(b.decidedAt));   // a tie: the older post
  if (!list.length) return say(chatId, 'በዚህ ሳምንት ድምጽ ያገኘ ስዕል የለም።\nNo artwork got a vote this week.');
  const top = list.slice(0, 3).map((a, i) => `${i + 1}. ${esc(a.title)} — ${person(a.sellerTelegramId, a.sellerName, a.sellerUsername)}: ❤️ ${weekVotes(a)}`);
  return tg('sendPhoto', {
    chat_id: chatId, photo: list[0].photoFileId, parse_mode: 'HTML',
    caption: `🏆 <b>የሳምንቱ አሸናፊ / Winner of the week</b>\n\n${top.join('\n')}`,
    reply_markup: { inline_keyboard: [[{ text: '📰 1ኛውን ዜና ላይ ለጥፍ / Publish #1 to News', callback_data: `aw:w:${list[0].id}` }]] },
  });
}

async function downloadPhoto(fileId, cfg) {
  const file = await tg('getFile', { file_id: fileId });
  const res = await fetch(`https://api.telegram.org/file/bot${cfg.token}/${file.file_path}`);
  if (!res.ok) throw new Error(`Photo download failed (HTTP ${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

/** Publish the winner to the app news. Only the first name is shown: buyers reach the admin, not the artist. */
async function publishWinner(id, chatId, cfg) {
  // Claimed first, so two taps cannot make two news items
  const a = await Artwork.findOneAndUpdate({ _id: id, status: 'posted', wonAt: null }, { wonAt: new Date() }, { new: true });
  if (!a) { await alreadyDone(chatId); return false; }
  const first = String(a.sellerName || '').split(' ')[0];
  const name = first && !CONTACT_IN_TEXT.test(first) ? first : '';
  const base = channelUrl(cfg);
  const url = base && a.channelMessageId ? `${base}/${a.channelMessageId}` : '';
  let image;
  try {
    image = await uploadImage(await downloadPhoto(a.photoFileId, cfg), { folder: 'news' });
    await NewsItem.create({
      title: `🏆 Artwork of the week: ${a.title}`,
      titleAm: `🏆 የሳምንቱ ምርጥ ስዕል፦ ${a.title}`,
      summary: `${name ? `${name}'s work` : 'This work'} got the most votes on our Telegram channel this week.`,
      summaryAm: `${name ? `የ${name} ስራ` : 'ይህ ስራ'} በዚህ ሳምንት በቴሌግራም ቻናላችን ላይ ብዙ ድምጽ አግኝቷል። እንኳን ደስ አለዎት!`,
      body: `${a.medium} · ${a.size}\n\n${a.description}`,
      bodyAm: `${a.medium} · ${a.size}\n\n${a.description}`,
      image,
      ...(url ? { linkKind: 'url', linkUrl: url } : { linkKind: 'none' }),
    });
  } catch (e) {
    await Artwork.updateOne({ _id: a._id }, { $unset: { wonAt: 1 } });
    if (image) await destroyMedia(image);
    console.warn('Winner not published:', e.message);
    await say(chatId, `⚠️ ዜና ላይ መለጠፍ አልተቻለም፤ እንደገና ይሞክሩ።\nCould not publish to News. Please try again.\n(${e.message})`);
    return false;
  }
  const note = await tellSeller(a, `🏆 እንኳን ደስ አለዎት! ስዕልዎ "${a.title}" የሳምንቱ አሸናፊ ሆኖ በመተግበሪያው ዜና ላይ ተለጥፏል።\nCongratulations! "${a.title}" won this week and is in the app news.`);
  await say(chatId, `✅ ዜና ላይ ተለጥፏል / Published to News: ${a.title}${note}`);
  return true;
}

/** Admin chat: give the posts made earlier the current buttons (vote, buy, order). */
export async function refreshPosts(chatId, cfg) {
  if (!isAdminChat(chatId, cfg)) return undefined;
  const list = await Artwork.find({ status: 'posted' });
  let done = 0;
  let failed = 0;
  for (const a of list.filter((x) => x.channelMessageId)) {
    try {
      await tg('editMessageReplyMarkup', { chat_id: channelRef(cfg.channel), message_id: a.channelMessageId, reply_markup: postKeyboard(cfg, a) });
      done += 1;
    } catch (e) { if (/not modified/i.test(e.message)) done += 1; else failed += 1; }
    await new Promise((r) => { setTimeout(r, 100); });
  }
  return say(chatId, `🔄 የተዘመኑ ፖስቶች / Posts updated: ${done}${failed ? `\n⚠️ ያልተዘመኑ / Not updated: ${failed}` : ''}`);
}

// ---------- Buttons ----------
export const isArtButton = (data) => /^(ar|aw):/.test(data);

export async function onArtButton(q, cfg) {
  const chatId = q.message.chat.id;
  const [group, action, id, arg] = String(q.data).split(':');
  if (!/^[0-9a-f]{24}$/.test(id || '')) return undefined;
  const hideButtons = () => tg('editMessageReplyMarkup', { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});

  if (group === 'aw') {
    if (!isAdminChat(chatId, cfg)) return undefined;
    let done = false;
    if (action === 'a') done = await approve(id, chatId, cfg);
    if (action === 'r') done = await reject(id, chatId);
    if (action === 'w') done = await publishWinner(id, chatId, cfg);
    if (action === 'y') {
      const a = await Artwork.findOneAndUpdate({ _id: id, status: 'posting' }, { status: 'posted', decidedAt: new Date() }, { new: true });
      if (a) await finishPost(a, chatId, cfg); else await alreadyDone(chatId);
      done = true;
    }
    if (action === 'n') {
      const r = await Artwork.updateOne({ _id: id, status: 'posting' }, { status: 'pending' });
      if (r.modifiedCount) await approve(id, chatId, cfg); else await alreadyDone(chatId);
      done = true;
    }
    if (done) await hideButtons();
    return undefined;
  }

  const d = await ArtDraft.findOne({ _id: id, owner: ownerOf(chatId, q.from) });
  if (!d) return hideButtons();   // finished or cancelled form
  if (action === 'x') {
    await ArtDraft.deleteOne({ _id: d._id });
    await hideButtons();
    return say(chatId, '✖️ ተሰርዟል።\nCancelled.');
  }
  if (action === 'b' && arg === d.step && prevStep(d)) return advance(d, {}, prevStep(d), q.from, cfg);
  if (d.step === 'contact') return advance(d, {}, 'review', q.from, cfg);   // a form started before the contact question was removed
  if (action === 'k' && arg === d.step && d[FIELD[d.step]] != null) return advance(d, {}, nextStep(d), q.from, cfg);
  if (action === 'm' && d.step === 'medium') {
    return arg === 'other' ? advance(d, {}, 'mediumOther', q.from, cfg) : MEDIUMS[arg] && advance(d, { medium: MEDIUMS[arg] }, nextStep(d), q.from, cfg);
  }
  if (action === 'ok' && d.step === 'review') {
    await submit(d, q.from, cfg);
    if (!(await ArtDraft.exists({ _id: d._id }))) await hideButtons();   // sent → the preview cannot be sent again
  }
  return undefined;
}
