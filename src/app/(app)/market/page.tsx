"use client";
import * as React from "react";
import { Globe2, Landmark, CalendarClock, Coins, Eye, Zap, RefreshCcw, Info } from "lucide-react";
import { toast } from "sonner";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, PageHeader, Badge, Table, Button, Segmented } from "@/components/ui/primitives";
import { Delta, Sparkline } from "@/components/ui/money";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { lineOption, donutOption, barOption } from "@/components/charts/presets";
import { Stat } from "@/components/features/widgets";
import { primeRate } from "@/lib/finance/loans";
import { currencyExposure } from "@/lib/finance/analytics";
import { fxShock } from "@/lib/finance/fx";
import { daysUntil } from "@/lib/market/bank-of-israel";
import { currencyColor, CURRENCY_META } from "@/lib/domain/meta";
import { fmtDate, fmtDateTime, fmtMoney, fmtNumber, fmtPct } from "@/lib/utils/format";

const FRESH: Record<string, { l: string; tone: "gain" | "primary" | "neutral" | "gold" }> = { live: { l: "בזמן אמת", tone: "gain" }, delayed: { l: "מושהה", tone: "primary" }, close: { l: "שער סגירה", tone: "neutral" }, stale: { l: "מיושן", tone: "gold" }, demo: { l: "הדגמה", tone: "gold" } };

