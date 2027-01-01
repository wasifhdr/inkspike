-- Inkspike D1 SQLite Schema (v1)

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS drafts (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  agent_body TEXT NOT NULL,
  user_body TEXT,
  edit_history_json TEXT NOT NULL DEFAULT '[]',
  reaction TEXT CHECK (reaction IS NULL OR reaction IN ('like', 'dislike', 'super_like')),
  reaction_note TEXT NOT NULL DEFAULT '',
  posted_to_x INTEGER NOT NULL DEFAULT 0,
  posted_at TEXT,
  source_thread_id TEXT NOT NULL DEFAULT '',
  source_thread_title TEXT NOT NULL DEFAULT '',
  source_thread_link TEXT NOT NULL DEFAULT '',
  source_machine TEXT NOT NULL DEFAULT '',
  source_agent TEXT NOT NULL DEFAULT '',
  source_key TEXT,
  tags_json TEXT NOT NULL DEFAULT '[]',
  created_by TEXT NOT NULL DEFAULT 'agent',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  user_edited_at TEXT,
  deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_drafts_deleted_created ON drafts(deleted_at, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_drafts_reaction ON drafts(deleted_at, reaction);
CREATE UNIQUE INDEX IF NOT EXISTS idx_drafts_source_key ON drafts(source_key) WHERE source_key IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS mcp_logs (
  id TEXT PRIMARY KEY,
  method TEXT NOT NULL,
  tool_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  duration_ms INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_mcp_logs_created ON mcp_logs(created_at DESC);
