// Learning progress on the device.
//
//  • The last dashboard answer from the server is saved in localStorage after every successful sync, so the dashboard opens at once
//    with real data (progress, streak, courses, badges, tokens) — even offline, even on a slow connection.
//  • Lessons the student opens or marks complete are saved in a small queue FIRST (so nothing is lost offline), shown on screen
//    immediately, and sent to the server in the background. When the connection returns the queue is sent automatically.
//  • Percentages, "next lesson" and the streak are worked out here from the raw answer, so they update instantly and look the same
//    online and offline.
//  • Everything is private to the signed-in user and removed on sign-out (keys start with SYNC_PREFIX, see api.js › forgetPrivate).
import { useEffect, useSyncExternalStore } from 'react';
import { api, cacheScope, getToken, SYNC_PREFIX } from '../api.js';

const DAY_MS = 86400000;
const TIMEOUT = 15000;
const RETRY = [4000, 10000, 25000, 60000, 120000];   // wait before each automatic retry, then every 2 minutes
const MIN_GAP = 20000;                                // app re-opened / came to the front: skip if we synced less than this ago (unless there is something to send)

const dashKey = (scope) => `${SYNC_PREFIX}dash:${scope}`;
const queueKey = (scope) => `${SYNC_PREFIX}queue:${scope}`;
const seenKey = (scope) => `${SYNC_PREFIX}seen:${scope}`;   // "Congratulations" messages already read but not yet reported to the server

// ---------- Dates (always the student's own calendar day) ----------
const pad = (n) => String(n).padStart(2, '0');
export const localDay = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dayToTime = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };
const shiftDay = (day, n) => { const d = new Date(dayToTime(day)); d.setDate(d.getDate() + n); return localDay(d); };

/** Consecutive days of study ending today (or yesterday: the streak is still alive until today ends). */
export function computeStreak(days, today = localDay()) {
  const set = new Set(days);
  let cursor = set.has(today) ? today : shiftDay(today, -1);
  let n = 0;
  while (set.has(cursor)) { n += 1; cursor = shiftDay(cursor, -1); }
  return n;
}

/** The 7 days of this week, Monday first. */
export function weekDays(days, today = localDay()) {
  const set = new Set(days);
  const dow = (new Date(dayToTime(today)).getDay() + 6) % 7; // Monday = 0
  const monday = shiftDay(today, -dow);
  return Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(monday, i);
    return { day, active: set.has(day), isToday: day === today, isFuture: day > today };
  });
}

// ---------- Saved copies ----------
const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key) || 'null'); return v ?? fallback; } catch { return fallback; } };
const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage full: the screen still works, only the offline copy is lost */ } };

// ---------- The view the screens use ----------
const uniq = (a) => [...new Set(a)];

/** Raw server answer + not-yet-sent events → everything the dashboard and course pages display. */
function buildView(server, queue, seen = []) {
  if (!server) return null;
  const progress = {};
  for (const [cid, p] of Object.entries(server.progress || {})) {
    progress[cid] = { started: [...p.started], completed: [...p.completed], lastLessonId: p.lastLessonId || '', lastAt: p.lastAt || 0 };
  }
  const days = [...(server.activeDays || [])];
  const lessonCourse = new Map();
  for (const c of server.courses || []) for (const l of c.lessons) lessonCourse.set(l.id, c.id);

  for (const e of queue) {
    if (e.type === 'study') continue;            // study-time reports only feed the rewards; they do not change lesson progress
    const cid = e.courseId;
    const p = progress[cid] || (progress[cid] = { started: [], completed: [], lastLessonId: '', lastAt: 0 });
    if (e.type === 'complete') {
      p.started = p.started.filter((id) => id !== e.lessonId);
      if (!p.completed.includes(e.lessonId)) p.completed.push(e.lessonId);
    } else if (!p.completed.includes(e.lessonId) && !p.started.includes(e.lessonId)) p.started.push(e.lessonId);
    if (e.at >= p.lastAt) { p.lastAt = e.at; p.lastLessonId = e.lessonId; }
    if (e.day && !days.includes(e.day)) days.push(e.day);
  }

  const today = localDay();
  const courses = (server.courses || []).map((c) => {
    const p = progress[c.id] || { started: [], completed: [], lastLessonId: '', lastAt: 0 };
    const done = new Set(p.completed);
    const total = c.lessons.length;
    const completed = c.lessons.filter((l) => done.has(l.id)).length;
    const touched = new Set([...p.started, ...p.completed]);
    // where to continue: the lesson that was opened last if it is not finished, else the first unfinished one
    const open = c.lessons.filter((l) => !done.has(l.id));
    const resume = (p.lastLessonId && open.find((l) => l.id === p.lastLessonId)) || open[0] || null;
    return {
      ...c,
      totalLessons: total,
      completedLessons: completed,
      percent: total ? Math.round((completed / total) * 100) : 0,
      began: touched.size > 0,
      finished: total > 0 && completed === total,
      lastAt: p.lastAt,
      doneIds: p.completed,
      startedIds: p.started,
      next: resume,
    };
  });
  // started courses first (most recent activity on top), then the rest in the server's order
  const order = [...courses].sort((a, b) => (b.began - a.began) || (b.began ? b.lastAt - a.lastAt : 0));
  const courseMap = Object.fromEntries(courses.map((c) => [c.id, c]));
  const current = computeStreak(days, today);
  return {
    name: server.name || '',
    tokens: server.tokens || 0,
    level: server.level || 0,
    // badges, study hours, sharing level + the "Congratulations" messages not read yet (messages already read on this device are hidden at once)
    rewards: server.rewards ? { ...server.rewards, pending: (server.rewards.pending || []).filter((p) => !seen.includes(p.key)) } : null,
    courses: order,
    courseMap,
    hero: order.find((c) => c.began && !c.finished) || order.find((c) => !c.began && c.totalLessons > 0) || null,
    streak: { current, best: Math.max(server.bestStreak || 0, current), week: weekDays(days, today) },
    generatedAt: server.generatedAt,
  };
}

