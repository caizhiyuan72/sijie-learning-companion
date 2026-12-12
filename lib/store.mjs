import { mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { isAbsolute, join, resolve } from "node:path";

async function readJson(path, fallback = []) {
  try {
    const value = JSON.parse(await readFile(path, "utf8"));
    if (!Array.isArray(value)) throw new TypeError("存储内容不是数组");
    return value;
  } catch (error) {
    if (error.code === "ENOENT") return fallback;
    // Never treat unreadable existing records as an empty collection: a later
    // save would otherwise overwrite the only copy of the user's data.
    throw new Error("无法读取学习记录，已停止写入以保护原有数据，请联系管理员检查。", { cause: error });
  }
}

export class FileStore {
  constructor(root, configuredRuntimeDir = "") {
    this.runtimeDir = configuredRuntimeDir
      ? (isAbsolute(configuredRuntimeDir) ? configuredRuntimeDir : resolve(root, configuredRuntimeDir))
      : join(root, "data", "runtime");
    this.knowledgePath = join(this.runtimeDir, "knowledge-cards.json");
    this.v2RoundsPath = join(this.runtimeDir, "v2-rounds.json");
    this.v2ChallengesPath = join(this.runtimeDir, "v2-challenges.json");
    this.v2ProfilesPath = join(this.runtimeDir, "v2-profiles.json");
    this.pendingWrites = new Map();
  }

  async updateCollection(path, update) {
    // Serialize read-modify-write cycles within this process so concurrent
    // sessions cannot silently replace one another's changes.
    const previous = this.pendingWrites.get(path) || Promise.resolve();
    const next = previous.catch(() => {}).then(async () => {
      const result = update(await readJson(path));
      const temporary = `${path}.${crypto.randomUUID()}.tmp`;
      try {
        await writeFile(temporary, `${JSON.stringify(result, null, 2)}\n`, { flag: "wx" });
        await rename(temporary, path);
      } finally {
        await unlink(temporary).catch(() => {});
      }
    });
    this.pendingWrites.set(path, next);
    try { await next; } finally {
      if (this.pendingWrites.get(path) === next) this.pendingWrites.delete(path);
    }
  }

  async init() {
    await mkdir(this.runtimeDir, { recursive: true });
    if (!existsSync(this.knowledgePath)) await writeFile(this.knowledgePath, "[]\n");
    if (!existsSync(this.v2RoundsPath)) await writeFile(this.v2RoundsPath, "[]\n");
    if (!existsSync(this.v2ChallengesPath)) await writeFile(this.v2ChallengesPath, "[]\n");
    if (!existsSync(this.v2ProfilesPath)) await writeFile(this.v2ProfilesPath, "[]\n");
  }

  async knowledgeCards() { return readJson(this.knowledgePath); }

  async knowledgeCard(id, version = null) {
    const records = (await this.knowledgeCards()).filter(item => item?.id === String(id || ""));
    if (version !== null && version !== undefined) return records.find(item => Number(item.version) === Number(version)) || null;
    return records.sort((a, b) => Number(b.version || 0) - Number(a.version || 0))[0] || null;
  }

  async saveKnowledgeCard(card) {
    const value = card && typeof card === "object" ? card : {};
    if (!value.id || !Number.isFinite(Number(value.version)) || !value.status) throw new TypeError("知识卡缺少 id、version 或 status。");
    await this.updateCollection(this.knowledgePath, records => {
      const index = records.findIndex(item => item?.id === value.id && Number(item.version) === Number(value.version));
      if (index >= 0) {
        // Versions are append-only. A retry of the exact same write is safe,
        // but a different payload must never overwrite audit history.
        if (JSON.stringify(records[index]) !== JSON.stringify(value)) {
          const error = new Error("知识卡版本已存在且内容不同，不能覆盖历史版本。");
          error.code = "KNOWLEDGE_VERSION_CONFLICT";
          error.status = 409;
          throw error;
        }
        return records;
      }
      records.push(value);
      return records;
    });
    return value;
  }

  async archiveKnowledgeCards(id, exceptVersion = null) {
    // Kept as a compatibility hook for older callers. Published history is
    // immutable; publish/disable append a new effective version instead.
    return { id: String(id || ""), exceptVersion: exceptVersion === null ? null : Number(exceptVersion), changed: false };
  }

  async v2Rounds() { return readJson(this.v2RoundsPath); }
  async v2Round(id) { return (await this.v2Rounds()).find(item => item.id === id) || null; }
  async saveV2Round(round) {
    await this.updateCollection(this.v2RoundsPath, items => {
      const idx = items.findIndex(item => item.id === round.id);
      if (idx >= 0) items[idx] = round; else items.push(round);
      return items.slice(-500);
    });
    return round;
  }

  async v2Challenges() { return readJson(this.v2ChallengesPath); }
  async v2Challenge(code) { return (await this.v2Challenges()).find(item => item.code === code) || null; }
  async saveV2Challenge(challenge) {
    await this.updateCollection(this.v2ChallengesPath, items => {
      const idx = items.findIndex(item => item.code === challenge.code);
      if (idx >= 0) items[idx] = challenge; else items.push(challenge);
      return items;
    });
    return challenge;
  }

  async v2Profiles() { return readJson(this.v2ProfilesPath); }
  async v2Profile(playerId) { return (await this.v2Profiles()).find(item => item.playerId === playerId) || null; }
  async saveV2Profile(profile) {
    await this.updateCollection(this.v2ProfilesPath, items => {
      const idx = items.findIndex(item => item.playerId === profile.playerId);
      if (idx >= 0) items[idx] = profile; else items.push(profile);
      return items;
    });
    return profile;
  }
}
