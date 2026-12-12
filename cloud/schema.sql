-- 思阶 Cloudflare D1 schema.
-- JSON payloads preserve the existing FileStore shapes while D1 provides
-- durable, atomic row-level upserts for multiple Worker instances.

-- Immutable knowledge-card versions. Only the newest published version for an
-- id is active; older rows remain as history and can be audited or restored.
CREATE TABLE IF NOT EXISTS knowledge_cards (
  id TEXT NOT NULL,
  version INTEGER NOT NULL,
  status TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  payload TEXT NOT NULL,
  PRIMARY KEY (id, version)
);

CREATE INDEX IF NOT EXISTS knowledge_cards_status_idx ON knowledge_cards(status, updated_at);

-- v2 Thinking Laboratory incremental tables (safe alongside v1 data)
CREATE TABLE IF NOT EXISTS v2_rounds (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS v2_rounds_player_idx ON v2_rounds(player_id, updated_at);

CREATE TABLE IF NOT EXISTS v2_challenges (
  code TEXT PRIMARY KEY,
  creator_player_id TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS v2_challenges_creator_idx ON v2_challenges(creator_player_id, updated_at);

CREATE TABLE IF NOT EXISTS v2_profiles (
  player_id TEXT PRIMARY KEY,
  snapshot_token TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  payload TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS v2_profiles_token_idx ON v2_profiles(snapshot_token);
