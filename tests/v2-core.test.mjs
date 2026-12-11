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
  verifyQuadratic
} from "../lib/v2/math-verifier.mjs";
import { MUTATION_STATUSES, SANDBOX_TYPES, VERIFICATION_TIERS } from "../lib/v2/types.mjs";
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
  const garden = verifyQuadratic(2, -20, 48, { xPositive: true, wallConstraint: { fenceLength: 20, wallLength: 10 } });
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

test("Full Spec Section 4 API lifecycle: start -> teach-verify (CRASHED -> PASSED) -> mutate -> blind-spots", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sijie-v2ai-test-"));
  try {
    const store = new FileStore(dir, dir);
    await store.init();
    const playerId = "stu-v2ai";

    // 1. Daily cold-start card
    const daily = await handleV2Api({
      method: "GET",
      pathname: "/api/session/daily-puzzle",
      searchParams: new URLSearchParams({ index: "0", playerId }),
      store
    });
    assert.equal(daily.status, 200);
    assert.equal(daily.body.puzzle.id, "daily-profit-inventory");

    // 2. POST /api/session/start with daily puzzle
    const start1 = await handleV2Api({
      method: "POST",
      pathname: "/api/session/start",
      body: { puzzleId: "daily-profit-inventory", playerId },
      store
    });
    assert.equal(start1.status, 200);
    assert.equal(start1.body.route, "modeling");
    assert.equal(start1.body.verificationTier, VERIFICATION_TIERS.A_DETERMINISTIC);
    assert.equal(start1.body.sandbox.type, SANDBOX_TYPES.VALUE_PROBE);
    assert.equal(start1.body.buggyDraft.length, 3);
    assert.equal(start1.body.guidedTeachSteps.length, 3);
    assert.equal(start1.body.stuckPointHints.length, 3);

    // 2b. POST /api/session/guide-hint — interactive "教我做题" stuck-point hint
    const hintRes = await handleV2Api({
      method: "POST",
      pathname: "/api/session/guide-hint",
      body: { sessionId: start1.body.sessionId, stuckPointId: "sp-p1", stepIndex: 1 },
      store
    });
    assert.equal(hintRes.status, 200);
    assert.match(hintRes.body.hint, /20 \+ 2x/);

    // 3. POST /api/session/teach-verify — missing expected rule -> CRASHED
    const crash = await handleV2Api({
      method: "POST",
      pathname: "/api/session/teach-verify",
      body: { sessionId: start1.body.sessionId, playerId, selectedRuleIds: ["rule-eq"], bugCaught: true },
      store
    });
    assert.equal(crash.body.status, "CRASHED");
    assert.deepEqual(crash.body.missingRuleIds, ["rule-goal"]);

    // Patch rule -> PASSED
    const pass1 = await handleV2Api({
      method: "POST",
      pathname: "/api/session/teach-verify",
      body: { sessionId: start1.body.sessionId, playerId, selectedRuleIds: ["rule-eq", "rule-goal"], bugCaught: true },
      store
    });
    assert.equal(pass1.body.status, "PASSED");
    assert.equal(pass1.body.patchedAfterCrash, true);

    // 4. POST /api/session/mutate — targetProfit = 1300 (exceeds max 1250 -> NO_SOLUTION)
    const mutNoSol = await handleV2Api({
      method: "POST",
      pathname: "/api/session/mutate",
      body: { sessionId: start1.body.sessionId, modifiedCondition: "1300", modifiedParams: { targetProfit: 1300 } },
      store
    });
    assert.equal(mutNoSol.body.status, MUTATION_STATUSES.NO_SOLUTION);

    // Mutate condition: "单件至少赚 25 元" -> filters x = 20 (unit profit 20 < 25), keeps x = 10 -> REALITY_FILTERED!
    const mutFilter = await handleV2Api({
      method: "POST",
      pathname: "/api/session/mutate",
      body: { sessionId: start1.body.sessionId, modifiedCondition: "单件至少赚25元" },
      store
    });
    assert.equal(mutFilter.body.status, MUTATION_STATUSES.REALITY_FILTERED);
    assert.deepEqual(mutFilter.body.verifierResult.validRoots, [10]);

    // 5. Start custom wall-garden quadratic word problem -> exact deterministic parsing
    const start2 = await handleV2Api({
      method: "POST",
      pathname: "/api/session/start",
      body: { rawProblem: "用 20 米长的篱笆，一面靠着长 10 米的墙，围成一个面积为 48 平方米的矩形菜园，求垂直于墙的边长 x。", playerId },
      store
    });
    assert.equal(start2.body.sandbox.type, SANDBOX_TYPES.VALUE_PROBE);
    assert.match(start2.body.buggyDraft[1].content, /2x² - 20x \+ 48 = 0/);

    // 5b. DeepSeekClient.callJson returns { value: ... } -> verify orchestrator consumes .value & sets aiPowered=true
    const mockDeepSeek = {
      status: async () => ({ configured: true, available: true }),
      callJson: async () => ({
        value: {
          title: "连续两月销售额增长率陷阱",
          prefaceContract: "小阶总把连续两月增长率乘 2，快帮它抓漏洞！",
          strippedElements: [{ label: "1月基数", value: "20 万元" }, { label: "3月目标", value: "28.8 万元" }],
          intuitionBet: { question: "连续两个月等速增长，应该用 (1+x)² 还是 (1+2x)？", options: ["(1+x)²", "(1+2x)"], reassuranceNote: "不用算，猜错不扣分" },
          sandbox: { type: "value_probe", params: { variableName: "x", min: 0, max: 50, step: 5, default: 10, formulas: [{ label: "3月销售额", expr: "20 * (1 + x / 100) ^ 2", unit: "万元", targetValue: 28.8 }] } },
          buggyDraft: [
            { stepIndex: 1, content: "设月平均增长率为 x。", isBuggyStep: false },
            { stepIndex: 2, content: "连增两个月，列式 20(1 + 2x) = 28.8，解得 x = 22%。", isBuggyStep: true },
            { stepIndex: 3, content: "答：月平均增长率为 22%。", isBuggyStep: false }
          ],
          bugReasonOptions: [
            { id: "o1", label: "第3个月要在2月基础上再乘(1+x)，应为(1+x)²", isCorrectReason: true, feedback: "20(1+x)² = 28.8 ⇒ (1+x)² = 1.44 ⇒ x = 20%！" },
            { id: "o2", label: "28.8 除以 20 算错了", isCorrectReason: false, feedback: "28.8 ÷ 20 = 1.44 没错，错在公式写成了线性！" },
            { id: "o3", label: "应该把负根 -2.2 也保留", isCorrectReason: false, feedback: "增长率不可能为 -220%！" }
          ],
          finalAnswer: "月平均增长率为 20%",
          fullSolutionSteps: ["设月平均增长率为 x。", "列方程 20(1 + x)² = 28.8，得 (1 + x)² = 1.44。", "解得 x₁ = 0.2 = 20%，x₂ = -2.2（舍去）。答：月平均增长率为 20%。"],
          apprenticeMiniTest: {
            variantProblem: "若 1 月 10 万、3 月 12.1 万，求月平均增长率。",
            expectedRuleIds: ["r1", "r2"],
            ruleChips: [{ id: "r1", label: "连增两期列 (1+x)²" }, { id: "r2", label: "舍去不合实际的负根" }, { id: "r3", label: "直接用 1+2x" }],
            passDemo: "10(1+x)²=12.1 ⇒ x=10%！",
            failDemo: "哎呀我又写成 10(1+2x) 了！"
          },
          mutationSuggestion: { prompt: "把 3 月销售额改成 32 万元试试！", editableParamKey: "target", editableParamLabel: "3月销售额", defaultValue: 32 }
        }
      })
    };
    const aiStart = await handleV2Api({
      method: "POST",
      pathname: "/api/session/start",
      body: { rawProblem: "某商店 1 月份销售额为 20 万元，3 月份销售额达到 28.8 万元，求月平均增长率。", playerId },
      store,
      model: mockDeepSeek
    });
    assert.equal(aiStart.body.aiPowered, true);
    assert.equal(aiStart.body.finalAnswer, "月平均增长率为 20%");
    assert.match(aiStart.body.buggyDraft[1].content, /20\(1 \+ 2x\)/);
    await handleV2Api({
      method: "POST",
      pathname: "/api/session/teach-verify",
      body: { sessionId: start2.body.sessionId, playerId, selectedRuleIds: ["rule-eq", "rule-wall"], bugCaught: true },
      store
    });

    // 6. Start unfamiliar complex geometry problem -> graceful degradation sandbox.type === 'none' + confidenceWarning!
    const start3 = await handleV2Api({
      method: "POST",
      pathname: "/api/session/start",
      body: { rawProblem: "在任意凸四边形 ABCD 中，作三条辅助线求证某线段垂直平分线交点共圆。", playerId },
      store
    });
    assert.equal(start3.body.route, "geometry");
    assert.equal(start3.body.verificationTier, VERIFICATION_TIERS.B_LOGIC_GATED);
    assert.equal(start3.body.sandbox.type, SANDBOX_TYPES.NONE);
    assert.ok(start3.body.confidenceWarning);

    const pass3 = await handleV2Api({
      method: "POST",
      pathname: "/api/session/teach-verify",
      body: { sessionId: start3.body.sessionId, playerId, selectedRuleIds: ["rule-core", "rule-check"], bugCaught: true },
      store
    });
    // After 3 problems, BlindSpotSummary automatically activates readyForReview!
    assert.equal(pass3.body.blindSpotSummary.totalSolved, 3);
    assert.equal(pass3.body.blindSpotSummary.readyForReview, true);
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
      modelFactory: async () => ({ status: async () => ({ configured: false, available: false }) })
    });
    const env = {
      ASSETS: {
        fetch: async req => new Response(`ok:${new URL(req.url).pathname}`, { status: 200 })
      }
    };

    const dailyRes = await worker.fetch(new Request("https://sijie.test/api/session/daily-puzzle?playerId=w1"), env);
    assert.equal(dailyRes.status, 200);
    const dailyJson = await dailyRes.json();
    assert.ok(dailyJson.puzzle.id);

    const assetRes = await worker.fetch(new Request("https://sijie.test/web/features/apprentice-card-flow.js"), env);
    assert.equal(assetRes.status, 200);
    assert.equal(await assetRes.text(), "ok:/web/features/apprentice-card-flow.js");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("Hard Constraints Audit: Strict Single Entry (no multi-mode nav) & Zero Preachy Wording", async () => {
  const indexHtml = await readFile(join(process.cwd(), "index.html"), "utf8");
  assert.equal(/(找茬模式|押注模式|沙盒模式|魔改工坊|实验室大厅)/.test(indexHtml), false, "index.html must not contain multi-mode navigation!");

  const forbidden = /(你做错了|请认真反思|下面我们来学习|记住这个公式)/u;
  assert.equal(forbidden.test(JSON.stringify(DAILY_MICRO_PUZZLES)), false);
  assert.equal(forbidden.test(JSON.stringify(MISCONCEPTION_CARDS)), false);

  for (const rel of [
    "web/features/home-entry.js",
    "web/features/apprentice-card-flow.js",
    "web/features/blind-spot-summary.js",
    "web/sandboxes/function-axis-sandbox.js",
    "web/sandboxes/value-probe-sandbox.js",
    "web/sandboxes/geometry-template-sandbox.js"
  ]) {
    const src = await readFile(join(process.cwd(), rel), "utf8");
    assert.equal(forbidden.test(src), false, `Preachy wording found in ${rel}`);
  }
});
