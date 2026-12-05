"use client";
import * as React from "react";
import Link from "next/link";
import { motion } from "motion/react";
import { Wallet, Search, LayoutGrid, List, Plus, ArrowUpDown, LayoutDashboard } from "lucide-react";
import { AccountsMap } from "@/components/features/accounts-map";
import { useWealth } from "@/components/providers/store";
import { Card, PageHeader, Segmented, Input, Select, Button, Table, Badge, EmptyState } from "@/components/ui/primitives";
import { Money, Delta, DataTag, Sparkline } from "@/components/ui/money";
import { AccountIcon, accountColor } from "@/components/ui/icon";
import { CATEGORY_META, GROUP_META, LIQUIDITY_META, isPartial, shareLabel } from "@/lib/domain/meta";
import { netWorthAt } from "@/lib/finance/networth";
import { accountValueAt } from "@/lib/finance/valuation";
import { addMonths } from "@/lib/utils/dates";
import { fmtDate, fmtPct, relativeDays } from "@/lib/utils/format";
import type { AccountLine } from "@/lib/finance/networth";

type SortKey = "value" | "name" | "change" | "updated";

export default function AccountsPage() {
  const w = useWealth();
  const { live, index, view, today, kpis } = w;
  const nw = kpis.nw;
  const [q, setQ] = React.useState("");
  const [group, setGroup] = React.useState<string>("all");
  const [status, setStatus] = React.useState<"active" | "closed" | "all">("active");
  const [layout, setLayout] = React.useState<"cards" | "table" | "map">("cards");
  const [sort, setSort] = React.useState<SortKey>("value");

  const prev = React.useMemo(() => netWorthAt(live, index, w.range.from, view), [live, index, w.range.from, view]);
  const history = React.useMemo(() => {
    const m = new Map<string, number[]>();
    const dates = Array.from({ length: 13 }, (_, i) => addMonths(today, i - 12));
    for (const a of live.accounts) m.set(a.id, dates.map((d) => accountValueAt(a, d, index).value_ils).filter((v): v is number => v !== null));
    return m;
  }, [live.accounts, index, today]);

  const allLines: AccountLine[] = React.useMemo(() => {
    // include closed accounts (value at their last snapshot) when requested
    return live.accounts.map((a) => nw.lines.find((l) => l.account.id === a.id) ?? ({ account: a, share: 0, attributed: null, ...accountValueAt(a, today, index) } as AccountLine));
  }, [live.accounts, nw.lines, today, index]);

  const rows = allLines
    .filter((l) => (status === "all" ? true : l.account.status === status))
    .filter((l) => view === "household" || l.share > 0)
    .filter((l) => group === "all" || CATEGORY_META[l.account.category].group === group)
    .filter((l) => !q || `${l.account.name} ${l.account.institution ?? ""} ${CATEGORY_META[l.account.category].label}`.toLowerCase().includes(q.toLowerCase()))
    .map((l) => { const p = prev.lines.find((x) => x.account.id === l.account.id); return { l, change: l.attributed !== null && p?.attributed != null ? l.attributed - p.attributed : null }; })
    .sort((a, b) => sort === "name" ? a.l.account.name.localeCompare(b.l.account.name, "he") : sort === "change" ? (b.change ?? 0) - (a.change ?? 0) : sort === "updated" ? (b.l.as_of ?? "").localeCompare(a.l.as_of ?? "") : (b.l.attributed ?? 0) - (a.l.attributed ?? 0));

  const total = rows.reduce((s, r) => s + (r.l.attributed ?? 0), 0);
  const statusTag = (l: AccountLine) => l.status === "missing" ? <DataTag kind="missing" compact /> : l.status === "stale" ? <DataTag kind="stale" compact /> : <DataTag kind={l.snapshot?.source === "auto" || l.snapshot?.source === "computed" ? "auto" : "manual"} compact />;

  return (
    <div className="space-y-5">
      <PageHeader title="נכסים וחשבונות" subtitle={`${rows.length} חשבונות · סה״כ ${Math.round(total).toLocaleString("he-IL")} ₪`} icon={<Wallet className="h-5 w-5" />}
        actions={<><Button variant="secondary" onClick={w.ui.openQuickUpdate}>עדכון יתרות</Button><Button onClick={() => w.ui.openAddAsset()}><Plus className="h-4 w-4" />נכס חדש</Button></>} />

      <Card className="flex flex-wrap items-center gap-3 p-3">
        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-fg-3" />
          <Input aria-label="חיפוש" placeholder="חיפוש לפי שם, גוף מנהל או סוג…" value={q} onChange={(e) => setQ(e.target.value)} className="pr-9" />
        </div>
        <Select aria-label="קבוצה" value={group} onChange={(e) => setGroup(e.target.value)} className="w-auto">
          <option value="all">כל הקבוצות</option>
          {Object.entries(GROUP_META).map(([k, g]) => <option key={k} value={k}>{g.label}</option>)}
        </Select>
        <Select aria-label="סטטוס" value={status} onChange={(e) => setStatus(e.target.value as typeof status)} className="w-auto">
          <option value="active">פעילים</option><option value="closed">סגורים</option><option value="all">הכול</option>
        </Select>
        <Select aria-label="מיון" value={sort} onChange={(e) => setSort(e.target.value as SortKey)} className="w-auto">
          <option value="value">מיון: שווי</option><option value="change">מיון: שינוי</option><option value="updated">מיון: עדכון אחרון</option><option value="name">מיון: שם</option>
        </Select>
        <Segmented size="sm" value={layout} onChange={setLayout} options={[{ value: "cards", label: <><LayoutGrid className="h-4 w-4" aria-hidden /><span className="sr-only">כרטיסים</span></> }, { value: "table", label: <><List className="h-4 w-4" aria-hidden /><span className="sr-only">טבלה</span></> }, { value: "map", label: <><LayoutDashboard className="h-4 w-4" aria-hidden /><span className="sr-only">מפת נכסים</span></> }]} />
      </Card>

      {!rows.length && <Card><EmptyState icon={<Wallet className="h-6 w-6" />} title="לא נמצאו חשבונות" body="נסו לשנות את הסינון או הוסיפו נכס חדש." /></Card>}

      {layout === "map" ? (
        rows.length > 0 && <AccountsMap rows={rows} history={history} />
      ) : layout === "cards" ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {rows.map(({ l, change }, i) => {
            const a = l.account;
            return (
              <motion.div key={a.id} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 12) * 0.03 }}>
                <Link href={`/accounts/${a.id}`} className="card card-hover block h-full p-4">
                  <div className="flex items-start gap-3">
                    <AccountIcon account={a} size={42} />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">{a.name}</div>
                      <div className="mt-0.5 truncate text-xs text-fg-3">{CATEGORY_META[a.category].label}{a.institution ? ` · ${a.institution}` : ""}{isPartial(a) && <span className="text-gold"> · חלקנו {shareLabel(a.holding_pct)}</span>}</div>
                    </div>
                    {a.currency !== "ILS" && <Badge tone="primary">{a.currency}</Badge>}
                    {a.status === "closed" && <Badge>סגור</Badge>}
                  </div>
                  <div className="mt-4 flex items-end justify-between gap-2">
                    <div>
                      <div className="text-xl font-bold"><Money value={l.attributed ?? l.value_ils} animate={false} /></div>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5"><Delta value={change} size="xs" compact />{statusTag(l)}</div>
                    </div>
                    <Sparkline data={history.get(a.id) ?? []} color={accountColor(a)} width={96} height={38} />
                  </div>
                  <div className="mt-3 flex items-center justify-between border-t border-line pt-2.5 text-[11px] text-fg-3">
                    <span>{LIQUIDITY_META[a.liquidity].label}</span>
                    <span>{l.as_of ? `עודכן ${relativeDays(l.age_days)}` : "לא עודכן"}</span>
                  </div>
                  {view !== "household" && l.share < 1 && <div className="mt-1 text-[11px] text-fg-3">חלקך: {fmtPct(l.share * 100, { digits: 0 })}</div>}
                </Link>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <Card>
          <Table>
            <thead><tr><th>חשבון</th><th>קטגוריה</th><th><span className="inline-flex items-center gap-1">שווי <ArrowUpDown className="h-3 w-3" /></span></th><th>שינוי בתקופה</th><th>שיעור</th><th>נזילות</th><th>עודכן</th><th>מקור</th></tr></thead>
            <tbody>
              {rows.map(({ l, change }) => (
                <tr key={l.account.id}>
                  <td><Link href={`/accounts/${l.account.id}`} className="flex items-center gap-2.5 font-medium hover:text-primary"><AccountIcon account={l.account} size={30} />{l.account.name}</Link></td>
                  <td className="text-fg-2">{CATEGORY_META[l.account.category].label}</td>
                  <td className="font-semibold"><Money value={l.attributed ?? l.value_ils} animate={false} /></td>
                  <td><Delta value={change} size="xs" compact /></td>
                  <td className="num text-fg-3">{fmtPct(((l.attributed ?? 0) / (total || 1)) * 100, { digits: 1 })}</td>
                  <td className="text-fg-3">{LIQUIDITY_META[l.account.liquidity].label}</td>
                  <td className="num text-fg-3">{fmtDate(l.as_of)}</td>
                  <td>{statusTag(l)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </Card>
      )}
    </div>
  );
}
