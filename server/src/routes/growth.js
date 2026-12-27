// Student side of: Telegram linking (username guard), referral progress, reward credits (unlock courses/groups),
// plus the Telegram webhook endpoint.
import { Router } from 'express';
import mongoose from 'mongoose';
import {
  User, Course, Category, Lesson, LessonUnlock, ReferralCampaign, ReferralShare, RewardTicket, CreditTransaction,
} from '../models/index.js';
import { requireAuth } from '../auth.js';
import { fail } from '../i18n.js';
import {
  ah, hasCourseAccess, hasLessonAccess, hasGroupAccess, getPrices, groupPriceOf, courseTokenInfo, spendTokens,
  scopeLessonIds, grantPurchase, upgradeQuote, pickUpgrade, addCoveredLessons,
} from '../lib.js';
import {
  botConfig, handleUpdate, createLinkUrl, ensureReferralCode, referralBotLink, referralChannelLink, isBotReady,
} from '../telegram.js';

const router = Router();
const USERNAME = /^@?[A-Za-z][A-Za-z0-9_]{4,31}$/;

// ---------- Telegram webhook (Telegram → our server) ----------
// Updates are answered at once (Telegram retries slow webhooks) and then processed one at a time, in order.
let queue = Promise.resolve();
router.post('/telegram/webhook', async (req, res) => {
  const cfg = await botConfig();
  if (!cfg.webhookSecret || req.get('x-telegram-bot-api-secret-token') !== cfg.webhookSecret) return res.sendStatus(401);
  res.sendStatus(200);
  const update = req.body || {};
  queue = queue.then(() => handleUpdate(update)).catch((e) => console.error('Telegram update failed:', e.message));
});

// ---------- Profile: Telegram username (mandatory before sharing from Board 3) ----------
router.get('/me/profile', requireAuth, ah(async (req, res) => {
  const u = await User.findById(req.user.id).lean();
  res.json({
    telegramUsername: u.telegramUsername || '',
    telegramLinked: !!u.telegramId,
    referralCode: u.referralCode || '',
    creditEtb: u.creditEtb || 0,
    botReady: await isBotReady(),
  });
}));

router.put('/me/telegram', requireAuth, ah(async (req, res) => {
  const raw = String(req.body?.telegramUsername || '').trim();
  if (!USERNAME.test(raw)) return fail(req, res, 400, 'telegramUsername');
  const username = `@${raw.replace(/^@/, '')}`;
  await User.updateOne({ _id: req.user.id }, { telegramUsername: username });
  res.json({ ok: true, telegramUsername: username });
}));

/** Returns the bot deep link that links this account, then the bot shows the share menu. */
router.post('/telegram/link', requireAuth, ah(async (req, res) => {
  if (!(await isBotReady())) return fail(req, res, 503, 'telegramNotConfigured');
  const u = await User.findById(req.user.id);
  if (!u.telegramUsername) return fail(req, res, 400, 'telegramUsername');
  await ensureReferralCode(u);
  res.json({ url: await createLinkUrl(u._id), linked: !!u.telegramId });
}));

// ---------- Referral progress ----------
router.get('/me/referrals', requireAuth, ah(async (req, res) => {
  const cfg = await botConfig();
  const u = await User.findById(req.user.id);
  if (cfg.username) await ensureReferralCode(u);
  const [campaigns, tickets] = await Promise.all([
    ReferralCampaign.find({ isActive: true }).sort({ createdAt: 1 }),
    RewardTicket.find({ user: u._id }).sort({ createdAt: -1 }).populate('campaign', 'title titleAm'),
  ]);
  const list = await Promise.all(campaigns.map(async (c) => ({
    id: c.id, code: c.code, kind: c.kind, title: c.title, titleAm: c.titleAm, description: c.description,
    sponsorName: c.sponsorName, milestones: c.milestones,
    shares: await ReferralShare.countDocuments({ referrer: u._id, campaign: c._id }),
    // Links appear once Telegram is linked: without it the bot cannot tell a friend from the sharer's own account
    botLink: cfg.username && u.referralCode && u.telegramId ? referralBotLink(cfg, u, c) : '',
    channelLink: cfg.username && u.referralCode && u.telegramId ? referralChannelLink(cfg, u, c) : '',
  })));
  res.json({
    telegramUsername: u.telegramUsername || '', telegramLinked: !!u.telegramId, creditEtb: u.creditEtb || 0,
    botUsername: cfg.username || '', campaigns: list, tickets,
  });
}));

