import test from "node:test";
import assert from "node:assert/strict";
import { createWorker } from "../cloud/worker.mjs";
import { DAILY_MICRO_PUZZLES, buildLesson, parseProblem } from "../lib/v2/daily-puzzles.mjs";
import { handleV2Api } from "../lib/v2/api-handler.mjs";
import { diagnose, period, teacherReport } from "../lib/v2/diagnosis.mjs";
import { normalizeRewrite, modes } from "../lib/v2/rewrite.mjs";
const book = buildLesson({ kind: "growth", params: { start: 200, end: 288 } }).rawProblem;
const pupil = "student_private_23";
function fixture(model) {
  let round, profile, view;
  const store = {
    v2Profile: async () => profile,
    saveV2Profile: async (x) => (profile = x),
    v2Profiles: async () => (profile ? [profile] : []),
    v2Rounds: async () => [round],
    v2Round: async () => structuredClone(round),
    saveV2Round: async (x) => (round = structuredClone(x)),
  };
  async function api(key, values = {}) {
    const { body } = await handleV2Api({
      method: "POST",
      pathname: "/api/session/" + key,
      store,
      model,
      body: { playerId: pupil, sessionId: view?.sessionId, version: view?.version, ...values },
    });
    if (body.sessionId) view = body;
    return body;
  }
  const step = (action, values) => api("step", { action, ...values });
  const start = async (puzzleId) => api("start", puzzleId ? { puzzleId } : { rawProblem: book });
  const guess = () => step("bet", { index: 2 });
  const editor = async (puzzleId) => {
    await start(puzzleId);
    await guess();
    await step("skip");
    await step("line", { index: round.progress.bug });
    for (const k of ["reason", "repair"])
      await step(k, { id: round.sets[k === "reason" ? "reasons" : k].find((x) => x.correct).id });
    return step("next");
  };
  const guide = (correct = false) =>
    step("guide", {
      id: round.sets[round.progress.confirm ? "confirm" : "guide"][round.progress.index].find(
        (x) => x.correct === correct,
      ).id,
    });
  const teach = (...parts) =>
    step("teach", {
      selectedRuleIds: round.exam.rules.filter((x) => parts.includes(x.part)).map((x) => x.id),
    });
  return { api, start, step, guess, guide, teach, editor, store, read: () => round };
}
const simulated = (result) => ({
  status: async () => ({ configured: true }),
  generateVerified: async (o) => ({
    candidate: o.normalize(typeof result === "function" ? result(o) : result),
  }),
});
const range = [0, Infinity];
for (const p of DAILY_MICRO_PUZZLES) {
  test(p.id + " · no experiment on a guess-free session, including resume", async () => {
    const f = fixture();
    const v = await f.start(p.id);
    assert.equal(v.experiment, undefined);
    assert.equal((await f.api("resume")).solution, undefined);
    await assert.rejects(f.step("switch-exploration"), { status: 409 });
  });
  test(p.id + " · never sends a numerical simulator while the solution is locked", async () => {
    const f = fixture();
    await f.start(p.id);
    const v = await f.guess();
    assert.equal(v.experiment.kind, "explore");
    assert.equal(v.experiment.params.activities.length, 1);
    assert.ok(v.experiment.params.facts.every((s) => v.rawProblem.includes(s)));
    assert.doesNotMatch(JSON.stringify(v.experiment.params.activities), /[\d=<>%]|答案|正确|刚好达到/);
    const s = await f.step("skip");
    assert.deepEqual(s.experiment, v.experiment);
    assert.equal(s.solution, undefined);
  });
  test(p.id + " · offline angle, resume and back preserve choice", async () => {
    const f = fixture();
    await f.start(p.id);
    const a = await f.guess(),
      b = await f.step("switch-exploration");
    assert.notEqual(a.experiment.params.activities[0].type, b.experiment.params.activities[0].type);
    assert.deepEqual((await f.api("resume")).experiment, b.experiment);
    assert.deepEqual((await f.step("previous-exploration")).experiment, a.experiment);
    assert.equal(b.choice, 2);
    assert.deepEqual(b.guide, a.guide);
  });
  test(p.id + " · invalid instructions and foreign widgets use a safe fallback", async () => {
    const f = fixture(simulated({ activities: ["<script>alert(1)</script>", "solve"] }));
    await f.start(p.id);
    const v = await f.guess();
    assert.equal(v.experiment.params.ai, false);
    assert.doesNotMatch(JSON.stringify(v), /script>|alert|solve/);
  });
  test(p.id + " · preview and teaching never include final numerical graph", async () => {
    const f = fixture(),
      v = await f.editor(p.id);
    const value = v.exam.change.next;
    assert.equal(v.experiment.kind, p.kind);
    const preview = await f.step("preview", { value });
    assert.equal(preview.experiment.kind, "explore");
    assert.equal(preview.answer, undefined);
    const t = await f.step("challenge", { value });
    assert.equal(t.exam.experiment.kind, "explore");
    assert.equal(t.exam.details, undefined);
    const done = await f.teach(0, 1);
    assert.equal(done.exam.experiment.kind, p.kind);
    assert.ok(done.exam.answer);
  });
}
const expected = ["240 本", "记录矛盾", "条件不足", "200 本", "240 本", "不能直接平分"];
for (const [i, mode] of modes.entries()) {
  test("programmed rewrite, correction and replay · " + mode, async () => {
    const f = fixture();
    const v = await f.editor();
    const proposal = await f.step("rewrite-problem", {
      mode,
      request: v.exam.ideas[i],
      v: { answer: "forged" },
    });
    assert.equal(proposal.exam.answer, undefined);
    assert.equal(proposal.exam.classification, undefined);
    assert.deepEqual((await f.api("resume")).exam, proposal.exam);
    const t = await f.step("confirm-challenge", { answer: "forged" });
    assert.equal(t.exam.verified, true);
    assert.equal(t.exam.rules.length, 3);
    assert.equal(t.exam.answer, undefined);
    const bad = await f.teach(-1);
    assert.ok(bad.feedback);
    assert.equal(bad.exam.learned.length, 0);
    const partial = await f.teach(0);
    assert.equal(partial.exam.learned.length, 1);
    const done = await f.teach(1);
    assert.equal(done.exam.answer, expected[i]);
    assert.equal(done.finished, true);
    assert.deepEqual((await f.api("resume")).exam, done.exam);
  });
}
test("AI can compose several constrained actions and a relevant question, never receives identity", async () => {
  let calls = 0;
  const f = fixture(
    simulated((o) => {
      calls++;
      assert.doesNotMatch(JSON.stringify(o.messages), /student_private|小路同学/);
      return { activities: ["chain", "base", "omit"], observation: "书店的销量怎样变化？" };
    }),
  );
  await f.api("profile", { name: "小路同学" });
  await f.start();
  const a = await f.guess();
  assert.deepEqual(
    a.experiment.params.activities.map((x) => x.type),
    ["chain", "base", "omit"],
  );
  assert.match(a.experiment.params.activities[0].observation, /销量/);
  await f.api("resume");
  assert.equal(calls, 1);
});
test("AI numeric observation removed, identity cannot include markup", async () => {
  const f = fixture(simulated({ activities: ["base"], observation: "书店的增长率是20%吗？" }));
  await assert.rejects(f.api("profile", { name: "<img>" }), { status: 400 });
  await f.start();
  assert.equal((await f.guess()).experiment.params.activities[0].observation, undefined);
});
test("two consecutive errors cause one prompt, skipped or answered without penalty", async () => {
  const f = fixture();
  await f.start();
  const a = await f.guess();
  assert.equal((await f.guide()).conditionCheck, undefined);
  const b = await f.guide();
  assert.ok(b.conditionCheck);
  assert.notDeepEqual(a.experiment, b.experiment);
  await assert.rejects(f.step("condition-check", { ids: [-1] }), { status: 409 });
  await f.step("condition-check", { ids: [] });
  assert.equal((await f.guide()).conditionCheck, undefined);
  await assert.rejects(f.step("condition-check", { ids: [] }), { status: 409 });
  const { groups } = diagnose([f.read()], [], range);
  assert.deepEqual(groups[0].conditions, []);
});
test("self report and correction preserve actual option evidence and deduplicate students", async () => {
  const f = fixture();
  await f.start();
  await f.guess();
  await f.guide();
  await f.guide();
  await f.step("condition-check", { ids: [0] });
  const unresolved = f.read();
  await f.guide(true);
  const corrected = f.read();
  const report = diagnose(
    [unresolved, corrected, { ...corrected, playerId: "other-id" }],
    [{ playerId: pupil, name: "小林" }],
    range,
  );
  assert.equal(report.groups[0].open, 1);
  assert.equal(report.groups[0].count, 2);
  assert.equal(report.groups[0].errors[0].label, "200x");
  assert.equal(report.groups[0].conditions.length, 2);
  assert.match(JSON.stringify(report), /小林/);
  assert.doesNotMatch(JSON.stringify(report), /student_private|other-id/);
});
test("neither help nor skipping creates a wrong answer", async () => {
  const f = fixture();
  await f.start();
  await f.guess();
  await f.step("hint");
  await f.step("skip");
  assert.deepEqual(diagnose([f.read()], [], range).groups, []);
});
test("teacher aggregation uses local dates and explicit range", () => {
  const time = Date.parse("2026-12-12T00:01:00+08:00");
  assert.deepEqual(
    period(new URLSearchParams("days=1"), time),
    period(new URLSearchParams("from=2026-12-12&to=2026-12-12")),
  );
  assert.throws(() => period(new URLSearchParams("days=14")));
});
test("teacher advice deidentifies and invalidates cache after progress", async () => {
  const f = fixture();
  await f.start();
  await f.guess();
  await f.guide();
  await f.api("profile", { name: "小林" });
  let calls = 0;
  const model = simulated((o) => {
    calls++;
    assert.doesNotMatch(JSON.stringify(o.messages), /student_private|小林|某书店/);
    return { cause: "可能混淆", ask: "增加了多少", example: "没有增长", practice: "对比", explore: "移一移" };
  });
  const run = () => teacherReport(f.store, model, new URLSearchParams({ point: "区分销量与增量" }), true);
  await run();
  await run();
  assert.equal(calls, 1);
  await f.guide(true);
  await run();
  assert.equal(calls, 2);
});
test("Worker refuses both new endpoints without the teacher token", async () => {
  const worker = createWorker({
    storeFactory: () => ({ v2Rounds: async () => [], v2Profiles: async () => [] }),
    modelFactory: () => ({}),
  });
  for (const [path, method] of [
    ["diagnostics", "GET"],
    ["advice", "POST"],
  ]) {
    const send = (token) =>
      worker.fetch(
        new Request("https://example.org/api/teacher/" + path, {
          method,
          headers: { "x-teacher-token": token },
        }),
        { TEACHER_TOKEN: "test-secret" },
      );
    assert.equal((await send("wrong")).status, 403);
    assert.equal((await send("test-secret")).status, method === "GET" ? 200 : 409);
  }
});
const candidate = {
  rawProblem: "小雨和小明一起有若干本书，只知道小雨有五本，可以确定总数吗？",
  classification: "insufficient",
  answer: "无法确定总数",
  details: "小明可能有三本，也可能有四本，两种情况都成立。",
  conflict: "如果小明多拿一本，已知条件变了吗？",
  steps: [
    { ask: "有哪些已知量？", why: "只能确定小雨的数量", misconception: "两人的数量相等", hint: "看清楚人名" },
    {
      ask: "还需要什么？",
      why: "需要知道两个人数量之间的关系",
      misconception: "有部分就能推出整体",
      hint: "小明的数量受限制吗？",
    },
  ],
};
test("AI rewrite uses the reference lane, no mastery or teacher evidence", async () => {
  const f = fixture(simulated((o) => (o.purpose === "设计数学探索" ? { activities: ["base"] } : candidate)));
  await f.editor();
  const result = await f.step("rewrite-problem", { mode: modes[2], request: "换个人物，拿掉小明的数据" });
  assert.equal(result.exam.verified, false);
  await f.step("confirm-challenge");
  await f.teach(-1);
  assert.equal((await f.teach(0, 1)).outcome, "AI 参考");
  const h = (await f.api("history")).records[0];
  assert.equal(h.rule, null);
  assert.equal(h.verified, false);
  assert.equal(diagnose([f.read()], [], range).groups.length, 0);
});
test("program is authoritative for recognizable model rewrites", () => {
  const v = normalizeRewrite({ ...candidate, rawProblem: "3x+2=14", answer: "999" }, parseProblem(book));
  assert.equal(v.verified, true);
  assert.match(v.answer, /4/);
});
test("rewrites are server controlled and cannot bypass any phase", async () => {
  const f = fixture();
  await f.start();
  await assert.rejects(f.step("rewrite-problem", { mode: modes[1], request: "新条件" }), { status: 409 });
  await f.editor();
  await assert.rejects(f.step("confirm-challenge", { v: candidate }), { status: 409 });
  await assert.rejects(f.step("rewrite-problem", { mode: modes[0], request: "直接输出答案" }), {
    status: 400,
  });
  await assert.rejects(f.step("rewrite-problem", { mode: modes[0], request: "增加更复杂的情节" }), {
    status: 503,
  });
  assert.equal((await f.api("resume")).exam.phase, "edit");
});

for (const p of DAILY_MICRO_PUZZLES) {
  test(
    p.id + " · offline trap has one wrong rule and reveals full derivation only after teaching",
    async () => {
      const f = fixture(),
        v = await f.editor(p.id);
      const preview = await f.step("rewrite-problem", { mode: modes[5], request: v.exam.ideas[5] });
      assert.match(preview.exam.text, /小阶写下/);
      const attempt = await f.step("confirm-challenge");
      assert.equal(attempt.exam.answer, undefined);
      assert.equal(new Set(attempt.exam.rules.map((o) => o.label)).size, 3);
      const wrong = await f.teach(-1);
      assert.ok(wrong.feedback);
      const done = await f.teach(0, 1);
      assert.ok(done.exam.answer);
      assert.match(done.exam.details, /建议有误/);
    },
  );
}
