import type { ReactNode } from "react";

interface LegalPageProps {
  title: string;
  updated: string;
  children: ReactNode;
}

export function LegalPage({ title, updated, children }: LegalPageProps) {
  return (
    <main className="min-h-screen bg-canvas px-6 py-12 text-ink">
      <article className="mx-auto flex max-w-3xl flex-col gap-4 text-15">
        <h1 className="font-condensed text-17 font-semibold uppercase tracking-wide">{title}</h1>
        <p className="text-13 text-ink/60">Last updated: {updated}</p>
        {children}
      </article>
    </main>
  );
}

export function LegalHeading({ children }: { children: ReactNode }) {
  return <h2 className="mt-4 font-condensed text-17 font-semibold">{children}</h2>;
}
