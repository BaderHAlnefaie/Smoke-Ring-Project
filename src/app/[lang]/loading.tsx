export default function Loading() {
  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-5 py-8" aria-busy="true">
      <div className="animate-pulse space-y-6">
        <div className="h-8 w-2/5 rounded-lg bg-cream-deep" />
        <div className="h-4 w-3/5 rounded bg-cream-deep" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-40 rounded-2xl border border-line-soft bg-panel-soft"
            />
          ))}
        </div>
      </div>
    </main>
  );
}
