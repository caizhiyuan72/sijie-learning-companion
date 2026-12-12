// Run against the same isolated studio server as browser-studio.mjs.
// Only the model is synthetic. Use the real V2 handler for all session actions.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { join } from "node:path";
import { mkdir } from "node:fs/promises";
import { handleV2Api } from "../lib/v2/api-handler.mjs";
import { buildLesson } from "../lib/v2/daily-puzzles.mjs";
import { createRound } from "../lib/v2/state-machine.mjs";

const env = process.env;
const { chromium } = await import(
  env.PLAYWRIGHT_MODULE_PATH
    ? pathToFileURL(join(env.PLAYWRIGHT_MODULE_PATH, "index.mjs")).href
    : "playwright"
);
const browser = await chromium.launch({ executablePath: env.CHROME_PATH });
const out = env.STUDIO_OUTPUT || ".recovery/screens";
await mkdir(out, { recursive: true });
try {
  for (const width of [320, 390, 1280]) {
    const page = await browser.newPage({ viewport: { width, height: 850 }, reducedMotion: "reduce" });
    page.setDefaultTimeout(6000);
    const errors = [],
      calls = [];
    page.on("pageerror", (e) => errors.push(e.message));
    let r = createRound(buildLesson({ kind: "garden", params: { l: 20, w: 18, s: 48 } }), "studio-tester");
    r.stage = 3;
    r.progress.caught = true;
    const store = {
      v2Round: async () => structuredClone(r),
      saveV2Round: async (v) => (r = structuredClone(v)),
    };
    const model = {
      status: async () => ({ configured: true }),
      callJson: async (messages) => {
        const {
          当前参数: { w },
          方向,
        } = JSON.parse(messages[1].content);
        const ideas = {
          增加条件: ["要求垂直于墙的一边至少长3米。", "要求垂直于墙的一边至少长7米。"],
          换个问法: [`墙长仍为${w}米，改问菜园周长。`, "改问沿墙边有哪些可能的长度。"],
          减少条件: ["去掉面积限制，改问菜园面积最大是多少。"],
          反向出题: ["已知菜园宽为3米，反求至少需要多长的墙。"],
          改变情境: ["把靠墙的菜园换成靠围墙的矩形球场。"],
          设计陷阱: ["墙长改为9米，问哪些边长可用。"],
        };
        if (方向.length === 1) ideas[方向[0]] = ["要求垂直于墙的一边至少长8米。"];
        return { value: { ideas } };
      },
    };
    let fail = false,
      delay = null;
    await page.addInitScript(() => localStorage.setItem("sijie_v2_player_id", "studio-tester"));
    await page.route("**/api/session/*", async (route) => {
      const request = route.request(),
        body = request.postDataJSON();
      if (body.action === "rewrite-ideas") {
        calls.push(body);
        if (fail) return route.abort();
        if (delay) await delay;
      }
      const { body: json } = await handleV2Api({
        method: "POST",
        pathname: new URL(request.url()).pathname,
        model,
        store,
        body,
      });
      await route.fulfill({ json });
    });
    const clickMode = (m) => page.click('[data-mode="' + m + '"]');
    const text = () => page.inputValue("#idea");
    const waitText = (s) =>
      page.waitForFunction((str) => document.querySelector("#idea")?.value.includes(str), s);
    const swap = () => page.click(".idea-example");
    const waitLoaded = () =>
      page.waitForFunction(() => document.querySelector(".idea-info")?.textContent.includes("AI 建议"));
    await page.goto((env.STUDIO_URL || "http://localhost:4196") + "/#/learn/" + r.id);
    await page.waitForSelector(".directions");
    assert.equal(await page.locator("[data-mode]").count(), 7);
    const picked = page.locator('[data-forecast][aria-pressed="true"]');
    const predict = (label) => page.locator("[data-forecast]").filter({ hasText: label }).click();
    await predict("一种");
    assert.equal(r.exam, undefined);
    assert.equal(r.version, 0);
    await clickMode("增加条件");
    await waitText("3米");
    await page.screenshot({ path: join(out, width + "-ideas.png"), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.fill("#idea", "我想让菜园的宽恰好等于5米");
    await clickMode("减少条件");
    assert.match(await text(), /面积/);
    await page.fill("#idea", "");
    await clickMode("增加条件");
    assert.match(await text(), /恰好/);
    await swap();
    await waitText("7米");
    await page.reload();
    await waitText("7米");
    await page.click(".restore-idea");
    assert.match(await text(), /恰好/);
    await clickMode("减少条件");
    assert.equal(await text(), "");
    assert.ok(await page.isDisabled(".create-idea"));
    await page.click("[data-page='2']");
    await page.click("[data-page='3']");
    await clickMode("增加条件");
    assert.match(await text(), /恰好/);
    assert.equal(calls.length, 1);
    assert.equal(r.version, 0);
    await swap();
    await waitText("8米");
    assert.equal(calls.length, 2);
    assert.equal(calls[1].mode, "增加条件");
    assert.ok(!JSON.stringify(calls[1]).includes("恰好"));

    let release;
    delay = new Promise((resolve) => {
      release = resolve;
    });
    await clickMode("");
    assert.equal(await picked.innerText(), "一种");
    await page.fill("#valueValue", "11");
    assert.equal(await picked.count(), 0);
    await clickMode("换个问法");
    await page.fill("#idea", "我想改问周长");
    await page.waitForFunction(() => document.querySelector(".idea-info").textContent.includes("已保存"));
    await clickMode("");
    delay = null;
    await page.fill("#valueValue", "13");
    await clickMode("反向出题");
    await waitLoaded();
    release();
    await clickMode("换个问法");
    assert.equal(await text(), "我想改问周长");
    assert.equal(calls.at(-1).value, 13);
    await swap();
    await waitText("13米");
    await page.waitForSelector(".newproblem:has-text('13')");
    await clickMode("增加条件");
    await swap();
    await waitText("7米");
    delay = new Promise((resolve) => {
      release = resolve;
    });
    await page.click(".idea-example");
    await page.waitForSelector(".idea-example:disabled");
    await page.fill("#idea", "要求垂直于墙的一边至少长5米。");
    delay = null;
    release();
    await page.waitForFunction(() => !document.querySelector(".idea-example").disabled);
    assert.match(await text(), /5米/);
    await page.click(".create-idea");
    await page.waitForSelector(".comparison");
    assert.match(await page.innerText(".newproblem"), /13.*至少为\s*5/s);
    assert.equal(r.exam, undefined);
    assert.equal(r.version, 1);
    assert.equal(await picked.count(), 0);
    await predict("两种");
    await page.reload();
    await page.waitForSelector(".comparison");
    assert.equal(await picked.innerText(), "两种");
    assert.equal(r.exam, undefined);
    assert.equal(await page.locator(".forecast-review").count(), 0);
    await page.click(".edit-again summary");
    await clickMode("反向出题");
    await waitLoaded();
    assert.equal(calls.at(-1).value, undefined);
    assert.ok(await page.isDisabled("[data-action=confirm-challenge]"));
    assert.equal(await page.isVisible(".forecast"), false);
    await page.click("[data-action=discard-rewrite]");
    await page.waitForSelector(".directions");
    await clickMode("增加条件");
    assert.match(await text(), /5米/);
    fail = true;
    await clickMode("");
    await page.fill("#valueValue", "15");
    await clickMode("设计陷阱");
    await page.waitForSelector(".idea-info:has-text('本地建议')");
    assert.ok(await text());
    assert.equal(r.exam, undefined);
    await clickMode("增加条件");
    await page.click(".create-idea");
    await page.waitForSelector(".comparison");
    assert.equal(await picked.count(), 0);
    await predict("两种");
    await page.screenshot({ path: join(out, width + "-forecast.png"), fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.click("[data-action=confirm-challenge]");
    await page.waitForSelector(".scratch");
    assert.equal(r.exam.creation.prediction, "两种");
    assert.equal(r.exam.creation.source, "edited");
    assert.equal(await page.locator(".forecast-review").count(), 0);
    await page.reload();
    await page.waitForSelector(".scratch");
    await page.screenshot({ path: join(out, width + "-attempt.png"), fullPage: true });
    for (const term of ["有两条边", "每个候选宽"])
      await page.locator("[data-action=rule]").filter({ hasText: term }).click();
    await page.click("[data-action=teach]");
    await page.waitForSelector(".forecast-review");
    await page.reload();
    await page.waitForSelector(".forecast-review");
    assert.match(await page.innerText(".forecast-review"), /两种.*一种/s);
    assert.match(await page.innerText(".forecast-review"), /4 米/);
    assert.match(await page.innerText(".worked"), /6 米/);
    assert.match(await page.innerText("article"), /独立完成/);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.screenshot({ path: join(out, width + "-reflection.png"), fullPage: true });
    assert.deepEqual(errors, []);
    console.log(width, "rewrite ok");
    await page.close();
  }
} finally {
  await browser.close();
}
