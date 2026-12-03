// Student learning progress: which lessons were started / finished, the daily streak, and the one payload the dashboard needs.
// The client (client/src/lib/progressStore.js) keeps a copy of this payload on the device and works out percentages itself,
// so the dashboard opens instantly and keeps working offline.
import mongoose from 'mongoose';
import {
  Course, Lesson, Enrollment, LessonProgress, ActivityDay, User,
} from './models/index.js';
import { activeSubscription, unlockedGroupIds, hasLessonAccess, accessContext, lessonOpen } from './lib.js';
import { descendantIds } from './tree.js';
import { evaluateRewards, recordStudy } from './rewards.js';

const MAX_COURSES = 40;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86400000;

/** Courses the student can study with a paid unlock (same rules as GET /me/summary). */
async function enrolledCourses(userId) {
  const populate = { path: 'category', select: 'title titleAm' };
  if (await activeSubscription(userId)) {
    return Course.find({ isPublished: true, isFree: { $ne: true } }).populate(populate).sort({ sortOrder: 1 });
  }
  const rows = await Enrollment.find({ user: userId }).sort({ createdAt: -1 })
    .populate({ path: 'course', populate });
  let list = rows.map((r) => r.course).filter(Boolean);
  const groups = [...(await unlockedGroupIds(userId))];
  if (groups.length) {
    const cats = new Set();
    for (const g of groups) (await descendantIds(g)).forEach((id) => cats.add(id));
    const seen = new Set(list.map((c) => String(c._id)));
    const more = await Course.find({ category: { $in: [...cats] }, isPublished: true }).populate(populate).sort({ sortOrder: 1 });
    list = [...list, ...more.filter((c) => !seen.has(String(c._id)))];
  }
  return list.filter((c) => c.isPublished !== false);
}

/** Longest run of consecutive days in a sorted list of "YYYY-MM-DD" strings. */
function bestRun(days) {
  let best = 0; let run = 0; let prev = null;
  for (const d of days) {
    const t = Date.parse(`${d}T00:00:00Z`);
    run = prev !== null && Math.round((t - prev) / DAY_MS) === 1 ? run + 1 : 1;
    if (run > best) best = run;
    prev = t;
  }
  return best;
}

/** Everything the student dashboard shows, in one answer. */
export async function buildDashboard(user) {
  const userId = user.id;
  // Rewards first: this gives any welcome gift / study tokens that are due, so the balance read below is already up to date
  const rewards = await evaluateRewards(user);
  const [enrolled, rows, dayRows, me] = await Promise.all([
    enrolledCourses(userId),
    LessonProgress.find({ user: userId }).lean(),
    ActivityDay.find({ user: userId }, 'day').sort({ day: 1 }).lean(),
    User.findById(userId, 'creditEtb').lean(),
  ]);

  // progress per course
  const progress = {};
  for (const r of rows) {
    const cid = String(r.course);
    const p = progress[cid] || (progress[cid] = { started: [], completed: [], lastLessonId: '', lastAt: 0 });
    (r.status === 'completed' ? p.completed : p.started).push(String(r.lesson));
    const at = new Date(r.lastOpenedAt || r.completedAt || r.startedAt || r.updatedAt || 0).getTime();
    if (at >= p.lastAt) { p.lastAt = at; p.lastLessonId = String(r.lesson); }
  }

  // which courses go on the dashboard: everything with progress (most recent first), then the other unlocked courses
  const byId = new Map(enrolled.map((c) => [String(c._id), c]));
  const missing = Object.keys(progress).filter((id) => !byId.has(id) && mongoose.isValidObjectId(id));
  if (missing.length) {
    const extra = await Course.find({ _id: { $in: missing }, isPublished: true }).populate('category', 'title titleAm');
    extra.forEach((c) => byId.set(String(c._id), c));
  }
  const ordered = [...byId.values()].sort((a, b) => {
    const pa = progress[String(a._id)]?.lastAt || 0; const pb = progress[String(b._id)]?.lastAt || 0;
    if (pa || pb) return pb - pa;
    return 0;
  }).slice(0, MAX_COURSES);
  const ids = ordered.map((c) => c._id);

  // One aggregation for every lesson of these courses: only the fields the cards need + the FIRST picture of each lesson
  // (an image block, or a step block that has an image) — never the lesson text or the other blocks.
  const [lessons, ctx] = await Promise.all([
    Lesson.aggregate([
      { $match: { course: { $in: ids } } },
      { $sort: { sortOrder: 1, createdAt: 1 } },
      {
        $project: {
          course: 1, title: 1, titleAm: 1, isPreview: 1,
          pic: {
            $arrayElemAt: [{
              $filter: {
                input: { $ifNull: ['$blocks', []] },
                as: 'b',
                cond: { $and: [{ $in: ['$$b.type', ['image', 'step']] }, { $ne: [{ $ifNull: ['$$b.image.url', ''] }, ''] }] },
              },
            }, 0],
          },
        },
      },
      { $project: { course: 1, title: 1, titleAm: 1, isPreview: 1, picUrl: '$pic.image.url', picId: '$pic.image.publicId' } },
    ]),
    accessContext(user),
  ]);
  const courseOf = new Map(ordered.map((c) => [String(c._id), c]));
  const lessonsOf = new Map();
  const coverOf = new Map();
  for (const l of lessons) {
    const k = String(l.course);
    if (!lessonsOf.has(k)) lessonsOf.set(k, []);
    // pictures only from lessons this student can open — a locked lesson never shows its picture
    const open = !!l.picUrl && lessonOpen(ctx, l, courseOf.get(k));
    const row = { id: String(l._id), title: l.title, titleAm: l.titleAm || '' };
    if (open) row.image = l.picUrl;
    lessonsOf.get(k).push(row);
    if (open && !coverOf.has(k)) coverOf.set(k, { url: l.picUrl, publicId: l.picId || '' });
  }

  const days = dayRows.map((d) => d.day);
  const keep = {};
  for (const c of ordered) if (progress[String(c._id)]) keep[String(c._id)] = progress[String(c._id)];

  return {
    generatedAt: new Date().toISOString(),
    name: user.name || '',
    tokens: me?.creditEtb || 0,
    // Highest badge reached (0 = only the beginner badge). The full badge list, study hours, sharing level and unseen
    // "Congratulations" messages are in `rewards` (see rewards.js).
    level: Math.max(0, rewards.unlockedCount - 1),
    rewards,
    activeDays: days.slice(-120),
    bestStreak: bestRun(days),
    courses: ordered.map((c) => ({
      id: String(c._id), slug: c.slug, title: c.title, titleAm: c.titleAm || '',
      isFree: !!c.isFree,
      category: c.category ? { title: c.category.title, titleAm: c.category.titleAm || '' } : null,
      coverImage: coverOf.get(String(c._id)) || null,      // first picture of the course content (lesson order), or null → decorative wave
      lessons: lessonsOf.get(String(c._id)) || [],
    })),
    progress: keep,
  };
}

