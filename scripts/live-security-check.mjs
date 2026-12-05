// Live RLS check against the deployed Supabase with two temporary users. Prints no secrets.
// Usage (needs a Supabase access token for api.supabase.com via the environment): NODE_USE_ENV_PROXY=1 node scripts/live-security-check.mjs
import { createClient } from "@supabase/supabase-js";
import crypto from "node:crypto";
const R = "oinhypehfgvppruhqcya", URL_ = `https://${R}.supabase.co`;
const keys = await (await fetch(`https://api.supabase.com/v1/projects/${R}/api-keys?reveal=true`, { headers: { Authorization: "Bearer proxy-injected" } })).json();
const anon = keys.find((k) => k.name === "anon").api_key, svc = keys.find((k) => k.name === "service_role").api_key;
const admin = createClient(URL_, svc, { auth: { persistSession: false } });
let fails = 0; const check = (c, m) => { console.log((c ? "ok:   " : "FAIL: ") + m); if (!c) fails++; };
const users = [];
async function mkUser(tag) {
  const email = `fw-sectest-${tag}-${crypto.randomBytes(4).toString("hex")}@example.com`, password = crypto.randomBytes(18).toString("base64url");
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error) throw new Error("createUser: " + error.message);
  users.push(data.user.id);
  const c = createClient(URL_, anon, { auth: { persistSession: false } });
  const { error: e2 } = await c.auth.signInWithPassword({ email, password }); if (e2) throw new Error("signIn: " + e2.message);
  return c;
}
const hh = [];
try {
  const A = await mkUser("a"), B = await mkUser("b");
  const { data: ha, error: ea } = await A.rpc("bootstrap_household", { p_name: "TEST A", p_owners: [{ display_name: "A1" }] }); check(!ea, "A bootstrap " + (ea?.message ?? "")); hh.push(ha);
  const { data: hb, error: eb } = await B.rpc("bootstrap_household", { p_name: "TEST B", p_owners: [{ display_name: "B1" }] }); check(!eb, "B bootstrap " + (eb?.message ?? "")); hh.push(hb);
  const { data: acc, error: ec } = await A.from("accounts").insert({ household_id: ha, name: "test", category: "bank" }).select("id").single(); check(!ec, "A creates account " + (ec?.message ?? ""));
  const { data: snap, error: es } = await A.from("valuation_snapshots").insert({ household_id: ha, account_id: acc.id, valuation_date: "2026-12-01", currency: "ILS", value_original: 1000, fx_rate: 1, value_ils: 1000, source: "manual", update_type: "initial" }).select("id").single(); check(!es, "A creates snapshot " + (es?.message ?? ""));
  check((await A.from("accounts").select("id")).data?.length === 1, "A sees own account");
  check((await B.from("accounts").select("id")).data?.length === 0, "B sees no accounts of A");
  check((await B.from("accounts").select("id").eq("id", acc.id)).data?.length === 0, "B cannot fetch A's account by id (URL id change)");
  check((await B.from("valuation_snapshots").select("id")).data?.length === 0, "B sees no snapshots of A");
  check((await B.from("households").select("id")).data?.every((h) => h.id === hb), "B sees only own household");
  const ins = await B.from("accounts").insert({ household_id: ha, name: "hack", category: "bank" }); check(!!ins.error, "B cannot insert into A's household");
  const { data: accB } = await B.from("accounts").insert({ household_id: hb, name: "b", category: "bank" }).select("id").single();
  const cross = await B.from("valuation_snapshots").insert({ household_id: hb, account_id: acc.id, valuation_date: "2026-12-01", currency: "ILS", value_original: 1, fx_rate: 1, value_ils: 1, source: "manual", update_type: "regular" }); check(!!cross.error, "B cannot point a row at A's account");
  const upd = await B.from("accounts").update({ name: "pwned" }).eq("id", acc.id).select(); check((upd.data ?? []).length === 0, "B cannot update A's account");
  const del = await B.from("accounts").delete().eq("id", acc.id).select(); check((del.data ?? []).length === 0, "B cannot delete A's account");
  const rpc = await B.rpc("save_valuation_batch", { p_household: ha, p_snapshots: [], p_transactions: [] }); check(!!rpc.error, "B cannot call batch RPC on A's household");
  const su = await A.from("valuation_snapshots").update({ value_ils: 5 }).eq("id", snap.id).select(); check((su.data ?? []).length === 0, "snapshots are append-only (no update)");
  const mk = await A.from("market_prices").insert({ security_id: crypto.randomUUID(), price: 1 }); check(!!mk.error, "users cannot write market data");
  const inv = await B.from("household_invitations").select("*"); check((inv.data ?? []).length === 0, "B sees no invitations");
  const anonC = createClient(URL_, anon, { auth: { persistSession: false } });
  check(((await anonC.from("accounts").select("id")).data ?? []).length === 0, "anonymous sees no accounts");
  check(((await anonC.from("households").select("id")).data ?? []).length === 0, "anonymous sees no households");
  const su2 = await anonC.auth.signUp({ email: `fw-signup-${crypto.randomBytes(3).toString("hex")}@example.com`, password: crypto.randomBytes(18).toString("base64url") }); check(!!su2.error, "public signup is disabled");
  void accB;
} catch (e) { fails++; console.log("FAIL: " + e.message); }
finally {
  for (const h of hh.filter(Boolean)) await admin.from("households").delete().eq("id", h);
  for (const u of users) await admin.auth.admin.deleteUser(u);
  const left = await admin.from("households").select("id", { count: "exact", head: true });
  console.log(`cleanup: removed ${users.length} test users; households left: ${left.count}`);
}
console.log(fails ? `${fails} FAILED` : "ALL LIVE SECURITY CHECKS PASSED"); process.exit(fails ? 1 : 0);
