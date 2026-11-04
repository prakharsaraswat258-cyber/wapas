// Shared layout for short static pages (How it works, About, Safety).
export function TextPage({ title, intro, children }: { title: string; intro?: string; children: React.ReactNode }) {
  return (
    <article className="px-side pt-6 pb-10">
      <h1 className="font-display text-h1 font-bold text-ink">{title}</h1>
      {intro && <p className="mt-2 text-stone">{intro}</p>}
      <div className="mt-6 flex flex-col gap-8">{children}</div>
    </article>
  );
}

export function TextSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="font-display text-h2 font-bold text-ink">{title}</h2>
      <div className="mt-3 flex flex-col gap-3 text-ink">{children}</div>
    </section>
  );
}

// For content that really is a sequence of steps.
export function Steps({ steps }: { steps: { title: string; body: string }[] }) {
  return (
    <ol className="flex flex-col gap-4">
      {steps.map((step, i) => (
        <li key={step.title} className="flex gap-3">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-pill bg-teal font-display font-bold text-white">
            {i + 1}
          </span>
          <div>
            <p className="font-bold text-ink">{step.title}</p>
            <p className="text-stone">{step.body}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
