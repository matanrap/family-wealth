"use client";
import * as React from "react";
import { useMotion } from "@/components/providers/motion";

const COLORS = ["#3B82F6", "#10B981", "#F59E0B", "#A78BFA", "#06B6D4", "#F472B6"];

/** Celebration effect for goals and milestones (skipped under reduced motion). */
export function Confetti({ trigger }: { trigger: number }) {
  const { reduced } = useMotion();
  const [pieces, setPieces] = React.useState<{ id: number; left: number; delay: number; color: string; size: number; dur: number }[]>([]);
  React.useEffect(() => {
    if (!trigger || reduced) return;
    const p = Array.from({ length: 90 }, (_, i) => ({ id: trigger * 1000 + i, left: Math.random() * 100, delay: Math.random() * 0.35, color: COLORS[i % COLORS.length], size: 6 + Math.random() * 7, dur: 2.0 + Math.random() * 1.4 }));
    setPieces(p);
    const t = setTimeout(() => setPieces([]), 4200);
    return () => clearTimeout(t);
  }, [trigger, reduced]);
  if (!pieces.length) return null;
  return (
    <div className="pointer-events-none fixed inset-0 z-[90] overflow-hidden" aria-hidden>
      {pieces.map((p) => (
        <span key={p.id} className="absolute top-0 block rounded-[2px] will-change-transform" style={{ left: `${p.left}%`, width: p.size, height: p.size * 0.45, background: p.color, animation: `confetti-fall ${p.dur}s ${p.delay}s cubic-bezier(.2,.6,.4,1) both` }} />
      ))}
    </div>
  );
}

/** Animated success check used after saves. */
export function SuccessCheck({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-6">
      <div className="flex h-20 w-20 items-center justify-center rounded-full bg-gain/15 animate-[pop_.5s_cubic-bezier(.2,.8,.2,1)_both]">
        <svg viewBox="0 0 52 52" className="h-12 w-12"><circle cx="26" cy="26" r="24" fill="none" stroke="var(--gain)" strokeWidth="3" strokeDasharray="160" strokeDashoffset="160" className="animate-[draw_.6s_ease-out_forwards]" /><path d="M15 27 l7 7 l15 -16" fill="none" stroke="var(--gain)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="40" strokeDashoffset="40" style={{ animation: "draw .4s .45s ease-out forwards" }} /></svg>
      </div>
      <div className="text-lg font-semibold text-fg animate-[rise_.4s_.3s_both]">{label}</div>
    </div>
  );
}
