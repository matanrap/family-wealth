// Screenshot every page in demo mode; report JS errors and horizontal overflow.
import { chromium } from "playwright";
const base = process.env.BASE ?? "http://localhost:3100";
const out = process.argv[2] ?? "shots";
const theme = process.argv[3] ?? "dark";
const width = Number(process.argv[4] ?? 1440);
const pages = (process.argv[5] ?? "/,/net-worth,/accounts,/investments,/pension,/liabilities,/savings,/goals,/forecast,/reports,/market,/settings").split(",");
const b = await chromium.launch({ executablePath: "/opt/pw-browsers/chromium" });
const ctx = await b.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: Number(process.env.DSF ?? 1), locale: "he-IL", timezoneId: "Asia/Jerusalem" });
await ctx.addCookies([{ name: "fw_demo", value: "1", url: base }]);
await ctx.addInitScript((t) => localStorage.setItem("fw_theme", t), theme);
for (const path of pages) {
  const p = await ctx.newPage();
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  p.on("console", (m) => { if (m.type() === "error") errs.push(m.text()); });
  await p.goto(base + path, { waitUntil: "networkidle", timeout: 90000 });
  await p.waitForTimeout(2500);
  const name = path === "/" ? "overview" : path.slice(1).replace(/\//g, "_");
  await p.screenshot({ path: `${out}/${name}.png`, fullPage: true });
  const hs = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  console.log(path, "hscroll=" + hs, errs.length ? "ERR " + errs.slice(0, 3).join(" | ") : "ok");
  await p.close();
}
await b.close();
