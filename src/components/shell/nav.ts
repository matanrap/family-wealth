import { LayoutDashboard, TrendingUp, Wallet, LineChart, ShieldCheck, CreditCard, PiggyBank, Target, Telescope, FileBarChart, Settings, Globe2, type LucideIcon } from "lucide-react";

export interface NavItem { href: string; label: string; short: string; icon: LucideIcon; group: "main" | "plan" | "system" }

export const NAV: NavItem[] = [
  { href: "/", label: "סקירה כללית", short: "סקירה", icon: LayoutDashboard, group: "main" },
  { href: "/net-worth", label: "ההון שלי", short: "הון", icon: TrendingUp, group: "main" },
  { href: "/accounts", label: "נכסים וחשבונות", short: "נכסים", icon: Wallet, group: "main" },
  { href: "/investments", label: "תיקי השקעות", short: "השקעות", icon: LineChart, group: "main" },
  { href: "/pension", label: "פנסיה והשתלמות", short: "פנסיה", icon: ShieldCheck, group: "main" },
  { href: "/liabilities", label: "התחייבויות והלוואות", short: "הלוואות", icon: CreditCard, group: "main" },
  { href: "/savings", label: "חיסכון וצמיחה חודשית", short: "חיסכון", icon: PiggyBank, group: "main" },
  { href: "/goals", label: "יעדים פיננסיים", short: "יעדים", icon: Target, group: "plan" },
  { href: "/forecast", label: "תחזיות וסימולטורים", short: "תחזיות", icon: Telescope, group: "plan" },
  { href: "/reports", label: "דוחות ואנליטיקה", short: "דוחות", icon: FileBarChart, group: "plan" },
  { href: "/market", label: "שווקים וכלכלה", short: "שווקים", icon: Globe2, group: "plan" },
  { href: "/settings", label: "הגדרות וגיבויים", short: "הגדרות", icon: Settings, group: "system" },
];

export const MOBILE_NAV = ["/", "/accounts", "/investments", "/savings"];
