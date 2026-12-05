import { Landmark, Banknote, PiggyBank, LineChart, Layers, ShieldCheck, GraduationCap, Building2, Car, Briefcase, Bitcoin, Gem, Home, HandCoins, CreditCard, Users, FileText, Target, Trophy, Plane, Baby, Rocket, Umbrella, Heart, Star, Wallet, type LucideIcon } from "lucide-react";
import { CATEGORY_META } from "@/lib/domain/meta";
import type { Account } from "@/lib/domain/types";

export const ICONS: Record<string, LucideIcon> = { Landmark, Banknote, PiggyBank, LineChart, Layers, ShieldCheck, GraduationCap, Building2, Car, Briefcase, Bitcoin, Gem, Home, HandCoins, CreditCard, Users, FileText, Target, Trophy, Plane, Baby, Rocket, Umbrella, Heart, Star, Wallet };
export const GOAL_ICONS = ["Target", "ShieldCheck", "Home", "Car", "Plane", "Baby", "Trophy", "Rocket", "Umbrella", "Heart", "Star", "GraduationCap"];

export function Icon({ name, className }: { name: string; className?: string }) {
  const C = ICONS[name] ?? Wallet;
  return <C className={className} />;
}

export function accountColor(a: Pick<Account, "color" | "category">) {
  return a.color || CATEGORY_META[a.category].color;
}

export function AccountIcon({ account, size = 36 }: { account: Pick<Account, "color" | "category" | "icon">; size?: number }) {
  const color = accountColor(account);
  return (
    <span className="flex shrink-0 items-center justify-center rounded-xl" style={{ width: size, height: size, background: `color-mix(in srgb, ${color} 16%, transparent)`, color }}>
      <Icon name={account.icon || CATEGORY_META[account.category].icon} className="h-[45%] w-[45%]" />
    </span>
  );
}
