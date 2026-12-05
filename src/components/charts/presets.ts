import { axisBase, compactNum, gradient, hexA, ils, tooltipBase, ttRow, type ChartOption, type ChartTheme } from "./chart";
import { fmtAxisDate } from "@/lib/utils/format";

export interface LineSeries {
  name: string;
  color: string;
  data: (number | null)[];
  area?: boolean;
  stack?: string;
  dashed?: boolean;
  width?: number;
  smooth?: boolean | number;
}

/** Line / area / stacked-area time series. Dates on x (displayed RTL-friendly: oldest on the right). */
export function lineOption(t: ChartTheme, dates: string[], series: LineSeries[], opts: { percent?: boolean; zoom?: boolean; legend?: boolean; yMin?: "dataMin" | number; markLine?: number; labelFmt?: (d: string) => string } = {}): ChartOption {
  const fmt = (v: number) => (opts.percent ? `${v.toFixed(1)}%` : ils(v));
  return {
    grid: { top: opts.legend ? 36 : 14, right: 12, bottom: opts.zoom ? 46 : 24, left: 8, containLabel: true },
    legend: opts.legend ? { top: 0, right: 0, icon: "roundRect", itemWidth: 10, itemHeight: 10, textStyle: { color: t.text2, fontSize: 12 }, itemGap: 14 } : undefined,
    tooltip: {
      trigger: "axis",
      ...tooltipBase(t),
      axisPointer: { type: "line", lineStyle: { color: t.border, type: "dashed" } },
      formatter: (ps: { axisValue: string; color: string; seriesName: string; value: number | null }[]) => {
        const head = `<div style="color:${t.text2};font-size:11px;margin-bottom:2px">${(opts.labelFmt ?? fmtAxisDate)(ps[0]?.axisValue ?? "")}</div>`;
        return head + ps.filter((p) => p.value !== null && p.value !== undefined).map((p) => ttRow(p.color, p.seriesName, fmt(p.value as number))).join("");
      },
    },
    xAxis: { type: "category", data: dates, boundaryGap: false, ...axisBase(t), splitLine: { show: false }, axisLabel: { color: t.axis, fontSize: 11, formatter: (v: string) => (opts.labelFmt ?? fmtAxisDate)(v), hideOverlap: true } },
    yAxis: { type: "value", position: "right", scale: opts.yMin === "dataMin", min: typeof opts.yMin === "number" ? opts.yMin : undefined, ...axisBase(t), axisLabel: { color: t.axis, fontSize: 11, formatter: (v: number) => (opts.percent ? `${v}%` : compactNum(v)) } },
    dataZoom: opts.zoom ? [{ type: "inside" }, { type: "slider", height: 18, bottom: 8, borderColor: "transparent", backgroundColor: hexA("#64748B", 0.08), fillerColor: hexA("#3B82F6", 0.18), handleStyle: { color: "#3B82F6" }, textStyle: { color: t.axis } }] : undefined,
    series: series.map((s) => ({
      name: s.name,
      type: "line",
      data: s.data,
      stack: s.stack,
      smooth: s.smooth === undefined ? 0.35 : s.smooth,
      showSymbol: false,
      symbolSize: 7,
      connectNulls: true,
      emphasis: { focus: "series" },
      lineStyle: { width: s.width ?? 2.4, color: s.color, type: s.dashed ? "dashed" : "solid" },
      itemStyle: { color: s.color },
      areaStyle: s.area ? { color: s.stack ? hexA(s.color, 0.42) : gradient(s.color, 0.32) } : undefined,
      markLine: opts.markLine !== undefined ? { silent: true, symbol: "none", lineStyle: { color: t.axis, type: "dashed" }, data: [{ yAxis: opts.markLine }], label: { show: false } } : undefined,
    })),
  };
}

export interface BarSeries {
  name: string;
  color: string | ((v: number) => string);
  data: (number | null)[];
  stack?: string;
}

