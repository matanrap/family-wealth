"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { Check, KeyRound } from "lucide-react";
import { toast } from "sonner";
import { Button, Input, Field } from "@/components/ui/primitives";
import { Logo } from "@/components/shell/logo";
import { supabaseBrowser } from "@/lib/supabase/client";

/**
 * Landing page for partner invitations and password resets. Supabase puts the
 * session in the URL hash (implicit flow); the browser client picks it up.
 * For invitations we then call accept_invitation (server-validated token).
 */
export default function AcceptPage() {
  const router = useRouter();
  const [ready, setReady] = React.useState(false);
  const [err, setErr] = React.useState<string | null>(null);
  const [pw, setPw] = React.useState("");
  const [pw2, setPw2] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [invite, setInvite] = React.useState<string | null>(null);

  React.useEffect(() => {
    const sb = supabaseBrowser();
    const q = new URLSearchParams(window.location.search);
    setInvite(q.get("invite"));
    const check = async () => {
      // Links sent by the server (invite, admin recovery) use the implicit flow and
      // carry the session in the URL hash; the PKCE browser client ignores it.
      const h = new URLSearchParams(window.location.hash.slice(1));
      if (h.get("error_description")) { setErr("הקישור אינו תקף או שפג תוקפו. בקשו הזמנה או קישור איפוס חדש."); return; }
      const at = h.get("access_token"), rt = h.get("refresh_token");
      if (at && rt) {
        const { error } = await sb.auth.setSession({ access_token: at, refresh_token: rt });
        history.replaceState(null, "", window.location.pathname + window.location.search);
        if (!error) { setReady(true); return; }
      }
      const { data } = await sb.auth.getSession();
      if (data.session) setReady(true);
      else setErr("הקישור אינו תקף או שפג תוקפו. בקשו הזמנה או קישור איפוס חדש.");
    };
    const { data: sub } = sb.auth.onAuthStateChange((_e: string, s: unknown) => { if (s) { setReady(true); setErr(null); } });
    const t = setTimeout(check, 800);
    return () => { clearTimeout(t); sub.subscription.unsubscribe(); };
  }, []);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw.length < 10) { toast.error("הסיסמה חייבת להכיל לפחות 10 תווים"); return; }
    if (pw !== pw2) { toast.error("הסיסמאות אינן תואמות"); return; }
    setBusy(true);
    const sb = supabaseBrowser();
    const { error } = await sb.auth.updateUser({ password: pw });
    if (error) { setBusy(false); toast.error("עדכון הסיסמה נכשל", { description: error.message }); return; }
    if (invite) {
      const { error: e2 } = await sb.rpc("accept_invitation", { p_token: invite });
      if (e2) { setBusy(false); toast.error("קבלת ההזמנה נכשלה", { description: e2.message }); return; }
    }
    toast.success(invite ? "הצטרפת למשק הבית" : "הסיסמה עודכנה");
    router.replace("/");
  };

  return (
    <main className="flex min-h-screen items-center justify-center p-4">
      <div className="card w-full max-w-md p-8">
        <div className="mb-6 flex flex-col items-center gap-3 text-center"><Logo size={52} /><h1 className="text-xl font-bold">{invite ? "הצטרפות למשק הבית" : "קביעת סיסמה חדשה"}</h1></div>
        {err && <p className="text-center text-sm text-loss">{err}</p>}
        {!err && !ready && <p className="text-center text-sm text-fg-3">מאמת קישור…</p>}
        {ready && (
          <form onSubmit={save} className="space-y-4">
            <Field label="סיסמה חדשה" hint="לפחות 10 תווים"><Input type="password" autoComplete="new-password" dir="ltr" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
            <Field label="אימות סיסמה"><Input type="password" autoComplete="new-password" dir="ltr" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
            <Button type="submit" className="w-full" loading={busy}>{invite ? <Check className="h-4 w-4" /> : <KeyRound className="h-4 w-4" />}{invite ? "שמירה והצטרפות" : "שמירת סיסמה"}</Button>
          </form>
        )}
      </div>
    </main>
  );
}