export default function MarketPage() {
  const w = useWealth();
  const t = useChartTheme();
  const { market, live, boiRate, kpis } = w;
  const spread = live.settings.prime_spread;
  const [range, setRange] = React.useState<"1Y" | "3Y" | "5Y">("3Y");
  const [shock, setShock] = React.useState(10);
  const [busy, setBusy] = React.useState(false);
  const cutoff = new Date(Date.now() - { "1Y": 1, "3Y": 3, "5Y": 5 }[range] * 365 * 86_400_000).toISOString().slice(0, 10);
  const hist = React.useMemo(() => {
    // Policy rate is a step function: sample weekly, carrying the last decision forward (no interpolation).
    const all = [...live.interest_rates].sort((a, b) => a.date.localeCompare(b.date));
    if (!all.length) return [];
    const out: { date: string; rate: number }[] = [];
    let k = 0, cur: number | null = null;
    for (let d = new Date(cutoff); d.toISOString().slice(0, 10) <= w.today; d.setDate(d.getDate() + 7)) {
      const iso = d.toISOString().slice(0, 10);
      while (k < all.length && all[k].date <= iso) cur = all[k++].rate;
      if (cur !== null) out.push({ date: iso, rate: cur });
    }
    return out;
  }, [live.interest_rates, cutoff, w.today]);
  const histOpt = lineOption(t, hist.map((h) => h.date), [
    { name: "ריבית בנק ישראל", color: "#F59E0B", data: hist.map((h) => h.rate), width: 2.6, smooth: false },
    { name: "פריים", color: "#3B82F6", data: hist.map((h) => primeRate(h.rate, spread)), dashed: true, smooth: false },
  ], { percent: true, legend: true });
  const next = market.interest?.next ?? null;
  const days = daysUntil(next);
  const exp = currencyExposure(live, kpis.nw);
  const foreign = exp.filter((e) => e.currency !== "ILS");
  const shockRes = fxShock(Object.fromEntries(exp.map((e) => [e.currency, e.total])), shock);
  const watch = live.securities.filter((s) => live.settings.watchlist.includes(s.id) || live.holdings.some((h) => h.security_id === s.id && h.quantity > 0));

  const refresh = async () => { setBusy(true); await w.actions.reloadMarket(); setBusy(false); toast.success("נתוני השוק נטענו מחדש"); };

  return (
    <div className="space-y-5">
      <PageHeader title="שווקים וכלכלה" subtitle="ריבית ושערי חליפין מבנק ישראל · מדדים ומחירים מ-Twelve Data" icon={<Globe2 className="h-5 w-5" />} actions={<Button variant="secondary" onClick={refresh} loading={busy}><RefreshCcw className="h-4 w-4" />טעינה מחדש</Button>} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)]">
        <Card className="relative overflow-hidden p-6">
          <div aria-hidden className="pointer-events-none absolute -left-10 -top-10 h-48 w-48 rounded-full bg-gold/20 blur-3xl" />
          <div className="relative">
            <div className="flex items-center gap-2 text-sm text-fg-3"><Landmark className="h-4 w-4 text-gold" />ריבית בנק ישראל</div>
            <div className="num mt-2 text-5xl font-extrabold">{boiRate === null ? "—" : `${boiRate.toFixed(2)}%`}</div>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Stat label="ריבית פריים" value={<span className="num">{boiRate === null ? "—" : `${primeRate(boiRate, spread).toFixed(2)}%`}</span>} sub={`ריבית בנק ישראל + ${spread}`} />
              <Stat label="החלטת הריבית הבאה" value={<span className="num">{next ? fmtDate(next) : "—"}</span>} sub={days !== null && days >= 0 ? <span className="flex items-center gap-1"><CalendarClock className="h-3 w-3" />בעוד {days} ימים</span> : undefined} />
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-2 text-[11px] text-fg-3">
              <Badge tone={market.source === "live" ? "gain" : "gold"}>{market.source === "live" ? "מקור: בנק ישראל" : "לא זמין כעת"}</Badge>
              {market.interest?.published && <span>פורסם: <span className="num">{fmtDateTime(market.interest.published)}</span></span>}
              {market.interest?.fetched_at && <span>נמשך: <span className="num">{fmtDateTime(market.interest.fetched_at)}</span></span>}
            </div>
          </div>
        </Card>
        <Card>
          <CardHeader title="היסטוריית ריבית" subtitle="בנק ישראל (SDMX)" icon={<Landmark className="h-4 w-4" />} action={<Segmented size="sm" value={range} onChange={setRange} options={[{ value: "1Y", label: "שנה" }, { value: "3Y", label: "3 שנים" }, { value: "5Y", label: "5 שנים" }]} />} />
          <div className="p-4 pt-2">{hist.length > 1 ? <Chart option={histOpt} height={260} ariaLabel="היסטוריית ריבית" /> : <p className="p-10 text-center text-sm text-fg-3">ההיסטוריה תיטען בסנכרון הראשון</p>}</div>
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="שערים יציגים" subtitle={market.boiRates[0] ? `בנק ישראל · ${fmtDate(market.boiRates[0].date)}` : "בנק ישראל"} icon={<Coins className="h-4 w-4" />} />
          <Table className="mt-2">
            <thead><tr><th>מטבע</th><th>שער</th><th>שינוי יומי</th></tr></thead>
            <tbody>
              {market.boiRates.filter((r) => ["USD", "EUR", "GBP", "CHF", "JPY", "CAD", "AUD"].includes(r.currency)).map((r) => (
                <tr key={r.currency}>
                  <td><span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: currencyColor(r.currency) }} /><b>{r.currency}</b><span className="text-xs text-fg-3">{CURRENCY_META[r.currency]?.label ?? ""}</span></span></td>
                  <td className="num font-medium">{fmtNumber(r.rate, 4)}</td>
                  <td>{r.change_pct === null ? "—" : <Delta pct={r.change_pct} size="xs" />}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          {!market.boiRates.length && <p className="p-6 text-center text-sm text-fg-3">שערים יציגים אינם זמינים כעת</p>}
        </Card>
        <Card>
          <CardHeader title="מדדים וקרנות סל" subtitle="Twelve Data · מחירים מושהים או שערי סגירה" icon={<Globe2 className="h-4 w-4" />} />
          <Table className="mt-2">
            <thead><tr><th>שם</th><th>מחיר</th><th>שינוי</th><th>מגמה</th><th>עדכניות</th></tr></thead>
            <tbody>
              {market.quotes.map((q) => (
                <tr key={q.key}>
                  <td><div className="font-medium">{q.name}</div>{q.kind === "etf" && q.tracks && <div className="text-[11px] text-fg-3">קרן סל העוקבת אחר {q.tracks}</div>}</td>
                  <td className="num">{fmtNumber(q.price, q.price < 20 ? 4 : 2)}</td>
                  <td><Delta pct={q.change_pct} size="xs" /></td>
                  <td>{q.history && q.history.length > 2 ? <Sparkline data={q.history.map((h) => h.close)} width={80} height={26} color={(q.change_pct ?? 0) >= 0 ? "var(--gain)" : "var(--loss)"} /> : "—"}</td>
                  <td><span title={fmtDateTime(q.price_time)}><Badge tone={FRESH[q.freshness]?.tone ?? "neutral"}>{FRESH[q.freshness]?.l ?? q.freshness}</Badge></span></td>
                </tr>
              ))}
            </tbody>
          </Table>
          {market.quotes.some((q) => q.freshness === "demo") && <p className="flex items-center gap-1.5 px-5 pb-4 text-[11px] text-gold"><Info className="h-3.5 w-3.5" />במצב הדגמה מחירי המדדים פיקטיביים. בחשבון האמיתי הם נמשכים מ-Twelve Data.</p>}
        </Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <Card>
          <CardHeader title="חשיפה למטבעות" subtitle={`חשיפה למט״ח: ${fmtMoney(foreign.reduce((s, e) => s + e.total, 0))}`} icon={<Coins className="h-4 w-4" />} />
          <div className="p-4"><Chart height={240} ariaLabel="חשיפה למטבעות" option={donutOption(t, exp.filter((e) => e.total > 0).map((e) => ({ name: e.currency, value: e.total, color: currencyColor(e.currency) })), { centerLabel: "מט״ח", centerValue: fmtPct(foreign.reduce((s, e) => s + e.share, 0) * 100, { digits: 1 }) })} /></div>
          <Table>
            <thead><tr><th>מטבע</th><th>מזומן</th><th>מושקע</th><th>סה״כ ₪</th><th>שיעור</th></tr></thead>
            <tbody>{exp.map((e) => <tr key={e.currency}><td className="font-medium">{e.currency}</td><td className="num">{fmtMoney(e.cash, { compact: true })}</td><td className="num">{fmtMoney(e.invested, { compact: true })}</td><td className="num font-medium">{fmtMoney(e.total, { compact: true })}</td><td className="num text-fg-3">{fmtPct(e.share * 100, { digits: 1 })}</td></tr>)}</tbody>
          </Table>
        </Card>
        <Card>
          <CardHeader title="תרחיש שינוי שער" subtitle="מה יקרה לשווי הנקי אם השקל ישתנה מול כל המטבעות" icon={<Zap className="h-4 w-4" />} />
          <div className="space-y-4 p-5">
            <div><div className="mb-2 flex justify-between text-sm"><span>שינוי בשערי המט״ח</span><span className="num font-semibold">{shock > 0 ? "+" : ""}{shock}%</span></div><input type="range" min={-25} max={25} value={shock} onChange={(e) => setShock(Number(e.target.value))} className="w-full accent-[var(--primary)]" aria-label="שינוי בשערי המט״ח" /></div>
            <Stat label="השפעה על השווי הנקי" value={<span className={`num ${shockRes.total >= 0 ? "text-gain" : "text-loss"}`}>{fmtMoney(shockRes.total, { sign: true })}</span>} sub={`${fmtPct((shockRes.total / (kpis.nw.netWorth || 1)) * 100, { digits: 2, sign: true })} מהשווי הנקי`} />
            <Chart height={200} ariaLabel="השפעה לפי מטבע" option={barOption(t, shockRes.rows.map((r) => r.currency), [{ name: "השפעה", color: (v: number) => (v >= 0 ? "#10B981" : "#F43F5E"), data: shockRes.rows.map((r) => r.delta) }])} />
          </div>
        </Card>
      </div>

      {watch.length > 0 && (
        <Card>
          <CardHeader title="רשימת מעקב" subtitle="ניירות ערך מוחזקים ונבחרים" icon={<Eye className="h-4 w-4" />} />
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            {watch.map((s) => {
              const p = live.prices.find((x) => x.security_id === s.id);
              const h = live.price_history.filter((x) => x.security_id === s.id).sort((a, b) => a.date.localeCompare(b.date)).slice(-60).map((x) => x.close);
              return (
                <div key={s.id} className="rounded-2xl border border-line p-4">
                  <div className="flex items-start justify-between"><div><div className="font-bold">{s.symbol}</div><div className="max-w-[150px] truncate text-[11px] text-fg-3">{s.name}</div></div><Badge>{s.exchange}</Badge></div>
                  <div className="mt-3 flex items-end justify-between">
                    <div><div className="num text-lg font-semibold">{p ? fmtMoney(p.price, { currency: s.currency, digits: 2 }) : "—"}</div><Delta pct={p?.change_pct ?? null} size="xs" /></div>
                    <Sparkline data={h} width={90} height={32} color={(p?.change_pct ?? 0) >= 0 ? "var(--gain)" : "var(--loss)"} />
                  </div>
                  {p && <div className="mt-2 text-[10px] text-fg-3">{w.mode === "demo" ? "מחיר הדגמה" : FRESH[p.freshness]?.l ?? p.freshness} · <span className="num">{fmtDateTime(p.price_time)}</span></div>}
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
