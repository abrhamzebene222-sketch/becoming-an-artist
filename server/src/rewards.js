// Levels, badges and token rewards (number 2).
//
//   • Welcome gift: one free gift (default 100 tokens) when a student creates an account. Given once per account, ever.
//   • Study-time tiers: active study time is added up per day. When the total reaches a tier the student gets tokens and the tier's badge, once.
//       small tier (default 20 h): free + paid courses count      big tiers (default 50 h, 100 h): only courses the student paid for or unlocked
//   • Sharing levels: tokens earned from referrals (Telegram / app sharing) as a share of the target (default 30,000 tokens = 100%).
//   • Badges: the first one (beginner) is open from the start, the others are locked until their tier or level is reached.
//
// The admin edits the numbers in Admin › Settings › "Levels, badges & rewards". Badge artwork is fixed (6 designs, see client/src/lib/badges.js),
// so there are always 3 study tiers and 2 sharing levels — the admin changes their hours, tokens and percentages.
import mongoose from 'mongoose';
import {
  User, Course, Lesson, LessonUnlock, StudyDay, RewardGrant, CreditTransaction,
} from './models/index.js';
import {
  getSetting, setSetting, hasLessonAccess, hasCourseAccess, isAdmin, accessContext,
} from './lib.js';
import { ancestorChain } from './tree.js';

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;
const MAX_EVENT_SECONDS = 900;        // one report from the app can carry at most 15 minutes
const MAX_DAY_SECONDS = 12 * 3600;    // no more than 12 hours of study counted per day

export const REWARD_DEFAULTS = {
  welcomeGiftEtb: 100,
  shareTargetEtb: 30000,
  studyTiers: [
    { key: 'study20', hours: 20, tokens: 10, paidOnly: false },
    { key: 'study50', hours: 50, tokens: 150, paidOnly: true },
    { key: 'study100', hours: 100, tokens: 3500, paidOnly: true },
  ],
  shareLevels: [
    { key: 'share25', percent: 25 },
    { key: 'share100', percent: 100 },
  ],
};
// Badge design (a key of LEVELS in client/src/lib/badges.js) for each reward
const STUDY_BADGES = ['line', 'shade', 'colour'];
const SHARE_BADGES = ['composer', 'master'];
const START_BADGE = 'sketcher';

const num = (v, d, min, max) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d; };
const one = (n) => Math.round(n * 10) / 10;

/** Settings as the admin saved them, always complete and in range. */
function cleanConfig(raw) {
  const find = (arr, key) => (Array.isArray(arr) ? arr : []).find((x) => x?.key === key) || {};
  const D = REWARD_DEFAULTS;
  return {
    welcomeGiftEtb: Math.round(num(raw?.welcomeGiftEtb, D.welcomeGiftEtb, 0, 1000000)),
    shareTargetEtb: Math.round(num(raw?.shareTargetEtb, D.shareTargetEtb, 1, 100000000)),
    studyTiers: D.studyTiers.map((d) => {
      const r = find(raw?.studyTiers, d.key);
      return { key: d.key, hours: num(r.hours, d.hours, 0.1, 100000), tokens: Math.round(num(r.tokens, d.tokens, 0, 10000000)), paidOnly: d.paidOnly };
    }),
    shareLevels: D.shareLevels.map((d) => {
      const r = find(raw?.shareLevels, d.key);
      return { key: d.key, percent: num(r.percent, d.percent, 0.1, 100) };
    }),
  };
}

export async function getRewardConfig() {
  return cleanConfig(await getSetting('rewardConfig', null));
}

export async function saveRewardConfig(raw) {
  const cfg = cleanConfig(raw);
  await setSetting('rewardConfig', cfg);
  return cfg;
}

const isStudent = (user) => String(user?.role || 'student').toLowerCase() === 'student';
const uidOf = (user) => String(user._id || user.id);

/**
 * Give one reward exactly once. The unique index on (user, key) decides: the second try finds the row and does nothing.
 * Tokens are added to the balance and written to the ledger; if that fails the grant row is removed again so it can be retried.
 * @returns {Promise<boolean>} true only when it was newly given now
 */
