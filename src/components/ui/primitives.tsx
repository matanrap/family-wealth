"use client";
import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils/format";

/* --------------------------------------------------------------- Button */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-200 disabled:pointer-events-none disabled:opacity-50 active:scale-[0.97] select-none",
  {
    variants: {
      variant: {
        primary: "bg-primary text-white shadow-[0_8px_24px_-8px_var(--primary)] hover:brightness-110",
        gain: "bg-gain text-white shadow-[0_8px_24px_-8px_var(--gain)] hover:brightness-110",
        secondary: "bg-surface-2 text-fg border border-line hover:border-line-strong hover:bg-surface-3",
        ghost: "text-fg-2 hover:text-fg hover:bg-surface-2",
        danger: "bg-loss/10 text-loss border border-loss/30 hover:bg-loss/20",
        outline: "border border-line-strong text-fg hover:bg-surface-2",
      },
      size: { sm: "h-8 px-3 text-xs", md: "h-10 px-4", lg: "h-12 px-6 text-base", icon: "h-10 w-10", iconSm: "h-8 w-8" },
    },
    defaultVariants: { variant: "primary", size: "md" },
  },
);

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean;
}
export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(({ className, variant, size, loading, children, ...p }, ref) => (
  <button ref={ref} className={cn(buttonVariants({ variant, size }), className)} {...p} disabled={p.disabled || loading}>
    {loading && <Loader2 className="h-4 w-4 animate-spin" />}
    {children}
  </button>
));
Button.displayName = "Button";

/* --------------------------------------------------------------- Card */
export function Card({ className, hover, ...p }: React.HTMLAttributes<HTMLDivElement> & { hover?: boolean }) {
  return <div className={cn("card", hover && "card-hover", className)} {...p} />;
}

export function CardHeader({ title, subtitle, icon, action, className }: { title: React.ReactNode; subtitle?: React.ReactNode; icon?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-start justify-between gap-3 px-5 pt-5", className)}>
      <div className="flex items-center gap-3 min-w-0">
        {icon && <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-surface-2 text-fg-2">{icon}</div>}
        <div className="min-w-0">
          <h3 className="text-[15px] font-semibold text-fg truncate">{title}</h3>
          {subtitle && <p className="mt-0.5 text-xs text-fg-3">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

/* --------------------------------------------------------------- Badge */
const badgeVariants = cva("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium border whitespace-nowrap", {
  variants: {
    tone: {
      neutral: "bg-surface-2 text-fg-2 border-line",
      gain: "bg-gain/10 text-gain border-gain/25",
      loss: "bg-loss/10 text-loss border-loss/25",
      gold: "bg-gold/10 text-gold border-gold/25",
      primary: "bg-primary-soft text-primary border-primary/25",
      violet: "bg-violet-500/10 text-violet-400 border-violet-500/25",
    },
  },
  defaultVariants: { tone: "neutral" },
});
export function Badge({ tone, className, ...p }: React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ tone }), className)} {...p} />;
}

/* --------------------------------------------------------------- Inputs */
const toNum = (v: unknown): number | null => {
  if (v === null || v === undefined) return null;
  const c = String(v).replace(/[,\s₪$€£%]/g, "").replace("−", "-");
  if (c === "" || c === "-" || c === ".") return null;
  const n = Number(c);
  return Number.isFinite(n) ? n : null;
};

/**
 * Text input. Decimal fields (inputMode="decimal") keep the user's draft text while
 * it still means the same number, so typing "7." or "0.0" or "-" isn't wiped out
 * by a parent that stores a number.
 */
export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(({ className, onChange, value, ...p }, ref) => {
  const decimal = p.inputMode === "decimal" && value !== undefined;
  const [draft, setDraft] = React.useState<string | null>(null);
  const shown = decimal && draft !== null && toNum(draft) === toNum(value) ? draft : value;
  return (
    <input
      {...p}
      ref={ref}
      className={cn(
        "h-10 w-full rounded-xl border border-line bg-surface-2 px-3 text-sm text-fg placeholder:text-fg-3 transition-all duration-200",
        "hover:border-line-strong focus:border-primary focus:bg-surface focus:shadow-[0_0_0_4px_var(--primary-soft)] outline-none",
        className,
      )}
      value={shown}
      onChange={(e) => { if (decimal) setDraft(e.target.value); onChange?.(e); }}
      onBlur={(e) => { if (decimal) setDraft(null); p.onBlur?.(e); }}
    />
  );
});
Input.displayName = "Input";

