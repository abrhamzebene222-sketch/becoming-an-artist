// Student progress.
//   GET  /api/me/dashboard      → everything the dashboard needs (courses, progress, streak, tokens, level)
//   POST /api/me/progress/sync  → { events: [{ type: 'start'|'complete'|'study', lessonId, courseId, at, day, seconds? }], seen: ['welcome', …] }
//                                 (events may have been collected offline; seen = "Congratulations" messages the student has read)
//                                 and answers with the same payload as the dashboard, so one request does both.
import { Router } from 'express';
import { requireAuth } from '../auth.js';
import { fail } from '../i18n.js';
import { ah } from '../lib.js';
import { buildDashboard, applyProgressEvents } from '../progress.js';
import { markCelebrated } from '../rewards.js';

const router = Router();

router.get('/me/dashboard', requireAuth, ah(async (req, res) => {
  res.set('Cache-Control', 'no-store');   // the app keeps its own saved copy (client/src/lib/progressStore.js)
  res.json(await buildDashboard(req.user));
}));

router.post('/me/progress/sync', requireAuth, ah(async (req, res) => {
  const events = req.body?.events;
  if (events !== undefined && !Array.isArray(events)) return fail(req, res, 400, 'progressInvalid');
  const seen = req.body?.seen;
  if (seen !== undefined && !Array.isArray(seen)) return fail(req, res, 400, 'progressInvalid');
  await applyProgressEvents(req.user, events);
  if (seen?.length) await markCelebrated(req.user.id, seen);
  res.set('Cache-Control', 'no-store');
  res.json(await buildDashboard(req.user));
}));

export default router;
