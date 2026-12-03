// Shared business rules: settings, course access, pricing (single course, whole groups, modular monthly plans).
import mongoose from 'mongoose';
import {
  Setting, Enrollment, GroupEnrollment, Subscription, Course, Lesson, LessonUnlock, User, CreditTransaction,
} from './models/index.js';
import { ancestorIds, descendantIds, normalizeSelection, getCategories } from './tree.js';

export async function getSetting(key, fallback = null) {
  const s = await Setting.findOne({ key }).lean();
  return s?.value ?? fallback;
}

export const setSetting = (key, value) =>
  Setting.updateOne({ key }, { $set: { value } }, { upsert: true });

export const isAdmin = (user) => String(user?.role || '').toLowerCase() === 'admin';

/** Legacy "all paid courses" monthly plan (subscription without a group list). */
export const activeSubscription = (userId) =>
  Subscription.findOne({ user: userId, endsAt: { $gt: new Date() }, $or: [{ groups: { $exists: false } }, { groups: { $size: 0 } }] })
    .sort({ endsAt: -1 }).lean();

/** Modular group-level monthly plans that are running now. */
export const activeGroupSubscriptions = (userId) =>
  Subscription.find({ user: userId, endsAt: { $gt: new Date() }, 'groups.0': { $exists: true } }).sort({ endsAt: -1 }).lean();

/** Every category id the user has unlocked as a whole (purchase, credit, or modular subscription). */
export async function unlockedGroupIds(userId) {
  const [owned, subs] = await Promise.all([
    GroupEnrollment.find({ user: userId }, 'category').lean(),
    activeGroupSubscriptions(userId),
  ]);
  return new Set([...owned.map((g) => String(g.category)), ...subs.flatMap((s) => s.groups.map(String))]);
}

// ---------- LESSON-LEVEL ACCESS ----------
// A course purchase (Enrollment) or a whole-group purchase (GroupEnrollment) owns only the lessons in its snapshot
// (`coveredLessons`: the lessons that existed when it was bought + lessons added later with "Add new lessons").
// A record without a snapshot (made before snapshots existed), or a group with "Include future lessons" ON, covers everything.
// Unchanged: free courses / free groups, free previews, admins, legacy all-access subscriptions, modular group monthly plans
// (they keep covering new lessons while active) and single lessons unlocked with tokens.

const ALL = 'all';
const idOf = (x) => String(x?._id ?? x?.id ?? x);
const coverOf = (rec, cat) => (!Array.isArray(rec.coveredLessons) || cat?.includeFutureLessons ? ALL : new Set(rec.coveredLessons.map(String)));
const covers = (cover, lessonId) => cover === ALL || (cover instanceof Set && cover.has(lessonId));

/** [self, parent, …, major group] category documents, from the cached tree (no database query). */
function chainFrom(byId, categoryId) {
  const out = [];
  const seen = new Set();
  let cur = byId.get(String(categoryId?._id ?? categoryId));
  while (cur && !seen.has(String(cur._id))) {
    seen.add(String(cur._id));
    out.push(cur);
    cur = cur.parent ? byId.get(String(cur.parent)) : null;
  }
  return out;
}

/**
 * Everything needed to decide which lessons one visitor can open, loaded once (5 small queries).
 * Pass it to hasLessonAccess / lessonOpen / courseOwned when checking many lessons in one request.
 */
export async function accessContext(user) {
  const { byId } = await getCategories();
  const ctx = {
    user: user || null, admin: isAdmin(user), byId, legacyAll: false,
    groupSubs: new Set(), courses: new Map(), groups: new Map(), unlocks: new Set(),
  };
  if (!user || ctx.admin) return ctx;
  const uid = user.id || user._id;
  const [legacy, subs, enrolled, groupsOwned, unlocks] = await Promise.all([
    activeSubscription(uid),
    activeGroupSubscriptions(uid),
    Enrollment.find({ user: uid }, 'course coveredLessons').lean(),
    GroupEnrollment.find({ user: uid }, 'category coveredLessons').lean(),
    LessonUnlock.find({ user: uid }, 'lesson').lean(),
  ]);
  ctx.legacyAll = !!legacy;
  for (const s of subs) for (const g of s.groups) ctx.groupSubs.add(String(g));
  for (const e of enrolled) ctx.courses.set(String(e.course), coverOf(e, null));
  for (const g of groupsOwned) ctx.groups.set(String(g.category), coverOf(g, byId.get(String(g.category))));
  for (const u of unlocks) ctx.unlocks.add(String(u.lesson));
  return ctx;
}

/** The course is free, or sits inside a free group (open to everyone, even without logging in). */
export const courseIsFreeIn = (ctx, course) => !!course?.isFree || chainFrom(ctx.byId, course?.category).some((c) => c?.isFree);