async function grant(userId, { key, kind, amountEtb = 0, reason }) {
  const amount = Math.max(0, Math.round(amountEtb));
  let row;
  try { row = await RewardGrant.create({ user: userId, key, kind, amountEtb: amount }); } catch (e) {
    if (e.code === 11000) return false;
    throw e;
  }
  if (amount > 0) {
    let credited = false;
    try {
      const u = await User.findOneAndUpdate({ _id: userId }, { $inc: { creditEtb: amount } }, { new: true });
      if (!u) throw new Error('user missing');
      credited = true;
      await CreditTransaction.create({ user: userId, amountEtb: amount, balanceAfter: u.creditEtb, reason });
    } catch (e) {
      if (credited) await User.updateOne({ _id: userId }, { $inc: { creditEtb: -amount } }).catch(() => {});
      await RewardGrant.deleteOne({ _id: row._id }).catch(() => {});
      throw e;
    }
  }
  return true;
}

/** The one-time welcome gift (also opens the beginner badge). Safe to call again and again. */
export async function ensureWelcome(user) {
  if (!user || !isStudent(user)) return false;
  const cfg = await getRewardConfig();
  return grant(uidOf(user), { key: 'welcome', kind: 'welcome', amountEtb: cfg.welcomeGiftEtb, reason: 'welcome_gift' });
}

const validDay = (d, now) => {
  if (typeof d !== 'string' || !DAY_RE.test(d)) return false;
  const t = Date.parse(`${d}T00:00:00Z`);
  return Number.isFinite(t) && t <= now + 2 * DAY_MS && t >= now - 60 * DAY_MS;
};

/**
 * Add the study time reported by the app (it may have been collected offline).
 * Event: { type: 'study', courseId, lessonId, seconds, day }. Only lessons the student can open count; free and paid time are kept apart.
 * @returns {Promise<number>} how many reports were applied
 */
export async function recordStudy(user, events) {
  if (!user || !isStudent(user) || isAdmin(user)) return 0;
  const list = (Array.isArray(events) ? events : []).slice(0, 200).filter((e) => e && e.type === 'study'
    && mongoose.isValidObjectId(e.lessonId) && mongoose.isValidObjectId(e.courseId) && Number(e.seconds) > 0);
  if (!list.length) return 0;

  const lessonDocs = await Lesson.find({ _id: { $in: [...new Set(list.map((e) => e.lessonId))] } }, 'course isPreview').lean();
  const lessonById = new Map(lessonDocs.map((l) => [String(l._id), l]));
  const courseDocs = await Course.find({ _id: { $in: [...new Set(lessonDocs.map((l) => l.course))] } }).lean();
  const courseById = new Map(courseDocs.map((c) => [String(c._id), c]));
  const kind = new Map();   // lesson id → 'free' | 'paid' | null (cannot open)
  const ctx = await accessContext(user);   // loaded once (lesson-level purchase rules)

  const kindOf = async (lesson) => {
    const id = String(lesson._id);
    if (kind.has(id)) return kind.get(id);
    const course = courseById.get(String(lesson.course));
    let k = null;
    if (course && (await hasLessonAccess(user, lesson, course, ctx))) {
      // "paid" = a paid course (not in a free group) that the student bought, unlocked with tokens, or has through a plan
      const chain = await ancestorChain(course.category);
      const freeCourse = !!course.isFree || chain.some((c) => c?.isFree);
      const owned = !freeCourse && ((await hasCourseAccess(user, course, ctx)) || !!(await LessonUnlock.exists({ user: user.id, lesson: lesson._id })));
      k = owned ? 'paid' : 'free';
    }
    kind.set(id, k);
    return k;
  };

  const now = Date.now();
  let applied = 0;
  for (const e of list) {
    const lesson = lessonById.get(String(e.lessonId));
    if (!lesson || String(lesson.course) !== String(e.courseId)) continue;
    const k = await kindOf(lesson);
    if (!k) continue;
    const day = validDay(e.day, now) ? e.day : new Date(now).toISOString().slice(0, 10);
    const row = await StudyDay.findOne({ user: user.id, day }, 'freeSeconds paidSeconds').lean();
    const room = MAX_DAY_SECONDS - ((row?.freeSeconds || 0) + (row?.paidSeconds || 0));
    const seconds = Math.min(MAX_EVENT_SECONDS, Math.floor(Number(e.seconds)), room);
    if (!(seconds > 0)) continue;
    await StudyDay.updateOne({ user: user.id, day }, { $inc: { [k === 'paid' ? 'paidSeconds' : 'freeSeconds']: seconds } }, { upsert: true })
      .catch((err) => { if (err.code !== 11000) throw err; });
    applied += 1;
  }
  return applied;
}

