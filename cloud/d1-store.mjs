function nowMs() {
  return Date.now();
}

function json(value) {
  return JSON.stringify(value ?? null);
}

function parsePayload(value, fallback = null) {
  if (value === null || value === undefined) return fallback;
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

function rowPayload(row, fallback = null) {
  return parsePayload(row?.payload, fallback);
}

function timestamp(value, fallback = nowMs()) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Date.parse(value || "");
  return Number.isFinite(parsed) ? parsed : fallback;
}

export class D1Store {
  constructor(db) {
    if (!db) throw new TypeError("D1Store 需要 Cloudflare D1 binding。");
    this.db = db;
  }

  async init() {
    // `exec` is available on the D1 binding and is convenient for first-time
    // setup. Production deployments should also apply schema.sql in CI.
    if (typeof this.db.exec === "function") {
      await this.db.exec(SCHEMA_SQL);
    } else {
      for (const statement of SCHEMA_STATEMENTS) await this.db.prepare(statement).run();
    }
  }

  async _all(sql, ...values) {
    const result = await this.db.prepare(sql).bind(...values).all();
    return result?.results || [];
  }

  async _first(sql, ...values) {
    const statement = this.db.prepare(sql).bind(...values);
    if (typeof statement.first === "function") return statement.first();
    const rows = await statement.all();
    return rows?.results?.[0] || null;
  }

  async _run(sql, ...values) {
    return this.db.prepare(sql).bind(...values).run();
  }

  async knowledgeCards({ id = "" } = {}) {
    const rows = id
      ? await this._all("SELECT payload FROM knowledge_cards WHERE id = ? ORDER BY version ASC", String(id))
      : await this._all("SELECT payload FROM knowledge_cards ORDER BY id ASC, version ASC");
    return rows.map(row => rowPayload(row)).filter(Boolean);
  }

  async knowledgeCard(id, version = null) {
    const row = version === null || version === undefined
      ? await this._first("SELECT payload FROM knowledge_cards WHERE id = ? ORDER BY version DESC LIMIT 1", String(id || ""))
      : await this._first("SELECT payload FROM knowledge_cards WHERE id = ? AND version = ?", String(id || ""), Number(version));
    return rowPayload(row);
  }

  async saveKnowledgeCard(card) {
    const value = card || {};
    const id = String(value.id || "");
    const version = Number(value.version);
    if (!id || !Number.isFinite(version) || !value.status) throw new TypeError("知识卡缺少 id、version 或 status。");
    const payload = json(value);
    const existing = await this.knowledgeCard(id, version);
    if (existing) {
      if (json(existing) !== payload) {
        const error = new Error("知识卡版本已存在且内容不同，不能覆盖历史版本。");
        error.code = "KNOWLEDGE_VERSION_CONFLICT";
        error.status = 409;
        throw error;
      }
      return value;
    }
    try {
      await this._run(
        "INSERT INTO knowledge_cards (id, version, status, updated_at, payload) VALUES (?, ?, ?, ?, ?)",
        id,
        version,
        String(value.status),
        timestamp(value.updatedAt),
        payload
      );
    } catch (cause) {
      // A concurrent writer may have inserted the same immutable key after
      // the read above. Treat an identical retry as idempotent, otherwise
      // expose a conflict rather than letting one writer replace history.
      const raced = await this.knowledgeCard(id, version);
      if (raced && json(raced) === payload) return value;
      const error = new Error("知识卡版本已存在且内容不同，不能覆盖历史版本。");
      error.code = "KNOWLEDGE_VERSION_CONFLICT";
      error.status = 409;
      error.cause = cause;
      throw error;
    }
    return value;
  }

  async archiveKnowledgeCards(id, exceptVersion = null) {
    // Compatibility hook only. Knowledge-card rows are immutable and the
    // active state is selected from the newest published/disabled version.
    return { id: String(id || ""), exceptVersion: exceptVersion === null ? null : Number(exceptVersion), changed: false };
  }

  async v2Rounds(playerId) {
    if (playerId) return (await this._all("SELECT payload FROM v2_rounds WHERE player_id = ? ORDER BY updated_at DESC LIMIT 60", playerId)).map(rowPayload).filter(Boolean);
    const rows = await this._all("SELECT payload FROM v2_rounds ORDER BY updated_at ASC");
    return rows.map(row => rowPayload(row)).filter(Boolean);
  }

