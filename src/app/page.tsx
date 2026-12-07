export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-20 font-sans">
      <section className="w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white p-8 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-12">
        <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
          Campus &amp; Industries | Build Smarter Ecosystems
        </div>

        <h1 className="mt-6 text-4xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-5xl">
          CAMPUSPULSE
        </h1>

        <p className="mt-3 text-base font-medium text-emerald-700 dark:text-emerald-400 sm:text-lg">
          AI-Powered Campus Intelligence &amp; Resolution Platform
        </p>

        <blockquote className="mt-6 border-l-2 border-emerald-500 pl-4 text-lg italic text-zinc-700 dark:text-zinc-300">
          &ldquo;Every campus problem deserves an intelligent solution.&rdquo;
        </blockquote>

        <p className="mt-6 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400 sm:text-base">
          Connecting students and campus management through intelligent issue reporting,
          AI-assisted categorization and recommendations, and transparent resolution tracking.
        </p>
      </section>
    </main>
  );
}
