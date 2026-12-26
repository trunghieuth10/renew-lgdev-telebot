import { DEFAULT_SETTINGS, nowUnix } from '../config.js';

const PUBLIC_USER_COLS =
  'id, username, email, role, status, telegram_chat_id, telegram_username, max_sessions, notify_on_success, last_bulk_renew_at, created_at, last_active_at';

const PUBLIC_SESSION_COLS =
  'id, user_id, name, token_hint, enabled, renew_interval_hours, last_status, last_error, last_remaining_hours, last_check_at, last_renew_at, next_renew_at, fail_count, last_manual_renew_at, created_at, updated_at';

const INTERNAL_SESSION_JOIN_COLS =
  's.id, s.user_id, s.name, s.token_encrypted, s.token_iv, s.token_hint, s.enabled, s.renew_interval_hours, s.last_status, s.last_error, s.last_remaining_hours, s.last_check_at, s.last_renew_at, s.next_renew_at, s.fail_count, s.last_manual_renew_at, s.created_at, s.updated_at, u.telegram_chat_id, u.notify_on_success, u.status AS user_status, u.username AS owner_username, u.role AS user_role';

export const CURRENT_SCHEMA_VERSION = '2026-12-26.1';
const schemaReadyMap = new WeakMap();

export async function ensureSchema(db) {
  if (!db) return;
  const cached = schemaReadyMap.get(db);
  if (cached) return cached;

  const task = (async () => {
    try {
      // Fast-path: skip DDL when schema_version already matches
      try {
        const verRow = await db
          .prepare("SELECT value FROM system_settings WHERE key = 'schema_version' LIMIT 1")
          .first();
        if (verRow && String(verRow.value || '') === CURRENT_SCHEMA_VERSION) {
          return;
        }
      } catch {
        // system_settings table does not exist yet
      }

      const now = nowUnix();
      await db.batch([
        db.prepare(`CREATE TABLE IF NOT EXISTS users (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          username TEXT UNIQUE,
          email TEXT UNIQUE,
          password_hash TEXT,
          role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
          status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'pending', 'blocked')),
          telegram_chat_id TEXT UNIQUE,
          telegram_username TEXT,
          max_sessions INTEGER NOT NULL DEFAULT 5,
          notify_on_success INTEGER NOT NULL DEFAULT 0,
          last_bulk_renew_at INTEGER,
          created_at INTEGER NOT NULL,
          last_active_at INTEGER NOT NULL
        )`),
        db.prepare(`CREATE TABLE IF NOT EXISTS dev_sessions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          user_id INTEGER NOT NULL,
          name TEXT NOT NULL,
          token_encrypted TEXT NOT NULL,
          token_iv TEXT NOT NULL,
          token_hint TEXT NOT NULL,
          enabled INTEGER NOT NULL DEFAULT 1,
          renew_interval_hours INTEGER NOT NULL DEFAULT 24,
          last_status TEXT NOT NULL DEFAULT 'unknown' CHECK (last_status IN ('unknown', 'ok', 'error', 'expired')),
          last_error TEXT,
          last_remaining_hours REAL,
          last_check_at INTEGER,
          last_renew_at INTEGER,
          next_renew_at INTEGER NOT NULL,
          fail_count INTEGER NOT NULL DEFAULT 0,
          last_manual_renew_at INTEGER,
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_dev_sessions_user ON dev_sessions(user_id)'),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_dev_sessions_due ON dev_sessions(enabled, next_renew_at)'),
        db.prepare(`CREATE TABLE IF NOT EXISTS link_tokens (
          code TEXT PRIMARY KEY,
          user_id INTEGER NOT NULL,
          expires_at INTEGER NOT NULL,
          used_at INTEGER,
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )`),
        db.prepare(`CREATE TABLE IF NOT EXISTS renew_logs (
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
        )`),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_renew_logs_session ON renew_logs(session_id, created_at DESC)'),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_renew_logs_user ON renew_logs(user_id, created_at DESC)'),
        db.prepare(`CREATE TABLE IF NOT EXISTS telegram_states (
          chat_id TEXT PRIMARY KEY,
          state TEXT NOT NULL,
          payload_json TEXT,
          updated_at INTEGER NOT NULL
        )`),
        db.prepare(`CREATE TABLE IF NOT EXISTS system_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at INTEGER NOT NULL
        )`),
        db.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES ('allow_public_signup', '1', ?)").bind(now),
        db.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES ('require_admin_approval', '0', ?)").bind(now),
        db.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES ('default_max_sessions', '5', ?)").bind(now),
        db.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES ('default_renew_interval_hours', '24', ?)").bind(now),
        db.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES ('cron_batch_size', '20', ?)").bind(now),
        db.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES ('log_retention_days', '14', ?)").bind(now),
        db.prepare("INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES ('log_max_rows', '2000', ?)").bind(now),
      ]);

      try {
        await db.prepare('ALTER TABLE users ADD COLUMN last_bulk_renew_at INTEGER').run();
      } catch {
        // Column already exists on fresh or already-migrated schemas
      }

      await db
        .prepare(
          `INSERT INTO system_settings (key, value, updated_at)
           VALUES ('schema_version', ?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
        )
        .bind(CURRENT_SCHEMA_VERSION, now)
        .run();
    } catch (err) {
      schemaReadyMap.delete(db);
      throw err;
    }
  })();

  schemaReadyMap.set(db, task);
  return task;
}

export async function countUsers(db) {
  const row = await db.prepare('SELECT COUNT(*) AS count FROM users').first();
  return Number(row?.count ?? 0);
}

export async function getUserById(db, id) {
  return db
    .prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE id = ?`)
    .bind(id ?? null)
    .first();
}

export async function getUserWithPasswordById(db, id) {
  return db
    .prepare(`SELECT ${PUBLIC_USER_COLS}, password_hash FROM users WHERE id = ?`)
    .bind(id ?? null)
    .first();
}

export async function getUserByUsername(db, username) {
  return db
    .prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE username = ?`)
    .bind(username ?? null)
    .first();
}

export async function getUserByEmail(db, email) {
  return db
    .prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE email = ?`)
    .bind(email ?? null)
    .first();
}

export async function getUserByIdentifier(db, identifier) {
  const val = String(identifier ?? '').trim().toLowerCase();
  if (!val) return null;
  return db
    .prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE lower(username) = ? OR lower(email) = ?`)
    .bind(val, val)
    .first();
}

