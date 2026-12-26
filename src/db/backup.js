// Full D1 Backup & Restore with optional AES-256-GCM + PBKDF2-SHA256 password encryption.
// Preserves Telegram Bot config, Admin ID, encrypted TV tokens, and R2/S3 config cleanly.

import { base64ToBytes, bytesToBase64, decryptToken, encryptToken } from '../auth/crypto.js';
import { nowUnix } from '../config.js';
import { ensureSchema, getRawSetting, setRawSetting } from './repository.js';
import {
  DEFAULT_R2_INTERVAL_HOURS,
  DEFAULT_R2_MAX_BACKUPS,
  enforceS3Retention,
  formatBackupKey,
  maskSecretValue,
  normalizeS3ConfigInput,
  s3PutObject,
} from './s3.js';

export const BACKUP_FORMAT = 'webos-dev-renew-backup';
export const BACKUP_VERSION = 1;
const PBKDF2_ITERATIONS = 100000;
const MAX_RESTORE_TOTAL_ROWS = 50000;

export const R2_CONFIG_ENC_KEY = 'r2_s3_config_enc';
export const R2_CONFIG_IV_KEY = 'r2_s3_config_iv';
export const R2_LAST_BACKUP_AT_KEY = 'r2_s3_last_backup_at';
export const R2_LAST_STATUS_KEY = 'r2_s3_last_status';

const BACKUP_TABLES = [
  'users',
  'dev_sessions',
  'link_tokens',
  'renew_logs',
  'telegram_states',
  'system_settings',
];

const TABLE_COLUMNS = {
  users: [
    'id', 'username', 'email', 'password_hash', 'role', 'status',
    'telegram_chat_id', 'telegram_username', 'max_sessions', 'notify_on_success',
    'last_bulk_renew_at', 'created_at', 'last_active_at',
  ],
  dev_sessions: [
    'id', 'user_id', 'name', 'token_encrypted', 'token_iv', 'token_hint',
    'enabled', 'renew_interval_hours', 'last_status', 'last_error',
    'last_remaining_hours', 'last_check_at', 'last_renew_at', 'next_renew_at',
    'fail_count', 'last_manual_renew_at', 'created_at', 'updated_at',
  ],
  link_tokens: ['code', 'user_id', 'expires_at', 'used_at'],
  renew_logs: [
    'id', 'session_id', 'user_id', 'trigger_type', 'action',
    'http_status', 'result_code', 'message', 'created_at',
  ],
  telegram_states: ['chat_id', 'state', 'payload_json', 'updated_at'],
  system_settings: ['key', 'value', 'updated_at'],
};

const DELETE_ORDER = [
  'renew_logs',
  'link_tokens',
  'telegram_states',
  'dev_sessions',
  'users',
  'system_settings',
];

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

async function deriveAesKey(password, saltBytes, iterations = PBKDF2_ITERATIONS) {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    textEncoder.encode(String(password)),
    { name: 'PBKDF2' },
    false,
    ['deriveKey'],
  );
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: saltBytes, iterations, hash: 'SHA-256' },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptBackupPayload(dataObj, password = '') {
  const exportedAt = new Date().toISOString();
  const pwd = String(password ?? '');
  if (!pwd) {
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      encrypted: false,
      exported_at: exportedAt,
      data: dataObj,
    };
  }
  if (pwd.length < 8) {
    throw new Error('Mật khẩu mã hóa sao lưu cần tối thiểu 8 ký tự.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(pwd, salt, PBKDF2_ITERATIONS);
  const plaintext = textEncoder.encode(JSON.stringify(dataObj));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plaintext);

  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    encrypted: true,
    exported_at: exportedAt,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(cipherBuf)),
  };
}

export async function decryptBackupPayload(envelope, password = '') {
  if (!envelope || typeof envelope !== 'object' || envelope.format !== BACKUP_FORMAT) {
    throw new Error('Tệp sao lưu không đúng định dạng webOS Dev Renew.');
  }
  if (!envelope.encrypted) {
    if (!envelope.data || typeof envelope.data !== 'object') {
      throw new Error('Tệp sao lưu bị thiếu dữ liệu.');
    }
    return envelope.data;
  }

  const pwd = String(password ?? '');
  if (!pwd) {
    throw new Error('Bản sao lưu này đã được mã hóa. Vui lòng nhập mật khẩu giải mã.');
  }
  const iterations = Number(envelope.iterations ?? PBKDF2_ITERATIONS);
  if (!Number.isInteger(iterations) || iterations < 10000 || iterations > 1000000) {
    throw new Error('Tham số mã hóa (iterations) trong tệp sao lưu không hợp lệ.');
  }

  let salt;
  let iv;
  let ciphertext;
  try {
    salt = base64ToBytes(String(envelope.salt ?? ''));
    iv = base64ToBytes(String(envelope.iv ?? ''));
    ciphertext = base64ToBytes(String(envelope.ciphertext ?? ''));
  } catch {
    throw new Error('Dữ liệu mã hóa trong tệp sao lưu bị hỏng.');
  }

  try {
    const key = await deriveAesKey(pwd, salt, iterations);
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    const parsed = JSON.parse(textDecoder.decode(plainBuf));
    if (!parsed || typeof parsed !== 'object') {
      throw new Error('Invalid JSON');
    }
    return parsed;
  } catch {
    throw new Error('Sai mật khẩu giải mã hoặc tệp sao lưu đã bị chỉnh sửa.');
  }
}