/** Has the student bought this course in some way (course, any group above it, a monthly plan)? Free courses count as owned. */
export function courseOwned(ctx, course) {
  if (!course) return false;
  if (courseIsFreeIn(ctx, course)) return true;
  if (!ctx.user) return false;
  if (ctx.admin || ctx.legacyAll) return true;
  if (ctx.courses.has(idOf(course))) return true;
  return chainFrom(ctx.byId, course.category).some((c) => ctx.groupSubs.has(String(c._id)) || ctx.groups.has(String(c._id)));
}

/** Can this visitor open this lesson? (synchronous once the context is loaded) */
export function lessonOpen(ctx, lesson, course) {
  if (!lesson || !course) return false;
  if (lesson.isPreview) return true;
  const chain = chainFrom(ctx.byId, course.category);
  if (course.isFree || chain.some((c) => c?.isFree)) return true;
  if (!ctx.user) return false;
  if (ctx.admin || ctx.legacyAll) return true;
  const lid = idOf(lesson);
  if (ctx.unlocks.has(lid)) return true;
  if (covers(ctx.courses.get(idOf(course)), lid)) return true;
  for (const c of chain) {
    const gid = String(c._id);
    if (ctx.groupSubs.has(gid) || covers(ctx.groups.get(gid), lid)) return true;
  }
  return false;
}

/**
 * Has this visitor bought (or been given) this course: free course, admin, buyer of the course or of a group above it,
 * monthly plan. Lessons added after the purchase may still be locked — use hasLessonAccess for a lesson.
 */
export async function hasCourseAccess(user, course, ctx = null) {
  if (!course) return false;
  return courseOwned(ctx || await accessContext(user), course);
}

/** Can this visitor open this lesson? Free preview, free course, the purchase snapshot, a monthly plan, or unlocked with tokens. */
export async function hasLessonAccess(user, lesson, course, ctx = null) {
  if (lesson?.isPreview) return true;
  return lessonOpen(ctx || await accessContext(user), lesson, course);
}

// ---------- CREDIT-HOUR PRICING ----------
// One number runs the whole price list:  Admin › Settings › "Price of one credit hour" (ETB).
//   lesson price = creditHours × rate           (e.g. 1.4 × 40 = 56 ETB, or 56 tokens — 1 token = 1 ETB)
//   course price = sum of its lesson prices     (so buying every lesson one by one costs exactly the course price)
//   group  price = sum of the prices of every paid, published course below it (sub-groups included, free sub-groups skipped)
// Each lesson is rounded on its own, so every total is a whole number and the sums always agree.
// Lessons with no content yet (an empty text lesson) are not sold and add nothing to a price — the price grows as lessons are written.
// A lesson with no creditHours uses Settings › "Default credit hours".
// While the rate is 0 the old stored prices (Course.priceEtb / Category.priceEtb) work exactly as before.
export const DEFAULT_CREDIT_HOURS = 1;
export const MIN_CREDIT_HOURS = 0.1;
export const MAX_CREDIT_HOURS = 10;

/**
 * Validate the creditHours an admin typed in a form.
 *   undefined → { skip: true }   (field not sent: leave the lesson alone)
 *   '' / null → { value: null }  (clear it: the lesson uses the default credit hours)
 *   bad       → { error: 'creditHoursInvalid' }
 */
export function creditHoursInput(v) {
  if (v === undefined) return { skip: true };
  if (v === '' || v === null) return { value: null };
  const n = Number(typeof v === 'string' ? v.replace(',', '.') : v);
  if (!Number.isFinite(n) || n < MIN_CREDIT_HOURS || n > MAX_CREDIT_HOURS) return { error: 'creditHoursInvalid' };
  return { value: Math.round(n * 100) / 100 };
}

/** Admin / AI input → a number with at most 2 decimals, between 0.01 and 10; anything else → null (= use the default). */
export function cleanCreditHours(v) {
  if (v === '' || v == null) return null;
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return null;
  return Math.min(MAX_CREDIT_HOURS, Math.round(n * 100) / 100);
}

export async function creditConfig() {
  const rate = Math.max(0, Number(await getSetting('creditHourRateEtb', 0)) || 0);
  const dh = Number(await getSetting('defaultCreditHours', DEFAULT_CREDIT_HOURS));
  return { rate, defaultHours: dh > 0 ? dh : DEFAULT_CREDIT_HOURS, active: rate > 0 };
}

export const lessonHours = (l, cfg) => (Number(l?.creditHours) > 0 ? Number(l.creditHours) : cfg.defaultHours);
export const creditPrice = (hours, cfg) => Math.round(Number((hours * cfg.rate).toFixed(6)));
const r2 = (n) => Math.round(n * 100) / 100;

/**
 * Token price of one self-evaluation document (same credit-hour system as lessons).
 *   credit system on (rate > 0) and the document has creditHours  →  creditHours × rate
 *   otherwise                                                     →  its fixed priceEtb (default 30)
 * Pass `cfg` (from creditConfig()) when you already have it.
 */
