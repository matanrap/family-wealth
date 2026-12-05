"use client";
import * as React from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowRight, Plus, Search, RefreshCcw, Coins, Layers, Receipt, Globe2, Settings2, LineChart, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useWealth } from "@/components/providers/store";
import { Card, CardHeader, Button, Badge, Table, Input, Select, Field, EmptyState, Segmented } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/dialog";
import { Money, Delta, DataTag } from "@/components/ui/money";
import { AccountIcon } from "@/components/ui/icon";
import { Chart, useChartTheme } from "@/components/charts/chart";
import { donutOption, lineOption } from "@/components/charts/presets";
import { SplitBar, Stat, FreshTag } from "@/components/features/widgets";
import { SECURITY_TYPE_META, TX_META, currencyColor } from "@/lib/domain/meta";
import { valuePortfolioLive, accountValueAt, fxRateAt, lastOnOrBefore } from "@/lib/finance/valuation";
import { applyTransaction, PortfolioError } from "@/lib/finance/portfolio";
import { fxAttribution } from "@/lib/finance/fx";
import { seriesDates } from "@/lib/utils/dates";
import { fmtDate, fmtDateTime, fmtMoney, fmtPct, parseAmount, uid } from "@/lib/utils/format";
import type { Transaction, TxType, Security } from "@/lib/domain/types";

const TX_TYPES: TxType[] = ["buy", "sell", "deposit", "withdrawal", "dividend", "interest", "fee", "management_fee", "tax", "fx_conversion", "split"];

