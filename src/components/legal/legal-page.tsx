import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

export type LegalSection = { title: string; body: ReactNode };

export function LegalPage({ title, updated, intro, sections }: { title: string; updated: string; intro: ReactNode; sections: LegalSection[] }) {
  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="border-b border-border bg-card/60 backdrop-blur">
        <div className="mx-auto flex max-w-4xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <Link to="/" className="text-base font-bold tracking-tight sm:text-lg">ShRiAh Group <span className="text-primary">ERP</span></Link>
          <nav className="flex gap-4 text-sm text-muted-foreground">
            <Link to="/privacy" className="hover:text-foreground" activeProps={{ className: "text-foreground font-medium" }}>Privacy</Link>
            <Link to="/terms" className="hover:text-foreground" activeProps={{ className: "text-foreground font-medium" }}>Terms</Link>
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6 sm:py-12">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm text-muted-foreground">Last updated: {updated}</p>
        <div className="mt-6 text-base leading-relaxed text-muted-foreground">{intro}</div>
        <ol className="mt-8 space-y-6">
          {sections.map((s, i) => (
            <li key={s.title} className="rounded-xl border border-border bg-card p-5 sm:p-6">
              <h2 className="text-lg font-semibold text-foreground sm:text-xl">{i + 1}. {s.title}</h2>
              <div className="mt-3 space-y-3 text-sm leading-relaxed text-muted-foreground sm:text-base [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_strong]:text-foreground [&_a]:text-primary [&_a]:underline">{s.body}</div>
            </li>
          ))}
        </ol>
      </main>
      <footer className="border-t border-border">
        <div className="mx-auto flex max-w-4xl flex-col gap-2 px-4 py-6 text-sm text-muted-foreground sm:flex-row sm:justify-between sm:px-6">
          <span>© {new Date().getFullYear()} ShRiAh Group. All rights reserved.</span>
          <span className="flex gap-4"><Link to="/privacy">Privacy Policy</Link><Link to="/terms">Terms of Service</Link></span>
        </div>
      </footer>
    </div>
  );
}

export function legalHead(path: string, title: string, description: string) {
  const url = `https://shriah-erp.sh-ri-ah28.workers.dev${path}`;
  return {
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { property: "og:type", content: "article" },
      { name: "twitter:card", content: "summary" },
      { property: "og:url", content: url },
    ],
    links: [{ rel: "canonical", href: url }],
  };
}
