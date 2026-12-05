"use client";
import * as React from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "motion/react";
import { ExternalLink, RefreshCcw, X } from "lucide-react";
import { useWealth } from "@/components/providers/store";
import { Card, Button, Badge } from "@/components/ui/primitives";
import { Money, Delta, DataTag, Sparkline } from "@/components/ui/money";
import { AccountIcon, accountColor } from "@/components/ui/icon";
import { Chart } from "@/components/charts/chart";
import { CATEGORY_META, GROUP_META, LIQUIDITY_META, grossOf, isPartial, shareLabel } from "@/lib/domain/meta";
import { fmtDate, fmtMoney, fmtPct, relativeDays } from "@/lib/utils/format";
import type { AccountLine } from "@/lib/finance/networth";

export interface MapRow { l: AccountLine; change: number | null }

/** Treemap of assets (area = value) grouped by asset class, with a detail panel for the selected account. */
export function AccountsMap({ rows, history }: { rows: MapRow[]; history: Map<string, number[]> }) {
  const w = useWealth();
  const [sel, setSel] = React.useState<string | null>(null);
  const positive = rows.filter((r) => (r.l.attributed ?? 0) > 0);
  const total = positive.reduce((s, r) => s + (r.l.attributed ?? 0), 0);

  const option = React.useMemo(() => {
    const groups = Object.entries(GROUP_META).map(([g, meta]) => {
      const children = positive.filter((r) => CATEGORY_META[r.l.account.category].group === g).map((r) => ({
        name: r.l.account.name, value: Math.round(r.l.attributed ?? 0), id: r.l.account.id,
        itemStyle: { color: accountColor(r.l.account), borderColor: "transparent" },
      }));
      return { name: meta.label, value: children.reduce((s, c) => s + c.value, 0), itemStyle: { color: meta.color }, children };
    }).filter((g) => g.children.length);
    return {
      tooltip: { formatter: (p: { name: string; value: number }) => `${p.name}<br/><b>${fmtMoney(p.value)}</b> · ${fmtPct((p.value / (total || 1)) * 100, { digits: 1 })}` },
      series: [{
        type: "treemap", roam: false, nodeClick: false, breadcrumb: { show: false }, width: "100%", height: "100%", top: 0, left: 0, right: 0, bottom: 0,
        upperLabel: { show: true, height: 22, color: "#fff", fontSize: 11, fontWeight: 600, padding: [0, 8] },
        label: { show: true, fontSize: 12, color: "#fff", overflow: "truncate", formatter: (p: { name: string; value: number }) => `{n|${p.name}}\n{v|${fmtMoney(p.value, { compact: true })}}`, rich: { n: { fontSize: 12, fontWeight: 600, color: "#fff" }, v: { fontSize: 11, color: "rgba(255,255,255,.85)", padding: [4, 0, 0, 0] } } },
        itemStyle: { borderColor: "rgba(0,0,0,0.25)", borderWidth: 2, gapWidth: 2, borderRadius: 8 },
        levels: [{ itemStyle: { borderWidth: 0, gapWidth: 6 } }, { itemStyle: { gapWidth: 2, borderRadius: 8 }, colorSaturation: [0.45, 0.7] }],
        data: groups,
        animationDurationUpdate: 500,
      }],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [positive.map((r) => `${r.l.account.id}:${Math.round(r.l.attributed ?? 0)}`).join("|"), total]);

  const row = rows.find((r) => r.l.account.id === sel) ?? null;
  return (
    <div className={`grid gap-4 ${row ? "xl:grid-cols-[minmax(0,1fr)_340px]" : ""}`}>
      <Card className="p-3">
        <Chart option={option as never} height={480} ariaLabel="מפת נכסים לפי שווי" onClick={(p) => { const id = (p.data as { id?: string } | undefined)?.id; if (id) setSel(id); }} />
        <div className="mt-2 flex flex-wrap items-center gap-3 px-2 text-[11px] text-fg-3">
          {Object.values(GROUP_META).map((g) => <span key={g.label} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: g.color }} />{g.label}</span>)}
          <span className="mr-auto">גודל המשבצת = שווי. לחיצה על משבצת פותחת פרטים</span>
        </div>
      </Card>
      <AnimatePresence>
        {row && (
          <motion.aside key={row.l.account.id} initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}>
            <Card className="sticky top-24 p-5" aria-label="פרטי חשבון">
              <div className="flex items-start gap-3">
                <AccountIcon account={row.l.account} size={44} />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-semibold">{row.l.account.name}</div>
                  <div className="truncate text-xs text-fg-3">{CATEGORY_META[row.l.account.category].label}{row.l.account.institution ? ` · ${row.l.account.institution}` : ""}</div>
                </div>
                <button onClick={() => setSel(null)} className="rounded-lg p-1 text-fg-3 hover:bg-surface-2" aria-label="סגירה"><X className="h-4 w-4" /></button>
              </div>
              <div className="mt-4 text-3xl font-bold"><Money value={row.l.attributed ?? row.l.value_ils} /></div>
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-xs"><Delta value={row.change} size="xs" compact /><span className="text-fg-3">בתקופה</span>
                {row.l.status === "stale" ? <DataTag kind="stale" compact /> : row.l.status === "missing" ? <DataTag kind="missing" compact /> : null}</div>
              <Sparkline data={history.get(row.l.account.id) ?? []} color={accountColor(row.l.account)} width={290} height={56} />
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-2"><dt className="text-fg-3">שיעור מהנכסים</dt><dd className="num">{fmtPct(((row.l.attributed ?? 0) / (total || 1)) * 100, { digits: 1 })}</dd></div>
                {isPartial(row.l.account) && row.l.snapshot && <div className="flex justify-between gap-2"><dt className="text-fg-3">חלקנו</dt><dd><Badge tone="gold">{shareLabel(row.l.account.holding_pct)}</Badge> <span className="num text-xs text-fg-3">מתוך {fmtMoney(grossOf(row.l.snapshot, row.l.account) * (row.l.snapshot.fx_rate ?? 1))}</span></dd></div>}
                <div className="flex justify-between gap-2"><dt className="text-fg-3">נזילות</dt><dd>{LIQUIDITY_META[row.l.account.liquidity].label}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-fg-3">עדכון אחרון</dt><dd className="num">{row.l.as_of ? `${fmtDate(row.l.as_of)} (${relativeDays(row.l.age_days)})` : "לא עודכן"}</dd></div>
                {row.l.account.currency !== "ILS" && <div className="flex justify-between gap-2"><dt className="text-fg-3">מטבע</dt><dd>{row.l.account.currency}</dd></div>}
              </dl>
              <div className="mt-5 grid grid-cols-2 gap-2">
                <Link href={`/accounts/${row.l.account.id}`}><Button variant="secondary" className="w-full"><ExternalLink className="h-4 w-4" />לחשבון</Button></Link>
                <Button onClick={w.ui.openQuickUpdate}><RefreshCcw className="h-4 w-4" />עדכון</Button>
              </div>
            </Card>
          </motion.aside>
        )}
      </AnimatePresence>
    </div>
  );
}