export function barOption(t: ChartTheme, categories: string[], series: BarSeries[], opts: { legend?: boolean; horizontal?: boolean; percent?: boolean; labelFmt?: (c: string) => string; barWidth?: number | string } = {}): ChartOption {
  const fmt = (v: number) => (opts.percent ? `${v.toFixed(1)}%` : ils(v));
  const cat = { type: "category", data: categories, ...axisBase(t), splitLine: { show: false }, axisLabel: { color: t.axis, fontSize: 11, formatter: opts.labelFmt, hideOverlap: true } };
  const val = { type: "value", position: opts.horizontal ? undefined : "right", ...axisBase(t), axisLabel: { color: t.axis, fontSize: 11, formatter: (v: number) => (opts.percent ? `${v}%` : compactNum(v)) } };
  return {
    grid: { top: opts.legend ? 36 : 12, right: 12, bottom: 22, left: 8, containLabel: true },
    legend: opts.legend ? { top: 0, right: 0, icon: "roundRect", itemWidth: 10, itemHeight: 10, textStyle: { color: t.text2, fontSize: 12 } } : undefined,
    tooltip: {
      trigger: "axis", ...tooltipBase(t), axisPointer: { type: "shadow", shadowStyle: { color: hexA("#64748B", 0.08) } },
      formatter: (ps: { axisValue: string; color: string; seriesName: string; value: number | null }[]) =>
        `<div style="color:${t.text2};font-size:11px">${opts.labelFmt ? opts.labelFmt(ps[0].axisValue) : ps[0].axisValue}</div>` +
        ps.filter((p) => p.value !== null).map((p) => ttRow(typeof p.color === "string" ? p.color : "#3B82F6", p.seriesName, fmt(p.value as number))).join(""),
    },
    xAxis: opts.horizontal ? val : cat,
    yAxis: opts.horizontal ? { ...cat, inverse: true, position: "right" } : val,
    series: series.map((s) => ({
      name: s.name, type: "bar", stack: s.stack, data: s.data.map((v) => ({ value: v, itemStyle: { color: typeof s.color === "function" ? s.color(v ?? 0) : s.color } })),
      barMaxWidth: opts.barWidth ?? 26, itemStyle: { borderRadius: s.stack ? 3 : [6, 6, 2, 2] }, emphasis: { focus: "series" },
    })),
  };
}

export interface Slice { name: string; value: number; color: string; key?: string }

export function donutOption(t: ChartTheme, slices: Slice[], opts: { centerLabel?: string; centerValue?: string; radius?: [string, string] } = {}): ChartOption {
  const total = slices.reduce((s, x) => s + Math.max(0, x.value), 0);
  return {
    tooltip: {
      trigger: "item", ...tooltipBase(t),
      formatter: (p: { name: string; value: number; color: string; percent: number }) => ttRow(p.color, p.name, ils(p.value)) + `<div style="color:${t.text2};font-size:11px;margin-top:2px;text-align:left">${p.percent.toFixed(1)}%</div>`,
    },
    title: opts.centerValue ? {
      text: opts.centerValue, subtext: opts.centerLabel, left: "center", top: "40%",
      textStyle: { color: t.text, fontSize: 18, fontWeight: 700 }, subtextStyle: { color: t.text2, fontSize: 11 }, itemGap: 4,
    } : undefined,
    series: [{
      type: "pie", radius: opts.radius ?? ["64%", "86%"], center: ["50%", "50%"], avoidLabelOverlap: true, padAngle: 2,
      itemStyle: { borderRadius: 6, borderColor: t.surface, borderWidth: 0 },
      label: { show: false }, labelLine: { show: false },
      emphasis: { scale: true, scaleSize: 6, itemStyle: { shadowBlur: 20, shadowColor: "rgba(0,0,0,.35)" } },
      animationType: "expansion", animationDuration: 1200,
      data: slices.filter((s) => s.value > 0).map((s) => ({ name: s.name, value: s.value, itemStyle: { color: s.color }, key: s.key })),
    }],
    _total: total,
  } as ChartOption;
}

export interface WaterfallStep { label: string; value: number; kind: "total" | "delta" }

/** Waterfall: invisible base bar + visible delta bar. Gains green, losses red, totals blue. */
export function waterfallOption(t: ChartTheme, steps: WaterfallStep[], colors = { up: "#10B981", down: "#F43F5E", total: "#3B82F6" }): ChartOption {
  const base: number[] = [], vis: { value: number; itemStyle: { color: string }; raw: number }[] = [];
  let run = 0;
  for (const s of steps) {
    if (s.kind === "total") { base.push(Math.min(0, s.value)); vis.push({ value: Math.abs(s.value), itemStyle: { color: colors.total }, raw: s.value }); run = s.value; }
    else {
      const start = run, end = run + s.value;
      base.push(Math.min(start, end));
      vis.push({ value: Math.abs(s.value), itemStyle: { color: s.value >= 0 ? colors.up : colors.down }, raw: s.value });
      run = end;
    }
  }
  const lo = Math.min(...base.filter((b, i) => steps[i].kind === "delta"), ...steps.filter((s) => s.kind === "total").map((s) => s.value));
  const floor = Math.max(0, lo - Math.abs(lo) * 0.02);
  return {
    grid: { top: 16, right: 12, bottom: 30, left: 8, containLabel: true },
    tooltip: {
      trigger: "axis", ...tooltipBase(t), axisPointer: { type: "shadow", shadowStyle: { color: hexA("#64748B", 0.08) } },
      formatter: (ps: { dataIndex: number }[]) => { const i = ps[0].dataIndex; const r = vis[i].raw; return ttRow(vis[i].itemStyle.color, steps[i].label, steps[i].kind === "total" ? ils(r) : `${r >= 0 ? "+" : ""}${ils(r)}`); },
    },
    xAxis: { type: "category", data: steps.map((s) => s.label), ...axisBase(t), splitLine: { show: false }, axisLabel: { color: t.axis, fontSize: 10, interval: 0, width: 70, overflow: "break" } },
    yAxis: { type: "value", position: "right", min: floor, ...axisBase(t), axisLabel: { color: t.axis, fontSize: 11, formatter: compactNum } },
    series: [
      { type: "bar", stack: "w", data: base, itemStyle: { color: "transparent" }, emphasis: { disabled: true }, tooltip: { show: false } },
      { type: "bar", stack: "w", data: vis, barMaxWidth: 46, itemStyle: { borderRadius: 6 }, label: { show: true, position: "top", color: t.text2, fontSize: 10, formatter: (p: { dataIndex: number }) => compactNum(vis[p.dataIndex].raw) } },
    ],
  };
}

