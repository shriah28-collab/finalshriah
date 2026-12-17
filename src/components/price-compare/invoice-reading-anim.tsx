import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

const STEPS = ["Finding the company…", "Reading lines…", "Reading prices…", "Checking totals…"];
const LINES = 9;

/** "Reading invoice" card: the scanned page (or a paper sketch) with a scan beam going line by line. */
export function InvoiceReadingAnim({ preview, pages = 1 }: { preview?: string | null; pages?: number }) {
  const [t, setT] = useState(0);
  useEffect(() => { const id = setInterval(() => setT((x) => x + 1), 450); return () => clearInterval(id); }, []);
  const line = t % (LINES + 3);            // 0..LINES-1 = reading a line, then a short pause on the total
  const lap = Math.floor(t / (LINES + 3));
  const read = Math.min(line, LINES);
  const step = Math.min(STEPS.length - 1, Math.floor(t / 6));
  const beamTop = line < LINES ? 14 + line * 9.2 : 100;   // % of paper height
  const prog = Math.min(95, 8 + t * 1.6);

  return (
    <div className="relative w-full overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-teal-500 p-4 text-primary-foreground shadow-lg shadow-primary/25">
      <div className="flex items-center justify-between">
        <div className="text-base font-bold">Reading invoice</div>
        <div className="text-[11px] font-semibold opacity-90">{pages > 1 ? `${pages} pages` : "1 page"}</div>
      </div>
      <div className="mt-3 flex gap-3" style={{ height: 176 }}>
        <div className="relative w-[118px] shrink-0">
          <div className="absolute inset-0 overflow-hidden rounded-md bg-white shadow-xl" style={{ transform: "perspective(500px) rotateY(8deg)" }}>
            {preview ? (
              <img src={preview} alt="" className="h-full w-full object-cover object-top" />
            ) : (
              <div className="p-2">
                <div className="mb-1 h-1.5 w-3/5 rounded bg-slate-300" />
                <div className="mb-2.5 h-1 w-2/5 rounded bg-slate-200" />
                {Array.from({ length: LINES }).map((_, i) => (
                  <div key={i} className="mb-[7px] flex gap-1">
                    <span className={cn("h-1 flex-1 rounded transition-colors duration-300", i < read ? "bg-teal-200" : i === line ? "bg-teal-400" : "bg-slate-200")} style={{ maxWidth: `${62 + ((i * 17) % 33)}%` }} />
                    <span className={cn("h-1 w-5 rounded transition-colors duration-300", i < read ? "bg-amber-200" : i === line ? "bg-amber-400" : "bg-slate-300")} />
                  </div>
                ))}
                <div className={cn("ml-auto mt-2 h-1.5 w-2/5 rounded transition-colors", line >= LINES ? "bg-emerald-500" : "bg-slate-300")} />
              </div>
            )}
            {preview && <div className="absolute inset-x-0 top-0 bg-teal-300/25 transition-all duration-500" style={{ height: `${Math.min(100, beamTop)}%` }} />}
            <div className="absolute inset-x-0 h-7 border-b-2 border-teal-500 transition-all duration-[420ms] ease-out"
              style={{ top: `calc(${beamTop}% - 26px)`, background: "linear-gradient(180deg,transparent,rgba(95,176,174,.35) 70%,rgba(47,156,152,.8))", boxShadow: "0 4px 12px rgba(47,156,152,.6)" }} />
          </div>
          {(["left-[-4px] top-[-4px] border-r-0 border-b-0 rounded-tl", "right-[-4px] top-[-4px] border-l-0 border-b-0 rounded-tr",
             "left-[-4px] bottom-[-4px] border-r-0 border-t-0 rounded-bl", "right-[-4px] bottom-[-4px] border-l-0 border-t-0 rounded-br"]).map((c) => (
            <i key={c} className={cn("absolute h-3.5 w-3.5 border-[3px] border-white/90", c)} />
          ))}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5 overflow-hidden">
          {Array.from({ length: Math.min(read, 5) }).map((_, k) => {
            return (
              <div key={`${lap}-${read - k}`} className="flex items-center justify-between gap-2 rounded-xl border border-white/25 bg-white/15 px-2.5 py-1.5 text-[11.5px]"
                style={k === 0 ? { animation: "pcReadPop .45s cubic-bezier(.2,1.4,.4,1) both" } : undefined}>
                <span className="truncate">Line read</span>
                <span className="font-bold text-amber-200">name ✓ price ✓</span>
              </div>
            );
          })}
        </div>
      </div>
      <div className="mt-3 flex items-center gap-2 text-[13px]">
        <span className="flex gap-1">{[0, 1, 2].map((i) => <i key={i} className="h-1.5 w-1.5 animate-pulse rounded-full bg-white" style={{ animationDelay: `${i * 200}ms` }} />)}</span>
        <span>{line >= LINES ? "Checking totals…" : STEPS[step]}</span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/25"><i className="block h-full rounded-full bg-white transition-all duration-500" style={{ width: `${prog}%` }} /></div>
      <style>{"@keyframes pcReadPop{from{opacity:0;transform:translateX(-36px) scale(.7)}to{opacity:1;transform:none}}"}</style>
    </div>
  );
}
