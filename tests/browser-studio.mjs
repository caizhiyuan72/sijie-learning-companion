// Run against a local, isolated DATA_DIR. Uses no live model.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
const env = process.env;
const { chromium } = await import(
  env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(join(env.PLAYWRIGHT_MODULE_PATH, "index.mjs")).href
    : "playwright"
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
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        width,
        width + " " + name,
      );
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
    await page.click('#graph [data-toggle="1"]');
    assert.match(await page.innerText(".reflection"), /48 元/);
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
    await page.waitForSelector(".editor");
    const initial = await page.inputValue("#valueValue");
    await page.click(".suggest");
    assert.notEqual(await page.inputValue("#valueValue"), initial);
    await page.fill(".editor input[type=range]", "1300");
    assert.equal(await page.inputValue("#valueValue"), "1300");
    await page.waitForSelector(".newproblem:has-text('1300')");
    await shot("author");
    await page.reload();
    await page.waitForSelector(".newproblem:has-text('1300')");
    await click("challenge");
    await page.waitForSelector(".scratch");
    await click("rule", "多卖 2 件");
    await click("teach");
    await page.waitForSelector(".learned");
    await page.reload();
    await page.waitForSelector(".learned");
    await click("rule", "总利润的上限");
    assert.match(await page.innerText(".applied"), /20/);
    await shot("variant");
    await click("teach");
    await page.waitForSelector(".worked");
    assert.match(await page.innerText(".worked"), /无法达到目标/);
    assert.match(await page.innerText(".recap"), /三家小店/);
    assert.match(await page.innerText("article"), /独立完成/);
    await shot("result");
    await click("again");
    await page.waitForSelector(".editor");
    assert.notEqual(await page.inputValue("#valueValue"), "1300");
    await page.click('[data-goal="1"]');
    await page.waitForSelector(".comparison");
    await page.reload();
    await page.waitForSelector(".comparison");
    assert.match(await page.innerText(".newproblem"), /1250/);
    await shot("goal");
    await click("confirm-challenge");
    await page.waitForSelector(".scratch");
    await page.click("#history");
    await page.waitForSelector(".history > .record");
    await shot("history");
    await page.locator("[data-transfer]").first().click();
    await page.waitForSelector("[data-action=bet]");
    assert.match(await page.innerText("article"), /独立试/);
    await page.click(".brand");
    await page.fill(
      "textarea",
      "某书店一月份卖出图书200本，三月份卖出288本。假设二月和三月的月增长率相同，求月增长率。",
    );
    await page.click("form .primary");
    await click("bet");
    await click("continue");
    await click("guide", "200(");
    await click("skip");
    await page.waitForSelector(".sheet");
    await page.reload();
    await page.waitForSelector(".sheet");
    assert.equal(await page.locator(".solution").count(), 0);
    await shot("skipped");
    await click("back-guide");
    await page.waitForSelector(".math");
    await click("skip");
    await page
      .locator(".sheet button")
      .filter({ hasText: /200x|只乘一次|正负两个值/ })
      .click();
    await click("reason", /包含上月销量|以上一个月|比值也必须/);
    await click("repair", /200\(|连续乘|只取正值/);
    await page.waitForSelector(".solution");
    await click("next");
    await page.fill("#startValue", "350");
    assert.ok(await page.isDisabled("[data-action=challenge]"));
    await page.fill("#startValue", "200");
    await page.fill("#valueValue", "338");
    await page.waitForSelector(".newproblem:has-text('338')");
    await shot("growth-editor");
    await click("challenge");
    await page.waitForSelector(".scratch");
    assert.match(await page.innerText(".scratch"), /34.5/);
    await click("rule", "直接相加");
    await click("teach");
    await page.waitForSelector(".reply");
    await shot("growth-retry");
    await click("rule", "增长因子");
    await click("rule", "二月的销量");
    await click("teach");
    await page.waitForSelector(".worked");
    assert.match(await page.innerText(".worked"), /30%/);
    await shot("growth-done");
    await click("again");
    await page.click('[data-mode="减少条件"]');
    await page.click(".create-idea");
    await page.waitForSelector(".comparison");
    assert.doesNotMatch(await page.innerText(".newproblem"), /相同|条件不足/);
    await page.reload();
    await page.waitForSelector(".comparison");
    await shot("rewrite");
    await page.click(".edit-again summary");
    const savedIdea = await page.inputValue("#idea");
    await page.fill("#idea", "加一个二月销量");
    assert.ok(await page.isDisabled("[data-action=confirm-challenge]"));
    await page.reload();
    await page.waitForSelector("#idea");
    assert.equal(await page.inputValue("#idea"), "加一个二月销量");
    await page.fill("#idea", savedIdea);
    await click("confirm-challenge");
    await click("rule", "试出一个例子");
    await click("teach");
    await page.waitForSelector(".reply");
    await click("rule", "首尾记录");
    await click("rule", "两个符合");
    await click("teach");
    await page.waitForSelector(".worked");
    assert.match(await page.innerText(".worked"), /条件不足/);
    await page.close();
    console.log(width, "ok");
  }
  // Simulate one rejected plan. Retry must use the original question and the real local solver.
  const retry = await browser.newPage({ viewport: { width: 375, height: 800 } });
  retry.setDefaultTimeout(5000);
  retry.on("pageerror", (err) => errors.push(err.message));
  await retry.goto(env.STUDIO_URL || "http://localhost:4196");
  const problem = "某书店一月份卖出图书200本，三月份卖出288本。假设二月和三月的月增长率相同，求月增长率。";
  await retry.route(
    "**/api/session/start",
    (route) => route.fulfill({ status: 502, json: { code: "AI_VERIFICATION_FAILED", error: "核验失败" } }),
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
  await retry.waitForSelector("#graph svg");
  assert.equal(await retry.locator("#graph input").count(), 0);
  await retry.locator("#graph [data-toggle]").last().click();
  assert.doesNotMatch(await retry.innerText("#graph"), /刚好达到|240|20%/);
  await retry.click("[data-action=switch-exploration]");
  await retry.waitForSelector("[data-action=previous-exploration]");
  await retry.click("[data-action=previous-exploration]");
  await retry.waitForSelector("#graph [data-toggle]");
  await retry.click("[data-action=continue]");
  await retry.click("#menu summary");
  await retry.click("#identity");
  await retry.fill("#name-dialog input", "课堂测试");
  await retry.click("#name-dialog .primary");
  await retry.waitForSelector("#name-dialog", { state: "hidden" });
  for (let i = 0; i < 2; i++) {
    await retry.locator("[data-action=guide]").filter({ hasText: "200x" }).click();
    await retry.waitForSelector("main:not([aria-busy=true])");
  }
  await retry.waitForSelector(".condition-check");
  await retry.locator(".condition-check input").first().check();
  await retry.click("[data-action=report]");
  await retry.waitForSelector(".condition-check", { state: "hidden" });
  await retry.close();
  for (const width of [320, 375, 430, 768, 1024, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 850 } });
    page.setDefaultTimeout(5000);
    page.on("pageerror", (err) => errors.push(err.message));
    await page.goto((env.STUDIO_URL || "http://localhost:4196") + "/teacher");
    await page.click("#teacherAuthForm button[type=submit]");
    const row = page.locator("[data-item]").filter({ hasText: "区分销量与增量" }).first();
    await row.waitFor();
    await page.screenshot({ path: join(out, width + "-teacher.png"), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width, "teacher " + width);
    await row.click();
    await page.waitForSelector(".trace");
    assert.match(await page.innerText(".diag-detail"), /课堂测试/);
    assert.match(await page.innerText(".diag-detail"), /学生自述用过/);
    await page.click(".blackboard summary");
    assert.match(await page.innerText(".blackboard"), /跨章题/);
    await page.screenshot({ path: join(out, width + "-evidence.png") });
    await page.click("[data-close]");
    await page.click("[data-tab='1']");
    await page.click("[data-tab='2']");
    await page.click("#clearTeacherSession");
    assert.equal(await page.locator(".trace").count(), 0);
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
