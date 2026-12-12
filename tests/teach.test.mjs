import test from "node:test";
import assert from "node:assert/strict";
import { advance, createRound, publicRound } from "../lib/v2/state-machine.mjs";
import { buildLesson, parseProblem, DAILY_MICRO_PUZZLES } from "../lib/v2/daily-puzzles.mjs";
import { handleV2Api } from "../lib/v2/api-handler.mjs";

const books = "某书店一月份卖出图书200本，三月份卖出288本。假设二月和三月的月增长率相同，求月增长率。";
const correct = (list) => list.find((s) => s.correct).id;
function round(payload = parseProblem(books)) {
  const r = createRound(payload, "student-22");
  const act = (action, extra = {}) => {
    advance(r, { action, ...extra });
    return publicRound(r);
  };
  const step = () =>
    act("guide", { id: correct((r.progress.confirm ? r.sets.confirm : r.sets.guide)[r.progress.index]) });
  const fix = () => {
    act("line", { index: r.progress.bug });
    act("reason", { id: correct(r.sets.reasons) });
    assert.equal(publicRound(r).solution, undefined);
    act("repair", { id: correct(r.sets.repair) });
  };
  const edit = () => {
    act("bet", { index: 0 });
    act("skip");
    fix();
    return act("next");
  };
  const teach = (...parts) =>
    act("teach", { selectedRuleIds: parts.map((part) => r.exam.rules.find((s) => s.part === part).id) });
  return { act, r, step, fix, edit, teach };
}
for (let i = 0; i < 6; i++)
  test("Skip at decision " + i + " preserves progress and gates the answer", () => {
    const { act, r, fix, step } = round();
    assert.throws(() => act("skip"), { status: 409 });
    act("bet", { index: 1 });
    for (let j = 0; j < i; j++) step();
    const before = publicRound(r);
    const view = act("skip");
    assert.equal(view.stage, 2);
    assert.deepEqual(view.guide, before.guide);
    assert.equal(view.solution, undefined);
    assert.equal(view.finished, undefined);
    assert.deepEqual(r.progress.missed, []);
    for (const action of ["next", "predict", "challenge", "verify", "mutate", "teach", "repair", "skip"]) {
      assert.throws(() => act(action, { value: 338 }), { status: 409 });
    }
    while (publicRound(r).guide) step();
    assert.equal(publicRound(r).solution, undefined);
    fix();
    assert.equal(publicRound(r).solution.answer, "20%");
  });
test("A demonstration survives skip, and a wrong correction cannot unlock answers", () => {
  const { r, act } = round();
  act("bet", { index: 0 });
  for (let i = 0; i < 3; i++) act("hint");
  assert.ok(act("skip").guide.demo);
  act("line", { index: r.progress.bug });
  act("reason", { id: correct(r.sets.reasons) });
  assert.equal(act("repair", { id: r.sets.repair.find((s) => !s.correct).id }).solution, undefined);
  assert.throws(() => act("next"), { status: 409 });
});
for (const p of DAILY_MICRO_PUZZLES)
  test(p.id + " challenge, hints and saved progress", () => {
    const { r, act, edit, teach } = round(buildLesson(p));
    const draft = edit().exam;
    assert.equal(draft.phase, "edit");
    const v = act("challenge", { value: draft.change.next });
    assert.equal(v.exam.text, draft.text);
    assert.equal(v.exam.phase, "teach");
    assert.ok(v.exam.doubt);
    assert.doesNotMatch(JSON.stringify(v.exam), /"(answer|correct|part|details|conflict|steps|demo)"/);
    assert.throws(() => act("predict", { id: correct(r.sets.variant) }), { status: 409 });
    assert.throws(() => act("challenge", { value: draft.change.next }), { status: 409 });
    assert.throws(() => act("teach", { selectedRuleIds: ["fake"] }), { status: 409 });
    assert.equal(teach(0, 1, -1).exam.learned.length, 0);
    const stalled = teach(-1);
    assert.ok(stalled.feedback && stalled.exam.tip);
    const partial = teach(0);
    assert.equal(partial.exam.learned.length, 1);
    assert.equal(partial.exam.tip, null);
    assert.equal(teach(-1, 1).exam.learned.length, 1);
    const done = teach(1);
    assert.equal(done.exam.phase, "done");
    assert.equal(done.exam.answer, r.payload.variant.answer);
    assert.equal(done.outcome, "提示后完成");
    assert.throws(() => act("mutate", { value: draft.change.next }), { status: 409 });
  });