export const selfEvalPriceOf = (e, cfg) => (cfg?.active && Number(e?.creditHours) > 0
  ? creditPrice(Number(e.creditHours), cfg)
  : Math.max(0, Math.round(Number(e?.priceEtb) || 0)));

// A lesson is "sellable" once it has something to read or watch.
const SELLABLE = { $or: [{ $ne: ['$kind', 'blocks'] }, { $gt: [{ $size: { $ifNull: ['$blocks', []] } }, 0] }] };

/**
 * Every price in the app, computed together in 3 small queries.
 *   p.cfg     { rate, defaultHours, active }
 *   p.lesson  Map lessonId → { course, hours, price }     (sellable lessons only)
 *   p.course  Map courseId → { price, hours, lessons }
 *   p.group   Map groupId  → { price, hours, lessons }
 * When the rate is 0 the maps stay empty and the helpers below fall back to the old stored prices.
 */
export async function getPrices() {
  const cfg = await creditConfig();
  const p = { cfg, lesson: new Map(), course: new Map(), group: new Map() };
  if (!cfg.active) return p;

  const [{ list }, courses, rows] = await Promise.all([
    getCategories(),
    Course.find({}, 'category isFree isPublished').lean(),
    Lesson.aggregate([
      { $project: { course: 1, creditHours: 1, sellable: SELLABLE } },
      { $match: { sellable: true } },
    ]),
  ]);

  for (const r of rows) {
    const hours = lessonHours(r, cfg);
    const price = creditPrice(hours, cfg);
    const cid = String(r.course);
    p.lesson.set(String(r._id), { course: cid, hours, price });
    const m = p.course.get(cid) || { price: 0, hours: 0, lessons: 0 };
    m.price += price; m.hours += hours; m.lessons += 1;
    p.course.set(cid, m);
  }
  for (const m of p.course.values()) m.hours = r2(m.hours);

  const byId = new Map(list.map((c) => [String(c._id), c]));
  const kids = new Map();
  for (const c of list) {
    const par = c.parent && byId.has(String(c.parent)) ? String(c.parent) : null;
    if (!kids.has(par)) kids.set(par, []);
    kids.get(par).push(String(c._id));
  }
  const coursesIn = new Map();
  for (const c of courses) {
    if (!c.isPublished || c.isFree) continue;
    const k = String(c.category);
    if (!coursesIn.has(k)) coursesIn.set(k, []);
    coursesIn.get(k).push(String(c._id));
  }
  const visit = (id) => {
    if (p.group.has(id)) return p.group.get(id);
    const total = { price: 0, hours: 0, lessons: 0 };
    p.group.set(id, total);                       // set first: protects against a (broken) parent loop
    if (!byId.get(id)?.isFree) {                  // a free sub-group adds nothing to the group above it
      const parts = [
        ...(coursesIn.get(id) || []).map((cid) => p.course.get(cid)).filter(Boolean),
        ...(kids.get(id) || []).map(visit),
      ];
      for (const x of parts) { total.price += x.price; total.hours += x.hours; total.lessons += x.lessons; }
      total.hours = r2(total.hours);
    }
    return total;
  };
  for (const c of list) visit(String(c._id));
  return p;
}

const legacyCoursePrice = (c) => (c?.isFree ? 0 : Math.max(0, Math.round(Number(c?.priceEtb) || 0)));
/** Price (ETB) of one course: credit-hour price when the rate is set, otherwise the stored price. */
export const coursePriceOf = (p, c) => (p.cfg.active
  ? (c.isFree ? 0 : p.course.get(String(c._id ?? c.id))?.price || 0)
  : legacyCoursePrice(c));
/** Price (ETB) of a whole group. */
export const groupPriceOf = (p, cat) => (p.cfg.active
  ? (cat.isFree ? 0 : p.group.get(String(cat._id ?? cat.id))?.price || 0)
  : groupPrice(cat));
/** Token price of one lesson before the "never pay twice" cap. 0 = this lesson cannot be bought on its own. */
export const lessonBaseOf = (p, lessonId, coursePrice, lessonCount) => (p.cfg.active
  ? p.lesson.get(String(lessonId))?.price || 0
  : (lessonCount > 0 ? Math.ceil(coursePrice / lessonCount) : 0));

// ---------- Tokens (1 token = 1 ETB; balance = User.creditEtb) ----------
// The smallest token purchase is the Admin › Settings value "minTopupEtb" (see paymentMinimums below); only the maximum is fixed.
export const TOPUP_MAX = 200000;

// ---------- MINIMUM RECEIPT PAYMENTS (Admin › Settings) ----------
// The ONE place these numbers live. Server routes and the app (via GET /pricing → minimums) read them from here.
//   content: smallest receipt (deposit) payment for a course, a group or "Add new lessons"   (default 300 ETB)
//   topup:   smallest token purchase (1 token = 1 ETB)                                         (default 500 ETB)
// Paying with tokens the student already owns has no minimum. Sessions, assignment reviews and monthly plans are not affected.
export const PAYMENT_MIN_DEFAULTS = { contentEtb: 300, topupEtb: 500 };
export const CONTENT_PURPOSES = ['course', 'group', 'group_upgrade', 'course_upgrade'];
const wholeMin = (v, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 ? n : d; };

