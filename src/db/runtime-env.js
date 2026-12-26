import { bytesToBase64, decryptToken, encryptToken } from '../auth/crypto.js';
import { ensureSchema, getRawSetting, setRawSetting } from './repository.js';

function cleanEnvValue(value) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  if (!trimmed || (trimmed.startsWith('<') && trimmed.endsWith('>'))) {
    return '';
  }
  return trimmed;
}

async function getOrInitAutoMasterKey(db) {
  const existing = await getRawSetting(db, 'auto_master_key');
  if (existing && existing.trim().length >= 16) {
    return existing.trim();
  }
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const generated = bytesToBase64(bytes);
  const now = Math.floor(Date.now() / 1000);
  await db
    .prepare('INSERT OR IGNORE INTO system_settings (key, value, updated_at) VALUES (?, ?, ?)')
    .bind('auto_master_key', generated, now)
    .run();
  const stored = await getRawSetting(db, 'auto_master_key');
  return stored && stored.trim().length >= 16 ? stored.trim() : generated;
}

async function readEncryptedSetting(db, masterKey, valueKey, ivKey) {
  const [enc, iv] = await Promise.all([
    getRawSetting(db, valueKey),
    getRawSetting(db, ivKey),
  ]);
  if (!enc || !iv) return '';
  try {
    return await decryptToken(masterKey, enc, iv);
  } catch {
    return '';
  }
}

export async function resolveRuntimeEnv(env) {
  if (!env?.DB) {
    return env;
  }

  await ensureSchema(env.DB);

  const envMaster = cleanEnvValue(env.MASTER_KEY);
  const masterKey = envMaster.length >= 16 ? envMaster : await getOrInitAutoMasterKey(env.DB);

  let botToken = cleanEnvValue(env.TELEGRAM_BOT_TOKEN);
  if (!botToken) {
    botToken = await readEncryptedSetting(
      env.DB,
      masterKey,
      'telegram_bot_token_enc',
      'telegram_bot_token_iv',
    );
  }

  let webhookSecret = cleanEnvValue(env.TELEGRAM_WEBHOOK_SECRET);
  if (!webhookSecret) {
    webhookSecret = await readEncryptedSetting(
      env.DB,
      masterKey,
      'telegram_webhook_secret_enc',
      'telegram_webhook_secret_iv',
    );
  }

  let botUsername = cleanEnvValue(env.BOT_USERNAME).replace(/^@/, '');
  if (!botUsername) {
    botUsername = String((await getRawSetting(env.DB, 'telegram_bot_username')) ?? '')
      .replace(/^@/, '')
      .trim();
  }

  let adminTelegramId = cleanEnvValue(env.ADMIN_TELEGRAM_ID);
  if (!adminTelegramId) {
    adminTelegramId = String((await getRawSetting(env.DB, 'admin_telegram_id')) ?? '').trim();
  }

  return {
    ...env,
    MASTER_KEY: masterKey,
    TELEGRAM_BOT_TOKEN: botToken,
    TELEGRAM_WEBHOOK_SECRET: webhookSecret,
    BOT_USERNAME: botUsername,
    ADMIN_TELEGRAM_ID: adminTelegramId,
    __rawEnvFlags: {
      masterKeyFromEnv: envMaster.length >= 16,
      botTokenFromEnv: Boolean(cleanEnvValue(env.TELEGRAM_BOT_TOKEN)),
      webhookSecretFromEnv: Boolean(cleanEnvValue(env.TELEGRAM_WEBHOOK_SECRET)),
      botUsernameFromEnv: Boolean(cleanEnvValue(env.BOT_USERNAME)),
      adminIdFromEnv: Boolean(cleanEnvValue(env.ADMIN_TELEGRAM_ID)),
    },
  };
}

export async function saveTelegramRuntimeConfig(
  env,
  { botToken, webhookSecret, botUsername, adminTelegramId, webhookSynced },
) {
  const masterKey = cleanEnvValue(env.MASTER_KEY) || (await getOrInitAutoMasterKey(env.DB));

  if (botToken !== undefined && botToken !== null && String(botToken).trim() !== '') {
    const enc = await encryptToken(masterKey, String(botToken).trim());
    await setRawSetting(env.DB, 'telegram_bot_token_enc', enc.tokenEncrypted);
    await setRawSetting(env.DB, 'telegram_bot_token_iv', enc.tokenIv);
  }

  if (webhookSecret !== undefined && webhookSecret !== null && String(webhookSecret).trim() !== '') {
    const enc = await encryptToken(masterKey, String(webhookSecret).trim());
    await setRawSetting(env.DB, 'telegram_webhook_secret_enc', enc.tokenEncrypted);
    await setRawSetting(env.DB, 'telegram_webhook_secret_iv', enc.tokenIv);
  }

  if (botUsername !== undefined && botUsername !== null) {
    await setRawSetting(env.DB, 'telegram_bot_username', String(botUsername).replace(/^@/, '').trim());
  }

  if (adminTelegramId !== undefined && adminTelegramId !== null) {
    await setRawSetting(env.DB, 'admin_telegram_id', String(adminTelegramId).trim());
  }

  if (webhookSynced !== undefined && webhookSynced !== null) {
    await setRawSetting(env.DB, 'telegram_webhook_synced', webhookSynced ? '1' : '0');
  }
}

export async function getTelegramRuntimeStatus(env) {
  const flags = env.__rawEnvFlags ?? {};
  const syncedVal = await getRawSetting(env.DB, 'telegram_webhook_synced');
  const storedBotUsername = String((await getRawSetting(env.DB, 'telegram_bot_username')) ?? '')
    .replace(/^@/, '')
    .trim();
  const storedAdminId = String((await getRawSetting(env.DB, 'admin_telegram_id')) ?? '').trim();

  return {
    configured: Boolean(cleanEnvValue(env.TELEGRAM_BOT_TOKEN)),
    from_env: Boolean(flags.botTokenFromEnv),
    webhook_secret_configured: Boolean(cleanEnvValue(env.TELEGRAM_WEBHOOK_SECRET)),
    webhook_secret_from_env: Boolean(flags.webhookSecretFromEnv),
    bot_username: cleanEnvValue(env.BOT_USERNAME).replace(/^@/, '') || storedBotUsername,
    admin_telegram_id: cleanEnvValue(env.ADMIN_TELEGRAM_ID) || storedAdminId,
    webhook_synced: syncedVal === '1',
  };
}
