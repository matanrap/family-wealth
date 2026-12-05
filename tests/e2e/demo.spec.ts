import { test, expect, type Page } from "@playwright/test";

const PAGES = ["/", "/net-worth", "/accounts", "/accounts/demo-bank-shared", "/investments", "/investments/demo-ibkr", "/pension", "/liabilities", "/savings", "/goals", "/forecast", "/reports", "/market", "/settings", "/settings?tab=backup", "/settings?tab=data", "/settings?tab=salary"];

async function enterDemo(page: Page) {
  await page.context().addCookies([{ name: "fw_demo", value: "1", url: test.info().project.use.baseURL ?? "http://localhost:3100" }]);
}

function collectErrors(page: Page) {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(e.message));
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource.*(boi|favicon)/.test(m.text())) errs.push(m.text()); });
  return errs;
}

test("unauthenticated users are sent to login", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByText("אין הרשמה ציבורית")).toBeVisible();
});

test("API routes reject unauthenticated access", async ({ request }) => {
  for (const path of ["/api/integrations/status", "/api/market/search?q=AAPL", "/api/market/refresh"]) {
    const r = path.endsWith("refresh") ? await request.post(path) : await request.get(path);
    expect([401, 503]).toContain(r.status());
  }
  const cron = await request.get("/api/cron/market");
  expect([401, 403, 503]).toContain(cron.status());
});

test("no secrets in served HTML/JS", async ({ page }) => {
  await enterDemo(page);
  const bodies: string[] = [];
  page.on("response", async (r) => { if (/\.(js|html)$|\/$/.test(r.url()) || r.request().resourceType() === "script") bodies.push(await r.text().catch(() => "")); });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const all = bodies.join("\n");
  expect(all).not.toMatch(/TWELVE_DATA_API_KEY\s*[:=]\s*["'][^"']+/);
  expect(all).not.toMatch(/SUPABASE_SERVICE_ROLE_KEY/);
  expect(all).not.toMatch(/service_role/);
});

for (const path of PAGES) {
  test(`page ${path} renders without errors or horizontal scroll`, async ({ page }) => {
    await enterDemo(page);
    const errs = collectErrors(page);
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await expect(page.locator("main h1, main section").first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(1);
    expect(errs).toEqual([]);
  });
}

test("theme toggle switches to light and persists", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop control");
  await enterDemo(page);
  await page.goto("/");
  await page.getByRole("button", { name: "מעבר למצב בהיר" }).click();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await page.reload();
  await expect(page.locator("html")).not.toHaveClass(/dark/);
});

test("quick update saves a new snapshot and net worth changes", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await enterDemo(page);
  await page.goto("/");
  await page.evaluate(() => localStorage.removeItem("fw_demo_data_v2"));
  await page.reload();
  await page.waitForLoadState("networkidle");
  await page.getByRole("button", { name: "עדכון יתרות" }).first().click();
  const input = page.getByLabel(/שווי חדש עו״ש מתן/);
  await expect(input).toBeVisible();
  await input.fill("10000");
  await page.getByRole("button", { name: /תצוגה מקדימה/ }).click();
  await page.getByRole("button", { name: /שמירת \d+ עדכונים/ }).click();
  await page.goto("/accounts/demo-bank-matan");
  await expect(page.getByText("₪10,000").first()).toBeVisible();
});

test("backup download produces valid JSON", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await enterDemo(page);
  await page.goto("/settings?tab=backup");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: /הורדת גיבוי/ }).click()]);
  const path = await dl.path();
  const fs = await import("node:fs");
  const json = JSON.parse(fs.readFileSync(path!, "utf8"));
  expect(json.app).toBe("family-wealth");
  expect(json.data.accounts.length).toBeGreaterThan(5);
});

test("decimal input keeps a trailing point and salary drives the pension preview", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await enterDemo(page);
  await page.goto("/settings?tab=salary");
  await page.evaluate(() => localStorage.removeItem("fw_demo_data_v2"));
  await page.reload();
  await expect(page.getByText("שכר והפקדות פנסיוניות")).toBeVisible();
  await page.getByRole("button", { name: "עדכון שכר" }).nth(1).click(); // Liron: 6% / 6.5% / 6% in the demo
  const salary = page.getByLabel("שכר ברוטו");
  await salary.fill("");
  await salary.pressSequentially("30000.");
  await expect(salary).toHaveValue("30000.");
  await salary.pressSequentially("5");
  await expect(salary).toHaveValue("30000.5");
  // Israeli defaults: pension 6% + 6.5% + 6% = 18.5%; study fund 2.5% + 7.5% capped at ₪15,712
  await expect(page.getByTestId("preview-pension")).toContainText("5,550");
  await expect(page.getByTestId("preview-study")).toContainText("1,571");
  await page.getByRole("button", { name: "שמירה", exact: true }).click();
  await expect(page.getByText("₪30,001").or(page.getByText("₪30,000.5")).first()).toBeVisible();
});

test("overview shows the US benchmarks and the asset map opens a detail panel", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await enterDemo(page);
  await page.goto("/");
  for (const k of ["SPY", "QQQ", "DIA", "IWM"]) await expect(page.getByTestId(`mkt-${k}`)).toBeVisible();
  await expect(page.getByTestId("mkt-IWM")).toContainText("Russell 2000");
  await page.goto("/accounts");
  await page.getByRole("tab", { name: "מפת נכסים" }).click();
  await page.getByRole("img", { name: "מפת נכסים לפי שווי" }).waitFor();
  await page.waitForTimeout(800);
  const box = (await page.getByRole("img", { name: "מפת נכסים לפי שווי" }).boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height * 0.5);
  await expect(page.getByLabel("פרטי חשבון")).toBeVisible();
  await expect(page.getByRole("button", { name: "לחשבון" })).toBeVisible();
});

test("notification badge resets after opening the bell and stays reset after reload", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await enterDemo(page);
  await page.goto("/");
  await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("fw_seen_insights_")).forEach((k) => localStorage.removeItem(k)));
  await page.reload();
  await expect(page.getByTestId("bell-badge")).toBeVisible();
  await page.getByRole("button", { name: /מרכז התראות/ }).click();
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("bell-badge")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: /מרכז התראות/ }).waitFor();
  await expect(page.getByTestId("bell-badge")).toHaveCount(0);
});

test("market page lists the leading indices by region", async ({ page, isMobile }) => {
  test.skip(isMobile, "desktop flow");
  await enterDemo(page);
  await page.goto("/market");
  for (const k of ["SPY", "QQQ", "DIA", "IWM", "URTH", "VGK", "EWJ", "EEM", "EIS", "GLD", "BTCUSD"]) await expect(page.getByTestId(`idx-${k}`)).toBeVisible();
});