export function treemapOption(t: ChartTheme, nodes: { name: string; value: number; color: string; children?: { name: string; value: number }[] }[]): ChartOption {
  return {
    tooltip: { ...tooltipBase(t), formatter: (p: { name: string; value: number; color: string }) => ttRow(p.color, p.name, ils(p.value)) },
    series: [{
      type: "treemap", roam: false, nodeClick: "zoomToNode", width: "100%", height: "100%", top: 0, left: 0, right: 0, bottom: 28,
      breadcrumb: { show: true, bottom: 0, itemStyle: { color: t.surface, borderColor: t.border, textStyle: { color: t.text2 } } },
      label: { show: true, formatter: (p: { name: string; value: number }) => `{n|${p.name}}\n{v|${compactNum(p.value)}}`, rich: { n: { fontSize: 12, color: "#fff", fontWeight: 600 }, v: { fontSize: 11, color: "rgba(255,255,255,.8)", padding: [3, 0, 0, 0] } } },
      upperLabel: { show: false },
      itemStyle: { borderColor: t.surface, borderWidth: 3, gapWidth: 3, borderRadius: 10 },
      levels: [{ itemStyle: { borderWidth: 0, gapWidth: 4 } }, { itemStyle: { gapWidth: 2, borderRadius: 8 } }],
      data: nodes.filter((n) => n.value > 0).map((n) => ({ name: n.name, value: n.value, itemStyle: { color: n.color }, children: n.children?.filter((c) => c.value > 0).map((c) => ({ ...c, itemStyle: { color: hexA(n.color, 0.75) } })) })),
    }],
  };
}

/** Monthly-return heatmap: years × months. */
export function heatmapOption(t: ChartTheme, cells: { year: string; month: number; value: number }[], opts: { money?: boolean } = {}): ChartOption {
  const fmtV = (v: number) => (opts.money ? `${v >= 0 ? "+" : ""}${ils(v)}` : `${v.toFixed(2)}%`);
  const years = [...new Set(cells.map((c) => c.year))].sort();
  const months = ["ינו", "פבר", "מרץ", "אפר", "מאי", "יוני", "יולי", "אוג", "ספט", "אוק", "נוב", "דצמ"];
  const max = Math.max(1, ...cells.map((c) => Math.abs(c.value)));
  return {
    grid: { top: 8, right: 8, bottom: 40, left: 8, containLabel: true },
    tooltip: { ...tooltipBase(t), formatter: (p: { value: [number, number, number] }) => `${months[p.value[0]]} ${years[p.value[1]]}: <b style="direction:ltr;unicode-bidi:isolate">${fmtV(p.value[2])}</b>` },
    xAxis: { type: "category", data: months, ...axisBase(t), splitArea: { show: false } },
    yAxis: { type: "category", data: years, position: "right", ...axisBase(t) },
    visualMap: { min: -max, max, calculable: false, show: !opts.money, orient: "horizontal", left: "center", bottom: 0, itemHeight: 120, itemWidth: 10, textStyle: { color: t.axis }, inRange: { color: ["#F43F5E", t.dark ? "#19263A" : "#E2E8F0", "#10B981"] } },
    series: [{ type: "heatmap", data: cells.map((c) => [c.month - 1, years.indexOf(c.year), Number(c.value.toFixed(2))]), label: { show: true, color: t.text, fontSize: 10, formatter: (p: { value: number[] }) => (opts.money ? compactNum(p.value[2]) : `${p.value[2].toFixed(1)}`) }, itemStyle: { borderRadius: 6, borderColor: t.surface, borderWidth: 3 } }],
  };
}
