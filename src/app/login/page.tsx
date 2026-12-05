"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { motion } from "motion/react";
import { LogIn, FlaskConical, KeyRound, ShieldCheck, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Field } from "@/components/ui/primitives";
import { Logo } from "@/components/shell/logo";
import { isSupabaseConfigured } from "@/lib/env";
import { supabaseBrowser } from "@/lib/supabase/client";

export default function LoginPage() {
  const router = useRouter();
  const configured = isSupabaseConfigured();
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [mode, setMode] = React.useState<"login" | "reset">("login");
  const [error, setError] = React.useState<string | null>(null);

  const next = () => (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("next") : null) || "/";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!configured) return;
    setBusy(true);
    const sb = supabaseBrowser();
    if (mode === "login") {
      const { error } = await sb.auth.signInWithPassword({ email: email.trim(), password });
      setBusy(false);
      // Deliberately generic: don't reveal whether the email exists.
      if (error) { setError("פרטי ההתחברות שגויים או שהחשבון אינו קיים"); return; }
      document.cookie = "fw_demo=; path=/; max-age=0";
      router.replace(next());
    } else {
      await sb.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${window.location.origin}/auth/callback?next=${encodeURIComponent("/auth/accept?reset=1")}` });
      setBusy(false);
      toast.success("אם הכתובת רשומה במערכת, נשלח אליה קישור לאיפוס סיסמה");
      setMode("login");
    }
  };

  const demo = () => {
    document.cookie = "fw_demo=1; path=/; max-age=2592000; samesite=lax";
    router.replace("/");
  };

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden p-4">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-primary/20 blur-[120px]" />
      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.45 }} className="card relative w-full max-w-md p-8">
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <Logo size={60} />
          <div>
            <h1 className="text-2xl font-bold tracking-wide">FAMILY WEALTH</h1>
            <p className="mt-1 text-sm text-fg-3">ניהול ההון המשפחתי · מתן ולירון</p>
          </div>
        </div>

        {!configured && (
          <div className="mb-5 flex gap-3 rounded-2xl border border-gold/30 bg-gold/10 p-4 text-sm text-fg-2">
            <AlertTriangle className="h-5 w-5 shrink-0 text-gold" />
            <div>מסד הנתונים (Supabase) עדיין לא חובר לסביבה זו, ולכן אין אפשרות להתחבר. ניתן לצפות במצב הדגמה עם נתונים פיקטיביים. הוראות החיבור: <span className="num">docs/SETUP_HE.md</span>.</div>
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <Field label="אימייל"><Input type="email" autoComplete="email" dir="ltr" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={!configured} /></Field>
          {mode === "login" && <Field label="סיסמה"><Input type="password" autoComplete="current-password" dir="ltr" required value={password} onChange={(e) => setPassword(e.target.value)} disabled={!configured} /></Field>}
          {error && <p role="alert" className="text-sm text-loss">{error}</p>}
          <Button type="submit" className="w-full" size="lg" loading={busy} disabled={!configured}>
            {mode === "login" ? <><LogIn className="h-4 w-4" />התחברות</> : <><KeyRound className="h-4 w-4" />שליחת קישור איפוס</>}
          </Button>
          <button type="button" className="w-full text-center text-sm text-fg-3 hover:text-fg disabled:opacity-40" disabled={!configured} onClick={() => setMode(mode === "login" ? "reset" : "login")}>
            {mode === "login" ? "שכחתי סיסמה" : "חזרה להתחברות"}
          </button>
        </form>

        <div className="my-6 flex items-center gap-3 text-xs text-fg-3"><span className="h-px flex-1 bg-line" />או<span className="h-px flex-1 bg-line" /></div>
        <Button variant="secondary" className="w-full" onClick={demo}><FlaskConical className="h-4 w-4 text-gold" />כניסה למצב הדגמה (נתונים פיקטיביים)</Button>
        <p className="mt-6 flex items-center justify-center gap-1.5 text-center text-xs text-fg-3"><ShieldCheck className="h-3.5 w-3.5" />אין הרשמה ציבורית. הצטרפות בהזמנה בלבד.</p>
      </motion.div>
    </main>
  );
}
