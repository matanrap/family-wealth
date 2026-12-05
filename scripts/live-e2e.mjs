// Live end-to-end check of the deployed site with a temporary user (created and deleted here).
// Usage: NODE_USE_ENV_PROXY=1 node scripts/live-e2e.mjs [outDir]   (needs a Supabase access token for api.supabase.com via the environment)
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
const RESUME = process.argv.includes("--resume");
const SITE = "https://family-wealth-nine.vercel.app", R = "oinhypehfgvppruhqcya", URL_ = `https://${R}.supabase.co`, out = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? ".";
const keys = await (await fetch(`https://api.supabase.com/v1/projects/${R}/api-keys?reveal=true`, { headers: { Authorization: "Bearer proxy-injected" } })).json();
const admin = createClient(URL_, keys.find((k) => k.name === "service_role").api_key, { auth: { persistSession: false } });
const email = `fw-e2e-${crypto.randomBytes(4).toString("hex")}@example.com`, password = crypto.randomBytes(18).toString("base64url");
const { data: u, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true }); if (error) throw error;
if (RESUME) {
  // Recreate a half-finished setup: household created, nothing else saved.
  const c = createClient(URL_, keys.find((k) => k.name === "anon").api_key, { auth: { persistSession: false } });
  await c.auth.signInWithPassword({ email, password });
  const { error: be } = await c.rpc("bootstrap_household", { p_name: "משפחת בדיקה", p_owners: [{ display_name: "מתן" }, { display_name: "לירון" }] });
  if (be) throw be;
  console.log("setup: household pre-created (resume scenario)");
}
const browser = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium", proxy: process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined });
const errors = []; let fails = 0; const check = (c, m) => { console.log((c ? "ok:   " : "FAIL: ") + m); if (!c) fails++; };
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: "he-IL" });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("response", (r) => { if (r.status() >= 400 && r.url().includes("supabase.co")) errors.push(`${r.status()} ${new URL(r.url()).pathname}`); });
  await page.goto(SITE + "/login");
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.getByText("ברוכים הבאים").first().waitFor({ timeout: 30000 });
  check(true, "login → onboarding wizard");
  if (RESUME) { await page.getByRole("button", { name: "המשך" }).click(); check((await page.getByLabel("שם משק הבית").inputValue()) === "משפחת בדיקה", "wizard resumes with the existing household name"); await page.getByRole("button", { name: "הקודם" }).click(); }
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "המשך" }).click();
  await page.getByRole("button", { name: "עו״ש ובנקאות" }).click();
  await page.getByPlaceholder("שם").first().fill("עו״ש בדיקה");
  await page.getByPlaceholder("יתרה נוכחית ₪").first().fill("12345");
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "המשך" }).click();
  await page.getByRole("button", { name: "שמירה ומעבר לדשבורד" }).click();
  await page.getByText("משק הבית הוקם בהצלחה").waitFor({ timeout: 30000 });
  check(true, "onboarding saved");
  await page.waitForTimeout(4000);
  const body = await page.locator("main").innerText();
  check(body.includes("12,345"), "dashboard shows the saved balance ₪12,345");
  await page.screenshot({ path: `${out}/live-dashboard.png` });
  await page.reload(); await page.waitForTimeout(4000);
  check((await page.locator("main").innerText()).includes("12,345"), "data persists after reload (stored in Supabase)");
  for (const p of ["/accounts", "/net-worth", "/settings?tab=data", "/market"]) {
    await page.goto(SITE + p); await page.waitForTimeout(3500);
    check(!(await page.getByText("משהו השתבש").count()), `page ${p} loads`);
  }
  await page.screenshot({ path: `${out}/live-settings-data.png`, fullPage: true });
  const hs = await admin.from("household_members").select("household_id").eq("user_id", u.user.id);
  const hid = hs.data?.[0]?.household_id; check(!!hid, "household created in DB");
  const accs = await admin.from("accounts").select("name").eq("household_id", hid); check(accs.data?.length === 1, "account row in DB");
  check(hs.data?.length === 1, "exactly one household for the user (no duplicate)");
  check(errors.length === 0, "no page errors / failed Supabase requests" + (errors.length ? ": " + [...new Set(errors)].slice(0, 6).join(" | ") : ""));
  if (hid) await admin.from("households").delete().eq("id", hid);
} catch (e) { fails++; console.log("FAIL: " + e.message.split("\n")[0]); console.log("errors seen:", [...new Set(errors)].slice(0, 8)); }
finally {
  await browser.close();
  const hs = await admin.from("household_members").select("household_id").eq("user_id", u.user.id);
  for (const h of hs.data ?? []) await admin.from("households").delete().eq("id", h.household_id);
  await admin.auth.admin.deleteUser(u.user.id);
  console.log("cleanup: temporary user and its household removed");
}
console.log(fails ? `${fails} FAILED` : "LIVE E2E PASSED"); process.exit(fails ? 1 : 0);