export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <select
    ref={ref}
    className={cn(
      "h-10 w-full appearance-none rounded-xl border border-line bg-surface-2 px-3 pl-8 text-sm text-fg transition-all outline-none",
      "hover:border-line-strong focus:border-primary focus:shadow-[0_0_0_4px_var(--primary-soft)]",
      "bg-[length:14px] bg-[left_10px_center] bg-no-repeat",
      className,
    )}
    style={{ backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2394A3B8' stroke-width='2'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" }}
    {...p}
  >
    {children}
  </select>
));
Select.displayName = "Select";

export function Textarea(p: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...p} className={cn("min-h-20 w-full rounded-xl border border-line bg-surface-2 p-3 text-sm text-fg outline-none focus:border-primary focus:shadow-[0_0_0_4px_var(--primary-soft)]", p.className)} />;
}

export function Field({ label, hint, error, children, className }: { label: React.ReactNode; hint?: React.ReactNode; error?: string | null; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block space-y-1.5", className)}>
      <span className="text-xs font-medium text-fg-2">{label}</span>
      {children}
      {error ? <span className="block text-xs text-loss">{error}</span> : hint ? <span className="block text-[11px] text-fg-3">{hint}</span> : null}
    </label>
  );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label?: React.ReactNode; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className="group inline-flex items-center gap-2.5 text-sm text-fg-2 disabled:opacity-50">
      <span className={cn("relative h-6 w-11 rounded-full transition-colors duration-300", checked ? "bg-primary" : "bg-surface-3")}>
        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all duration-300", checked ? "right-[22px]" : "right-0.5")} />
      </span>
      {label}
    </button>
  );
}

/* --------------------------------------------------------------- Segmented */
export function Segmented<T extends string>({ value, onChange, options, size = "md", className }: { value: T; onChange: (v: T) => void; options: { value: T; label: React.ReactNode }[]; size?: "sm" | "md"; className?: string }) {
  return (
    <div role="tablist" className={cn("relative inline-flex rounded-xl border border-line bg-surface-2 p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "relative z-10 rounded-lg font-medium transition-all duration-300 whitespace-nowrap",
            size === "sm" ? "px-2.5 py-1 text-xs" : "px-3.5 py-1.5 text-sm",
            value === o.value ? "bg-surface text-fg shadow-sm" : "text-fg-3 hover:text-fg-2",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* --------------------------------------------------------------- Progress */
export function Progress({ value, color = "var(--primary)", className, height = 8 }: { value: number; color?: string; className?: string; height?: number }) {
  const v = Math.max(0, Math.min(1, value));
  return (
    <div className={cn("w-full overflow-hidden rounded-full bg-surface-3", className)} style={{ height }} role="progressbar" aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-full rounded-full transition-[width] duration-[1200ms] ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: `${v * 100}%`, background: `linear-gradient(90deg, ${color}, color-mix(in srgb, ${color} 70%, white))` }} />
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} />;
}

export function EmptyState({ icon, title, body, action, className }: { icon: React.ReactNode; title: string; body?: React.ReactNode; action?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-3 px-6 py-12 text-center", className)}>
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/20 to-violet-500/20 text-primary">{icon}</div>
      <h4 className="text-base font-semibold text-fg">{title}</h4>
      {body && <p className="max-w-sm text-sm text-fg-3">{body}</p>}
      {action}
    </div>
  );
}

/** Section title used at the top of each page. */
export function PageHeader({ title, subtitle, actions, icon }: { title: string; subtitle?: React.ReactNode; actions?: React.ReactNode; icon?: React.ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="flex items-center gap-3">
        {icon && <div className="hidden h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/25 to-indigo-500/10 text-primary sm:flex">{icon}</div>}
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-fg sm:text-[28px]">{title}</h1>
          {subtitle && <p className="mt-1 text-sm text-fg-3">{subtitle}</p>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={cn("overflow-x-auto scrollbar-thin", className)}>
      <table className="w-full text-sm [&_th]:whitespace-nowrap [&_th]:px-4 [&_th]:py-3 [&_th]:text-right [&_th]:text-xs [&_th]:font-medium [&_th]:text-fg-3 [&_td]:px-4 [&_td]:py-3 [&_tbody_tr]:border-t [&_tbody_tr]:border-line [&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-surface-2/60">
        {children}
      </table>
    </div>
  );
}
