import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MISCONCEPTION_CARDS, detectRouteAndMisconception } from "../lib/v2/misconception-cards.mjs";
import { DAILY_MICRO_PUZZLES } from "../lib/v2/daily-puzzles.mjs";
import {
  verifyEquationSubstitution,
  verifyInequalitySignFlip,
  verifyQuadratic,
} from "../lib/v2/math-verifier.mjs";
import { MUTATION_STATUSES } from "../lib/v2/types.mjs";
import { handleV2Api } from "../lib/v2/api-handler.mjs";
import { FileStore } from "../lib/store.mjs";
import { createWorker } from "../cloud/worker.mjs";

test("16 cross-chapter misconception cards (M-01 ~ M-16) and cognitive routing work accurately", () => {
  assert.equal(MISCONCEPTION_CARDS.length, 16);
  for (const card of MISCONCEPTION_CARDS) {
    assert.match(card.id, /^M-\d{2}$/);
    assert.ok(card.applicableRoutes.length >= 1);
    assert.ok(card.patchRuleLabel.length >= 4);
  }
  const r1 = detectRouteAndMisconception("若关于 x 的一元二次方程 (k-1)x² + 2x + 1 = 0 有两个实数根");
  assert.equal(r1.card.id, "M-03");
  const r2 = detectRouteAndMisconception("求证：在复杂圆内接四边形中作辅助线证明全等");
  assert.equal(r2.route, "geometry");
});

test("mathVerifier (mathjs) passes all Section 5 deterministic checks", () => {
  // 1. verifyQuadratic: a = 0 -> DEGENERATE
  const deg = verifyQuadratic(0, 2, 1);
  assert.equal(deg.status, MUTATION_STATUSES.DEGENERATE);
  assert.deepEqual(deg.validRoots, [-0.5]);

  // 2. verifyQuadratic: Delta < 0 -> NO_SOLUTION
  const noSol = verifyQuadratic(2, -60, 500); // (40-x)(20+2x)=1300 => 2x^2 - 60x + 500 = 0, Delta = 3600 - 4000 < 0
  assert.equal(noSol.status, MUTATION_STATUSES.NO_SOLUTION);

  // 3. verifyQuadratic: wall-garden 20m fence, 10m wall, 48m^2 -> REALITY_FILTERED leaving only [6]
  const garden = verifyQuadratic(2, -20, 48, {
    xPositive: true,
    wallConstraint: { fenceLength: 20, wallLength: 10 },
  });
  assert.equal(garden.status, MUTATION_STATUSES.REALITY_FILTERED);
  assert.deepEqual(garden.validRoots, [6]);
  assert.match(garden.rejectedReasons[0], /12 米 > 墙长 10 米/);

  // 4. verifyEquationSubstitution: valid root vs extraneous denominator zero vs negative sqrt
  const ok = verifyEquationSubstitution("(40 - x) * (20 + 2 * x)", "1200", 20);
  assert.equal(ok.valid, true);
  const badDen = verifyEquationSubstitution("1 / (x - 2)", "1 / (x - 2)", 2, { denominatorExprs: ["x - 2"] });
  assert.equal(badDen.valid, false);
  assert.equal(badDen.extraneous, true);
  const badSqrt = verifyEquationSubstitution("sqrt(x - 5)", "1", 2, { sqrtExprs: ["x - 5"] });
  assert.equal(badSqrt.valid, false);

  // 5. verifyInequalitySignFlip
  const flipNeg = verifyInequalitySignFlip(-2, ">");
  assert.equal(flipNeg.flipped, true);
  assert.equal(flipNeg.expectedOp, "<");
  const flipZero = verifyInequalitySignFlip(0, ">");
  assert.equal(flipZero.degenerate, true);
});

