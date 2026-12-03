// Placeholder screens shown instantly while saved or fresh data is on its way. They have the same shape as the real content,
// so when the data arrives the page fills in without jumping. (Styles: .skeleton in index.css)
export const Sk = ({ className = '' }) => <div aria-hidden="true" className={`skeleton ${className}`} />;

/** A course card of the dashboard row, empty. */
export function CourseTileSkeleton() {
  return (
    <div className="card w-[236px] sm:w-[252px] overflow-hidden flex flex-col" aria-hidden="true">
      <Sk className="aspect-[16/11] w-full !rounded-none" />
      <div className="px-3 pt-2.5 pb-3 flex flex-col gap-2">
        <Sk className="h-2.5 w-1/3" />
        <Sk className="h-4 w-4/5" />
        <Sk className="h-1 w-full mt-1" />
        <Sk className="h-2.5 w-1/2" />
      </div>
    </div>
  );
}

/** Generic page: title + a few cards. Used while the app is still reading the saved login. */
export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-busy="true">
      <div className="flex flex-col gap-2"><Sk className="h-3 w-32" /><Sk className="h-8 w-2/3 max-w-md" /></div>
      <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => <div key={i} className="card p-5 flex flex-col gap-3"><Sk className="h-3 w-1/3" /><Sk className="h-5 w-4/5" /><Sk className="h-3 w-full" /><Sk className="h-3 w-2/3" /></div>)}
      </div>
    </div>
  );
}

/** Catalog: a few group banners. */
export function CatalogSkeleton() {
  return (
    <div className="flex flex-col gap-5" role="status" aria-busy="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="card p-6 flex flex-col gap-3 h-36 justify-end"><Sk className="h-3 w-24" /><Sk className="h-6 w-1/2" /><Sk className="h-3 w-2/3" /></div>
      ))}
    </div>
  );
}

/** Course cards in a grid (My courses). */
export function CourseGridSkeleton({ n = 3 }) {
  return (
    <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4" role="status" aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="card p-5 flex flex-col gap-3"><Sk className="h-3 w-1/3" /><Sk className="h-5 w-4/5" /><Sk className="h-3 w-full" /><Sk className="h-2 w-full mt-2" /></div>
      ))}
    </div>
  );
}

/** Course page: title, summary and the lesson list. */
export function CourseSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-busy="true">
      <Sk className="h-3 w-56" />
      <div className="flex flex-col gap-3"><Sk className="h-3 w-24" /><Sk className="h-9 w-3/4 max-w-xl" /><Sk className="h-3 w-full max-w-2xl" /><Sk className="h-3 w-2/3 max-w-xl" /></div>
      <div className="card overflow-hidden">
        <div className="p-5"><Sk className="h-5 w-32" /></div>
        {[0, 1, 2, 3, 4].map((i) => <div key={i} className="border-t border-line px-5 py-4 flex items-center gap-3"><Sk className="h-4 w-4 rounded-full" /><Sk className="h-4 w-3/5" /></div>)}
      </div>
    </div>
  );
}

/** Lesson text/images. */
export function LessonSkeleton() {
  return (
    <div className="flex flex-col gap-3 p-4" role="status" aria-busy="true">
      <Sk className="h-48 w-full" />
      <Sk className="h-3 w-full" /><Sk className="h-3 w-11/12" /><Sk className="h-3 w-4/5" />
    </div>
  );
}

/** Lesson page: header + content. */
export function LessonPageSkeleton() {
  return (
    <div className="flex flex-col gap-5 max-w-3xl w-full mx-auto" role="status" aria-busy="true">
      <div className="flex justify-between"><Sk className="h-11 w-40" /><Sk className="h-4 w-16 self-center" /></div>
      <div className="flex flex-col gap-2"><Sk className="h-3 w-28" /><Sk className="h-8 w-3/4" /></div>
      <div className="card overflow-hidden"><LessonSkeleton /></div>
    </div>
  );
}