export async function getUserWithPasswordByIdentifier(db, identifier) {
  const val = String(identifier ?? '').trim().toLowerCase();
  if (!val) return null;
  return db
    .prepare(
      `SELECT ${PUBLIC_USER_COLS}, password_hash FROM users WHERE lower(username) = ? OR lower(email) = ?`,
    )
    .bind(val, val)
    .first();
}

export async function getUserByTelegramChatId(db, chatId) {
  if (chatId === null || chatId === undefined) return null;
  return db
    .prepare(`SELECT ${PUBLIC_USER_COLS}, (password_hash IS NOT NULL) AS has_password FROM users WHERE telegram_chat_id = ?`)
    .bind(String(chatId))
    .first();
}

export async function getUnlinkedAdminUser(db) {
  return db
    .prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE role = 'admin' AND telegram_chat_id IS NULL ORDER BY id ASC LIMIT 1`)
    .first();
}

export async function getUserByIdOrChatId(db, idOrChatId) {
  const raw = String(idOrChatId ?? '').trim();
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const byId = await getUserById(db, Number(raw));
    if (byId) return byId;
  }
  return db
    .prepare(`SELECT ${PUBLIC_USER_COLS} FROM users WHERE telegram_chat_id = ?`)
    .bind(raw)
    .first();
}

export async function createUser(db, data) {
  const now = data.created_at ?? nowUnix();
  const result = await db
    .prepare(
      `INSERT INTO users (
        username, email, password_hash, role, status,
        telegram_chat_id, telegram_username, max_sessions, notify_on_success,
        last_bulk_renew_at, created_at, last_active_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      data.username ?? null,
      data.email ?? null,
      data.password_hash ?? null,
      data.role ?? 'user',
      data.status ?? 'active',
      data.telegram_chat_id !== undefined && data.telegram_chat_id !== null
        ? String(data.telegram_chat_id)
        : null,
      data.telegram_username ?? null,
      Number(data.max_sessions ?? 5),
      data.notify_on_success ? 1 : 0,
      data.last_bulk_renew_at ?? null,
      now,
      data.last_active_at ?? now,
    )
    .run();

  const insertedId = Number(result?.meta?.last_row_id ?? result?.lastInsertRowid);
  return getUserById(db, insertedId);
}

