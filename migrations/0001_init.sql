CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  username TEXT UNIQUE,
  email TEXT UNIQUE,
  password_hash TEXT,               -- format: pbkdf2$sha256$<iters>$<salt_b64>$<hash_b64>
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'blocked')),
  telegram_chat_id TEXT UNIQUE,
  telegram_username TEXT,
  max_sessions INTEGER NOT NULL DEFAULT 5,
  notify_on_success INTEGER NOT NULL DEFAULT 0,
  last_bulk_renew_at INTEGER,       -- rate-limit bulk renew per user
  created_at INTEGER NOT NULL,
  last_active_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS dev_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL,
  name TEXT NOT NULL,               -- e.g. "LG C2 Phòng khách"
  token_encrypted TEXT NOT NULL,    -- base64 AES-GCM ciphertext
  token_iv TEXT NOT NULL,           -- base64 12-byte IV
  token_hint TEXT NOT NULL,         -- e.g. "16f0...84f1"
  enabled INTEGER NOT NULL DEFAULT 1,
  renew_interval_hours INTEGER NOT NULL DEFAULT 24,
  last_status TEXT NOT NULL DEFAULT 'unknown' CHECK (last_status IN ('unknown', 'ok', 'error', 'expired')),
  last_error TEXT,
  last_remaining_hours REAL,
  last_check_at INTEGER,
  last_renew_at INTEGER,
  next_renew_at INTEGER NOT NULL,
  fail_count INTEGER NOT NULL DEFAULT 0,
  last_manual_renew_at INTEGER,     -- rate-limit manual triggers per session
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_dev_sessions_user ON dev_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_dev_sessions_due ON dev_sessions(enabled, next_renew_at);

CREATE TABLE IF NOT EXISTS link_tokens (
  code TEXT PRIMARY KEY,            -- 8-char uppercase random OTP
  user_id INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  used_at INTEGER,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS renew_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id INTEGER,
  user_id INTEGER NOT NULL,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('cron', 'web', 'telegram', 'admin')),
  action TEXT NOT NULL CHECK (action IN ('renew', 'check')),
  http_status INTEGER,
  result_code TEXT,
  message TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (session_id) REFERENCES dev_sessions(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_renew_logs_session ON renew_logs(session_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_renew_logs_user ON renew_logs(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS telegram_states (
  chat_id TEXT PRIMARY KEY,
  state TEXT NOT NULL,              -- e.g. "await_name", "await_token"
  payload_json TEXT,                -- temporary step state (never store final token long-term)
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS system_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES
  ('allow_public_signup', '1', unixepoch()),
  ('require_admin_approval', '0', unixepoch()),
  ('default_max_sessions', '5', unixepoch()),
  ('default_renew_interval_hours', '24', unixepoch()),
  ('cron_batch_size', '20', unixepoch()),
  ('log_retention_days', '14', unixepoch()),
  ('log_max_rows', '2000', unixepoch());