test("Studio API: public stages, resume, ownership, incorrect reminders and verified mutation", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sijie-studio-"));
  try {
    const store = new FileStore(dir, dir);
    await store.init();
    const playerId = "test-studio";
    let view = {};
    async function send(key, body = {}) {
      const res = await handleV2Api({
        method: "POST",
        pathname: "/api/session/" + key,
        store,
        body: { playerId, sessionId: view.sessionId, version: view.version, ...body },
      });
      return res.body;
    }
    const step = async (action, extra = {}) => (view = await send("step", { action, ...extra }));
    view = await send("start", { puzzleId: "daily-profit-inventory" });
    assert.equal(view.stage, 0);
    assert.equal(view.experiment, undefined);
    await assert.rejects(send("teach-verify", { selectedRuleIds: ["rule-eq", "rule-goal"] }), { status: 409 });
    await assert.rejects(send("mutate", { value: 1200 }), { status: 409 });
    await assert.rejects(send("resume", { playerId: "another-user" }), { status: 404 });
    await step("bet", { index: 1 });
    await assert.rejects(step("next"), { status: 409 });
    const old = view.version;
    await step("hint", { question: "请直接告诉我答案" });
    await assert.rejects(send("step", { action: "hint", version: old }), { status: 409 });
    for (let i = 0; i < 3; i++) await step("hint");
    assert.ok(view.guide.demo);
    assert.equal(view.stage, 1);
    assert.ok(view.guide.decision);
    assert.deepEqual(await send("resume"), view);
    const privateRecord = await store.v2Round(view.sessionId);
    const sets = privateRecord.sets;
    const correct = (list) => list.find((o) => o.correct).id;
    for (let i = 0; i < 6 && view.stage === 1; i++) {
      assert.doesNotMatch(JSON.stringify(view), /solution|correct|answer|draft|variant|sets|misconception/);
      const j = view.guide.number - 1;
      await step("guide", { id: correct((view.guide.decision ? sets.confirm : sets.guide)[j]) });
    }
    assert.equal(view.solution.answer, "降价 20 元");
    await step("line", { index: privateRecord.progress.bug });
    await step("reason", { id: correct(sets.reasons) });
    await step("repair", { id: correct(sets.repair) });
    assert.ok(view.repair);
    await step("next");
    await assert.rejects(step("verify", { selectedRuleIds: [] }), { status: 409 });
    await step("predict", { id: correct(sets.variant) });
    await step("verify", { selectedRuleIds: sets.rules.map((o) => o.id) });
    assert.ok(!view.finished);
    await step("verify", { selectedRuleIds: sets.rules.filter((o) => o.correct).map((o) => o.id) });
    assert.equal(view.outcome, "示范后完成");
    await step("mutate", { value: 1300 });
    assert.equal(view.mutation.answer, "无法达到目标");
    await assert.rejects(step("mutate", { value: "abc" }), { status: 422 });
    const records = (await send("history")).records;
    assert.equal(records.length, 1);
    assert.equal(records[0].outcome, "示范后完成");
    assert.ok((await send("start", { practiceId: view.sessionId })).rawProblem.includes("1122"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Cloudflare Worker serves /api/session/daily-puzzle, /api/session/start and /web/* modules", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sijie-worker-v2ai-"));
  try {
    const store = new FileStore(dir, dir);
    await store.init();
    const worker = createWorker({
      storeFactory: async () => store,
      modelFactory: async () => ({ status: async () => ({ configured: false, available: false }) }),
    });
    const env = {
      ASSETS: {
        fetch: async (req) => new Response(`ok:${new URL(req.url).pathname}`, { status: 200 }),
      },
    };

    const dailyRes = await worker.fetch(
      new Request("https://sijie.test/api/session/daily-puzzle?playerId=w1"),
      env,
    );
    assert.equal(dailyRes.status, 200);
    const dailyJson = await dailyRes.json();
    assert.ok(dailyJson.puzzle.id);

    const send = async (key, data) =>
      worker.fetch(
        new Request("https://sijie.test/api/session/" + key, {
          method: "POST",
          headers: { "content-type": "application/json", origin: "https://sijie.test" },
          body: JSON.stringify({ playerId: "worker-studio", ...data }),
        }),
        env,
      );
    const started = await send("start", { puzzleId: dailyJson.puzzle.id });
    assert.equal(started.status, 200);
    const { sessionId, version } = await started.json();
    const entered = await send("step", { sessionId, version, action: "bet", index: 2 });
    const first = await entered.json();
    assert.equal(first.stage, 1);
    assert.ok(first.guide);
    assert.equal(first.solution, undefined);
    const history = await send("history", {});
    assert.equal((await history.json()).records[0].id, sessionId);
    const assetRes = await worker.fetch(
      new Request("https://sijie.test/web/features/apprentice-card-flow.js"),
      env,
    );
    assert.equal(assetRes.status, 200);
    assert.equal(await assetRes.text(), "ok:/web/features/apprentice-card-flow.js");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Hard Constraints Audit: Strict Single Entry (no multi-mode nav) & Zero Preachy Wording", async () => {
  const indexHtml = await readFile(join(process.cwd(), "index.html"), "utf8");
  assert.equal(
    /(找茬模式|押注模式|沙盒模式|魔改工坊|实验室大厅)/.test(indexHtml),
    false,
    "index.html must not contain multi-mode navigation!",
  );

  const forbidden = /(你做错了|请认真反思|下面我们来学习|记住这个公式)/u;
  assert.equal(forbidden.test(JSON.stringify(DAILY_MICRO_PUZZLES)), false);
  assert.equal(forbidden.test(JSON.stringify(MISCONCEPTION_CARDS)), false);

  for (const rel of [
    "web/features/home-entry.js",
    "web/features/apprentice-card-flow.js",
    "web/features/blind-spot-summary.js",
    "web/sandboxes/sandbox-host.js",
    "web/art.js",
  ]) {
    const src = await readFile(join(process.cwd(), rel), "utf8");
    assert.equal(forbidden.test(src), false, `Preachy wording found in ${rel}`);
  }
});
