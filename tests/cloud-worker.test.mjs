import test from "node:test";
import assert from "node:assert/strict";
import { createWorker } from "../cloud/worker.mjs";
class MemoryStore {
  constructor(state) {
    this.state = state;
  }
  knowledgeCards() {
    return [...(this.state.knowledge?.values() || [])].map((item) => structuredClone(item));
  }
  saveKnowledgeCard(value) {
    this.state.knowledge ||= new Map();
    this.state.knowledge.set(`${value.id}@${value.version}`, structuredClone(value));
    return value;
  }
  archiveKnowledgeCards(id, version) {
    this.state.knowledge ||= new Map();
    for (const [key, value] of this.state.knowledge)
      if (value.id === id && Number(value.version) < Number(version))
        this.state.knowledge.set(key, { ...value, status: "archived" });
  }
}
function setup({ model = {}, assets = null } = {}) {
  const state = {
    drafts: new Map(),
    tasks: new Map(),
    sessions: new Map(),
    events: [],
    knowledge: new Map(),
  };
  const worker = createWorker({
    storeFactory: () => new MemoryStore(state),
    modelFactory: () => model,
  });
  const env = { TEACHER_TOKEN: "teacher-secret", ...(assets ? { ASSETS: assets } : {}) };
  return { worker, env, state };
}
async function call(worker, env, path, init = {}) {
  const request = new Request(`https://sijie.example.test${path}`, {
    ...init,
    headers: { ...(init.body ? { "content-type": "application/json" } : {}), ...(init.headers || {}) },
  });
  const response = await worker.fetch(request, env);
  const payload = await response.json();
  return { response, payload };
}

test("Cloud Worker serves teacher HTML aliases through the ASSETS canonical route", async () => {
  const requested = [];
  const assets = {
    async fetch(request) {
      const pathname = new URL(request.url).pathname;
      requested.push(pathname);
      return pathname === "/teacher"
        ? new Response("<!doctype html><title>教师看板</title>", {
            status: 200,
            headers: { "content-type": "text/html" },
          })
        : new Response("Not found", { status: 404 });
    },
  };
  const { worker, env } = setup({ assets });
  for (const path of ["/teacher.html", "/teacher", "/teacher/"]) {
    const response = await worker.fetch(new Request(`https://sijie.example.test${path}`), env);
    assert.equal(response.status, 200, path);
    assert.match(await response.text(), /教师看板/u);
  }
  assert.deepEqual(requested, ["/teacher", "/teacher", "/teacher"]);
});

test("Cloud Worker teacher knowledge API supports draft, publish, disable", async () => {
  const { worker, env } = setup();
  const token = { headers: { "x-teacher-token": "teacher-secret" } };
  const denied = await call(worker, env, "/api/teacher/knowledge");
  assert.equal(denied.response.status, 403);

  const listed = await call(worker, env, "/api/teacher/knowledge", token);
  assert.equal(listed.response.status, 200);
  assert.ok(listed.payload.items.length >= 8);

  const draft = await call(worker, env, "/api/teacher/knowledge/draft", {
    method: "POST",
    headers: { "x-teacher-token": "teacher-secret" },
    body: JSON.stringify({
      id: "teacher-strategy-test",
      kind: "strategy",
      title: "教师策略：先找基准量",
      keywords: ["策略测试", "基准量"],
      principle: "先确认每个比例的基准量，再推进一步。",
      question: "当前比例以哪个量为基准？",
      requiredConditions: ["题目给出对应量"],
      avoidWhen: ["没有确认基准量"],
      strategies: [{ stage: "help", action: "question", instruction: "让学生指出基准量。" }],
      source: "项目整理，待教师复核",
    }),
  });
  assert.equal(draft.response.status, 200);
  assert.equal(draft.payload.item.status, "draft");
  assert.equal(draft.payload.item.kind, "strategy");

  const published = await call(worker, env, "/api/teacher/knowledge/teacher-strategy-test/publish", {
    method: "POST",
    ...token,
    body: "{}",
  });
  assert.equal(published.response.status, 200);
  assert.equal(published.payload.item.status, "published");
  assert.ok(Number(published.payload.item.version) > Number(draft.payload.item.version));

  const disabled = await call(worker, env, "/api/teacher/knowledge/teacher-strategy-test/disable", {
    method: "POST",
    ...token,
    body: "{}",
  });
  assert.equal(disabled.response.status, 200);
  assert.equal(disabled.payload.item.status, "disabled");
});

test("D1 schema keeps existing records and only provisions the current storage", async () => {
  const { SCHEMA_SQL } = await import("../cloud/d1-store.mjs");
  const { readFile } = await import("node:fs/promises");
  const schema = await readFile(new URL("../cloud/schema.sql", import.meta.url), "utf8");
  for (const sql of [SCHEMA_SQL, schema]) {
    assert.doesNotMatch(
      sql,
      /\b(?:DELETE|DROP|ALTER|TRUNCATE)\b|CREATE TABLE IF NOT EXISTS (?:sessions|tasks|events|uploads|drafts)\b/i,
    );
    for (const table of ["knowledge_cards", "v2_profiles", "v2_rounds"])
      assert.ok(sql.includes("CREATE TABLE IF NOT EXISTS " + table));
  }
});