export async function exportFullBackup(env, { password = '', includeLogs = true } = {}) {
  await ensureSchema(env.DB);
  const data = {};

  for (const table of BACKUP_TABLES) {
    if (table === 'renew_logs' && !includeLogs) {
      data[table] = [];
      continue;
    }
    const cols = TABLE_COLUMNS[table].join(', ');
    const { results } = await env.DB.prepare(`SELECT ${cols} FROM ${table}`).all();
    data[table] = results ?? [];
  }

  return encryptBackupPayload(data, password);
}

export async function restoreFullBackup(env, envelope, { password = '' } = {}) {
  await ensureSchema(env.DB);
  const data = await decryptBackupPayload(envelope, password);

  let totalRows = 0;
  for (const table of BACKUP_TABLES) {
    const rows = data[table];
    if (rows !== undefined && !Array.isArray(rows)) {
      throw new Error(`Dữ liệu bảng ${table} không hợp lệ.`);
    }
    if (Array.isArray(rows)) {
      totalRows += rows.length;
    }
  }
  if (totalRows > MAX_RESTORE_TOTAL_ROWS) {
    throw new Error(`Bản sao lưu vượt quá giới hạn tối đa ${MAX_RESTORE_TOTAL_ROWS} dòng.`);
  }

  const usersRows = Array.isArray(data.users) ? data.users : [];
  if (usersRows.length === 0) {
    throw new Error('Bản sao lưu không có người dùng nào (bảng users trống). Từ chối phục hồi để tránh khóa hệ thống.');
  }

  const stmts = [];
  for (const table of DELETE_ORDER) {
    stmts.push(env.DB.prepare(`DELETE FROM ${table}`));
  }

  const restored = {};
  for (const table of BACKUP_TABLES) {
    const rows = Array.isArray(data[table]) ? data[table] : [];
    const cols = TABLE_COLUMNS[table];
    const placeholders = cols.map(() => '?').join(', ');
    const insertSql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders})`;
    const insertStmt = env.DB.prepare(insertSql);

    for (const row of rows) {
      if (!row || typeof row !== 'object') continue;
      const values = cols.map((col) => (row[col] === undefined ? null : row[col]));
      stmts.push(insertStmt.bind(...values));
    }
    restored[table] = rows.length;
  }

  // Execute full restore atomically inside D1 batch
  await env.DB.batch(stmts);

  // Sync schema_version check on next call isn't broken; ensure Telegram token presence report
  const hasBotToken = Boolean(await getRawSetting(env.DB, 'telegram_bot_token_enc'));
  const hasAdminId = Boolean(await getRawSetting(env.DB, 'admin_telegram_id'));
  return {
    ok: true,
    restored,
    total_rows: totalRows,
    telegram_configured: hasBotToken,
    admin_telegram_id_set: hasAdminId,
  };
}

// ============================================================
// R2 / S3 Backup Config (encrypted at rest in D1)
// ============================================================

export async function getR2BackupConfig(env) {
  const [enc, iv] = await Promise.all([
    getRawSetting(env.DB, R2_CONFIG_ENC_KEY),
    getRawSetting(env.DB, R2_CONFIG_IV_KEY),
  ]);
  if (!enc || !iv || !env.MASTER_KEY) {
    return {
      enabled: false,
      endpoint: '',
      bucket: '',
      region: 'auto',
      prefix: 'webos-backups/',
      access_key_id: '',
      secret_access_key: '',
      backup_password: '',
      max_backups: DEFAULT_R2_MAX_BACKUPS,
      schedule_interval_hours: DEFAULT_R2_INTERVAL_HOURS,
    };
  }
  try {
    const jsonText = await decryptToken(env.MASTER_KEY, enc, iv);
    const parsed = JSON.parse(jsonText);
    return {
      enabled: Boolean(parsed.enabled),
      endpoint: String(parsed.endpoint || ''),
      bucket: String(parsed.bucket || ''),
      region: String(parsed.region || 'auto'),
      prefix: String(parsed.prefix ?? 'webos-backups/'),
      access_key_id: String(parsed.access_key_id || ''),
      secret_access_key: String(parsed.secret_access_key || ''),
      backup_password: String(parsed.backup_password || ''),
      max_backups: Number(parsed.max_backups || DEFAULT_R2_MAX_BACKUPS),
      schedule_interval_hours: Number(parsed.schedule_interval_hours ?? DEFAULT_R2_INTERVAL_HOURS),
    };
  } catch {
    return {
      enabled: false,
      endpoint: '',
      bucket: '',
      region: 'auto',
      prefix: 'webos-backups/',
      access_key_id: '',
      secret_access_key: '',
      backup_password: '',
      max_backups: DEFAULT_R2_MAX_BACKUPS,
      schedule_interval_hours: DEFAULT_R2_INTERVAL_HOURS,
    };
  }
}

export async function saveR2BackupConfig(env, input) {
  const existing = await getR2BackupConfig(env);
  const normalized = normalizeS3ConfigInput(input, existing);
  const enc = await encryptToken(env.MASTER_KEY, JSON.stringify(normalized));
  await Promise.all([
    setRawSetting(env.DB, R2_CONFIG_ENC_KEY, enc.tokenEncrypted),
    setRawSetting(env.DB, R2_CONFIG_IV_KEY, enc.tokenIv),
  ]);
  return normalized;
}

export async function getR2BackupPublicStatus(env) {
  const [cfg, lastAtRaw, lastStatusRaw] = await Promise.all([
    getR2BackupConfig(env),
    getRawSetting(env.DB, R2_LAST_BACKUP_AT_KEY),
    getRawSetting(env.DB, R2_LAST_STATUS_KEY),
  ]);

  let lastStatus = null;
  if (lastStatusRaw) {
    try {
      lastStatus = JSON.parse(lastStatusRaw);
    } catch {
      lastStatus = null;
    }
  }

  return {
    enabled: cfg.enabled,
    endpoint: cfg.endpoint,
    bucket: cfg.bucket,
    region: cfg.region,
    prefix: cfg.prefix,
    access_key_id: cfg.access_key_id,
    has_secret_access_key: Boolean(cfg.secret_access_key),
    secret_access_key_mask: maskSecretValue(cfg.secret_access_key),
    has_backup_password: Boolean(cfg.backup_password),
    max_backups: cfg.max_backups,
    schedule_interval_hours: cfg.schedule_interval_hours,
    last_backup_at: lastAtRaw ? Number(lastAtRaw) : null,
    last_status: lastStatus,
  };
}

export async function runR2Backup(env, { fetchFn = env.__s3Fetch ?? fetch, force = false } = {}) {
  const cfg = await getR2BackupConfig(env);
  if (!cfg.enabled && !force) {
    return { skipped: true, reason: 'R2_DISABLED' };
  }
  if (!cfg.endpoint || !cfg.bucket || !cfg.access_key_id || !cfg.secret_access_key) {
    throw new Error('Chưa cấu hình đầy đủ Endpoint, Bucket, Access Key ID và Secret Access Key của R2/S3.');
  }
  if (!cfg.backup_password || cfg.backup_password.length < 8) {
    throw new Error('Cần thiết lập mật khẩu mã hóa bản sao lưu R2/S3 (tối thiểu 8 ký tự).');
  }

  const now = nowUnix();
  try {
    const payload = await exportFullBackup(env, { password: cfg.backup_password, includeLogs: true });
    const key = formatBackupKey(cfg.prefix);
    const bodyText = JSON.stringify(payload);
    const putRes = await s3PutObject(cfg, key, bodyText, { fetchFn });
    const retention = await enforceS3Retention(cfg, cfg.max_backups, { fetchFn });

    const statusObj = {
      ok: true,
      key,
      size: putRes.size,
      deleted_old: retention.deletedCount,
      at: now,
    };
    await Promise.all([
      setRawSetting(env.DB, R2_LAST_BACKUP_AT_KEY, String(now)),
      setRawSetting(env.DB, R2_LAST_STATUS_KEY, JSON.stringify(statusObj)),
    ]);
    return statusObj;
  } catch (err) {
    const statusObj = {
      ok: false,
      error: String(err?.message || 'Lỗi sao lưu R2/S3').slice(0, 300),
      at: now,
    };
    await setRawSetting(env.DB, R2_LAST_STATUS_KEY, JSON.stringify(statusObj));
    throw err;
  }
}
