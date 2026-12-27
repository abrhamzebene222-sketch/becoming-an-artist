// Artwork in the Telegram bot: the admin's own posts and the "Sell Artwork" form.
//
//  • Own artwork (admin chat only): photo → title → size → medium → price → description → preview → channel post. No commission.
//  • Seller: the same questions + phone / Telegram username → the form goes to the admin chat with [Approve] [Reject].
//    Approve → channel post with the seller's price + 5%. The seller's contact is only ever shown in the admin chat.
//  • Forms are kept in MongoDB (ArtDraft), so a server restart in the middle of a form loses nothing.
//  • No double posting: an artwork must move "pending" → "posting" in the database before anything is sent, and only one tap can do that.
import { ArtDraft, Artwork } from './models/index.js';
import { tg, send, esc, channelRef, channelUrl, buyLink } from './telegram.js';

export const COMMISSION_PERCENT = 5;
/** Seller price + commission, rounded to cents (whole cents are used, so 0.1 + 0.2 style errors cannot appear). */
export const withCommission = (price) => Math.round(price * (100 + COMMISSION_PERCENT)) / 100;
export const money = (n) => `${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ብር / ETB`;

const STEPS = {
  own: ['photo', 'title', 'size', 'medium', 'price', 'description', 'review'],
  seller: ['photo', 'title', 'size', 'medium', 'price', 'description', 'contact', 'review'],
};
const FIELD = { photo: 'photoFileId', title: 'title', size: 'size', medium: 'medium', price: 'priceEtb', description: 'description', contact: 'sellerContact' };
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
  contact: '☎️ ስልክ ቁጥርዎን ወይም የቴሌግራም ስምዎን (@username) ይጻፉ። ለአስተዳዳሪው ብቻ ይታያል።\nType your phone number or Telegram username (@username). Only the admin sees it.',
};
const COMMISSION_NOTE = `ℹ️ በዋጋዎ ላይ ${COMMISSION_PERCENT}% ኮሚሽን ይጨመራል።\n${COMMISSION_PERCENT}% commission will be added to your price.`;

const ownerOf = (chatId, from) => `${chatId}:${from?.id}`;
const isAdminChat = (chatId, cfg) => !!cfg.adminChatId && String(chatId) === String(cfg.adminChatId);
const say = (chatId, text, extra) => send(chatId, esc(text), extra);

// ---------- Captions ----------
const details = (a) => `🖼 <b>${esc(a.title)}</b>\n`
  + `📐 መጠን / Size: ${esc(a.size)}\n`
  + `🎨 የተሳለበት / Medium: ${esc(a.medium)}\n`;
/** The public post. It must never contain anything about the seller. */
export const postCaption = (a, price) => `${details(a)}💰 ዋጋ / Price: <b>${money(price)}</b>\n\n${esc(a.description)}`;

const sellerPrices = (a) => `💵 የሻጩ ዋጋ / Seller price: <b>${money(a.priceEtb)}</b>\n`
  + `💰 ከ${COMMISSION_PERCENT}% ጋር / Price +${COMMISSION_PERCENT}%: <b>${money(withCommission(a.priceEtb))}</b>\n`;

const adminCaption = (a) => (a.kind === 'own'
  ? postCaption(a, a.finalPriceEtb)
  : `📥 <b>የሽያጭ ጥያቄ / Artwork for sale</b>\n${details(a)}${sellerPrices(a)}`
    + `☎️ ${esc(a.sellerContact)}\n`
    + `👤 <a href="tg://user?id=${esc(a.sellerTelegramId)}">${esc(a.sellerName || a.sellerTelegramId)}</a>${a.sellerUsername ? ` (@${esc(a.sellerUsername)})` : ''}\n\n`
    + esc(a.description));

const buyButton = (cfg, a) => ({ text: '🛒 ስዕሉን ይግዙ / Buy Artwork', url: buyLink(cfg, a.title) });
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
  if (d.step === 'contact' && from?.username) rows.unshift([{ text: `@${from.username}`, callback_data: `ar:u:${d.id}` }]);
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
    caption: own ? postCaption(d, d.priceEtb) : `${details(d)}${sellerPrices(d)}☎️ ${esc(d.sellerContact)}\n\n${esc(d.description)}`,
  });
}

/** Move on only if the form is still at the step that was answered (a second tap on an old button does nothing). */
async function advance(d, set, step, from, cfg) {
  const next = await ArtDraft.findOneAndUpdate({ _id: d._id, step: d.step }, { $set: { ...set, step } }, { new: true });
  return next ? ask(next, from, cfg) : undefined;
}

