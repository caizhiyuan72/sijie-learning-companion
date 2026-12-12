import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FileStore } from "../lib/store.mjs";

test("并发保存不同学习会话时保留每条记录", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "sijie-store-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new FileStore(dir);
  await store.init();
  await Promise.all(
    Array.from({ length: 25 }, (_, i) => store.saveV2Round({ id: `session-${i}`, value: i })),
  );
  const sessions = await store.v2Rounds();
  assert.equal(sessions.length, 25);
  assert.equal(new Set(sessions.map((item) => item.id)).size, 25);
});

test("学习记录损坏时停止写入并保留原始文件", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "sijie-store-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new FileStore(dir);
  await store.init();
  const broken = '{"unfinished":';
  await writeFile(store.v2RoundsPath, broken);
  await assert.rejects(store.saveV2Round({ id: "new-session" }), /停止写入/);
  assert.equal(await readFile(store.v2RoundsPath, "utf8"), broken);
});

test("四阶段存储初始化不创建或改写旧会话文件", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "sijie-upgrade-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = new FileStore(dir, dir);
  const old = join(dir, "sessions.json");
  await writeFile(old, '[{"id":"archived"}]');
  await store.init();
  await store.saveV2Round({ id: "studio", playerId: "new-student" });
  assert.equal(await readFile(old, "utf8"), '[{"id":"archived"}]');
  for (const file of ["tasks.json", "events.jsonl", "problem-drafts.json", "uploads"])
    await assert.rejects(readFile(join(dir, file)), { code: "ENOENT" });
});
