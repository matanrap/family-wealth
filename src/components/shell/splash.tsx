"use client";
import { Logo } from "./logo";

/** Elegant initial loading screen. */
export function Splash({ error, onRetry, leaving }: { error?: string; onRetry?: () => void; leaving?: boolean }) {
  return (
    <div aria-hidden={leaving || undefined} className={`fixed inset-0 z-[60] flex flex-col items-center justify-center gap-6 bg-bg ${leaving ? "pointer-events-none animate-[splash-out_.5s_cubic-bezier(.4,0,.2,1)_forwards]" : ""}`}>
      <div className="relative">
        <div className="absolute inset-0 -m-14 rounded-full bg-[radial-gradient(closest-side,rgba(212,175,95,0.28),transparent)] animate-[glow_2.4s_ease-in-out_infinite]" />
        <div className="relative animate-[pop_.7s_cubic-bezier(.2,.8,.2,1)_both]"><Logo size={64} /></div>
      </div>
      <div className="text-center animate-[rise_.6s_.2s_both]">
        <div className="text-xl font-bold tracking-[0.25em] text-fg">FAMILY WEALTH</div>
        <div className="mt-1 text-sm text-fg-3">{error ? "לא ניתן היה לטעון את הנתונים" : "טוען את התמונה הפיננסית שלכם…"}</div>
      </div>
      {!error ? (
        <div className="h-1 w-48 overflow-hidden rounded-full bg-surface-2">
          <div className="h-full w-1/3 rounded-full bg-gradient-to-l from-primary via-indigo-400 to-emerald-400 animate-[ticker_1.2s_ease-in-out_infinite]" style={{ animationDirection: "alternate" }} />
        </div>
      ) : (
        <div className="flex flex-col items-center gap-3">
          <p className="max-w-md text-center text-xs text-loss">{error}</p>
          <button onClick={onRetry} className="rounded-xl bg-primary px-4 py-2 text-sm text-white">נסו שוב</button>
        </div>
      )}
    </div>
  );
}