  async v2Round(id) {
    const row = await this._first("SELECT payload FROM v2_rounds WHERE id = ?", String(id || ""));
    return rowPayload(row);
  }

  async saveV2Round(round) {
    const value = round || {};
    const id = String(value.id || "");
    if (!id) throw new TypeError("v2 单局记录缺少 id。");
    await this._run(
      "INSERT INTO v2_rounds (id, player_id, mode, updated_at, payload) VALUES (?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET player_id = excluded.player_id, mode = excluded.mode, updated_at = excluded.updated_at, payload = excluded.payload",
      id,
      String(value.playerId || ""),
      String(value.mode || ""),
      timestamp(value.updatedAt),
      json(value)
    );
    return value;
  }

  async v2Challenges() {
    const rows = await this._all("SELECT payload FROM v2_challenges ORDER BY updated_at DESC");
    return rows.map(row => rowPayload(row)).filter(Boolean);
  }

  async v2Challenge(code) {
    const row = await this._first("SELECT payload FROM v2_challenges WHERE code = ?", String(code || ""));
    return rowPayload(row);
  }

  async saveV2Challenge(challenge) {
    const value = challenge || {};
    const code = String(value.code || "");
    if (!code) throw new TypeError("v2 挑战卡缺少 code。");
    await this._run(
      "INSERT INTO v2_challenges (code, creator_player_id, updated_at, payload) VALUES (?, ?, ?, ?) ON CONFLICT(code) DO UPDATE SET creator_player_id = excluded.creator_player_id, updated_at = excluded.updated_at, payload = excluded.payload",
      code,
      String(value.creatorPlayerId || ""),
      timestamp(value.updatedAt || value.createdAt),
      json(value)
    );
    return value;
  }

  async v2Profiles() {
    const rows = await this._all("SELECT payload FROM v2_profiles ORDER BY updated_at DESC");
    return rows.map(row => rowPayload(row)).filter(Boolean);
  }

  async v2Profile(playerId) {
    const row = await this._first("SELECT payload FROM v2_profiles WHERE player_id = ?", String(playerId || ""));
    return rowPayload(row);
  }

  async saveV2Profile(profile) {
    const value = profile || {};
    const playerId = String(value.playerId || "");
    if (!playerId) throw new TypeError("v2 档案缺少 playerId。");
    await this._run(
      "INSERT INTO v2_profiles (player_id, snapshot_token, updated_at, payload) VALUES (?, ?, ?, ?) ON CONFLICT(player_id) DO UPDATE SET snapshot_token = excluded.snapshot_token, updated_at = excluded.updated_at, payload = excluded.payload",
      playerId,
      String(value.snapshotToken || ""),
      timestamp(value.updatedAt),
      json(value)
    );
    return value;
  }
}

export const SCHEMA_STATEMENTS = [

  "CREATE TABLE IF NOT EXISTS knowledge_cards (id TEXT NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(id, version))",
  "CREATE INDEX IF NOT EXISTS knowledge_cards_status_idx ON knowledge_cards(status, updated_at)",

  "CREATE TABLE IF NOT EXISTS v2_rounds (id TEXT PRIMARY KEY, player_id TEXT NOT NULL, mode TEXT NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS v2_rounds_player_idx ON v2_rounds(player_id, updated_at)",
  "CREATE TABLE IF NOT EXISTS v2_challenges (code TEXT PRIMARY KEY, creator_player_id TEXT NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS v2_challenges_creator_idx ON v2_challenges(creator_player_id, updated_at)",
  "CREATE TABLE IF NOT EXISTS v2_profiles (player_id TEXT PRIMARY KEY, snapshot_token TEXT NOT NULL, updated_at INTEGER NOT NULL, payload TEXT NOT NULL)",
  "CREATE INDEX IF NOT EXISTS v2_profiles_token_idx ON v2_profiles(snapshot_token)"
];

export const SCHEMA_SQL = `${SCHEMA_STATEMENTS.map(statement => `${statement};`).join("\n")}\n`;