// ---------- The store ----------
let st = null;                      // { scope, server, queue, status, lastSyncAt, view, pending }
const listeners = new Set();
let running = false;
let again = false;
let retryTimer = null;
let retryStep = 0;
let pushTimer = null;
let inflight = 0;                   // how many queued events are on their way to the server right now (they must not be changed)

function load(scope) {
  const saved = read(dashKey(scope), null);
  const queue = read(queueKey(scope), []);
  const seen = read(seenKey(scope), []);
  const server = saved?.data || null;
  return { scope, server, queue: Array.isArray(queue) ? queue : [], seen: Array.isArray(seen) ? seen : [], status: 'idle', lastSyncAt: saved?.savedAt || 0, view: null, snap: null };
}
function refreshSnap(s) {
  s.view = buildView(s.server, s.queue, s.seen);
  s.snap = { view: s.view, status: s.status, hasSaved: !!s.server, pending: s.queue.length, lastSyncAt: s.lastSyncAt };
}
function current() {
  const scope = getToken() ? cacheScope() : 'guest';
  if (!st || st.scope !== scope) {
    clearTimeout(retryTimer); clearTimeout(pushTimer); retryStep = 0;
    st = load(scope); refreshSnap(st);
  }
  return st;
}
function commit(patch) {
  const s = current();
  Object.assign(s, patch);
  refreshSnap(s);
  listeners.forEach((fn) => fn());
}
const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const getSnapshot = () => current().snap;
const EMPTY = { view: null, status: 'idle', hasSaved: false, pending: 0, lastSyncAt: 0 };

/** { view, status: 'idle'|'syncing'|'offline'|'error', hasSaved, pending } — re-renders when anything changes. */
export function useProgress() {
  return useSyncExternalStore(subscribe, getSnapshot, () => EMPTY);
}
export const useCourseProgress = (courseId) => useProgress().view?.courseMap?.[courseId] || null;

// ---------- Recording what the student does ----------
/**
 * Remember that the student opened ('start') or finished ('complete') a lesson.
 * Saved on the device at once, shown on screen at once, sent to the server when possible.
 */
export function recordLesson(courseId, lessonId, type) {
  if (!getToken() || !courseId || !lessonId) return;
  const s = current();
  const c = s.view?.courseMap?.[courseId];
  const wasDone = !!c?.doneIds.includes(lessonId);
  const wasStarted = wasDone || !!c?.startedIds.includes(lessonId);
  const studiedToday = !!s.view?.streak.week.some((d) => d.isToday && d.active);
  if (type === 'complete' && wasDone) return;                          // already finished
  if (type === 'start' && wasStarted && studiedToday) return;          // nothing new (re-opening a lesson on a day that already counts)
  if (s.queue.some((e) => e.type === type && e.lessonId === lessonId && e.day === localDay())) return; // already waiting to be sent
  const event = { type, courseId, lessonId, at: Date.now(), day: localDay() };
  const queue = [...s.queue, event].slice(-300);
  write(queueKey(s.scope), queue);
  commit({ queue });
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => sync(), type === 'complete' ? 150 : 1500);
}

/**
 * Add active study seconds for a lesson. Saved on the device at once (so nothing is lost offline) and sent with the next sync.
 * Reports of the same lesson on the same day that are still waiting are merged into one, so the queue stays small.
 */
export function recordStudySeconds(courseId, lessonId, seconds) {
  const sec = Math.round(seconds);
  if (!getToken() || !courseId || !lessonId || !(sec >= 1)) return;
  const s = current();
  const day = localDay();
  const q = [...s.queue];
  const i = q.length - 1;
  const last = q[i];
  if (last && i >= inflight && last.type === 'study' && last.lessonId === lessonId && last.day === day && last.seconds + sec <= 900) {
    q[i] = { ...last, seconds: last.seconds + sec, at: Date.now() };
  } else q.push({ type: 'study', courseId, lessonId, seconds: sec, at: Date.now(), day });
  const queue = q.slice(-300);
  write(queueKey(s.scope), queue);
  commit({ queue });
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => sync(), 20000);
}