const validDay = (d, now) => {
  if (typeof d !== 'string' || !DAY_RE.test(d)) return false;
  const t = Date.parse(`${d}T00:00:00Z`);
  return Number.isFinite(t) && t <= now + 2 * DAY_MS && t >= now - 60 * DAY_MS;
};

/**
 * Apply progress events sent by the app (they may have been collected offline).
 * Safe to repeat: starting twice or completing twice changes nothing. Events for lessons the student cannot open are ignored.
 * @returns {Promise<number>} how many events were applied
 */
export async function applyProgressEvents(user, events) {
  // study-time reports ({ type: 'study', seconds }) are handled by rewards.js; start / complete events continue below
  const studyEvents = (Array.isArray(events) ? events : []).filter((e) => e && e.type === 'study');
  if (studyEvents.length) await recordStudy(user, studyEvents);
  const now = Date.now();
  const list = (Array.isArray(events) ? events : []).slice(0, 200).filter((e) => e
    && ['start', 'complete'].includes(e.type) && mongoose.isValidObjectId(e.lessonId) && mongoose.isValidObjectId(e.courseId));
  if (!list.length) return 0;

  const lessonDocs = await Lesson.find({ _id: { $in: [...new Set(list.map((e) => e.lessonId))] } }, 'course isPreview').lean();
  const lessonById = new Map(lessonDocs.map((l) => [String(l._id), l]));
  const courseDocs = await Course.find({ _id: { $in: [...new Set(lessonDocs.map((l) => l.course))] } }).lean();
  const courseById = new Map(courseDocs.map((c) => [String(c._id), c]));
  const access = new Map(); // lesson id → can this student open it?
  const ctx = await accessContext(user);   // loaded once for every event below (lesson-level purchase rules)

  let applied = 0;
  for (const e of list) {
    const lesson = lessonById.get(String(e.lessonId));
    if (!lesson || String(lesson.course) !== String(e.courseId)) continue;
    if (!access.has(String(lesson._id))) {
      access.set(String(lesson._id), await hasLessonAccess(user, lesson, courseById.get(String(lesson.course)), ctx));
    }
    if (!access.get(String(lesson._id))) continue;

    let at = new Date(e.at);
    if (Number.isNaN(at.getTime()) || at.getTime() > now + 5 * 60000 || at.getTime() < now - 60 * DAY_MS) at = new Date(now);
    const day = validDay(e.day, now) ? e.day : at.toISOString().slice(0, 10);

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        let row = await LessonProgress.findOne({ user: user.id, lesson: lesson._id });
        if (!row) row = new LessonProgress({ user: user.id, course: lesson.course, lesson: lesson._id, status: 'started', startedAt: at });
        if (!row.lastOpenedAt || at > row.lastOpenedAt) row.lastOpenedAt = at;
        if (e.type === 'complete' && row.status !== 'completed') { row.status = 'completed'; row.completedAt = at; }
        await row.save();
        break;
      } catch (err) { if (err.code !== 11000) throw err; } // two requests created the same row → try again, it exists now
    }
    await ActivityDay.updateOne({ user: user.id, day }, { $setOnInsert: { user: user.id, day } }, { upsert: true }).catch((err) => { if (err.code !== 11000) throw err; });
    applied += 1;
  }
  return applied;
}
