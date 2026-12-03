// Lesson content.
// Free courses and admin-marked FREE PREVIEW lessons: anyone (no login). Paid courses: logged-in students with access.
// • /media/token/:id  — signed Cloudinary URL for video/PDF lessons (unchanged contract)
// • /media/lesson/:id — full lesson: modular blocks (text / image / YouTube) + signed file URL when there is one.
//   The service worker caches this response and the images, so unlocked lessons open offline.
import { Router } from 'express';
import mongoose from 'mongoose';
import { Lesson, Course } from '../models/index.js';
import { optionalAuth } from '../auth.js';
import { fail } from '../i18n.js';
import { ah, accessContext, lessonOpen, courseOwned, youtubeId } from '../lib.js';
import { lessonUrl, posterUrl, accountFor } from '../cloudinary.js';

const router = Router();

async function openLesson(req, res) {
  if (!mongoose.isValidObjectId(req.params.lessonId)) { fail(req, res, 404, 'lessonNotFound'); return null; }
  const lesson = await Lesson.findById(req.params.lessonId).lean();
  if (!lesson) { fail(req, res, 404, 'lessonNotFound'); return null; }
  const course = await Course.findById(lesson.course).lean();
  // Lesson-level rule (same as the course page): free / preview, the purchase snapshot of the course or a group above it,
  // a monthly plan, or this lesson unlocked with tokens. A lesson added after the purchase stays locked until it is added.
  const ctx = await accessContext(req.user);
  if (!lessonOpen(ctx, lesson, course)) {
    if (!req.user) fail(req, res, 401, 'loginToWatch');
    else fail(req, res, 403, course && courseOwned(ctx, course) ? 'newLessonLocked' : 'unlockToWatch');
    return null;
  }
  return lesson;
}

async function fileUrls(lesson) {
  if (lesson.kind === 'blocks' || !lesson.cloudPublicId) return {};
  const acc = await accountFor(lesson.cloudAccount);
  if (!acc) return { error: 'videoNotConfigured' };
  return { url: lessonUrl(lesson, acc), poster: posterUrl(lesson, acc) };
}

router.get('/token/:lessonId', optionalAuth, ah(async (req, res) => {
  const lesson = await openLesson(req, res);
  if (!lesson) return;
  if (lesson.kind === 'blocks') return res.json({ kind: 'blocks', url: null, poster: null });
  const f = await fileUrls(lesson);
  if (f.error) return fail(req, res, 503, f.error);
  res.json({ url: f.url, poster: f.poster, kind: lesson.kind });
}));

router.get('/lesson/:lessonId', optionalAuth, ah(async (req, res) => {
  const lesson = await openLesson(req, res);
  if (!lesson) return;
  const f = await fileUrls(lesson);
  res.set('Cache-Control', 'private, no-cache'); // the service worker keeps its own offline copy
  res.json({
    id: String(lesson._id),
    title: lesson.title,
    subtitle: lesson.subtitle || '',
    subtitleAm: lesson.subtitleAm || '',
    kind: lesson.kind,
    isPreview: !!lesson.isPreview,
    url: f.url || null,
    poster: f.poster || null,
    blocks: (lesson.blocks || []).filter((b) => b.type !== 'imageHint').map((b) => ({
      id: String(b._id),
      type: b.type,
      text: b.text || '',
      textAm: b.textAm || '',
      caption: b.caption || '',
      imageTitle: b.imageTitle || '',
      imageUrl: b.image?.url || '',
      variant: b.variant || '',
      youtubeId: b.type === 'youtube' ? youtubeId(b.youtubeUrl) : '',
    })),
  });
}));

export default router;
