// Live check of the email-link flows: password reset and partner invite (temporary users, cleaned up).
// Usage: NODE_USE_ENV_PROXY=1 node scripts/live-auth-check.mjs   (needs a Supabase access token for api.supabase.com via the environment)
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
const R = "oinhypehfgvppruhqcya", URL_ = `https://${R}.supabase.co`, SITE = "https://family-wealth-nine.vercel.app";
const keys = await (await fetch(`https://api.supabase.com/v1/projects/${R}/api-keys?reveal=true`, { headers: { Authorization: "Bearer proxy-injected" } })).json();
const anonKey = keys.find((k) => k.name === "anon").api_key;
const admin = createClient(URL_, keys.find((k) => k.name === "service_role").api_key, { auth: { persistSession: false } });
const rnd = () => crypto.randomBytes(4).toString("hex"), pass = () => crypto.randomBytes(12).toString("base64url");
let fails = 0; const check = (c, m) => { console.log((c ? "ok:   " : "FAIL: ") + m); if (!c) fails++; };
const users = [], households = [];
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined });
const setPassword = async (page, pw) => {
  await page.locator('input[type="password"]').first().waitFor({ timeout: 20000 });
  const f = page.locator('input[type="password"]'); await f.nth(0).fill(pw); await f.nth(1).fill(pw);
  await page.locator('button[type="submit"]').click();
};
try {
  // 1) Password reset link
  const e1 = `fw-auth-reset-${rnd()}@example.com`;
  const { data: u1 } = await admin.auth.admin.createUser({ email: e1, password: pass(), email_confirm: true }); users.push(u1.user.id);
  const { data: l1 } = await admin.auth.admin.generateLink({ type: "recovery", email: e1, options: { redirectTo: `${SITE}/auth/callback?next=${encodeURIComponent("/auth/accept?reset=1")}` } });
  const p1 = await (await browser.newContext()).newPage();
  await p1.goto(l1.properties.action_link);
  const np = pass(); await setPassword(p1, np); await p1.waitForTimeout(3000);
  const c1 = createClient(URL_, anonKey, { auth: { persistSession: false } });
  check(!(await c1.auth.signInWithPassword({ email: e1, password: np })).error, "password reset link → new password works");

  // 2) Partner invite through the UI
  const eo = `fw-auth-owner-${rnd()}@example.com`, po = pass();
  const { data: uo } = await admin.auth.admin.createUser({ email: eo, password: po, email_confirm: true }); users.push(uo.user.id);
  const co = createClient(URL_, anonKey, { auth: { persistSession: false } }); await co.auth.signInWithPassword({ email: eo, password: po });
  const { data: hid } = await co.rpc("bootstrap_household", { p_name: "משפחת בדיקה", p_owners: [{ display_name: "מתן" }, { display_name: "לירון" }] }); households.push(hid);
  await co.from("accounts").insert({ household_id: hid, name: "חשבון משותף", category: "bank" });
  const po_ = await (await browser.newContext()).newPage();
  await po_.goto(SITE + "/login"); await po_.locator('input[type="email"]').fill(eo); await po_.locator('input[type="password"]').fill(po); await po_.locator('button[type="submit"]').click();
  await po_.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 20000 });
  await po_.goto(SITE + "/settings?tab=security");
  const ep = `fw-auth-partner-${rnd()}@example.com`;
  await po_.locator('input[type="email"]').fill(ep);
  await po_.getByRole("button", { name: "יצירת קישור הזמנה" }).click();
  const linkBox = po_.getByLabel("קישור הזמנה"); await linkBox.waitFor({ timeout: 20000 });
  const link = await linkBox.inputValue(); check(link.startsWith("https://"), "owner gets an invite link");
  const { data: list } = await admin.auth.admin.listUsers(); const up = list.users.find((x) => x.email === ep); if (up) users.push(up.id);
  const pp = await (await browser.newContext()).newPage();
  await pp.goto(link); const ppw = pass(); await setPassword(pp, ppw);
  await pp.getByText("הצטרפת למשק הבית").waitFor({ timeout: 20000 }).then(() => check(true, "partner sets password and joins"), () => check(false, "partner sets password and joins"));
  const { data: mem } = await admin.from("household_members").select("user_id, role").eq("household_id", hid); check(mem?.length === 2, "household now has 2 members");
  const cp = createClient(URL_, anonKey, { auth: { persistSession: false } });
  check(!(await cp.auth.signInWithPassword({ email: ep, password: ppw })).error, "partner can log in with own password");
  check(((await cp.from("accounts").select("name")).data ?? []).some((a) => a.name === "חשבון משותף"), "partner sees the shared household data");
  const { data: inv } = await admin.from("household_invitations").select("accepted_at").eq("household_id", hid); check(!!inv?.[0]?.accepted_at, "invitation marked as used");
} catch (e) { fails++; console.log("FAIL: " + e.message.split("\n")[0]); }
finally {
  await browser.close();
  for (const h of households) await admin.from("households").delete().eq("id", h);
  for (const u of users) await admin.auth.admin.deleteUser(u);
  console.log(`cleanup: removed ${users.length} temporary users`);
}
console.log(fails ? `${fails} FAILED` : "LIVE AUTH CHECKS PASSED"); process.exit(fails ? 1 : 0);