export async function paymentMinimums() {
  const [content, topup] = await Promise.all([
    getSetting('minReceiptContentEtb', PAYMENT_MIN_DEFAULTS.contentEtb),
    getSetting('minTopupEtb', PAYMENT_MIN_DEFAULTS.topupEtb),
  ]);
  return { contentEtb: wholeMin(content, PAYMENT_MIN_DEFAULTS.contentEtb), topupEtb: Math.max(1, wholeMin(topup, PAYMENT_MIN_DEFAULTS.topupEtb)) };
}

/** The minimum that applies to a receipt payment of this purpose (0 = no minimum). */
export const minimumFor = (mins, purpose) => (purpose === 'topup' ? mins.topupEtb : CONTENT_PURPOSES.includes(purpose) ? mins.contentEtb : 0);

/**
 * Token prices for one course for one user.
 * lesson price = creditHours × rate (see CREDIT-HOUR PRICING above; before the rate is set: ceil(course price / lessons)),
 * but never more than what is still unpaid on the course, so buying every lesson one by one costs exactly the course price.
 * Unlocking the whole course later costs the course price minus the tokens already spent on its lessons.
 * Pass `p` (from getPrices()) when you already have it, and `lessonId` to get that lesson's price.
 */
export async function courseTokenInfo(userId, course, lessonCount, p = null, lessonId = null) {
  const prices = p || await getPrices();
  const price = coursePriceOf(prices, course);
  const base = lessonId ? lessonBaseOf(prices, lessonId, price, lessonCount) : 0;
  let spent = 0;
  const unlockedIds = new Set();
  if (userId) {
    const rows = await LessonUnlock.find({ user: userId, course: course._id || course.id }, 'lesson paidEtb').lean();
    for (const r of rows) { spent += r.paidEtb || 0; unlockedIds.add(String(r.lesson)); }
  }
  const courseRemaining = Math.max(0, price - spent);
  return { price, base, spent, unlockedIds, courseRemaining, lessonPrice: Math.min(base, courseRemaining), prices };
}

/**
 * Spend tokens safely:
 *  1) deduct atomically (only if the balance is enough, so it can never go negative)
 *  2) write the ledger row  3) grant() gives the access and returns true only if it was newly granted
 * If anything fails, the tokens are given back and the ledger row is removed.
 * Returns { balance } or { error: 'notEnoughCredit' | 'alreadyUnlocked' }.
 */
export async function spendTokens(userId, price, entry, grant) {
  const amount = Math.round(price);
  if (!(amount > 0)) return { error: 'nothingToPay' };
  const u = await User.findOneAndUpdate({ _id: userId, creditEtb: { $gte: amount } }, { $inc: { creditEtb: -amount } }, { new: true });
  if (!u) return { error: 'notEnoughCredit' };
  let row;
  try {
    row = await CreditTransaction.create({ user: u._id, amountEtb: -amount, balanceAfter: u.creditEtb, ...entry });
    if (!(await grant())) {
      await CreditTransaction.deleteOne({ _id: row._id });
      await User.updateOne({ _id: u._id }, { $inc: { creditEtb: amount } });
      return { error: 'alreadyUnlocked' };
    }
  } catch (e) {
    if (row) await CreditTransaction.deleteOne({ _id: row._id }).catch(() => {});
    await User.updateOne({ _id: u._id }, { $inc: { creditEtb: amount } });
    throw e;
  }
  return { balance: u.creditEtb };
}

/**
 * Add tokens safely (gifts): the ledger row is written FIRST, so a unique index on it (e.g. user + gift) stops a second credit,
 * then the balance is raised atomically. If anything fails the balance and the ledger row are put back.
 * Returns { balance } or { error: 'nothingToPay' | 'duplicate' }.
 */
export async function creditTokens(userId, amount, entry) {
  const n = Math.round(amount);
  if (!(n > 0)) return { error: 'nothingToPay' };
  let row;
  try { row = await CreditTransaction.create({ user: userId, amountEtb: n, ...entry }); } catch (e) {
    if (e.code === 11000) return { error: 'duplicate' };
    throw e;
  }
  let credited = false;
  try {
    const u = await User.findOneAndUpdate({ _id: userId }, { $inc: { creditEtb: n } }, { new: true });
    if (!u) throw new Error('user missing');
    credited = true;
    await CreditTransaction.updateOne({ _id: row._id }, { balanceAfter: u.creditEtb });
    return { balance: u.creditEtb };
  } catch (e) {
    if (credited) await User.updateOne({ _id: userId }, { $inc: { creditEtb: -n } }).catch(() => {});
    await CreditTransaction.deleteOne({ _id: row._id }).catch(() => {});
    throw e;
  }
}