export async function updateUserProfile(db, userId, { notify_on_success }) {
  const now = nowUnix();
  await db
    .prepare('UPDATE users SET notify_on_success = ?, last_active_at = ? WHERE id = ?')
    .bind(notify_on_success ? 1 : 0, now, userId)
    .run();
  return getUserById(db, userId);
}

export async function updateUserPassword(db, userId, passwordHash) {
  const now = nowUnix();
  await db
    .prepare('UPDATE users SET password_hash = ?, last_active_at = ? WHERE id = ?')
    .bind(passwordHash, now, userId)
    .run();
}

export async function updateUserTelegramLink(db, userId, chatId, telegramUsername) {
  const now = nowUnix();
  await db
    .prepare(
      'UPDATE users SET telegram_chat_id = ?, telegram_username = ?, last_active_at = ? WHERE id = ?',
    )
    .bind(
      chatId !== null && chatId !== undefined ? String(chatId) : null,
      telegramUsername ?? null,
      now,
      userId,
    )
    .run();
  return getUserById(db, userId);
}

export async function updateUserLastActive(db, userId, telegramUsername = undefined) {
  const now = nowUnix();
  if (telegramUsername !== undefined) {
    await db
      .prepare('UPDATE users SET telegram_username = ?, last_active_at = ? WHERE id = ?')
      .bind(telegramUsername ?? null, now, userId)
      .run();
  } else {
    await db
      .prepare('UPDATE users SET last_active_at = ? WHERE id = ?')
      .bind(now, userId)
      .run();
  }
}

export async function updateUserLastBulkRenew(db, userId, timestamp) {
  await db
    .prepare('UPDATE users SET last_bulk_renew_at = ?, last_active_at = ? WHERE id = ?')
    .bind(timestamp, timestamp, userId)
    .run();
}

