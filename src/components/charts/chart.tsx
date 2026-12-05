"use client";
import * as React from "react";
import * as echarts from "echarts/core";
import { LineChart, BarChart, PieChart, TreemapChart, HeatmapChart, CustomChart } from "echarts/charts";
import { GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, MarkLineComponent, MarkPointComponent, VisualMapComponent, TitleComponent } from "echarts/components";
import { SVGRenderer } from "echarts/renderers";
import { useMotion, useTheme } from "@/components/providers/motion";
import { cn } from "@/lib/utils/format";

echarts.use([LineChart, BarChart, PieChart, TreemapChart, HeatmapChart, CustomChart, GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, MarkLineComponent, MarkPointComponent, VisualMapComponent, TitleComponent, SVGRenderer]);

export type ChartOption = echarts.EChartsCoreOption;

export interface ChartTheme {
  text: string;
  text2: string;
  axis: string;
  grid: string;
  surface: string;
  border: string;
  dark: boolean;
}

export function useChartTheme(): ChartTheme {
  const { theme } = useTheme();
  return React.useMemo(() => theme === "dark"
    ? { text: "#F8FAFC", text2: "#94A3B8", axis: "#64748B", grid: "rgba(148,163,184,0.08)", surface: "#19263A", border: "rgba(148,163,184,0.18)", dark: true }
    : { text: "#0B1120", text2: "#475569", axis: "#64748B", grid: "rgba(15,23,42,0.06)", surface: "#FFFFFF", border: "rgba(15,23,42,0.12)", dark: false }, [theme]);
}

/**
 * ECharts wrapper: one instance per mount, updated in place (no duplicate
 * charts), resized with ResizeObserver, disposed on unmount. SVG renderer for
 * crisp text and small DOM. Animation follows the reduced-motion setting.
 */
export function Chart({ option, height = 280, className, onClick, ariaLabel }: { option: ChartOption; height?: number | string; className?: string; onClick?: (p: { name?: string; seriesName?: string; dataIndex?: number; data?: unknown }) => void; ariaLabel?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const inst = React.useRef<echarts.ECharts | null>(null);
  const { reduced } = useMotion();
  const clickRef = React.useRef(onClick);
  clickRef.current = onClick;

  const [ready, setReady] = React.useState(false);
  const optRef = React.useRef(option);
  optRef.current = option;

  // Initialising many charts in the same frame as the page's entrance animation is what
  // made openings stutter. Each chart now starts in its own idle slot after first paint.
  React.useEffect(() => {
    if (!ref.current) return;
    let c: echarts.ECharts | null = null;
    let ro: ResizeObserver | null = null;
    const cancel = scheduleChart(() => {
      if (!ref.current) return;
      c = echarts.init(ref.current, undefined, { renderer: "svg" });
      inst.current = c;
      c.on("click", (p) => clickRef.current?.(p as never));
      ro = new ResizeObserver(() => c?.resize());
      ro.observe(ref.current);
      setReady(true);
    });
    return () => { cancel(); ro?.disconnect(); c?.dispose(); inst.current = null; };
  }, []);

  React.useEffect(() => {
    if (!ready) return;
    inst.current?.setOption({
      animation: !reduced,
      animationDuration: 1100,
      animationEasing: "cubicOut",
      animationDurationUpdate: 700,
      textStyle: { fontFamily: "Heebo Variable, Heebo, system-ui, sans-serif" },
      ...option,
    }, { notMerge: true, lazyUpdate: true });
  }, [option, reduced, ready]);

  return <div ref={ref} dir="ltr" role="img" aria-label={ariaLabel} className={cn("w-full transition-opacity duration-500", ready ? "opacity-100" : "opacity-0", className)} style={{ height }} />;
}

/** Runs chart inits one per idle slot (≈ one per frame), after the current paint. */
const queue: (() => void)[] = [];
let pumping = false;
function pump() {
  const next = queue.shift();
  if (!next) { pumping = false; return; }
  next();
  const ric = (globalThis as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number }).requestIdleCallback;
  if (ric) ric(pump, { timeout: 120 }); else setTimeout(pump, 16);
}
function scheduleChart(fn: () => void): () => void {
  let alive = true;
  const job = () => { if (alive) fn(); };
  queue.push(job);
  if (!pumping) { pumping = true; requestAnimationFrame(() => requestAnimationFrame(pump)); }
  return () => { alive = false; const i = queue.indexOf(job); if (i >= 0) queue.splice(i, 1); };
}

/* ---------------------------------------------------------------- option helpers */

export const compactNum = (v: number) => {
  const a = Math.abs(v);
  const s = v < 0 ? "−" : "";
  if (a >= 1e6) return `${s}${(a / 1e6).toFixed(a >= 1e7 ? 1 : 2)}M`;
  if (a >= 1e3) return `${s}${(a / 1e3).toFixed(0)}K`;
  return `${s}${a.toFixed(0)}`;
};

export const ils = (v: number | null | undefined) =>
  v === null || v === undefined || !Number.isFinite(v) ? "—" : `${v < 0 ? "−" : ""}₪${Math.round(Math.abs(v)).toLocaleString("he-IL")}`;

export function tooltipBase(t: ChartTheme) {
  return {
    backgroundColor: t.dark ? "rgba(17,28,46,0.96)" : "rgba(255,255,255,0.98)",
    borderColor: t.border,
    borderWidth: 1,
    padding: [10, 14],
    textStyle: { color: t.text, fontSize: 12 },
    extraCssText: "border-radius:14px;box-shadow:0 18px 40px -16px rgba(0,0,0,.5);direction:rtl;text-align:right;backdrop-filter:blur(8px);",
  };
}

export function axisBase(t: ChartTheme) {
  return {
    axisLine: { show: false },
    axisTick: { show: false },
    axisLabel: { color: t.axis, fontSize: 11 },
    splitLine: { lineStyle: { color: t.grid } },
  };
}

export function gradient(color: string, opacity = 0.35) {
  return new echarts.graphic.LinearGradient(0, 0, 0, 1, [
    { offset: 0, color: hexA(color, opacity) },
    { offset: 1, color: hexA(color, 0) },
  ]);
}

export function hexA(hex: string, a: number) {
  if (!hex.startsWith("#")) return hex;
  const h = hex.length === 4 ? hex.slice(1).split("").map((c) => c + c).join("") : hex.slice(1);
  const n = parseInt(h, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

/** Tooltip row markup (RTL). */
export function ttRow(color: string, label: string, value: string) {
  return `<div style="display:flex;gap:14px;justify-content:space-between;align-items:center;margin-top:4px"><span style="display:flex;align-items:center;gap:6px"><i style="width:8px;height:8px;border-radius:3px;background:${color};display:inline-block"></i>${label}</span><b style="direction:ltr;unicode-bidi:isolate;font-variant-numeric:tabular-nums">${value}</b></div>`;
}
