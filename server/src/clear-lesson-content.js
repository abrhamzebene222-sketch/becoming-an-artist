// Empties the CONTENT of every lesson and self-evaluation document, but keeps the documents themselves
// (courses, lessons, ids, titles, prices, students' enrollments, unlocks and self-evaluation purchases stay valid).
// After this the lesson files can be imported again from scratch — no --force needed.
//
//   Dry run (shows what would be cleared):  node src/clear-lesson-content.js
//   Actually clear:                         node src/clear-lesson-content.js --apply
//
// Then:  node src/import-lessons.js --apply   and   node src/import-selfevals.js --apply
import { pathToFileURL } from 'node:url';
import { Lesson, SelfEval } from './models/index.js';

const APPLY = process.argv.includes('--apply');

async function clear() {
  const [lessons, withBlocks, evals, evalsWithBlocks] = await Promise.all([
    Lesson.countDocuments({}),
    Lesson.countDocuments({ 'blocks.0': { $exists: true } }),
    SelfEval.countDocuments({}),
    SelfEval.countDocuments({ 'blocks.0': { $exists: true } }),
  ]);
  console.log(`Found ${lessons} lessons (${withBlocks} with written content) and ${evals} self-evaluation documents (${evalsWithBlocks} with content).`);
  if (!APPLY) {
    console.log('Dry run — nothing changed. Add --apply to empty the content.');
    return;
  }
  await Lesson.updateMany({}, { $set: { blocks: [] } });
  await SelfEval.updateMany({}, { $set: { blocks: [] } });
  console.log('✔ Lesson and self-evaluation content cleared (the lessons themselves are kept). Now run the two import scripts with --apply.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { connectDB } = await import('./db.js');
  const mongoose = (await import('mongoose')).default;
  await connectDB();
  await clear();
  await mongoose.disconnect();
}
