// Run against a local, isolated DATA_DIR. Uses no live model.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
const env = process.env;
const { chromium } = await import(
  env.PLAYWRIGHT_MODULE_PATH ? pathToFileURL(join(env.PLAYWRIGHT_MODULE_PATH, "index.mjs")).href : "playwright"
);
const out = env.STUDIO_OUTPUT || ".recovery/screens";
await mkdir(out, { recursive: true });
const browser = await chromium.launch({ executablePath: env.CHROME_PATH });
const errors = [];
try {
  for (const width of [320, 375, 430, 768, 1024, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: width < 600 ? 780 : 940 },
      reducedMotion: "reduce",
    });
    page.setDefaultTimeout(5000);
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    const shot = async (name) => {
      await page.evaluate(() => {
        window.scrollTo(0, 0);
        return document.fonts.ready;
      });
      await page.screenshot({ path: join(out, width + "-" + name + ".png"), fullPage: true });
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, width + " " + name);
    };
    const click = async (action, text) => {
      let btn = page.locator('[data-action="' + action + '"]');
      if (text) btn = btn.filter({ hasText: text });
      await btn.first().click();
      await page.waitForSelector("main:not([aria-busy=true])");
    };
    await page.clock.setFixedTime(new Date(2026, 11, 12, 12));
    await page.goto(env.STUDIO_URL || "http://localhost:4196");
    await page.waitForSelector(".explore");
    await shot("home");
    await page.click(".explore");
    await click("bet", "可能");
    await page.waitForSelector("#graph svg");
    await shot("bet");
    await click("continue");
    await click("guide", "20+2x");
    await shot("guide");
    for (const text of ["多卖 2 件", "(40", "也会减少", "销量高", "总利润下"]) await click("guide", text);
    await page.waitForSelector(".sheet");
    await shot("draft");
    const wrong = page.locator(".sheet button").filter({ hasText: /20\+x|40\(20|单件利润高/ });
    await wrong.click();
    await page.waitForSelector("[data-action=reason]");
    await click("reason", /多卖 2 件|也会减少|总利润下/);
    await click("repair", /^[AB]20\+2x|\(40|销量高/);
    await page.waitForSelector("ins");
    await shot("corrected");
    await click("next");
    await click("predict", "23");
    await click("rule", "多卖 2 件");
    await click("rule", "总利润下");
    await shot("variant");
    await click("verify");
    await page.click(".mutation summary");
    await page.fill(".mutation input", "1300");
    await page.click(".mutation button");
    await page.waitForSelector("#changed svg");
    await shot("result");
    await page.click("#history");
    await page.waitForSelector(".history > .record");
    await shot("history");
    await page.close();
    console.log(width, "ok");
  }
  // Simulate one rejected plan. Retry must use the original question and the real local solver.
  const retry = await browser.newPage({ viewport: { width: 375, height: 800 } });
  retry.setDefaultTimeout(5000);
  retry.on("pageerror", (err) => errors.push(err.message));
  await retry.goto(env.STUDIO_URL || "http://localhost:4196");
  const problem = "某书店一月份卖出图书200本，三月份卖出288本。假设二月和三月的月增长率相同，求月增长率。";
  await retry.route("**/api/session/start", (route) =>
    route.fulfill({ status: 502, json: { code: "AI_VERIFICATION_FAILED", error: "核验失败" } }),
    { times: 1 },
  );
  await retry.fill("textarea", problem);
  await retry.click("form .primary");
  await retry.waitForSelector("#review-error");
  assert.equal(await retry.inputValue("textarea"), problem);
  await retry.getByRole("button", { name: "重新尝试" }).click();
  await retry.waitForSelector("[data-action=bet]");
  assert.equal(await retry.locator("#graph").count(), 0);
  await retry.locator("[data-action=bet]").first().click();
  await retry.locator("#graph input").fill("240");
  assert.match(await retry.innerText("#graph output"), /刚好达到/);
  await retry.close();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