// ---------- PURCHASE SNAPSHOTS + "ADD NEW LESSONS" ----------
// What a purchase covers = the lessons the price counted at that moment: lessons WITH content, in published paid courses
// (for a group: every such course below it, skipping free sub-groups — exactly like getPrices()).

/** Paid, published course ids inside a group (sub-groups included, free sub-groups and everything under them skipped). */
async function groupCourseIds(categoryId) {
  const { byId, children } = await getCategories();
  const cats = [];
  const stack = [String(categoryId)];
  const seen = new Set();
  while (stack.length) {
    const id = stack.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    const cat = byId.get(id);
    if (!cat || cat.isFree) continue;
    cats.push(id);
    for (const ch of children.get(id) || []) stack.push(String(ch._id));
  }
  if (!cats.length) return [];
  const rows = await Course.find({ category: { $in: cats }, isPublished: true, isFree: { $ne: true } }, '_id').lean();
  return rows.map((c) => c._id);
}

/** Sellable lessons (with content) of these courses, in course order, lean and with only the fields the quotes need. */
async function sellableLessons(courseIds) {
  if (!courseIds.length) return [];
  return Lesson.aggregate([
    { $match: { course: { $in: courseIds.map((id) => (typeof id === 'string' ? new mongoose.Types.ObjectId(id) : id)) } } },
    { $project: { course: 1, title: 1, titleAm: 1, isPreview: 1, creditHours: 1, sortOrder: 1, createdAt: 1, sellable: SELLABLE } },
    { $match: { sellable: true } },
    { $sort: { sortOrder: 1, createdAt: 1 } },
  ]);
}

/** The snapshot a NEW purchase of this group / course writes: ids (as strings) of the lessons it covers right now. */
export async function scopeLessonIds(type, id) {
  const courseIds = type === 'group' ? await groupCourseIds(id) : [id];
  return (await sellableLessons(courseIds)).map((l) => String(l._id));
}

const MODEL = { group: { M: GroupEnrollment, key: 'category' }, course: { M: Enrollment, key: 'course' } };

/**
 * Give a group / course purchase WITH its snapshot. `lessons` = the ids the student paid for (from the payment),
 * or omitted → the lessons that exist now. Returns true only when the purchase is new.
 * Already owned (a second receipt for the same thing, a double tap): the lessons are merged into the existing snapshot
 * ($addToSet — nothing is ever added twice) and false is returned. A record without a snapshot (covers everything) is never narrowed.
 */
export async function grantPurchase(type, userId, id, { lessons, source, payment } = {}) {
  const { M, key } = MODEL[type];
  const ids = (lessons && lessons.length ? lessons : await scopeLessonIds(type, id)).map(String);
  const insert = { user: userId, [key]: id, coveredLessons: ids };
  if (payment) insert.payment = payment;
  if (type === 'group' && source) insert.source = source;
  const r = await M.updateOne({ user: userId, [key]: id }, { $setOnInsert: insert }, { upsert: true });
  if (r.upsertedCount === 1) return true;
  if (ids.length) await M.updateOne({ user: userId, [key]: id, coveredLessons: { $exists: true } }, { $addToSet: { coveredLessons: { $each: ids } } });
  return false;
}

/**
 * Add the lessons of an "Add new lessons" purchase to the snapshot.
 * onlyIfNew = true (token payment): succeeds only while NONE of these lessons is in the snapshot yet, so two quick taps
 * cannot both pay. Payment approval uses $addToSet (a repeated approval adds nothing). Returns true when the snapshot changed.
 */
export async function addCoveredLessons(type, userId, id, lessonIds, { onlyIfNew = false } = {}) {
  const { M, key } = MODEL[type];
  const ids = lessonIds.map((x) => new mongoose.Types.ObjectId(String(x)));
  if (!ids.length) return false;
  const filter = { user: userId, [key]: id, coveredLessons: onlyIfNew ? { $exists: true, $nin: ids } : { $exists: true } };
  const r = await M.updateOne(filter, { $addToSet: { coveredLessons: { $each: ids } } });
  return r.modifiedCount === 1;
}

/**
 * "Add new lessons" quote for a student who already owns this group / course with a snapshot.
 *   type 'group' | 'course', id    — the purchase to extend
 *   onlyCourse (optional)          — list only the new lessons of this course (a course page inside an owned group)
 * New lesson = in scope now, has content, not a free preview, not in the snapshot and not open to the student in another way
 * (unlocked with tokens, another purchase, a monthly plan). Price = Σ credit-hour price of each lesson (existing rounding).
 * Returns null when there is nothing to offer: not owned, no snapshot (covers everything), "Include future lessons" is ON,
 * credit-hour pricing is off (rate 0 — then each new lesson can still be unlocked alone with tokens), or no new lessons.
 */
