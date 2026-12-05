// Validates the migrations on an embedded Postgres (PGlite) and checks RLS isolation.
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import fs from "node:fs";
import crypto from "node:crypto";

const db = new PGlite({ extensions: { pgcrypto } });
await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create role authenticated nologin;
  create role anon nologin;
  create role service_role nologin;
`);
for (const f of fs.readdirSync("supabase/migrations").sort()) {
  await db.exec(fs.readFileSync(`supabase/migrations/${f}`, "utf8"));
  console.log("applied", f);
}
// No extra grants here: like a new Supabase project, roles get only what the migrations grant.
const A = "11111111-1111-1111-1111-111111111111", B = "22222222-2222-2222-2222-222222222222";
await db.exec(`insert into auth.users values ('${A}','a@x.com'),('${B}','b@x.com');`);
const as = async (uid, sql, params) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try { return await db.query(sql, params); } finally { await db.exec(`reset role;`); }
};
const ha = (await as(A, `select public.bootstrap_household('A', '[{"display_name":"מתן"},{"display_name":"לירון"}]'::jsonb) id`)).rows[0].id;
const hb = (await as(B, `select public.bootstrap_household('B', '[{"display_name":"x"}]'::jsonb) id`)).rows[0].id;
const acc = (await as(A, `insert into public.accounts(household_id,name,category) values ($1,'עו״ש','bank') returning id`, [ha])).rows[0].id;
const n = (await as(A, `select public.save_valuation_batch($1, $2::jsonb, '[]'::jsonb)`, [ha, JSON.stringify([{ account_id: acc, valuation_date: "2026-11-30", currency: "ILS", value_original: 1000.5, fx_rate: 1, value_ils: 1000.5 }])])).rows[0];
console.log("batch saved", n);
const check = (cond, msg) => { if (!cond) { console.error("FAIL:", msg); process.exit(1); } console.log("ok:", msg); };
check((await as(A, `select * from public.accounts`)).rows.length === 1, "A sees own account");
check((await as(B, `select * from public.accounts`)).rows.length === 0, "B cannot see A's accounts");
check((await as(B, `select * from public.valuation_snapshots`)).rows.length === 0, "B cannot see A's snapshots");
check((await as(B, `select * from public.households where id = $1`, [ha])).rows.length === 0, "B cannot read A's household by id");
let denied = false;
try { await as(B, `insert into public.accounts(household_id,name,category) values ($1,'hack','bank')`, [ha]); } catch { denied = true; }
check(denied, "B cannot insert into A's household");
denied = false;
try { await as(B, `select public.save_valuation_batch($1, '[]'::jsonb, '[]'::jsonb)`, [ha]); } catch { denied = true; }
check(denied, "B cannot call batch RPC on A's household");
const accB = (await as(B, `insert into public.accounts(household_id,name,category) values ($1,'b','bank') returning id`, [hb])).rows[0].id;
denied = false;
try { await as(B, `insert into public.valuation_snapshots(household_id,account_id,valuation_date,currency,value_original,fx_rate,value_ils) values ($1,$2,'2026-01-01','ILS',1,1,1)`, [hb, acc]); } catch { denied = true; }
check(denied, "B cannot attach a snapshot to A's account via own household");
const upd = await as(A, `update public.valuation_snapshots set value_ils = 5 returning id`);
check(upd.rows.length === 0, "snapshots are append-only (update affects 0 rows)");
const aud = await as(A, `select count(*)::int c from public.audit_logs`);
check(aud.rows[0].c >= 2, "audit log written");
check((await as(B, `select count(*)::int c from public.audit_logs`)).rows[0].c >= 1 && (await as(B, `select * from public.audit_logs where household_id=$1`, [ha])).rows.length === 0, "B cannot read A's audit log");
// goal over-allocation
const g1 = (await as(A, `insert into public.financial_goals(household_id,name,target_amount) values ($1,'g1',100) returning id`, [ha])).rows[0].id;
const g2 = (await as(A, `insert into public.financial_goals(household_id,name,target_amount) values ($1,'g2',100) returning id`, [ha])).rows[0].id;
await as(A, `insert into public.goal_allocations(household_id,goal_id,account_id,pct) values ($1,$2,$3,70)`, [ha, g1, acc]);
denied = false;
try { await as(A, `insert into public.goal_allocations(household_id,goal_id,account_id,pct) values ($1,$2,$3,40)`, [ha, g2, acc]); } catch { denied = true; }
check(denied, "same account cannot be allocated >100% to reserved goals");
// securities identity + idempotent upserts
await db.exec(`insert into public.securities(symbol,name,mic_code,quote_currency,currency,price_divisor) values ('TEVA','Teva','XTAE','ILA','ILS',100),('TEVA','Teva ADR','XNYS','USD','USD',1)`);
check((await db.query(`select count(*)::int c from public.securities`)).rows[0].c === 2, "same ticker on two exchanges = two securities");
await db.exec(`insert into public.exchange_rates(currency,rate_date,rate,source) values ('USD','2026-12-04',3.291,'boi') on conflict (currency,rate_date,source) do update set rate=excluded.rate`);
await db.exec(`insert into public.exchange_rates(currency,rate_date,rate,source) values ('USD','2026-12-04',3.291,'boi') on conflict (currency,rate_date,source) do update set rate=excluded.rate`);
check((await db.query(`select count(*)::int c from public.exchange_rates`)).rows[0].c === 1, "re-running FX upsert creates no duplicates");
denied = false;
try { await as(A, `insert into public.exchange_rates(currency,rate_date,rate,source) values ('EUR','2026-12-04',3.5,'boi')`); } catch { denied = true; }
check(denied, "users cannot write market data");
// Partner invitation: token hashed in Node (as the invite route does) must be accepted by the DB.
const C = "33333333-3333-3333-3333-333333333333";
await db.exec(`insert into auth.users values ('${C}','partner@x.com');`);
const tok = crypto.randomBytes(32).toString("base64url");
await db.query(`insert into public.household_invitations(household_id,email,token_hash,invited_by) values ($1,'partner@x.com',$2,$3)`, [ha, crypto.createHash("sha256").update(tok).digest("hex"), A]);
denied = false;
try { await as(B, `select public.accept_invitation($1)`, [tok]); } catch { denied = true; }
check(denied, "invitation cannot be used by a different email");
await as(C, `select public.accept_invitation($1)`, [tok]);
check((await as(C, `select * from public.accounts where household_id = $1`, [ha])).rows.length >= 1, "invited partner joins and sees the household");
denied = false;
try { await as(C, `select public.accept_invitation($1)`, [tok]); } catch { denied = true; }
check(denied, "invitation is single-use");
console.log("ALL SQL CHECKS PASSED");
// Migration 0005: salaries, standing orders, partial holdings
const ownerA = (await as(A, `select id from public.owners where household_id=$1 limit 1`, [ha])).rows[0].id;
const ownerB = (await as(B, `select id from public.owners where household_id=$1 limit 1`, [hb])).rows[0].id;
await as(A, `insert into public.salary_profiles(household_id,owner_id,gross_monthly,effective_from) values ($1,$2,25000.5,'2026-01')`, [ha, ownerA]);
check((await as(B, `select * from public.salary_profiles`)).rows.length === 0, "B cannot see A's salaries");
denied = false;
try { await as(B, `insert into public.salary_profiles(household_id,owner_id,gross_monthly,effective_from) values ($1,$2,1,'2026-01')`, [hb, ownerA]); } catch { denied = true; }
check(denied, "salary cannot point at another household's owner");
denied = false;
try { await as(B, `insert into public.recurring_rules(household_id,name,account_id,amount,day_of_month,start_month) values ($1,'x',$2,100,10,'2026-01')`, [hb, acc]); } catch { denied = true; }
check(denied, "standing order cannot target another household's account");
const rule = (await as(A, `insert into public.recurring_rules(household_id,name,account_id,amount,day_of_month,start_month) values ($1,'r',$2,100,10,'2026-01') returning id`, [ha, acc])).rows[0].id;
await as(A, `select public.save_valuation_batch($1, $2::jsonb, $3::jsonb)`, [ha,
  JSON.stringify([{ account_id: acc, valuation_date: "2026-12-01", currency: "ILS", value_original: 100, gross_value_original: 300, fx_rate: 1, value_ils: 100, source: "estimate", update_type: "auto_deposit" }]),
  JSON.stringify([{ date: "2026-12-01", type: "deposit", amount: 100, currency: "ILS", fx_rate: 1, amount_ils: 100, account_id: acc, target_account_id: acc, recurring_rule_id: rule }])]);
check((await as(A, `select gross_value_original from public.valuation_snapshots where update_type='auto_deposit'`)).rows[0]?.gross_value_original == 300, "batch RPC stores gross value + auto_deposit");
check((await as(A, `select count(*)::int c from public.transactions where recurring_rule_id=$1`, [rule])).rows[0].c === 1, "batch RPC stores recurring_rule_id");
denied = false;
try { await as(A, `update public.accounts set holding_pct = 0 where id=$1`, [acc]); } catch { denied = true; }
check(denied, "holding_pct must be > 0");
void ownerB;
console.log("ALL 0005 CHECKS PASSED");