/**
 * Study timer for the lesson page. Time counts ONLY while the student is really active: the lesson is on screen (tab / app visible)
 * and there was a tap, scroll, key press or mouse move in the last 45 seconds.
 */
export function useStudyTimer(courseId, lessonId, enabled) {
  useEffect(() => {
    if (!enabled || !courseId || !lessonId) return undefined;
    const IDLE_MS = 45000;
    let ms = 0;
    let last = Date.now();
    let lastTouch = Date.now();
    const touch = () => { lastTouch = Date.now(); };
    const flush = () => {
      const sec = Math.floor(ms / 1000);
      if (sec >= 1) { ms -= sec * 1000; recordStudySeconds(courseId, lessonId, sec); }
    };
    const tick = () => {
      const now = Date.now();
      const dt = Math.min(now - last, 2000);          // a sleeping phone must not add the time it slept
      last = now;
      if (document.visibilityState === 'visible' && now - lastTouch < IDLE_MS) ms += dt;
      if (ms >= 30000) flush();
    };
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); else { last = Date.now(); } };
    const events = ['pointerdown', 'touchstart', 'touchmove', 'wheel', 'scroll', 'keydown', 'mousemove'];
    events.forEach((ev) => window.addEventListener(ev, touch, { passive: true, capture: true }));
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    const timer = setInterval(tick, 1000);
    return () => {
      clearInterval(timer);
      flush();
      events.forEach((ev) => window.removeEventListener(ev, touch, { capture: true }));
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, [enabled, courseId, lessonId]);
}

/** The student read these "Congratulations" messages: hide them now, tell the server with the next sync. */
export function markSeen(keys) {
  if (!getToken() || !keys?.length) return;
  const s = current();
  const seen = [...new Set([...s.seen, ...keys])].slice(-50);
  write(seenKey(s.scope), seen);
  commit({ seen });
  clearTimeout(pushTimer);
  pushTimer = setTimeout(() => sync(), 1500);
}

// ---------- Syncing ----------
const withTimeout = (p) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), TIMEOUT))]);
const isOffline = () => typeof navigator !== 'undefined' && navigator.onLine === false;

function scheduleRetry() {
  clearTimeout(retryTimer);
  const wait = RETRY[Math.min(retryStep, RETRY.length - 1)];
  retryStep += 1;
  retryTimer = setTimeout(() => sync(), wait);
}

/** Ask the server (and send anything waiting). Never throws, never blocks the screen. */
export async function sync() {
  if (!getToken()) return;
  const s = current();
  if (running) { again = true; return; }
  if (isOffline()) { commit({ status: 'offline' }); return; }
  running = true;
  clearTimeout(retryTimer);
  commit({ status: 'syncing' });
  const sent = s.queue.length;
  const seenSent = [...s.seen];
  inflight = sent;
  try {
    const data = await withTimeout(sent || seenSent.length
      ? api('/me/progress/sync', { method: 'POST', body: { events: s.queue.slice(0, sent), seen: seenSent } })
      : api('/me/dashboard', { cache: 'no-cache' }));
    if (current() !== s) return;                       // another account signed in meanwhile → throw this answer away
    inflight = 0;
    const queue = s.queue.slice(sent);                 // anything recorded while the request was on its way stays queued
    const seen = s.seen.filter((k) => !seenSent.includes(k));
    const savedAt = Date.now();
    write(dashKey(s.scope), { v: 1, savedAt, data });
    write(queueKey(s.scope), queue);
    write(seenKey(s.scope), seen);
    retryStep = 0;
    commit({ server: data, queue, seen, status: 'idle', lastSyncAt: savedAt });
  } catch (err) {
    if (current() !== s) return;
    if (err.status === 401) { commit({ status: 'idle' }); return; }          // signed out: the login screen takes over
    inflight = 0;
    if (sent && err.status >= 400 && err.status < 500 && ![408, 429].includes(err.status)) {
      // the server refused these events for good (not allowed / not valid) → drop them, otherwise they would be retried forever
      const queue = s.queue.slice(sent);
      write(queueKey(s.scope), queue);
      commit({ queue, status: 'error' });
    } else {
      commit({ status: isOffline() ? 'offline' : 'error' });
    }
    scheduleRetry();
  } finally {
    inflight = 0;
    running = false;
    if (again) { again = false; setTimeout(() => sync(), 50); }
  }
}

/** Called once for a signed-in student: sync now, again when the app comes back to the front, and when the connection returns. */
export function startProgressSync() {
  const run = (force) => {
    const s = current();
    if (!force && !s.queue.length && Date.now() - s.lastSyncAt < MIN_GAP) return;
    sync();
  };
  const onOnline = () => { retryStep = 0; run(true); };
  const onOffline = () => commit({ status: 'offline' });
  const onVisible = () => { if (document.visibilityState === 'visible') run(false); };
  window.addEventListener('online', onOnline);
  window.addEventListener('offline', onOffline);
  document.addEventListener('visibilitychange', onVisible);
  run(true);
  return () => {
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    document.removeEventListener('visibilitychange', onVisible);
  };
}