export async function upgradeQuote(user, type, id, { onlyCourse = null, ctx = null, prices = null } = {}) {
  if (!user || !['group', 'course'].includes(type) || !mongoose.isValidObjectId(id)) return null;
  const p = prices || await getPrices();
  if (!p.cfg.active) return null;
  const c = ctx || await accessContext(user);
  const cover = type === 'group' ? c.groups.get(String(id)) : c.courses.get(String(id));
  if (!(cover instanceof Set)) return null;
  let title = '';
  let titleAm = '';
  let courseIds;
  if (type === 'group') {
    const cat = c.byId.get(String(id));
    if (!cat || cat.isFree || cat.includeFutureLessons) return null;
    ({ title, titleAm = '' } = cat);
    courseIds = await groupCourseIds(id);
    if (onlyCourse) courseIds = courseIds.filter((x) => String(x) === String(onlyCourse));
  } else {
    courseIds = [id];
  }
  const courses = await Course.find({ _id: { $in: courseIds } }, 'title titleAm slug category isFree isPublished').lean();
  const courseById = new Map(courses.map((x) => [String(x._id), x]));
  if (type === 'course') {
    const own = courseById.get(String(id));
    if (!own || own.isFree || !own.isPublished) return null;
    ({ title, titleAm = '' } = own);
  }
  const lessons = (await sellableLessons(courses.map((x) => x._id))).filter((l) => {
    const course = courseById.get(String(l.course));
    return course && !l.isPreview && !cover.has(String(l._id)) && !lessonOpen(c, l, course);
  }).map((l) => {
    const course = courseById.get(String(l.course));
    return {
      id: String(l._id), title: l.title, titleAm: l.titleAm || '',
      courseId: String(course._id), courseSlug: course.slug, courseTitle: course.title, courseTitleAm: course.titleAm || '',
      hours: p.lesson.get(String(l._id))?.hours ?? lessonHours(l, p.cfg), price: p.lesson.get(String(l._id))?.price ?? 0,
    };
  });
  if (!lessons.length) return null;
  return { type, id: String(id), title, titleAm, lessons, count: lessons.length, totalEtb: lessons.reduce((s, l) => s + l.price, 0) };
}

/** The lessons the student ticked, checked against a fresh quote. Returns { lessons, total } or { error }. */
export function pickUpgrade(quote, selectedIds) {
  if (!quote) return { error: 'upgradeNone' };
  const want = new Set((Array.isArray(selectedIds) ? selectedIds : []).map(String));
  const lessons = want.size ? quote.lessons.filter((l) => want.has(l.id)) : [];
  if (!lessons.length || lessons.length !== want.size) return { error: 'upgradeSelect' };
  const total = lessons.reduce((s, l) => s + l.price, 0);
  if (!(total > 0)) return { error: 'nothingToPay' };
  return { lessons, total };
}

/** Every "Add new lessons" offer for this student (dashboard / catalog): [{ type, id, title, titleAm, count, totalEtb }]. */
export async function allUpgrades(user, ctx = null, prices = null) {
  if (!user || isAdmin(user)) return [];
  const p = prices || await getPrices();
  if (!p.cfg.active) return [];
  const c = ctx || await accessContext(user);
  const targets = [
    ...[...c.groups].filter(([, v]) => v instanceof Set).map(([id]) => ['group', id]),
    ...[...c.courses].filter(([, v]) => v instanceof Set).map(([id]) => ['course', id]),
  ];
  const quotes = await Promise.all(targets.map(([type, id]) => upgradeQuote(user, type, id, { ctx: c, prices: p })));
  return quotes.filter(Boolean).map(({ lessons, ...q }) => ({ ...q, lessonIds: lessons.map((l) => l.id) }));
}

/** Does the user already own this group (or one of its ancestors)? */
export async function hasGroupAccess(user, categoryId) {
  if (!user) return false;
  if (isAdmin(user)) return true;
  const chainIds = await ancestorIds(categoryId);
  const groups = await unlockedGroupIds(user.id);
  return chainIds.some((id) => groups.has(id));
}

// ---------- Subscription discount tiers (Admin › Settings) ----------
export const DEFAULT_TIERS = [
  { minLessons: 10, maxLessons: 25, percent: 10 },
  { minLessons: 26, maxLessons: 50, percent: 25 },
  { minLessons: 51, maxLessons: 0, percent: 35 }, // maxLessons 0 = no upper limit
];

export function cleanTiers(list) {
  return (Array.isArray(list) ? list : [])
    .map((t) => ({
      minLessons: Math.max(0, Math.round(Number(t.minLessons) || 0)),
      maxLessons: Math.max(0, Math.round(Number(t.maxLessons) || 0)),
      percent: Math.min(100, Math.max(0, Number(t.percent) || 0)),
    }))
    .filter((t) => t.percent > 0)
    .sort((a, b) => a.minLessons - b.minLessons);
}