router.get('/me/credits', requireAuth, ah(async (req, res) => {
  const u = await User.findById(req.user.id, 'creditEtb').lean();
  res.json({
    creditEtb: u?.creditEtb || 0,
    transactions: await CreditTransaction.find({ user: req.user.id }).sort({ createdAt: -1 }).limit(50)
      .populate('course', 'title titleAm slug').populate('category', 'title titleAm').populate('lesson', 'title titleAm')
      .populate('gift', 'title titleAm'),
  });
}));

/**
 * Spend tokens (1 token = 1 ETB) to unlock a lesson, a course or a whole group: body { type: 'lesson'|'course'|'group', id }.
 * "Add new lessons" with tokens: body { type: 'group_upgrade'|'course_upgrade', id, lessons: [lessonId, …] }.
 * The server decides the price; the browser never sends one. See spendTokens() in lib.js for the safety rules.
 * Paying with tokens has no minimum amount. Group / course unlocks store the purchase snapshot (the lessons covered now).
 */
router.post('/credits/redeem', requireAuth, ah(async (req, res) => {
  const { type, id } = req.body || {};
  if (!['lesson', 'course', 'group', 'group_upgrade', 'course_upgrade'].includes(type) || !mongoose.isValidObjectId(id)) return fail(req, res, 400, 'notFound');
  let price = 0;
  let entry;
  let grant;
  const uid = req.user.id;

  if (type === 'group_upgrade' || type === 'course_upgrade') {
    const scope = type === 'group_upgrade' ? 'group' : 'course';
    const pick = pickUpgrade(await upgradeQuote(req.user, scope, id), req.body?.lessons);
    if (pick.error) return fail(req, res, 400, pick.error);
    const ids = pick.lessons.map((l) => l.id);
    price = pick.total;
    entry = { reason: 'upgrade_lessons', ...(scope === 'group' ? { category: id } : { course: id }) };
    // only while none of these lessons is owned yet → a double tap pays once, the second gets its tokens back
    grant = () => addCoveredLessons(scope, uid, id, ids, { onlyIfNew: true });
  } else if (type === 'group') {
    const cat = await Category.findById(id).lean();
    if (!cat) return fail(req, res, 404, 'groupNotFound');
    if (await hasGroupAccess(req.user, id)) return fail(req, res, 400, 'alreadyUnlocked');
    const lessons = await scopeLessonIds('group', id);      // the snapshot: the lessons this price covers
    price = groupPriceOf(await getPrices(), cat);
    if (!price) return fail(req, res, 400, 'noGroupPrice');
    entry = { reason: 'unlock_group', category: id };
    grant = () => grantPurchase('group', uid, id, { lessons, source: 'credit' });
  } else {
    let course; let lesson = null;
    if (type === 'lesson') {
      lesson = await Lesson.findById(id).lean();
      if (!lesson) return fail(req, res, 404, 'lessonNotFound');
      course = await Course.findOne({ _id: lesson.course, isPublished: true }).lean();
    } else {
      course = await Course.findOne({ _id: id, isPublished: true }).lean();
    }
    if (!course) return fail(req, res, 404, 'courseNotFound');
    if (course.isFree) return fail(req, res, 400, 'freeCourse');
    if (type === 'lesson') {
      // A lesson added after the student bought the course / group is locked for them and can be unlocked alone, like any other
      if (await hasLessonAccess(req.user, lesson, course)) return fail(req, res, 400, 'alreadyUnlocked');
      const info = await courseTokenInfo(uid, course, await Lesson.countDocuments({ course: course._id }), null, id);
      price = info.lessonPrice;               // creditHours × credit-hour rate (never more than what is still unpaid on the course)
      entry = { reason: 'unlock_lesson', lesson: id, course: course._id };
      grant = async () => (await LessonUnlock.updateOne({ user: uid, lesson: id },
        { $setOnInsert: { user: uid, lesson: id, course: course._id, paidEtb: price } }, { upsert: true })).upsertedCount === 1;
    } else {
      if (await hasCourseAccess(req.user, course)) return fail(req, res, 400, 'alreadyUnlocked');
      // Whole course: price minus the tokens already spent on its single lessons (never pay twice)
      const lessons = await scopeLessonIds('course', id);
      const info = await courseTokenInfo(uid, course, await Lesson.countDocuments({ course: course._id }));
      price = info.courseRemaining;
      entry = { reason: 'unlock_course', course: id };
      grant = () => grantPurchase('course', uid, id, { lessons });
    }
  }
  if (!(price > 0)) return fail(req, res, 400, 'nothingToPay');
  const r = await spendTokens(uid, price, entry, grant);
  if (r.error) return fail(req, res, 400, r.error);
  res.json({ ok: true, creditEtb: r.balance, spent: price });
}));

export default router;