// ---------- Checking the answers ----------
const oneLine = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const PHONE = /^\+?\d{9,15}$/;
const USERNAME = /^@?[A-Za-z][A-Za-z0-9_]{4,31}$/;
// Anything that looks like a way to reach the seller must not end up in the public post
const CONTACT_IN_TEXT = /(?:\+?251|\b0)[\s().-]*[79](?:[\s().-]*\d){8}|\b[79]\d{8}\b|\+\d(?:[\s().-]*\d){8,}|@[A-Za-z0-9_]{3,}|https?:\/\/|\b(?:www|t|telegram)\.[a-z]+|\b[a-z0-9-]+\.(?:com|net|org|et|me|io)\b/i;

export function parsePrice(text) {
  const s = String(text || '').replace(/ብር|birr|etb/gi, '').replace(/\s/g, '');
  if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/.test(s)) return null;
  const n = Number(s.replace(/,/g, ''));
  return n > 0 && n <= MAX_PRICE ? n : null;
}

function parseContact(text) {
  const raw = String(text || '').trim();
  const phone = raw.replace(/[\s().-]/g, '');
  if (PHONE.test(phone)) return phone;
  const name = raw.replace(/^https?:\/\/t\.me\//i, '');
  return USERNAME.test(name) ? `@${name.replace(/^@/, '')}` : null;
}

/** A message from someone who is filling in a form. Returns false when there is no form (the bot then answers as usual). */
export async function onFormMessage(m, cfg) {
  const d = await ArtDraft.findOne({ owner: ownerOf(m.chat.id, m.from) });
  if (!d) return false;
  const again = (problem) => ask(d, m.from, cfg, problem);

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

  const text = d.step === 'contact' && m.contact ? m.contact.phone_number : m.text;
  if (!text) { await again('እባክዎ በጽሑፍ ይመልሱ።\nPlease answer with text.'); return true; }

  if (d.step === 'price') {
    const price = parsePrice(text);
    if (!price) { await again('ትክክለኛ ዋጋ ይጻፉ፣ ለምሳሌ 5000።\nType a valid price, for example 5000.'); return true; }
    await advance(d, { priceEtb: price }, nextStep(d), m.from, cfg);
    return true;
  }
  if (d.step === 'contact') {
    await saveContact(d, parseContact(text), m.from, cfg);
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
    await again('እዚህ ስልክ፣ @username ወይም ሊንክ አይጻፉ፤ ይህ ለሁሉም ይታያል። አድራሻዎን በኋላ እንጠይቃለን።\nDo not write a phone number, @username or link here, because it is public. We ask for your contact later.');
    return true;
  }
  await advance(d, { [typed === 'mediumOther' ? 'medium' : typed]: value }, nextStep(d), m.from, cfg);
  return true;
}

async function saveContact(d, contact, from, cfg) {
  if (!contact) {
    return ask(d, from, cfg, 'ትክክለኛ ስልክ ቁጥር (ለምሳሌ 0911223344) ወይም @username ይጻፉ።\nType a valid phone number (e.g. 0911223344) or @username.');
  }
  const bare = contact.replace(/^@/, '').toLowerCase();
  if ([d.title, d.size, d.medium, d.description].some((v) => String(v || '').toLowerCase().includes(bare))) {
    return ask(d, from, cfg, 'አድራሻዎ በርዕሱ ወይም በመግለጫው ውስጥ ተጽፏል። "ተመለስ" ብለው ያስወግዱት።\nYour contact is written in the title or description. Tap "Back" and remove it.');
  }
  return advance(d, { sellerContact: contact }, nextStep(d), from, cfg);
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
      description: d.description, sellerContact: own ? undefined : d.sellerContact,
      finalPriceEtb: own ? d.priceEtb : withCommission(d.priceEtb),
      chatId: d.chatId, sellerTelegramId: String(from.id), sellerUsername: from.username || '',
      sellerName: oneLine([from.first_name, from.last_name].filter(Boolean).join(' ')).slice(0, 64),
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
      reply_markup: { inline_keyboard: [[buyButton(cfg, a)]] },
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
  if (action === 'k' && arg === 'contact' && d.step === 'contact') return saveContact(d, d.sellerContact, q.from, cfg);
  if (action === 'k' && arg === d.step && d[FIELD[d.step]] != null) return advance(d, {}, nextStep(d), q.from, cfg);
  if (action === 'm' && d.step === 'medium') {
    return arg === 'other' ? advance(d, {}, 'mediumOther', q.from, cfg) : MEDIUMS[arg] && advance(d, { medium: MEDIUMS[arg] }, nextStep(d), q.from, cfg);
  }
  if (action === 'u' && d.step === 'contact') return saveContact(d, parseContact(q.from.username), q.from, cfg);
  if (action === 'ok' && d.step === 'review') {
    await submit(d, q.from, cfg);
    if (!(await ArtDraft.exists({ _id: d._id }))) await hideButtons();   // sent → the preview cannot be sent again
  }
  return undefined;
}