export const tierFor = (tiers, lessons) =>
  tiers.find((t) => lessons >= t.minLessons && (!t.maxLessons || lessons <= t.maxLessons)) || null;

async function lessonCountsByCourse(courseIds) {
  const rows = await Lesson.aggregate([{ $match: { course: { $in: courseIds } } }, { $group: { _id: '$course', n: { $sum: 1 } } }]);
  return Object.fromEntries(rows.map((r) => [String(r._id), r.n]));
}

/** Price of a group when bought as a whole (0 = not sold as a group). */
export const groupPrice = (cat) => (cat?.isFree ? 0 : Math.max(0, Number(cat?.priceEtb) || 0));

/**
 * Live quote for a modular monthly plan built from selected groups.
 * base = Σ monthly price of each selected group (monthlyPriceEtb, else the group price [credit-hour price when the rate is set], else Σ its paid course prices)
 * discount = admin tier matching the total number of lessons inside the selection.
 */
export async function groupSubscriptionQuote(selectedIds) {
  const ids = await normalizeSelection(selectedIds || []);
  const { byId } = await getCategories();
  const tiers = cleanTiers(await getSetting('subscriptionTiers', DEFAULT_TIERS));
  const prices = await getPrices();
  const items = [];
  const allCourseIds = new Set();
  for (const id of ids) {
    const cat = byId.get(id);
    const sub = await descendantIds(id);
    const courses = await Course.find({ category: { $in: sub }, isPublished: true, isFree: { $ne: true } }, 'priceEtb isFree').lean();
    const counts = await lessonCountsByCourse(courses.map((c) => c._id));
    const lessons = courses.reduce((s, c) => s + (counts[String(c._id)] || 0), 0);
    courses.forEach((c) => allCourseIds.add(String(c._id)));
    const coursesTotal = courses.reduce((s, c) => s + coursePriceOf(prices, c), 0);
    const monthly = Number(cat.monthlyPriceEtb) || groupPriceOf(prices, cat) || coursesTotal;
    items.push({ id, title: cat.title, titleAm: cat.titleAm, lessons, courses: courses.length, monthlyEtb: monthly });
  }
  const lessonCount = items.reduce((s, i) => s + i.lessons, 0);
  const baseEtb = items.reduce((s, i) => s + i.monthlyEtb, 0);
  const tier = tierFor(tiers, lessonCount);
  const discountPercent = tier?.percent || 0;
  const discountEtb = Math.round(baseEtb * (discountPercent / 100));
  return { groups: ids, items, lessonCount, baseEtb, discountPercent, discountEtb, totalEtb: baseEtb - discountEtb, tier, tiers };
}

// ---------- 1-on-1 tutoring: hourly rate + fixed duration discounts ----------
// Price = rate x hours x (1 - discount). Discounts are fixed here; admin only edits the per-hour rates in Settings.
export const TUTORING_OPTIONS = [
  { hours: 1, discountPercent: 0 },
  { hours: 1.5, discountPercent: 10 },
  { hours: 2, discountPercent: 15 },
  { hours: 2.5, discountPercent: 20 },
  { hours: 3, discountPercent: 25 },
];
export const TUTORING_CONTENT = ['theory', 'practical', 'both'];

/** Per-hour rate (ETB) for a mode, from Settings. */
export async function tutoringRate(mode) {
  return Math.max(0, Number(await getSetting(mode === 'online' ? 'sessionPriceOnlineEtb' : 'sessionPriceInPersonEtb', 0)) || 0);
}

/**
 * Validate the inputs and compute the full quote. Returns { error } (a message key) or { quote }.
 * `hours` may arrive as a number or a string; it must match one of the allowed options exactly.
 */
export async function tutoringQuote({ mode, hours, contentType, theoryPercent }) {
  if (!['online', 'in_person'].includes(mode)) return { error: 'bookingFields' };
  const opt = TUTORING_OPTIONS.find((o) => o.hours === Number(hours));
  if (!opt) return { error: 'bookingDuration' };
  if (!TUTORING_CONTENT.includes(contentType)) return { error: 'bookingContent' };
  let theory;
  if (contentType === 'theory') theory = 100;
  else if (contentType === 'practical') theory = 0;
  else {
    theory = Number(theoryPercent);
    if (!Number.isInteger(theory) || theory < 10 || theory > 90 || theory % 10 !== 0) return { error: 'bookingSplit' };
  }
  const rate = await tutoringRate(mode);
  const listPriceEtb = Math.round(rate * opt.hours);
  const priceEtb = Math.round(rate * opt.hours * (1 - opt.discountPercent / 100));
  return {
    quote: {
      mode, durationHours: opt.hours, contentType, theoryPercent: theory, practicalPercent: 100 - theory,
      rateUsed: rate, discountPercent: opt.discountPercent, listPriceEtb, priceEtb, savingsEtb: listPriceEtb - priceEtb,
    },
  };
}