test("Growth: edit both months and recompute instead of trusting answer fields", () => {
  const { act, teach, edit } = round();
  edit();
  for (const opts of [
    { start: 0, value: 338 },
    { start: 400, value: 338 },
    { value: 200 },
    { value: 299.5 },
    { value: "338" },
  ])
    assert.throws(() => act("challenge", opts), { status: 422 });
  const v = act("challenge", { start: 100, value: 169, answer: "69%", rules: [] });
  assert.match(v.exam.doubt, /34.5/);
  assert.match(teach(-1).feedback, /180.9025/);
  assert.equal(teach(1, 0).exam.answer, "30%");
});
for (const [input, value, answer] of [
  [books, 289, /没有符合整本/],
  ["x²-4=0", 1, /无实数根/],
  ["x²-4=0", 0, /x = 0/],
  ["x²-4=0", -9, /或/],
]) {
  test(input + " edited to " + value, () => {
    const { act, edit, teach } = round(parseProblem(input));
    edit();
    act("challenge", { value });
    assert.match(teach(0, 1).exam.answer, answer);
  });
}
test("AI reference is read-only and never grants mastery", () => {
  const p = buildLesson(DAILY_MICRO_PUZZLES[0]);
  const { edit, act, teach } = round({ ...p, verified: false, kind: "reference" });
  assert.equal(edit().exam.change, undefined);
  assert.throws(() => act("challenge", { value: 1122 }), { status: 422 });
  const x = act("challenge").exam;
  assert.ok(x.doubt.includes(p.variant.steps.at(-1).no));
  assert.equal(teach(0, 1).outcome, "AI 参考");
});
test("API: preview never saves, resume never leaks, repeat keeps the completed session", async () => {
  const db = new Map();
  const store = {
    v2Round: async (id) => structuredClone(db.get(id)),
    saveV2Round: async (r) => db.set(r.id, structuredClone(r)),
  };
  let v = {};
  const request = async (key, body = {}) =>
    (
      await handleV2Api({
        store,
        method: "POST",
        pathname: "/api/session/" + key,
        body: { playerId: "student-api", sessionId: v.sessionId, version: v.version, ...body },
      })
    ).body;
  const step = async (action, extra = {}) => (v = await request("step", { action, ...extra }));
  v = await request("start", { rawProblem: books });
  await step("bet", { index: 2 });
  await step("skip");
  assert.equal((await request("resume")).solution, undefined);
  await assert.rejects(request("step", { action: "preview", value: 338 }), { status: 409 });
  const r = db.get(v.sessionId);
  await step("line", { index: r.progress.bug });
  await step("reason", { id: correct(r.sets.reasons) });
  await step("repair", { id: correct(r.sets.repair) });
  await step("next");
  const preview = await request("step", { action: "preview", value: 338 });
  assert.match(preview.text, /338/);
  assert.deepEqual(Object.keys(preview).sort(), ["experiment", "text"]);
  assert.deepEqual(await request("resume"), v);
  await step("challenge", { value: 338 });
  const good = db
    .get(v.sessionId)
    .exam.rules.filter((o) => o.part >= 0)
    .map((o) => o.id);
  await step("teach", { selectedRuleIds: [good[0]] });
  assert.deepEqual(await request("resume"), v);
  await assert.rejects(request("start", { challengeId: v.sessionId }), { status: 409 });
  await step("teach", { selectedRuleIds: [good[1]] });
  assert.equal(v.exam.answer, "30%");
  await assert.rejects(request("start", { challengeId: v.sessionId, playerId: "another-student" }), {
    status: 409,
  });
  const again = await request("start", { challengeId: v.sessionId });
  assert.notEqual(again.sessionId, v.sessionId);
  assert.equal(again.exam.phase, "edit");
  assert.notEqual(again.exam.text, v.exam.text);
  assert.deepEqual(await request("resume"), v);
});
