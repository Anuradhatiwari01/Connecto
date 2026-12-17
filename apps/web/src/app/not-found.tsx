import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <section className="glass max-w-md rounded-card p-8 text-center">
        <h1 className="text-[22px] leading-7 font-bold text-purple-800">Page not found</h1>
        <p className="mt-3 text-base leading-6 text-ink">
          That page does not exist, or it has moved. Go back to the start and try again.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex min-h-11 items-center rounded-pill bg-[image:var(--grad-primary)] px-6 font-semibold text-white shadow-btn"
        >
          Go to Home
        </Link>
      </section>
    </main>
  );
}
