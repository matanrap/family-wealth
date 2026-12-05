"use client";
import * as React from "react";
import { ArrowDownRight, ArrowUpRight, Minus, Bot, PenLine, Calculator, Sparkles, AlertTriangle, Clock } from "lucide-react";
import { cn, fmtMoney, fmtPct, fmtDate, fmtNumber } from "@/lib/utils/format";
import { useMotion } from "@/components/providers/motion";

/** Smooth count-up from the previous value to the new one (respects reduced motion). Re-renders every frame — prefer <Money>. */
export function useCountUp(target: number | null, duration = 1100): number | null {
  const reduced = useMotion().reduced;
  const [v, setV] = React.useState<number | null>(target);
  const from = React.useRef<number>(0);
  React.useEffect(() => {
    if (target === null || reduced) { setV(target); if (target !== null) from.current = target; return; }
    const start = performance.now();
    const a = from.current;
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - start) / duration);
      setV(a + (target - a) * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick); else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); from.current = target; };
  }, [target, duration, reduced]);
  return v;
}

/**
 * Money with a count-up that writes straight to the DOM node (no React render per frame),
 * so dozens of animated figures on one screen stay at 60fps. Only the first appearance and
 * real value changes animate; the final text is always the exact formatted value.
 */
export function Money({ value, className, currency, digits, sign, compact, animate = true }: { value: number | null; className?: string; currency?: string; digits?: number; sign?: boolean; compact?: boolean; animate?: boolean }) {
  const reduced = useMotion().reduced;
  const ref = React.useRef<HTMLSpanElement>(null);
  const last = React.useRef<number | null>(null);
  const opts = { currency, digits, sign, compact };
  const final = fmtMoney(value, opts);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = last.current ?? 0;
    last.current = value;
    if (!animate || reduced || value === null || from === value || Math.abs(value) < 1) { el.textContent = final; return; }
    const duration = 900, t0 = performance.now();
    let raf = 0;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / duration);
      el.textContent = p < 1 ? fmtMoney(from + (value - from) * (1 - Math.pow(1 - p, 4)), opts) : final;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(raf); el.textContent = final; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, final, animate, reduced]);
  return <span ref={ref} className={cn("num", className)}>{final}</span>;
}

export function Num({ value, digits = 0, className }: { value: number | null; digits?: number; className?: string }) {
  return <span className={cn("num", className)}>{fmtNumber(value, digits)}</span>;
}

/** Change indicator: arrow + sign + color — never color alone. */
export function Delta({ value, pct, className, size = "sm", invert, compact }: { value?: number | null; pct?: number | null; className?: string; size?: "xs" | "sm" | "md"; invert?: boolean; compact?: boolean }) {
  const ref = value ?? pct ?? null;
  if (ref === null || ref === undefined) return <span className={cn("text-fg-3 text-xs", className)}>—</span>;
  const good = invert ? ref < 0 : ref > 0;
  const zero = Math.abs(ref) < 1e-9;
  const Icon = zero ? Minus : ref > 0 ? ArrowUpRight : ArrowDownRight;
  const sz = { xs: "text-[11px] px-1.5 py-0.5", sm: "text-xs px-2 py-0.5", md: "text-sm px-2.5 py-1" }[size];
  return (
    <span className={cn("inline-flex items-center gap-0.5 rounded-full font-medium", sz, zero ? "bg-surface-2 text-fg-3" : good ? "bg-gain/12 text-gain" : "bg-loss/12 text-loss", className)}>
      <Icon className={size === "md" ? "h-4 w-4" : "h-3.5 w-3.5"} aria-hidden />
      {value !== undefined && value !== null && <span className="num">{fmtMoney(value, { sign: true, compact })}</span>}
      {pct !== undefined && pct !== null && <span className="num">{value !== undefined && value !== null ? `(${fmtPct(pct, { sign: true })})` : fmtPct(pct, { sign: true })}</span>}
      <span className="sr-only">{zero ? "ללא שינוי" : ref > 0 ? "עלייה" : "ירידה"}</span>
    </span>
  );
}

export type DataKind = "auto" | "manual" | "computed" | "estimate" | "missing" | "stale" | "import";
const KIND: Record<DataKind, { label: string; icon: React.ComponentType<{ className?: string }>; cls: string }> = {
  auto: { label: "אוטומטי", icon: Bot, cls: "text-sky-400 bg-sky-400/10 border-sky-400/20" },
  manual: { label: "ידני", icon: PenLine, cls: "text-fg-2 bg-surface-2 border-line" },
  import: { label: "מיובא", icon: PenLine, cls: "text-fg-2 bg-surface-2 border-line" },
  computed: { label: "מחושב", icon: Calculator, cls: "text-indigo-400 bg-indigo-400/10 border-indigo-400/20" },
  estimate: { label: "משוער", icon: Sparkles, cls: "text-gold bg-gold/10 border-gold/20" },
  missing: { label: "חסר", icon: AlertTriangle, cls: "text-loss bg-loss/10 border-loss/20" },
  stale: { label: "מיושן", icon: Clock, cls: "text-gold bg-gold/10 border-gold/20" },
};

/** Marks where a number comes from. */
export function DataTag({ kind, date, className, compact }: { kind: DataKind; date?: string | null; className?: string; compact?: boolean }) {
  const k = KIND[kind];
  const Icon = k.icon;
  return (
    <span title={`${k.label}${date ? ` · ${fmtDate(date)}` : ""}`} className={cn("inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium", k.cls, className)}>
      <Icon className="h-3 w-3" />
      {!compact && k.label}
      {date && !compact && <span className="num opacity-75">{fmtDate(date)}</span>}
    </span>
  );
}

/** Lightweight SVG sparkline (no chart library) for KPI cards and tickers. */
export function Sparkline({ data, color = "var(--primary)", width = 110, height = 36, className, fill = true }: { data: number[]; color?: string; width?: number; height?: number; className?: string; fill?: boolean }) {
  const id = React.useId();
  if (data.length < 2) return <div style={{ width, height }} className={cn("flex items-center justify-center text-[10px] text-fg-3", className)}>אין מספיק נתונים</div>;
  const min = Math.min(...data), max = Math.max(...data);
  const span = max - min || 1;
  const pts = data.map((d, i) => [(i / (data.length - 1)) * width, height - 3 - ((d - min) / span) * (height - 6)]);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${p[0].toFixed(1)},${p[1].toFixed(1)}`).join(" ");
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} className={cn("overflow-visible", className)} aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.35" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      {fill && <path d={`${path} L${width},${height} L0,${height} Z`} fill={`url(#${id})`} />}
      <path d={path} fill="none" stroke={color} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className="[stroke-dasharray:400] [stroke-dashoffset:400] animate-[draw_1.4s_ease-out_forwards]" />
      <circle cx={pts[pts.length - 1][0]} cy={pts[pts.length - 1][1]} r={2.6} fill={color} />
    </svg>
  );
}