export default function PortfolioPage() {
  const { id } = useParams<{ id: string }>();
  const w = useWealth();
  const t = useChartTheme();
  const { live, today, index, range } = w;
  const account = live.accounts.find((a) => a.id === id);
  const [txOpen, setTxOpen] = React.useState(false);
  const [searchOpen, setSearchOpen] = React.useState(false);
  const [refreshing, setRefreshing] = React.useState(false);

  if (!account) return <Card><EmptyState icon={<LineChart className="h-6 w-6" />} title="התיק לא נמצא" action={<Link href="/investments"><Button variant="secondary">חזרה</Button></Link>} /></Card>;
  const advanced = account.portfolio_mode === "advanced";
  const cur = accountValueAt(account, today, index);
  const pl = advanced ? valuePortfolioLive(account.id, live, today) : null;
  const dates = seriesDates(range.from, today);
  const hist = dates.map((d) => accountValueAt(account, d, index));
  const histOpt = lineOption(t, dates, [
    { name: "מושקע", color: "#6366F1", data: hist.map((h) => h.value_ils === null ? null : h.invested_ils), area: true, stack: "p" },
    { name: "מזומן", color: "#06B6D4", data: hist.map((h) => h.value_ils === null ? null : h.cash_ils), area: true, stack: "p" },
  ], { legend: true });
  const txs = live.transactions.filter((x) => x.account_id === account.id || x.source_account_id === account.id || x.target_account_id === account.id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at.localeCompare(a.created_at));

  const refresh = async () => { setRefreshing(true); const r = await w.repo.refreshPrices(); setRefreshing(false); r.ok ? (toast.success(r.message), await w.actions.reload()) : toast.info(r.message); };
  const switchMode = () => w.actions.upsert("accounts", [{ ...account, portfolio_mode: advanced ? "simple" : "advanced" }], advanced ? "התיק עבר למצב פשוט" : "התיק עבר למצב מתקדם");

  // FX attribution per foreign position (quantity held constant over the period — labelled as such)
  const fxRows = (pl?.positions ?? []).filter((p) => p.security && p.security.currency !== "ILS" && p.price !== null).map((p) => {
    const sec = p.security!;
    const ph = lastOnOrBefore(live.price_history.filter((x) => x.security_id === sec.id).sort((a, b) => a.date.localeCompare(b.date)), range.from, (x) => x.date);
    const r0 = fxRateAt(live.fx_rates, sec.currency, range.from, live.settings.fx_source)?.rate;
    const r1 = p.fx;
    if (!ph || !r0 || !r1) return { p, a: null };
    return { p, a: fxAttribution(ph.close * p.holding.quantity, p.price! * p.holding.quantity, 0, r0, r1) };
  });

  return (
    <div className="space-y-5">
      <Link href="/investments" className="inline-flex items-center gap-1 text-sm text-fg-3 hover:text-fg"><ArrowRight className="h-4 w-4" />תיקי השקעות</Link>
      <Card className="p-6">
        <div className="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex items-center gap-4">
            <AccountIcon account={account} size={54} />
            <div>
              <div className="flex items-center gap-2"><h1 className="text-2xl font-bold">{account.name}</h1><Badge tone={advanced ? "violet" : "neutral"}>{advanced ? "מצב מתקדם" : "מצב פשוט"}</Badge></div>
              <div className="mt-1 text-sm text-fg-3">{account.institution ?? "תיק השקעות"}{pl?.as_of && <> · מחירים נכון ל-<span className="num">{fmtDateTime(pl.as_of)}</span></>}</div>
            </div>
          </div>
          <div className="text-3xl font-extrabold"><Money value={pl ? pl.value_ils : cur.value_ils} /></div>
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {advanced && <Button onClick={() => setTxOpen(true)}><Plus className="h-4 w-4" />פעולה חדשה</Button>}
          {advanced && <Button variant="secondary" onClick={() => setSearchOpen(true)}><Search className="h-4 w-4" />הוספת נייר ערך</Button>}
          {advanced && <Button variant="secondary" onClick={refresh} loading={refreshing}><RefreshCcw className="h-4 w-4" />רענון מחירים</Button>}
          {!advanced && <Button onClick={w.ui.openQuickUpdate}>עדכון שווי ורכיבים</Button>}
          <Button variant="ghost" onClick={switchMode}><Settings2 className="h-4 w-4" />{advanced ? "מעבר למצב פשוט" : "מעבר למצב מתקדם"}</Button>
        </div>
        {pl && (pl.missing_prices > 0 || pl.missing_fx.length > 0) && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-gold/10 px-3 py-2 text-xs text-fg-2"><AlertTriangle className="h-4 w-4 text-gold" />{pl.missing_prices > 0 && `${pl.missing_prices} ניירות ללא מחיר — לא נכללו בשווי. `}{pl.missing_fx.length > 0 && `חסר שער עבור ${pl.missing_fx.join(", ")}.`}</div>
        )}
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="מושקע בניירות ערך" value={<Money value={pl ? pl.invested_ils : cur.invested_ils} />} />
        <Stat label="מזומן בתיק" value={<Money value={pl ? pl.cash_ils : cur.cash_ils} />} sub={account.cash_target_pct !== null ? `יעד מקסימלי: ${account.cash_target_pct}%` : undefined} />
        <Stat label="שיעור מזומן" value={<span className="num">{fmtPct(((pl ? pl.cash_ils : cur.cash_ils) / ((pl ? pl.value_ils : cur.value_ils) || 1)) * 100, { digits: 1 })}</span>} />
        <Stat label="רווח לא ממומש" value={pl ? <Delta value={pl.positions.reduce((s, p) => s + ((p.value_ils ?? 0) - (p.cost_ils ?? 0)), 0)} size="md" /> : <span className="text-sm text-fg-3">זמין במצב מתקדם</span>} sub={pl ? "בשקלים, לפי שער נוכחי" : undefined} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader title="מזומן ומושקע לאורך זמן" icon={<Layers className="h-4 w-4" />} />
          <div className="p-4 pt-2"><Chart option={histOpt} height={280} ariaLabel="מזומן ומושקע לאורך זמן" /></div>
        </Card>
        <Card>
          <CardHeader title="מזומן לפי מטבע" icon={<Coins className="h-4 w-4" />} />
          <div className="space-y-3 p-5">
            {(pl?.cash_breakdown ?? (cur.snapshot?.cash_breakdown ?? []).map((c) => ({ currency: c.currency, amount: c.amount, fx_rate: c.fx_rate, ils: c.amount * c.fx_rate }))).map((c) => (
              <div key={c.currency} className="flex items-center justify-between rounded-xl border border-line p-3">
                <span className="flex items-center gap-2"><i className="h-2.5 w-2.5 rounded-full" style={{ background: currencyColor(c.currency) }} />{c.currency}</span>
                <span className="text-left"><span className="num block font-semibold">{fmtMoney(c.amount, { currency: c.currency })}</span><span className="num text-[11px] text-fg-3">{fmtMoney(c.ils)} · {c.fx_rate.toFixed(4)}</span></span>
              </div>
            ))}
            {pl && <SplitBar parts={[{ label: "מושקע", value: pl.invested_ils, color: "#6366F1" }, { label: "מזומן", value: pl.cash_ils, color: "#06B6D4" }]} />}
            {!pl && !cur.snapshot?.cash_breakdown && <p className="text-sm text-fg-3">פירוט מזומן לפי מטבע מוזן בעדכון היתרות.</p>}
          </div>
        </Card>
      </div>

      {pl && (
        <>
          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <Card>
              <CardHeader title="פוזיציות" icon={<LineChart className="h-4 w-4" />} />
              <Table className="mt-2">
                <thead><tr><th>נייר</th><th>כמות</th><th>עלות ממוצעת</th><th>מחיר</th><th>שווי ₪</th><th>רווח לא ממומש</th><th>ממומש</th><th>דיבידנדים</th><th>משקל</th><th>מחיר</th></tr></thead>
                <tbody>
                  {pl.positions.map((p) => (
                    <tr key={p.holding.id}>
                      <td><div className="font-semibold">{p.security?.symbol}</div><div className="max-w-[180px] truncate text-[11px] text-fg-3">{p.security?.name} · {p.security?.exchange}</div></td>
                      <td className="num">{p.holding.quantity.toLocaleString("he-IL")}</td>
                      <td className="num">{fmtMoney(p.holding.avg_cost, { currency: p.security?.currency, digits: 2 })}</td>
                      <td className="num">{p.price === null ? "—" : fmtMoney(p.price, { currency: p.security?.currency, digits: 2 })}</td>
                      <td className="num font-medium">{fmtMoney(p.value_ils)}</td>
                      <td>{p.unrealized_local !== null ? <div className="flex flex-col items-start gap-0.5"><span className={`num text-xs ${p.unrealized_local >= 0 ? "text-gain" : "text-loss"}`}>{fmtMoney(p.unrealized_local, { currency: p.security?.currency, sign: true })}</span><Delta pct={p.unrealized_pct} size="xs" /></div> : "—"}</td>
                      <td className="num text-xs">{fmtMoney(p.holding.realized_pnl, { currency: p.security?.currency, sign: true })}</td>
                      <td className="num text-xs">{fmtMoney(p.holding.dividends, { currency: p.security?.currency })}</td>
                      <td className="num text-fg-3">{fmtPct(p.weight, { digits: 1 })}</td>
                      <td><FreshTag f={p.freshness} time={p.price_time} /></td>
                    </tr>
                  ))}
                </tbody>
              </Table>
              {!pl.positions.length && <EmptyState icon={<Search className="h-6 w-6" />} title="אין פוזיציות" body="הוסיפו נייר ערך ורשמו קנייה." className="py-8" />}
            </Card>
            <Card>
              <CardHeader title="הרכב התיק" icon={<Layers className="h-4 w-4" />} />
              <div className="p-4"><Chart height={300} ariaLabel="הרכב התיק" option={donutOption(t, [
                ...pl.positions.filter((p) => (p.value_ils ?? 0) > 0).map((p) => ({ name: p.security?.symbol ?? "?", value: p.value_ils!, color: SECURITY_TYPE_META[p.security?.type ?? "other"].color })),
                { name: "מזומן", value: pl.cash_ils, color: "#06B6D4" },
              ].map((s, i) => ({ ...s, color: s.name === "מזומן" ? s.color : ["#6366F1", "#3B82F6", "#8B5CF6", "#14B8A6", "#F59E0B", "#EC4899", "#84CC16", "#FB923C"][i % 8] })), { centerLabel: "שווי", centerValue: fmtMoney(pl.value_ils, { compact: true }) })} /></div>
            </Card>
          </div>

          {fxRows.length > 0 && (
            <Card>
              <CardHeader title="ייחוס מטבע — מחיר מול שער" subtitle="מאז תחילת התקופה, בהנחת כמות קבועה. סכום הרכיבים = השינוי בשקלים." icon={<Globe2 className="h-4 w-4" />} />
              <Table className="mt-2">
                <thead><tr><th>נייר</th><th>תשואה במטבע המקור</th><th>השפעת מחיר ₪</th><th>השפעת שער ₪</th><th>אינטראקציה ₪</th><th>שינוי כולל ₪</th><th>תשואה בשקלים</th></tr></thead>
                <tbody>
                  {fxRows.map(({ p, a }) => (
                    <tr key={p.holding.id}>
                      <td className="font-medium">{p.security?.symbol} <span className="text-[11px] text-fg-3">{p.security?.currency}</span></td>
                      {a ? <>
                        <td><Delta pct={a.returnLocal === null ? null : a.returnLocal * 100} size="xs" /></td>
                        <td className="num">{fmtMoney(a.priceEffect, { sign: true })}</td>
                        <td className="num">{fmtMoney(a.currencyEffect, { sign: true })}</td>
                        <td className="num text-fg-3">{fmtMoney(a.interaction, { sign: true })}</td>
                        <td className="num font-semibold">{fmtMoney(a.totalChangeIls, { sign: true })}</td>
                        <td><Delta pct={a.returnIls === null ? null : a.returnIls * 100} size="xs" /></td>
                      </> : <td colSpan={6} className="text-xs text-fg-3">אין מחיר היסטורי או שער לתחילת התקופה</td>}
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          )}
        </>
      )}

      <Card>
        <CardHeader title="פעולות בתיק" icon={<Receipt className="h-4 w-4" />} />
        <Table className="mt-2">
          <thead><tr><th>תאריך</th><th>פעולה</th><th>נייר</th><th>כמות</th><th>מחיר</th><th>סכום</th><th>עמלה</th><th>הערה</th></tr></thead>
          <tbody>
            {txs.slice(0, 60).map((x) => (
              <tr key={x.id}>
                <td className="num">{fmtDate(x.date)}</td>
                <td><Badge tone={x.type === "buy" ? "primary" : x.type === "sell" ? "gold" : TX_META[x.type]?.external ? "gain" : "neutral"}>{TX_META[x.type]?.label ?? x.type}</Badge></td>
                <td>{live.securities.find((s) => s.id === x.security_id)?.symbol ?? "—"}</td>
                <td className="num">{x.quantity ?? "—"}</td>
                <td className="num">{x.price !== null ? fmtMoney(x.price, { currency: x.currency, digits: 2 }) : "—"}</td>
                <td className="num font-medium">{fmtMoney(x.amount, { currency: x.currency })}</td>
                <td className="num text-fg-3">{x.fee ? fmtMoney(x.fee, { currency: x.currency, digits: 2 }) : "—"}</td>
                <td className="max-w-[200px] truncate text-xs text-fg-3">{x.notes}</td>
              </tr>
            ))}
          </tbody>
        </Table>
        {!txs.length && <EmptyState icon={<Receipt className="h-6 w-6" />} title="אין פעולות" className="py-8" />}
      </Card>

      {txOpen && <TxDialog portfolioId={account.id} onClose={() => setTxOpen(false)} />}
      {searchOpen && <SecuritySearch onClose={() => setSearchOpen(false)} onPicked={() => { setSearchOpen(false); setTxOpen(true); }} />}
    </div>
  );
}

function TxDialog({ portfolioId, onClose }: { portfolioId: string; onClose: () => void }) {
  const w = useWealth();
  const { live } = w;
  const held = new Set(live.holdings.filter((h) => h.portfolio_id === portfolioId).map((h) => h.security_id));
  const secs = [...live.securities].sort((a, b) => Number(held.has(b.id)) - Number(held.has(a.id)) || a.symbol.localeCompare(b.symbol));
  const [type, setType] = React.useState<TxType>("buy");
  const [date, setDate] = React.useState(w.today);
  const [secId, setSecId] = React.useState(secs[0]?.id ?? "");
  const [qty, setQty] = React.useState("");
  const [price, setPrice] = React.useState("");
  const [fee, setFee] = React.useState("");
  const [amount, setAmount] = React.useState("");
  const [currency, setCurrency] = React.useState("ILS");
  const [toCurrency, setToCurrency] = React.useState("USD");
  const [toAmount, setToAmount] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const sec: Security | undefined = live.securities.find((s) => s.id === secId);
  const trade = type === "buy" || type === "sell";
  const needsSec = trade || type === "split" || type === "dividend";
  const ccy = trade ? sec?.currency ?? "ILS" : type === "dividend" ? sec?.currency ?? currency : currency;
  const q = parseAmount(qty), p = parseAmount(price), f = parseAmount(fee) ?? 0, amt = parseAmount(amount);
  const gross = trade && q !== null && p !== null ? q * p : amt;
  const fx = ccy === "ILS" ? 1 : fxRateAt(live.fx_rates, ccy, date, live.settings.fx_source)?.rate ?? null;
  const mp = sec ? live.prices.find((x) => x.security_id === sec.id) : undefined;

  const save = async () => {
    if (gross === null && type !== "split") return toast.error("חסר סכום");
    if (fx === null) return toast.error(`אין שער ${ccy} לתאריך זה`);
    const tx: Transaction = {
      id: uid(), household_id: live.household.id, date, type, amount: type === "split" ? 0 : Math.abs(gross ?? 0), currency: ccy, fx_rate: fx, amount_ils: Math.round(Math.abs(gross ?? 0) * fx * 100) / 100,
      account_id: portfolioId, source_account_id: type === "withdrawal" ? portfolioId : null, target_account_id: type === "deposit" ? portfolioId : null, liability_id: null,
      security_id: needsSec ? secId : null, quantity: trade || type === "split" ? q : null, price: trade ? p : null, fee: f || null, interest_part: null,
      to_currency: type === "fx_conversion" ? toCurrency : null, to_amount: type === "fx_conversion" ? parseAmount(toAmount) : null, notes: null, created_at: new Date().toISOString(),
    };
    try {
      const state = applyTransaction({ holdings: live.holdings.filter((h) => h.portfolio_id === portfolioId), cash: live.cash_balances.filter((c) => c.portfolio_id === portfolioId) }, tx, portfolioId, sec);
      const touchedH = state.holdings.filter((h) => h.security_id === tx.security_id);
      const touchedC = state.cash.filter((c) => [tx.currency, tx.to_currency].includes(c.currency));
      setBusy(true);
      const ok = await w.actions.applyTx(tx, touchedH, touchedC);
      setBusy(false);
      if (ok) onClose();
    } catch (e) {
      toast.error(e instanceof PortfolioError ? e.message : "הפעולה נכשלה");
    }
  };

  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="פעולה בתיק" description="הפעולה מעדכנת את הפוזיציות והמזומן באופן אטומי" size="md" icon={<Receipt className="h-5 w-5" />}
      footer={<><Button variant="ghost" onClick={onClose}>ביטול</Button><Button onClick={save} loading={busy}>רישום הפעולה</Button></>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="סוג פעולה"><Select value={type} onChange={(e) => setType(e.target.value as TxType)}>{TX_TYPES.map((x) => <option key={x} value={x}>{TX_META[x].label}</option>)}</Select></Field>
        <Field label="תאריך"><Input type="date" dir="ltr" value={date} max={w.today} onChange={(e) => setDate(e.target.value)} /></Field>
        {needsSec && <Field label="נייר ערך" className="sm:col-span-2"><Select value={secId} onChange={(e) => setSecId(e.target.value)}>{secs.map((s) => <option key={s.id} value={s.id}>{s.symbol} · {s.name}{held.has(s.id) ? " (מוחזק)" : ""}</option>)}</Select></Field>}
        {(trade || type === "split") && <Field label={type === "split" ? "יחס פיצול (למשל 2 = 2:1)" : "כמות"}><Input inputMode="decimal" dir="ltr" className="num" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>}
        {trade && <Field label={`מחיר ליחידה (${ccy})`} hint={mp ? `מחיר אחרון: ${mp.price.toFixed(2)} · ${mp.freshness === "close" ? "סגירה" : "מושהה"}` : undefined}><Input inputMode="decimal" dir="ltr" className="num" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>}
        {trade && <Field label={`עמלה (${ccy})`}><Input inputMode="decimal" dir="ltr" className="num" value={fee} onChange={(e) => setFee(e.target.value)} /></Field>}
        {!trade && type !== "split" && <Field label="סכום"><Input inputMode="decimal" dir="ltr" className="num" value={amount} onChange={(e) => setAmount(e.target.value)} /></Field>}
        {!trade && type !== "split" && type !== "dividend" && <Field label="מטבע"><Select value={currency} onChange={(e) => setCurrency(e.target.value)}>{["ILS", "USD", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}</Select></Field>}
        {type === "fx_conversion" && <><Field label="מטבע יעד"><Select value={toCurrency} onChange={(e) => setToCurrency(e.target.value)}>{["USD", "ILS", "EUR", "GBP"].map((c) => <option key={c}>{c}</option>)}</Select></Field><Field label="סכום שהתקבל"><Input inputMode="decimal" dir="ltr" className="num" value={toAmount} onChange={(e) => setToAmount(e.target.value)} /></Field></>}
      </div>
      {gross !== null && fx !== null && type !== "split" && (
        <div className="mt-5 rounded-2xl bg-surface-2/60 p-4 text-sm">
          <div className="flex justify-between"><span className="text-fg-3">סכום</span><span className="num font-semibold">{fmtMoney(gross, { currency: ccy })}</span></div>
          {ccy !== "ILS" && <div className="flex justify-between"><span className="text-fg-3">בשקלים (שער {fx.toFixed(4)})</span><span className="num">{fmtMoney(gross * fx)}</span></div>}
          {trade && <p className="mt-2 text-xs text-fg-3">{type === "buy" ? "קנייה מעבירה מזומן לניירות ערך — שווי התיק לא משתנה מלבד העמלה. אין זו הפקדה חיצונית." : "מכירה מעבירה ניירות ערך למזומן — אין זו משיכה מהתיק."}</p>}
          {(type === "deposit" || type === "withdrawal") && <p className="mt-2 text-xs text-fg-3">{type === "deposit" ? "הפקדה חיצונית — לא תיחשב כתשואה." : "משיכה חיצונית — לא תיחשב כהפסד."}</p>}
        </div>
      )}
    </Modal>
  );
}

function SecuritySearch({ onClose, onPicked }: { onClose: () => void; onPicked: () => void }) {
  const w = useWealth();
  const [q, setQ] = React.useState("");
  const [res, setRes] = React.useState<Awaited<ReturnType<typeof w.repo.searchSecurities>> | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [adding, setAdding] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (q.trim().length < 2) { setRes(null); return; }
    const h = setTimeout(async () => { setLoading(true); setRes(await w.repo.searchSecurities(q.trim())); setLoading(false); }, 450);
    return () => clearTimeout(h);
  }, [q, w.repo]);
  const add = async (m: NonNullable<typeof res>["results"][number]) => {
    setAdding(m.symbol + m.mic_code);
    try {
      const r = await w.repo.addSecurity(m);
      if (w.mode === "cloud") await w.actions.reload();
      toast.success(`${r.security.symbol} נוסף`, { description: r.price ? `מחיר: ${r.price.price} ${r.security.currency}` : "המחיר יתעדכן בסנכרון הבא" });
      onPicked();
    } catch (e) { toast.error("ההוספה נכשלה", { description: e instanceof Error ? e.message : String(e) }); }
    setAdding(null);
  };
  return (
    <Modal open onOpenChange={(o) => !o && onClose()} title="חיפוש נייר ערך" description="חיפוש לפי סימול או שם (Twelve Data). נשלח לספק רק טקסט החיפוש." size="md" icon={<Search className="h-5 w-5" />}>
      <Input autoFocus placeholder="לדוגמה: VOO, TEVA, Apple" dir="ltr" value={q} onChange={(e) => setQ(e.target.value)} />
      {res?.warning && <p className="mt-3 rounded-xl bg-gold/10 p-3 text-xs text-fg-2">{res.warning}</p>}
      {res?.error && <p className="mt-3 rounded-xl bg-loss/10 p-3 text-xs text-loss">{res.error}</p>}
      <ul className="mt-3 space-y-1.5">
        {loading && [0, 1, 2].map((i) => <li key={i} className="skeleton h-14 rounded-xl" />)}
        {!loading && res?.results.map((m) => (
          <li key={m.symbol + m.mic_code}>
            <button onClick={() => add(m)} disabled={!!adding} className="flex w-full items-center gap-3 rounded-xl border border-line p-3 text-right transition hover:border-primary/50 hover:bg-surface-2">
              <div className="flex h-10 w-14 items-center justify-center rounded-lg bg-primary-soft text-xs font-bold text-primary">{m.symbol}</div>
              <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium" dir="ltr">{m.name}</div><div className="text-[11px] text-fg-3">{m.exchange} · {m.currency} · {m.country ?? ""} · {m.type}</div></div>
              {adding === m.symbol + m.mic_code ? <RefreshCcw className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 text-fg-3" />}
            </button>
          </li>
        ))}
        {!loading && res && !res.results.length && <li className="p-6 text-center text-sm text-fg-3">לא נמצאו תוצאות</li>}
      </ul>
    </Modal>
  );
}