/** The student has seen these "Congratulations" messages. */
export async function markCelebrated(userId, keys) {
  const list = (Array.isArray(keys) ? keys : []).filter((k) => typeof k === 'string' && k.length <= 40).slice(0, 20);
  if (!list.length) return;
  await RewardGrant.updateMany({ user: userId, key: { $in: list } }, { $set: { celebrated: true } });
}

/**
 * Give everything the student has earned so far (welcome gift, study tiers, sharing levels) and describe it for the dashboard.
 * Called on every dashboard / sync answer, so rewards appear the moment they are reached.
 */
export async function evaluateRewards(user) {
  const uid = uidOf(user);
  const oid = new mongoose.Types.ObjectId(uid);
  const cfg = await getRewardConfig();
  const student = isStudent(user) && !isAdmin(user);
  if (student) await ensureWelcome(user);

  const [study, shared] = await Promise.all([
    StudyDay.aggregate([{ $match: { user: oid } }, { $group: { _id: null, free: { $sum: '$freeSeconds' }, paid: { $sum: '$paidSeconds' } } }]),
    CreditTransaction.aggregate([{ $match: { user: oid, reason: 'referral_reward', amountEtb: { $gt: 0 } } }, { $group: { _id: null, sum: { $sum: '$amountEtb' } } }]),
  ]);
  const paidS = study[0]?.paid || 0;
  const totalS = (study[0]?.free || 0) + paidS;
  const earned = shared[0]?.sum || 0;
  const sharePercent = Math.min(100, one((earned / cfg.shareTargetEtb) * 100));
  const hoursFor = (tier) => (tier.paidOnly ? paidS : totalS) / 3600;

  if (student) {
    for (const tier of cfg.studyTiers) {
      if (hoursFor(tier) >= tier.hours) await grant(uid, { key: tier.key, kind: 'study', amountEtb: tier.tokens, reason: 'study_reward' });
    }
    for (const lv of cfg.shareLevels) {
      if (sharePercent >= lv.percent) await grant(uid, { key: lv.key, kind: 'share', amountEtb: 0, reason: 'study_reward' });
    }
  }

  const grants = await RewardGrant.find({ user: uid }).sort({ createdAt: 1 }).lean();
  const got = new Set(grants.map((g) => g.key));
  const badgeOf = { welcome: START_BADGE };
  cfg.studyTiers.forEach((t, i) => { badgeOf[t.key] = STUDY_BADGES[i]; });
  cfg.shareLevels.forEach((l, i) => { badgeOf[l.key] = SHARE_BADGES[i]; });

  const badges = [
    { key: 'start', kind: 'start', badge: START_BADGE, unlocked: true, progress: 100 },
    ...cfg.studyTiers.map((t, i) => ({
      key: t.key, kind: 'study', badge: STUDY_BADGES[i], unlocked: got.has(t.key),
      hours: t.hours, tokens: t.tokens, paidOnly: t.paidOnly,
      haveHours: one(hoursFor(t)), progress: Math.min(100, Math.floor((hoursFor(t) / t.hours) * 100)),
    })),
    ...cfg.shareLevels.map((l, i) => ({
      key: l.key, kind: 'share', badge: SHARE_BADGES[i], unlocked: got.has(l.key),
      percent: l.percent, progress: Math.min(100, Math.floor((sharePercent / l.percent) * 100)),
    })),
  ];

  return {
    welcomeGiftEtb: cfg.welcomeGiftEtb,
    shareTargetEtb: cfg.shareTargetEtb,
    shareEarnedEtb: earned,
    sharePercent,
    studyHours: { total: one(totalS / 3600), paid: one(paidS / 3600) },
    unlockedCount: badges.filter((b) => b.unlocked).length,
    badges,
    // "Congratulations" messages the student has not seen yet (oldest first)
    pending: grants.filter((g) => !g.celebrated && badgeOf[g.key]).map((g) => ({
      key: g.key, kind: g.kind, badge: badgeOf[g.key], amountEtb: g.amountEtb || 0,
    })),
  };
}
