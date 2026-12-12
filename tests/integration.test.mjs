import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Integration coverage for the student-only flow.
 *
 * The application is started as a real child process and its DeepSeek client
 * is pointed at the local HTTP double below. This keeps the test independent
 * of credentials, internet access and provider availability while still
 * exercising request construction, JSON parsing and the HTTP API boundary.
 */

const appCwd = new URL("..", import.meta.url);
const fakeKey = "fake-deepseek-key";
const modelName = "deepseek-v4-flash-vision-exp";
function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.removeListener("error", reject);
      resolve(server.address().port);
    });
  });
}
const sent = [];
const fakeModel = createServer(async (req, res) => {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  const body = JSON.parse(raw);
  sent.push(body);
  const system = body.messages[0].content;
  const value = system.includes("二次核验器")
    ? { valid: true, issues: [] }
    : system.includes("数学题识别器")
      ? {
          problemText: "3x + 5 = 20",
          isMathProblem: true,
          isGeometryProof: false,
          proofGoal: "求 x",
          confidence: 0.98,
        }
      : { activities: ["scale"] };
  res.setHeader("content-type", "application/json");
  res.end(
    JSON.stringify({ choices: [{ message: { content: JSON.stringify(value) }, finish_reason: "stop" }] }),
  );
});
const fakePort = await listen(fakeModel);
const fakeBaseUrl = `http://127.0.0.1:${fakePort}`;
const appPort = 4391;
const base = `http://127.0.0.1:${appPort}`;
const dataDir = await mkdtemp(join(tmpdir(), "sijie-student-integration-"));
const child = spawn(process.execPath, ["server.mjs"], {
  cwd: appCwd,
  env: {
    ...process.env,
    PORT: String(appPort),
    DATA_DIR: dataDir,
    DEEPSEEK_API_KEY: fakeKey,
    TEACHER_TOKEN: "test-teacher-token",
    DEEPSEEK_BASE_URL: fakeBaseUrl,
    DEEPSEEK_MODEL: modelName,
  },
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.resume();
child.stderr.resume();

async function waitForApp(url, timeoutMs = 6000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${url}/api/status`);
      if (response.status < 500) return;
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`server timeout${lastError ? `: ${lastError.message}` : ""}`);
}

await waitForApp(base);

test.after(async () => {
  if (!child.killed) child.kill("SIGTERM");
  await Promise.race([once(child, "exit"), new Promise((resolve) => setTimeout(resolve, 1000))]);
  fakeModel.close();
  await rm(dataDir, { recursive: true, force: true });
});

async function request(path, options = {}, requestBase = base) {
  const response = await fetch(`${requestBase}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
  });
  const raw = await response.text();
  let body;
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    body = { raw };
  }
  return { response, body };
}

test("状态显示本地假模型已连接且不泄露API密钥", async () => {
  const { response, body } = await request("/api/status");
  assert.equal(response.status, 200);
  assert.ok(body.configured === true || body.aiAvailable === true || body.available === true);
  assert.equal(body.key, undefined);
  assert.equal(JSON.stringify(body).includes(fakeKey), false);
  assert.equal(JSON.stringify(body).includes("Authorization"), false);
  assert.equal(body.model, modelName);
});

test("旧建题和任务码接口仍返回404", async () => {
  const removed = [
    ["GET", "/api/task?code=SJ2026"],
    ["GET", "/api/teacher/tasks"],
    ["GET", "/api/teacher/model-status"],
    ["GET", "/api/teacher/export.csv"],
    ["POST", "/api/teacher/task"],
    ["POST", "/api/teacher/task-draft"],
    ["POST", "/api/teacher/config"],
  ];
  for (const [method, path] of removed) {
    const result = await request(path, { method, body: method === "POST" ? JSON.stringify({}) : undefined });
    assert.equal(result.response.status, 404, `${method} ${path} 应返回404`);
  }
});

import { createWorker } from "../cloud/worker.mjs";
const token = { "x-teacher-token": "test-teacher-token" };
const worker = createWorker({
  storeFactory: () => ({ knowledgeCards: async () => [], saveKnowledgeCard: async () => {} }),
  modelFactory: () => ({}),
});
for (const [method, path] of [
  ["GET", "/classic"],
  ["GET", "/classic/"],
  ["GET", "/classic.html"],
  ["GET", "/app.js"],
  ["GET", "/api/teacher/sessions"],
  ["POST", "/api/problem/analyze"],
  ["POST", "/api/session"],
  ["GET", "/api/session/old"],
  ...["initial", "hint", "help", "judgment", "transfer", "reflection"].map((step) => [
    "POST",
    "/api/session/old/" + step,
  ]),
]) {
  test("Retired on Node and Worker " + path, async () => {
    assert.equal((await request(path, { method, headers: token })).response.status, 404);
    const response = await worker.fetch(
      new Request("https://studio.example" + path, { method, headers: token }),
      { TEACHER_TOKEN: "test-teacher-token", ASSETS: { fetch: async () => new Response("unexpected") } },
    );
    assert.equal(response.status, 404);
  });
}
test("Classroom diagnostics load directly and require a teacher token", async () => {
  for (const path of ["/", "/teacher", "/teacher/", "/teacher.html", "/teacher.js"]) {
    const res = await fetch(base + path);
    assert.equal(res.status, 200);
    assert.doesNotMatch(await res.text(), /五步|classic|api\/teacher\/sessions/);
  }
  assert.equal((await request("/api/teacher/diagnostics")).response.status, 403);
  assert.equal((await request("/api/teacher/diagnostics", { headers: token })).response.status, 200);
});
test("Text plus image uses the four-stage session and never stores the image", async () => {
  const imageBase64 = "data:image/png;base64,aGVsbG8=";
  const playerId = "studio-integration";
  const start = async (values) =>
    request("/api/session/start", { method: "POST", body: JSON.stringify({ playerId, ...values }) });
  const draft = await start({ rawProblem: "读出图中等式", imageBase64 });
  assert.equal(draft.body.status, "clarify");
  assert.match(draft.body.draft, /3x/);
  assert.ok(sent.some((body) => JSON.stringify(body).includes(imageBase64)));
  const { body: v } = await start({ rawProblem: "3x + 5 = 20" });
  assert.equal(v.stage, 0);
  assert.equal(v.solution, undefined);
  const next = await request("/api/session/step", {
    method: "POST",
    body: JSON.stringify({ playerId, sessionId: v.sessionId, version: v.version, action: "bet", index: 0 }),
  });
  assert.equal(next.body.stage, 1);
  assert.equal(next.body.experiment.params.ai, true);
  assert.doesNotMatch(await readFile(join(dataDir, "v2-rounds.json"), "utf8"), /aGVsbG8=/);
});
