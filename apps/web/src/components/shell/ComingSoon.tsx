/** Stands in for a page that is built in a later step. */
export function ComingSoon({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <section className="glass max-w-2xl rounded-card p-6 md:p-8">
      <h2 className="text-[22px] leading-7 font-bold text-purple-800">{title}</h2>
      <p className="mt-3 text-base leading-6 text-ink">
        {children ?? 'Nothing here yet. This page arrives in a later step.'}
      </p>
    </section>
  );
}
