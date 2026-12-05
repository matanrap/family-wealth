"use client";
import Link from "next/link";
import { AlertTriangle, Info, PartyPopper, TrendingUp, AlertOctagon, ChevronLeft } from "lucide-react";
import type { Insight } from "@/lib/finance/analytics";
import { cn } from "@/lib/utils/format";
import { EmptyState } from "@/components/ui/primitives";

const ICON = { info: Info, positive: TrendingUp, warning: AlertTriangle, critical: AlertOctagon, milestone: PartyPopper };
const TONE = { info: "text-sky-400 bg-sky-400/10", positive: "text-gain bg-gain/10", warning: "text-gold bg-gold/10", critical: "text-loss bg-loss/10", milestone: "text-violet-400 bg-violet-400/10" };

export function InsightList({ items, compact, limit }: { items: Insight[]; compact?: boolean; limit?: number }) {
  if (!items.length) return <EmptyState icon={<Info className="h-6 w-6" />} title="אין תובנות כרגע" body="תובנות מחושבות מתוך הנתונים שלכם יופיעו כאן." className="py-8" />;
  return (
    <ul className="space-y-1.5">
      {items.slice(0, limit).map((i, k) => {
        const Icon = ICON[i.level];
        const body = (
          <div className={cn("group flex items-start gap-3 rounded-xl p-3 transition hover:bg-surface-2", !compact && "border border-line")} style={{ animation: `rise .4s ${k * 0.04}s both` }}>
            <div className={cn("flex h-8 w-8 shrink-0 items-center justify-center rounded-lg", TONE[i.level])}><Icon className="h-4 w-4" /></div>
            <div className="min-w-0 flex-1">
              <div className="text-sm font-medium text-fg">{i.title}</div>
              <div className="mt-0.5 text-xs leading-relaxed text-fg-3">{i.body}</div>
            </div>
            {i.href && <ChevronLeft className="mt-1 h-4 w-4 shrink-0 text-fg-3 opacity-0 transition group-hover:opacity-100" />}
          </div>
        );
        return <li key={i.id}>{i.href ? <Link href={i.href}>{body}</Link> : body}</li>;
      })}
    </ul>
  );
}
