import Link from "next/link";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-12 font-sans sm:px-6 sm:py-20">
      <section className="w-full max-w-2xl rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-12">
        <div className="inline-flex items-center gap-2 rounded-full border border-zinc-200 bg-zinc-50 px-3 py-1 text-xs font-medium text-zinc-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
          <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden="true" />
          Campus &amp; Industries | Build Smarter Ecosystems
        </div>

        <h1 className="mt-6 text-3xl font-bold tracking-tight text-zinc-950 dark:text-zinc-50 sm:text-5xl">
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

        {/* Primary Campus Portals (Direct Access Without Login Barrier) */}
        <nav
          aria-label="Campus portal navigation"
          className="mt-8 flex flex-col gap-3 sm:flex-row"
        >
          <Link
            href="/student/dashboard"
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
          >
            Open Student Portal
          </Link>
          <Link
            href="/management/dashboard"
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-zinc-300 bg-zinc-50 px-5 py-2.5 text-sm font-semibold text-zinc-900 transition-colors hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            Open Management Portal
          </Link>
        </nav>
      </section>
    </main>
  );
}