export async function adminUpdateUser(db, userId, patch) {
  const sets = [];
  const params = [];

  if (patch.status !== undefined) {
    sets.push('status = ?');
    params.push(patch.status);
  }
  if (patch.role !== undefined) {
    sets.push('role = ?');
    params.push(patch.role);
  }
  if (patch.max_sessions !== undefined) {
    sets.push('max_sessions = ?');
    params.push(Number(patch.max_sessions));
  }
  if (patch.notify_on_success !== undefined) {
    sets.push('notify_on_success = ?');
    params.push(patch.notify_on_success ? 1 : 0);
  }
  if (patch.telegram_username !== undefined) {
    sets.push('telegram_username = ?');
    params.push(patch.telegram_username ?? null);
  }

  if (sets.length === 0) {
    return getUserById(db, userId);
  }

  sets.push('last_active_at = ?');
  params.push(nowUnix());
  params.push(userId);

  await db
    .prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`)
    .bind(...params)
    .run();

  return getUserById(db, userId);
}

export async function deleteUser(db, userId) {
  const user = await getUserById(db, userId);
  if (!user) return false;
  if (user.telegram_chat_id) {
    await clearTelegramState(db, user.telegram_chat_id);
  }
  const result = await db.prepare('DELETE FROM users WHERE id = ?').bind(userId).run();
  return Number(result?.meta?.changes ?? result?.changes ?? 0) > 0;
}

export async function listUsersWithSessionCounts(db, filters = {}) {
  const where = [];
  const params = [];

  if (filters.status && ['active', 'pending', 'blocked'].includes(filters.status)) {
    where.push('u.status = ?');
    params.push(filters.status);
  }
  if (filters.role && ['admin', 'user'].includes(filters.role)) {
    where.push('u.role = ?');
    params.push(filters.role);
  }
  if (filters.q) {
    const like = `%${String(filters.q).trim().toLowerCase()}%`;
    where.push(
      '(lower(COALESCE(u.username, \'\')) LIKE ? OR lower(COALESCE(u.email, \'\')) LIKE ? OR lower(COALESCE(u.telegram_username, \'\')) LIKE ? OR COALESCE(u.telegram_chat_id, \'\') LIKE ?)',
    );
    params.push(like, like, like, like);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const query = `
    SELECT
      u.id, u.username, u.email, u.role, u.status,
      u.telegram_chat_id, u.telegram_username,
      u.max_sessions, u.notify_on_success, u.created_at, u.last_active_at,
      COUNT(s.id) AS session_count,
      SUM(CASE WHEN s.last_status = 'ok' THEN 1 ELSE 0 END) AS ok_count,
      SUM(CASE WHEN s.last_status = 'error' THEN 1 ELSE 0 END) AS error_count,
      SUM(CASE WHEN s.last_status = 'expired' THEN 1 ELSE 0 END) AS expired_count
    FROM users u
    LEFT JOIN dev_sessions s ON s.user_id = u.id
    ${whereClause}
    GROUP BY u.id
    ORDER BY u.created_at DESC
  `;
  const { results } = await db.prepare(query).bind(...params).all();
  return results ?? [];
}

export async function listActiveTelegramUsers(db) {
  const { results } = await db
    .prepare(
      `SELECT ${PUBLIC_USER_COLS} FROM users WHERE status = 'active' AND telegram_chat_id IS NOT NULL ORDER BY id ASC`,
    )
    .all();
  return results ?? [];
}

export async function listPendingUsers(db) {
  const { results } = await db
    .prepare(
      `SELECT ${PUBLIC_USER_COLS} FROM users WHERE status = 'pending' ORDER BY created_at ASC`,
    )
    .all();
  return results ?? [];
}

// ============================================================
// Dev Sessions
// ============================================================

export async function countUserSessions(db, userId) {
  const row = await db
    .prepare('SELECT COUNT(*) AS count FROM dev_sessions WHERE user_id = ?')
    .bind(userId)
    .first();
  return Number(row?.count ?? 0);
}

export async function listUserSessions(db, userId) {
  const { results } = await db
    .prepare(
      `SELECT ${PUBLIC_SESSION_COLS} FROM dev_sessions WHERE user_id = ? ORDER BY created_at DESC, id DESC`,
    )
    .bind(userId)
    .all();
  return results ?? [];
}

export async function listUserSessionsWithSecret(db, userId, onlyEnabled = true) {
  const enabledClause = onlyEnabled ? 'AND s.enabled = 1' : '';
  const { results } = await db
    .prepare(
      `SELECT ${INTERNAL_SESSION_JOIN_COLS}
       FROM dev_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.user_id = ? ${enabledClause}
       ORDER BY s.id ASC`,
    )
    .bind(userId)
    .all();
  return results ?? [];
}

export async function getSessionPublic(db, sessionId, userIdOrNull = null) {
  if (userIdOrNull !== null) {
    return db
      .prepare(`SELECT ${PUBLIC_SESSION_COLS} FROM dev_sessions WHERE id = ? AND user_id = ?`)
      .bind(sessionId, userIdOrNull)
      .first();
  }
  return db
    .prepare(`SELECT ${PUBLIC_SESSION_COLS} FROM dev_sessions WHERE id = ?`)
    .bind(sessionId)
    .first();
}

export async function getSessionWithSecret(db, sessionId, userIdOrNull = null) {
  if (userIdOrNull !== null) {
    return db
      .prepare(
        `SELECT ${INTERNAL_SESSION_JOIN_COLS}
         FROM dev_sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ? AND s.user_id = ?`,
      )
      .bind(sessionId, userIdOrNull)
      .first();
  }
  return db
    .prepare(
      `SELECT ${INTERNAL_SESSION_JOIN_COLS}
       FROM dev_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id = ?`,
    )
    .bind(sessionId)
    .first();
}

export async function listUserSessionsByHintWithSecret(db, userId, tokenHint) {
  const { results } = await db
    .prepare(
      'SELECT id, token_encrypted, token_iv, token_hint FROM dev_sessions WHERE user_id = ? AND token_hint = ?',
    )
    .bind(userId, tokenHint)
    .all();
  return results ?? [];
}

export async function createSession(db, data) {
  const now = data.created_at ?? nowUnix();
  const result = await db
    .prepare(
      `INSERT INTO dev_sessions (
        user_id, name, token_encrypted, token_iv, token_hint,
        enabled, renew_interval_hours, last_status, last_error,
        last_remaining_hours, last_check_at, last_renew_at, next_renew_at,
        fail_count, last_manual_renew_at, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'unknown', NULL, NULL, NULL, NULL, ?, 0, NULL, ?, ?)`,
    )
    .bind(
      data.user_id,
      data.name,
      data.token_encrypted,
      data.token_iv,
      data.token_hint,
      data.enabled === undefined ? 1 : data.enabled ? 1 : 0,
      Number(data.renew_interval_hours ?? 24),
      data.next_renew_at ?? now,
      now,
      now,
    )
    .run();

  const insertedId = Number(result?.meta?.last_row_id ?? result?.lastInsertRowid);
  return getSessionPublic(db, insertedId, data.user_id);
}

export async function updateSession(db, sessionId, userIdOrNull, patch) {
  const sets = [];
  const params = [];

  if (patch.name !== undefined) {
    sets.push('name = ?');
    params.push(patch.name);
  }
  if (patch.enabled !== undefined) {
    sets.push('enabled = ?');
    params.push(patch.enabled ? 1 : 0);
  }
  if (patch.renew_interval_hours !== undefined) {
    sets.push('renew_interval_hours = ?');
    params.push(Number(patch.renew_interval_hours));
  }
  if (patch.token_encrypted !== undefined) {
    sets.push('token_encrypted = ?');
    params.push(patch.token_encrypted);
  }
  if (patch.token_iv !== undefined) {
    sets.push('token_iv = ?');
    params.push(patch.token_iv);
  }
  if (patch.token_hint !== undefined) {
    sets.push('token_hint = ?');
    params.push(patch.token_hint);
  }
  if (patch.last_status !== undefined) {
    sets.push('last_status = ?');
    params.push(patch.last_status);
  }
  if (patch.last_error !== undefined) {
    sets.push('last_error = ?');
    params.push(patch.last_error ?? null);
  }
  if (patch.fail_count !== undefined) {
    sets.push('fail_count = ?');
    params.push(Number(patch.fail_count));
  }
  if (patch.next_renew_at !== undefined) {
    sets.push('next_renew_at = ?');
    params.push(Number(patch.next_renew_at));
  }

  if (sets.length === 0) {
    return getSessionPublic(db, sessionId, userIdOrNull);
  }

  sets.push('updated_at = ?');
  params.push(nowUnix());

  let sql = `UPDATE dev_sessions SET ${sets.join(', ')} WHERE id = ?`;
  params.push(sessionId);
  if (userIdOrNull !== null) {
    sql += ' AND user_id = ?';
    params.push(userIdOrNull);
  }

  await db.prepare(sql).bind(...params).run();
  return getSessionPublic(db, sessionId, userIdOrNull);
}

export async function deleteSession(db, sessionId, userIdOrNull = null) {
  let result;
  if (userIdOrNull !== null) {
    result = await db
      .prepare('DELETE FROM dev_sessions WHERE id = ? AND user_id = ?')
      .bind(sessionId, userIdOrNull)
      .run();
  } else {
    result = await db.prepare('DELETE FROM dev_sessions WHERE id = ?').bind(sessionId).run();
  }
  return Number(result?.meta?.changes ?? result?.changes ?? 0) > 0;
}

export async function updateSessionAfterRenew(db, sessionId, data) {
  const now = data.updated_at ?? nowUnix();
  await db
    .prepare(
      `UPDATE dev_sessions SET
        last_status = ?,
        last_error = ?,
        last_remaining_hours = COALESCE(?, last_remaining_hours),
        last_check_at = COALESCE(?, last_check_at),
        last_renew_at = COALESCE(?, last_renew_at),
        next_renew_at = ?,
        fail_count = ?,
        enabled = COALESCE(?, enabled),
        last_manual_renew_at = COALESCE(?, last_manual_renew_at),
        updated_at = ?
      WHERE id = ?`,
    )
    .bind(
      data.last_status,
      data.last_error ?? null,
      data.last_remaining_hours ?? null,
      data.last_check_at ?? null,
      data.last_renew_at ?? null,
      data.next_renew_at,
      Number(data.fail_count ?? 0),
      data.enabled === undefined ? null : data.enabled ? 1 : 0,
      data.last_manual_renew_at ?? null,
      now,
      sessionId,
    )
    .run();
}

export async function updateSessionAfterCheck(db, sessionId, data) {
  const now = data.updated_at ?? nowUnix();
  await db
    .prepare(
      `UPDATE dev_sessions SET
        last_status = ?,
        last_error = ?,
        last_remaining_hours = ?,
        last_check_at = ?,
        enabled = COALESCE(?, enabled),
        next_renew_at = COALESCE(?, next_renew_at),
        updated_at = ?
      WHERE id = ?`,
    )
    .bind(
      data.last_status,
      data.last_error ?? null,
      data.last_remaining_hours ?? null,
      data.last_check_at ?? now,
      data.enabled === undefined ? null : data.enabled ? 1 : 0,
      data.next_renew_at ?? null,
      now,
      sessionId,
    )
    .run();
}

export async function getDueSessionsWithSecret(db, now, limit) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 20));
  const { results } = await db
    .prepare(
      `SELECT ${INTERNAL_SESSION_JOIN_COLS}
       FROM dev_sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.enabled = 1
         AND s.next_renew_at <= ?
         AND u.status = 'active'
       ORDER BY s.next_renew_at ASC, s.id ASC
       LIMIT ?`,
    )
    .bind(now, safeLimit)
    .all();
  return results ?? [];
}

export async function listAllSessionsAdmin(db, filters = {}) {
  const where = [];
  const params = [];

  if (filters.status && ['unknown', 'ok', 'error', 'expired'].includes(filters.status)) {
    where.push('s.last_status = ?');
    params.push(filters.status);
  }
  if (filters.user_id !== undefined && filters.user_id !== null && String(filters.user_id) !== '') {
    where.push('s.user_id = ?');
    params.push(Number(filters.user_id));
  }
  if (filters.q) {
    const like = `%${String(filters.q).trim().toLowerCase()}%`;
    where.push(
      '(lower(s.name) LIKE ? OR lower(COALESCE(u.username, \'\')) LIKE ? OR lower(COALESCE(u.telegram_username, \'\')) LIKE ?)',
    );
    params.push(like, like, like);
  }

  const whereClause = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';
  const query = `
    SELECT
      s.id, s.user_id, s.name, s.token_hint, s.enabled, s.renew_interval_hours,
      s.last_status, s.last_error, s.last_remaining_hours,
      s.last_check_at, s.last_renew_at, s.next_renew_at,
      s.fail_count, s.last_manual_renew_at, s.created_at, s.updated_at,
      u.username AS owner_username,
      u.email AS owner_email,
      u.telegram_username AS owner_telegram_username,
      u.telegram_chat_id AS owner_telegram_chat_id,
      u.status AS owner_status
    FROM dev_sessions s
    JOIN users u ON u.id = s.user_id
    ${whereClause}
    ORDER BY
      CASE s.last_status WHEN 'expired' THEN 0 WHEN 'error' THEN 1 WHEN 'unknown' THEN 2 ELSE 3 END,
      s.updated_at DESC
    LIMIT 500
  `;
  const { results } = await db.prepare(query).bind(...params).all();
  return results ?? [];
}

// ============================================================
// Link Tokens (OTP)
// ============================================================

export async function createLinkToken(db, code, userId, expiresAt) {
  await db
    .prepare('INSERT INTO link_tokens (code, user_id, expires_at, used_at) VALUES (?, ?, ?, NULL)')
    .bind(String(code).toUpperCase(), userId, expiresAt)
    .run();
}

export async function consumeLinkToken(db, code, now) {
  const normalized = String(code ?? '').trim().toUpperCase();
  if (!normalized) return null;

  const row = await db
    .prepare('SELECT code, user_id, expires_at, used_at FROM link_tokens WHERE code = ?')
    .bind(normalized)
    .first();

  if (!row || row.used_at !== null || Number(row.expires_at) < now) {
    return null;
  }

  const updateRes = await db
    .prepare('UPDATE link_tokens SET used_at = ? WHERE code = ? AND used_at IS NULL AND expires_at >= ?')
    .bind(now, normalized, now)
    .run();

  const changed = Number(updateRes?.meta?.changes ?? updateRes?.changes ?? 0);
  if (changed !== 1) return null;
  return row;
}

export async function deleteExpiredLinkTokens(db, now) {
  await db.prepare('DELETE FROM link_tokens WHERE expires_at < ? OR used_at IS NOT NULL').bind(now - 3600).run();
}

// ============================================================
// Renew Logs
// ============================================================

export async function insertRenewLog(db, entry) {
  const createdAt = entry.created_at ?? nowUnix();
  await db
    .prepare(
      `INSERT INTO renew_logs (
        session_id, user_id, trigger_type, action, http_status, result_code, message, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
    .bind(
      entry.session_id ?? null,
      entry.user_id,
      entry.trigger_type,
      entry.action,
      entry.http_status ?? null,
      entry.result_code ?? null,
      entry.message ?? null,
      createdAt,
    )
    .run();
}

export async function listUserLogs(db, userId, sessionIdOrNull = null, limit = 50) {
  const safeLimit = Math.max(1, Math.min(200, Number(limit) || 50));
  if (sessionIdOrNull !== null) {
    const { results } = await db
      .prepare(
        `SELECT l.id, l.session_id, l.user_id, l.trigger_type, l.action,
                l.http_status, l.result_code, l.message, l.created_at,
                s.name AS session_name, s.token_hint
         FROM renew_logs l
         LEFT JOIN dev_sessions s ON s.id = l.session_id
         WHERE l.user_id = ? AND l.session_id = ?
         ORDER BY l.created_at DESC, l.id DESC
         LIMIT ?`,
      )
      .bind(userId, sessionIdOrNull, safeLimit)
      .all();
    return results ?? [];
  }

  const { results } = await db
    .prepare(
      `SELECT l.id, l.session_id, l.user_id, l.trigger_type, l.action,
              l.http_status, l.result_code, l.message, l.created_at,
              s.name AS session_name, s.token_hint
       FROM renew_logs l
       LEFT JOIN dev_sessions s ON s.id = l.session_id
       WHERE l.user_id = ?
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT ?`,
    )
    .bind(userId, safeLimit)
    .all();
  return results ?? [];
}

export async function listRecentFailureLogs(db, limit = 20) {
  const safeLimit = Math.max(1, Math.min(100, Number(limit) || 20));
  const { results } = await db
    .prepare(
      `SELECT l.id, l.session_id, l.user_id, l.trigger_type, l.action,
              l.http_status, l.result_code, l.message, l.created_at,
              s.name AS session_name, s.token_hint, s.last_status,
              u.username AS owner_username, u.telegram_username AS owner_telegram_username
       FROM renew_logs l
       LEFT JOIN dev_sessions s ON s.id = l.session_id
       LEFT JOIN users u ON u.id = l.user_id
       WHERE (l.result_code IS NULL OR l.result_code NOT IN ('OK', '200'))
          OR (l.http_status IS NOT NULL AND l.http_status >= 400)
       ORDER BY l.created_at DESC, l.id DESC
       LIMIT ?`,
    )
    .bind(safeLimit)
    .all();
  return results ?? [];
}

export async function countAllLogs(db) {
  const row = await db.prepare('SELECT COUNT(*) AS count FROM renew_logs').first();
  return Number(row?.count ?? 0);
}

export async function pruneOldLogs(db, cutoffUnix) {
  const res = await db
    .prepare('DELETE FROM renew_logs WHERE created_at < ?')
    .bind(cutoffUnix)
    .run();
  return Number(res?.meta?.changes ?? res?.changes ?? 0);
}

export async function pruneExcessLogs(db, maxRows) {
  const safeMax = Math.max(100, Math.min(50000, Math.trunc(Number(maxRows) || 2000)));
  const res = await db
    .prepare(
      `DELETE FROM renew_logs
       WHERE id NOT IN (
         SELECT id FROM renew_logs ORDER BY created_at DESC, id DESC LIMIT ?
       )`,
    )
    .bind(safeMax)
    .run();
  return Number(res?.meta?.changes ?? res?.changes ?? 0);
}

export async function clearLogs(db, { userId = null, sessionId = null } = {}) {
  let res;
  if (userId !== null && sessionId !== null) {
    res = await db
      .prepare('DELETE FROM renew_logs WHERE user_id = ? AND session_id = ?')
      .bind(userId, sessionId)
      .run();
  } else if (userId !== null) {
    res = await db
      .prepare('DELETE FROM renew_logs WHERE user_id = ?')
      .bind(userId)
      .run();
  } else if (sessionId !== null) {
    res = await db
      .prepare('DELETE FROM renew_logs WHERE session_id = ?')
      .bind(sessionId)
      .run();
  } else {
    res = await db.prepare('DELETE FROM renew_logs').run();
  }
  return Number(res?.meta?.changes ?? res?.changes ?? 0);
}

// ============================================================
// Telegram States
// ============================================================

export async function getTelegramState(db, chatId) {
  const row = await db
    .prepare('SELECT chat_id, state, payload_json, updated_at FROM telegram_states WHERE chat_id = ?')
    .bind(String(chatId))
    .first();
  if (!row) return null;
  let payload = {};
  if (row.payload_json) {
    try {
      payload = JSON.parse(row.payload_json);
    } catch {
      payload = {};
    }
  }
  return { ...row, payload };
}

export async function setTelegramState(db, chatId, state, payload = null) {
  const now = nowUnix();
  const payloadJson = payload ? JSON.stringify(payload) : null;
  await db
    .prepare(
      `INSERT INTO telegram_states (chat_id, state, payload_json, updated_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(chat_id) DO UPDATE SET
         state = excluded.state,
         payload_json = excluded.payload_json,
         updated_at = excluded.updated_at`,
    )
    .bind(String(chatId), state, payloadJson, now)
    .run();
}

export async function clearTelegramState(db, chatId) {
  await db.prepare('DELETE FROM telegram_states WHERE chat_id = ?').bind(String(chatId)).run();
}

// ============================================================
// System Settings & Overview
// ============================================================

export async function getRawSetting(db, key) {
  const row = await db
    .prepare('SELECT value FROM system_settings WHERE key = ? LIMIT 1')
    .bind(String(key))
    .first();
  return row ? String(row.value) : null;
}

export async function setRawSetting(db, key, value) {
  const now = nowUnix();
  await db
    .prepare(
      `INSERT INTO system_settings (key, value, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
    )
    .bind(String(key), String(value), now)
    .run();
}

export async function getSystemSettings(db) {
  const { results } = await db.prepare('SELECT key, value FROM system_settings').all();
  const merged = { ...DEFAULT_SETTINGS };
  for (const row of results ?? []) {
    if (row.key in merged) {
      merged[row.key] = String(row.value);
    }
  }
  return merged;
}

export async function updateSystemSettings(db, patch) {
  const now = nowUnix();
  const allowedKeys = Object.keys(DEFAULT_SETTINGS);
  const stmt = db.prepare(
    `INSERT INTO system_settings (key, value, updated_at)
     VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  );

  const batch = [];
  for (const key of allowedKeys) {
    if (patch[key] !== undefined && patch[key] !== null) {
      batch.push(stmt.bind(key, String(patch[key]), now));
    }
  }
  if (batch.length > 0) {
    await db.batch(batch);
  }
  return getSystemSettings(db);
}

export async function getAdminOverviewStats(db) {
  const [userStats, sessionStats] = await Promise.all([
    db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN status = 'active' THEN 1 ELSE 0 END) AS active,
          SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
          SUM(CASE WHEN status = 'blocked' THEN 1 ELSE 0 END) AS blocked,
          SUM(CASE WHEN telegram_chat_id IS NOT NULL AND status = 'active' THEN 1 ELSE 0 END) AS telegram_linked
         FROM users`,
      )
      .first(),
    db
      .prepare(
        `SELECT
          COUNT(*) AS total,
          SUM(CASE WHEN enabled = 1 THEN 1 ELSE 0 END) AS enabled,
          SUM(CASE WHEN last_status = 'ok' THEN 1 ELSE 0 END) AS ok,
          SUM(CASE WHEN last_status = 'error' THEN 1 ELSE 0 END) AS error,
          SUM(CASE WHEN last_status = 'expired' THEN 1 ELSE 0 END) AS expired,
          SUM(CASE WHEN last_status = 'unknown' THEN 1 ELSE 0 END) AS unknown
         FROM dev_sessions`,
      )
      .first(),
  ]);

  return {
    users: {
      total: Number(userStats?.total ?? 0),
      active: Number(userStats?.active ?? 0),
      pending: Number(userStats?.pending ?? 0),
      blocked: Number(userStats?.blocked ?? 0),
      telegram_linked: Number(userStats?.telegram_linked ?? 0),
    },
    sessions: {
      total: Number(sessionStats?.total ?? 0),
      enabled: Number(sessionStats?.enabled ?? 0),
      ok: Number(sessionStats?.ok ?? 0),
      error: Number(sessionStats?.error ?? 0),
      expired: Number(sessionStats?.expired ?? 0),
      unknown: Number(sessionStats?.unknown ?? 0),
    },
  };
}