// ---------- Assignment review fees ----------
// fee = (configured 1-on-1 hourly rate) x multiplier.  1-on-1 = 1x (fixed). Video / PDF multipliers are edited in Admin > Settings.
// Nothing is hardcoded as a price: if the 1-on-1 rate is not set in Settings, assignments cannot be submitted.
export const ASSIGNMENT_TYPES = ['one_on_one', 'video', 'pdf'];
export const ASSIGNMENT_RATIO_DEFAULTS = { video: 0.5, pdf: 0.25 };   // only the starting multipliers, shown in Settings

const ratioOf = async (key, fallback) => {
  const n = Number(await getSetting(key, fallback));
  return Number.isFinite(n) && n > 0 && n <= 1 ? n : fallback;
};

/** The three multipliers: { one_on_one: 1, video, pdf }. */
export async function assignmentRatios() {
  return {
    one_on_one: 1,
    video: await ratioOf('assignmentRatioVideo', ASSIGNMENT_RATIO_DEFAULTS.video),
    pdf: await ratioOf('assignmentRatioPdf', ASSIGNMENT_RATIO_DEFAULTS.pdf),
  };
}

/** Which configured 1-on-1 hourly rate is the base (Settings: online or in-person). */
export async function assignmentBase() {
  const mode = (await getSetting('assignmentBaseMode', 'online')) === 'in_person' ? 'in_person' : 'online';
  return { mode, rate: await tutoringRate(mode) };
}

/** All three fees for the form and Settings preview. */
export async function assignmentFees() {
  const [ratios, base] = await Promise.all([assignmentRatios(), assignmentBase()]);
  return {
    baseMode: base.mode, baseRateEtb: base.rate, ready: base.rate > 0,
    fees: ASSIGNMENT_TYPES.map((type) => ({ type, ratio: ratios[type], feeEtb: Math.round(base.rate * ratios[type]) })),
  };
}

/** Validate the review type and price it. Returns { error } (a message key) or { quote }. */
export async function assignmentQuote(reviewType) {
  if (!ASSIGNMENT_TYPES.includes(reviewType)) return { error: 'assignmentType' };
  const [ratios, base] = await Promise.all([assignmentRatios(), assignmentBase()]);
  const feeEtb = Math.round(base.rate * ratios[reviewType]);
  if (!(feeEtb > 0)) return { error: 'assignmentNoPrice' };
  return { quote: { reviewType, baseMode: base.mode, baseRateEtb: base.rate, ratio: ratios[reviewType], feeEtb } };
}

/** Legacy pricing (all paid courses monthly) + session prices + discount tiers. */
export async function pricing() {
  const prices = await getPrices();
  let total = 0;
  if (prices.cfg.active) {
    const paid = await Course.find({ isPublished: true, isFree: { $ne: true } }, 'isFree').lean();
    total = paid.reduce((sum, c) => sum + coursePriceOf(prices, c), 0);
  } else {
    const [agg] = await Course.aggregate([
      { $match: { isPublished: true, isFree: { $ne: true } } },
      { $group: { _id: null, total: { $sum: '$priceEtb' } } },
    ]);
    total = agg?.total || 0;
  }
  const mins = await paymentMinimums();
  const discount = Number(await getSetting('subscriptionDiscountPercent', 40));
  const fixed = Number(await getSetting('subscriptionFixedPriceEtb', 0));
  const monthly = fixed > 0 ? fixed : Math.round(total * (1 - discount / 100));
  return {
    allCoursesTotal: total,
    discountPercent: discount,
    monthlyPrice: monthly,
    savingsPercent: total > 0 ? Math.max(0, Math.round((1 - monthly / total) * 100)) : 0,
    usesFixedPrice: fixed > 0,
    sessionPriceOnline: Number(await getSetting('sessionPriceOnlineEtb', 0)),
    sessionPriceInPerson: Number(await getSetting('sessionPriceInPersonEtb', 0)),
    // Both session prices above are PER HOUR. Duration discounts are fixed:
    tutoringOptions: TUTORING_OPTIONS,
    topup: { min: mins.topupEtb, max: TOPUP_MAX },
    // smallest receipt payments (Admin › Settings). Paying with tokens you already own has no minimum.
    minimums: { contentEtb: mins.contentEtb, topupEtb: mins.topupEtb },
    credit: { active: prices.cfg.active, rate: prices.cfg.rate, defaultHours: prices.cfg.defaultHours },
    tiers: cleanTiers(await getSetting('subscriptionTiers', DEFAULT_TIERS)),
  };
}

/** Wrap async route handlers so errors reach the error middleware. */
export const ah = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'item';

/** Accepts youtube.com/watch?v=, youtu.be/, /shorts/, /embed/ — returns the 11-char id or ''. */
export function youtubeId(url) {
  const m = String(url || '').match(/(?:youtube(?:-nocookie)?\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : '';
}
