import {
  DEFAULT_LOG_MAX_ROWS,
  LOG_RETENTION_DAYS,
  LOW_REMAINING_HOURS_THRESHOLD,
  MAX_BACKOFF_SECONDS,
  MAX_LOG_MAX_ROWS,
  MAX_LOG_RETENTION_DAYS,
  MIN_LOG_MAX_ROWS,
  MIN_LOG_RETENTION_DAYS,
  nowUnix,
} from '../config.js';
import { decryptToken } from '../auth/crypto.js';
import {
  getDueSessionsWithSecret,
  getRawSetting,
  getSystemSettings,
  insertRenewLog,
  listUserSessionsWithSecret,
  pruneExcessLogs,
  pruneOldLogs,
  updateSessionAfterCheck,
  updateSessionAfterRenew,
  updateUserLastBulkRenew,
} from '../db/repository.js';
import { R2_LAST_BACKUP_AT_KEY, getR2BackupConfig, runR2Backup } from '../db/backup.js';
import { checkDevModeSession, resetDevModeSession, sanitizeErrorMessage } from '../lg/devmode.js';
import { sendMessage } from '../telegram/api.js';
import {
  formatAdminCronDigest,
  formatAdminSystemError,
  formatErrorAlert,
  formatExpiredAlert,
  formatLowHoursWarning,
  formatSuccessAlert,
} from '../telegram/templates.js';

export function computeBackoffSeconds(failCount) {
  const safeCount = Math.max(1, Number(failCount) || 1);
  return Math.min(MAX_BACKOFF_SECONDS, 3600 * 2 ** Math.min(safeCount, 5));
}

async function safeNotifyUser(env, chatId, text, replyMarkup = undefined) {
  if (!chatId || !env?.TELEGRAM_BOT_TOKEN) return;
  try {
    await sendMessage(env, chatId, text, replyMarkup ? { reply_markup: replyMarkup } : {});
  } catch {
    // Notification errors must never interrupt renew processing
  }
}

async function safeNotifyAdmin(env, text) {
  const adminChatId = String(env?.ADMIN_TELEGRAM_ID ?? '').trim();
  if (!adminChatId || adminChatId.startsWith('<') || !env?.TELEGRAM_BOT_TOKEN) return;
  try {
    await sendMessage(env, adminChatId, text);
  } catch {
    // Keep cron execution resilient
  }
}

export async function processSessionRenew(env, sessionRow, triggerType = 'cron', options = {}) {
  const now = options.now ?? nowUnix();
  const fetchFn = options.fetchFn ?? env.__lgFetch ?? fetch;
  const intervalHours = Math.max(1, Number(sessionRow.renew_interval_hours) || 24);
  const manualTimestamp = triggerType === 'web' || triggerType === 'telegram' ? now : null;
  const shouldNotifyTelegram =
    triggerType !== 'telegram' &&
    Boolean(sessionRow.telegram_chat_id) &&
    sessionRow.user_status !== 'blocked';

  let token = '';
  try {
    token = await decryptToken(env.MASTER_KEY, sessionRow.token_encrypted, sessionRow.token_iv);
  } catch (err) {
    const newFailCount = Number(sessionRow.fail_count ?? 0) + 1;
    const backoffSeconds = computeBackoffSeconds(newFailCount);
    const nextRenewAt = now + backoffSeconds;
    const safeMsg = sanitizeErrorMessage(err?.message || 'Không thể giải mã sessionToken.');
    const result = {
      status: 'error',
      httpStatus: null,
      resultCode: 'DECRYPT_ERROR',
      message: safeMsg,
    };

    await updateSessionAfterRenew(env.DB, sessionRow.id, {
      last_status: 'error',
      last_error: safeMsg,
      next_renew_at: nextRenewAt,
      fail_count: newFailCount,
      last_manual_renew_at: manualTimestamp,
      updated_at: now,
    });

    await insertRenewLog(env.DB, {
      session_id: sessionRow.id,
      user_id: sessionRow.user_id,
      trigger_type: triggerType,
      action: 'renew',
      http_status: null,
      result_code: 'DECRYPT_ERROR',
      message: safeMsg,
      created_at: now,
    });

    if (shouldNotifyTelegram && (newFailCount === 1 || newFailCount % 3 === 0)) {
      const alert = formatErrorAlert(
        sessionRow,
        result,
        newFailCount,
        Math.round((backoffSeconds / 3600) * 10) / 10,
        nextRenewAt,
      );
      await safeNotifyUser(env, sessionRow.telegram_chat_id, alert.text, alert.reply_markup);
    }

    return {
      sessionId: sessionRow.id,
      userId: sessionRow.user_id,
      ownerUsername: sessionRow.owner_username ?? null,
      name: sessionRow.name,
      tokenHint: sessionRow.token_hint,
      status: 'error',
      httpStatus: null,
      resultCode: 'DECRYPT_ERROR',
      message: safeMsg,
      remainingHours: sessionRow.last_remaining_hours ?? null,
      failCount: newFailCount,
      nextRenewAt,
    };
  }

  const resetRes = await resetDevModeSession(token, { fetchFn });

  if (resetRes.status === 'ok') {
    let remainingHours = null;
    let lastCheckAt = null;
    if (options.checkAfterRenew !== false) {
      const checkRes = await checkDevModeSession(token, { fetchFn });
      if (checkRes.status === 'ok' && checkRes.remainingHours !== null) {
        remainingHours = checkRes.remainingHours;
        lastCheckAt = now;
      } else if (checkRes.status === 'ok') {
        lastCheckAt = now;
      }
    }

    const nextRenewAt = now + intervalHours * 3600;
    await updateSessionAfterRenew(env.DB, sessionRow.id, {
      last_status: 'ok',
      last_error: null,
      last_remaining_hours: remainingHours,
      last_check_at: lastCheckAt,
      last_renew_at: now,
      next_renew_at: nextRenewAt,
      fail_count: 0,
      last_manual_renew_at: manualTimestamp,
      updated_at: now,
    });

    await insertRenewLog(env.DB, {
      session_id: sessionRow.id,
      user_id: sessionRow.user_id,
      trigger_type: triggerType,
      action: 'renew',
      http_status: resetRes.httpStatus,
      result_code: resetRes.resultCode || '200',
      message:
        remainingHours !== null
          ? `Renew thành công. Còn khoảng ${remainingHours} giờ.`
          : resetRes.message || 'Renew thành công.',
      created_at: now,
    });

    if (shouldNotifyTelegram && triggerType === 'cron') {
      if (remainingHours !== null && remainingHours < LOW_REMAINING_HOURS_THRESHOLD) {
        const warn = formatLowHoursWarning(sessionRow, remainingHours);
        await safeNotifyUser(env, sessionRow.telegram_chat_id, warn.text, warn.reply_markup);
      } else if (Number(sessionRow.notify_on_success) === 1) {
        const okMsg = formatSuccessAlert(sessionRow, remainingHours, nextRenewAt);
        await safeNotifyUser(env, sessionRow.telegram_chat_id, okMsg.text);
      }
    }

    return {
      sessionId: sessionRow.id,
      userId: sessionRow.user_id,
      ownerUsername: sessionRow.owner_username ?? null,
      name: sessionRow.name,
      tokenHint: sessionRow.token_hint,
      status: 'ok',
      httpStatus: resetRes.httpStatus,
      resultCode: resetRes.resultCode || '200',
      message: resetRes.message,
      remainingHours: remainingHours ?? sessionRow.last_remaining_hours ?? null,
      failCount: 0,
      nextRenewAt,
    };
  }

  if (resetRes.status === 'expired') {
    const nextRenewAt = now + 86400;
    const safeMsg = sanitizeErrorMessage(resetRes.message, token);

    await updateSessionAfterRenew(env.DB, sessionRow.id, {
      last_status: 'expired',
      last_error: safeMsg,
      next_renew_at: nextRenewAt,
      fail_count: Number(sessionRow.fail_count ?? 0) + 1,
      enabled: 0,
      last_manual_renew_at: manualTimestamp,
      updated_at: now,
    });

    await insertRenewLog(env.DB, {
      session_id: sessionRow.id,
      user_id: sessionRow.user_id,
      trigger_type: triggerType,
      action: 'renew',
      http_status: resetRes.httpStatus,
      result_code: resetRes.resultCode || 'EXPIRED',
      message: safeMsg,
      created_at: now,
    });

    if (shouldNotifyTelegram) {
      const alert = formatExpiredAlert(sessionRow, { ...resetRes, message: safeMsg });
      await safeNotifyUser(env, sessionRow.telegram_chat_id, alert.text, alert.reply_markup);
    }

    return {
      sessionId: sessionRow.id,
      userId: sessionRow.user_id,
      ownerUsername: sessionRow.owner_username ?? null,
      name: sessionRow.name,
      tokenHint: sessionRow.token_hint,
      status: 'expired',
      httpStatus: resetRes.httpStatus,
      resultCode: resetRes.resultCode || 'EXPIRED',
      message: safeMsg,
      remainingHours: sessionRow.last_remaining_hours ?? null,
      failCount: Number(sessionRow.fail_count ?? 0) + 1,
      nextRenewAt,
      enabled: 0,
    };
  }

  // Transient error -> exponential backoff
  const newFailCount = Number(sessionRow.fail_count ?? 0) + 1;
  const backoffSeconds = computeBackoffSeconds(newFailCount);
  const nextRenewAt = now + backoffSeconds;
  const safeMsg = sanitizeErrorMessage(resetRes.message, token);

  await updateSessionAfterRenew(env.DB, sessionRow.id, {
    last_status: 'error',
    last_error: safeMsg,
    next_renew_at: nextRenewAt,
    fail_count: newFailCount,
    last_manual_renew_at: manualTimestamp,
    updated_at: now,
  });

  await insertRenewLog(env.DB, {
    session_id: sessionRow.id,
    user_id: sessionRow.user_id,
    trigger_type: triggerType,
    action: 'renew',
    http_status: resetRes.httpStatus,
    result_code: resetRes.resultCode || 'ERROR',
    message: safeMsg,
    created_at: now,
  });

  if (shouldNotifyTelegram && (newFailCount === 1 || newFailCount % 3 === 0)) {
    const alert = formatErrorAlert(
      sessionRow,
      { ...resetRes, message: safeMsg },
      newFailCount,
      Math.round((backoffSeconds / 3600) * 10) / 10,
      nextRenewAt,
    );
    await safeNotifyUser(env, sessionRow.telegram_chat_id, alert.text, alert.reply_markup);
  }

  return {
    sessionId: sessionRow.id,
    userId: sessionRow.user_id,
    ownerUsername: sessionRow.owner_username ?? null,
    name: sessionRow.name,
    tokenHint: sessionRow.token_hint,
    status: 'error',
    httpStatus: resetRes.httpStatus,
    resultCode: resetRes.resultCode || 'ERROR',
    message: safeMsg,
    remainingHours: sessionRow.last_remaining_hours ?? null,
    failCount: newFailCount,
    nextRenewAt,
  };
}

export async function processSessionCheck(env, sessionRow, triggerType = 'web', options = {}) {
  const now = options.now ?? nowUnix();
  const fetchFn = options.fetchFn ?? env.__lgFetch ?? fetch;
  const shouldNotifyTelegram =
    triggerType !== 'telegram' &&
    Boolean(sessionRow.telegram_chat_id) &&
    sessionRow.user_status !== 'blocked';

  let token = '';
  try {
    token = await decryptToken(env.MASTER_KEY, sessionRow.token_encrypted, sessionRow.token_iv);
  } catch (err) {
    const safeMsg = sanitizeErrorMessage(err?.message || 'Không thể giải mã sessionToken.');
    await updateSessionAfterCheck(env.DB, sessionRow.id, {
      last_status: 'error',
      last_error: safeMsg,
      last_remaining_hours: sessionRow.last_remaining_hours ?? null,
      last_check_at: now,
      updated_at: now,
    });
    await insertRenewLog(env.DB, {
      session_id: sessionRow.id,
      user_id: sessionRow.user_id,
      trigger_type: triggerType,
      action: 'check',
      http_status: null,
      result_code: 'DECRYPT_ERROR',
      message: safeMsg,
      created_at: now,
    });
    return {
      sessionId: sessionRow.id,
      name: sessionRow.name,
      status: 'error',
      httpStatus: null,
      resultCode: 'DECRYPT_ERROR',
      message: safeMsg,
      remainingHours: null,
    };
  }

  const checkRes = await checkDevModeSession(token, { fetchFn });
  const safeMsg = sanitizeErrorMessage(checkRes.message, token);

  if (checkRes.status === 'ok') {
    await updateSessionAfterCheck(env.DB, sessionRow.id, {
      last_status: 'ok',
      last_error: null,
      last_remaining_hours: checkRes.remainingHours,
      last_check_at: now,
      updated_at: now,
    });
    await insertRenewLog(env.DB, {
      session_id: sessionRow.id,
      user_id: sessionRow.user_id,
      trigger_type: triggerType,
      action: 'check',
      http_status: checkRes.httpStatus,
      result_code: checkRes.resultCode || '200',
      message: safeMsg,
      created_at: now,
    });

    if (
      shouldNotifyTelegram &&
      checkRes.remainingHours !== null &&
      checkRes.remainingHours < LOW_REMAINING_HOURS_THRESHOLD
    ) {
      const warn = formatLowHoursWarning(sessionRow, checkRes.remainingHours);
      await safeNotifyUser(env, sessionRow.telegram_chat_id, warn.text, warn.reply_markup);
    }

    return {
      sessionId: sessionRow.id,
      name: sessionRow.name,
      status: 'ok',
      httpStatus: checkRes.httpStatus,
      resultCode: checkRes.resultCode || '200',
      message: safeMsg,
      remainingHours: checkRes.remainingHours,
    };
  }

  if (checkRes.status === 'expired') {
    await updateSessionAfterCheck(env.DB, sessionRow.id, {
      last_status: 'expired',
      last_error: safeMsg,
      last_remaining_hours: 0,
      last_check_at: now,
      enabled: 0,
      next_renew_at: now + 86400,
      updated_at: now,
    });
    await insertRenewLog(env.DB, {
      session_id: sessionRow.id,
      user_id: sessionRow.user_id,
      trigger_type: triggerType,
      action: 'check',
      http_status: checkRes.httpStatus,
      result_code: checkRes.resultCode || 'EXPIRED',
      message: safeMsg,
      created_at: now,
    });

    if (shouldNotifyTelegram) {
      const alert = formatExpiredAlert(sessionRow, { ...checkRes, message: safeMsg });
      await safeNotifyUser(env, sessionRow.telegram_chat_id, alert.text, alert.reply_markup);
    }

    return {
      sessionId: sessionRow.id,
      name: sessionRow.name,
      status: 'expired',
      httpStatus: checkRes.httpStatus,
      resultCode: checkRes.resultCode || 'EXPIRED',
      message: safeMsg,
      remainingHours: 0,
      enabled: 0,
    };
  }

  await updateSessionAfterCheck(env.DB, sessionRow.id, {
    last_status: 'error',
    last_error: safeMsg,
    last_remaining_hours: sessionRow.last_remaining_hours ?? null,
    last_check_at: now,
    updated_at: now,
  });
  await insertRenewLog(env.DB, {
    session_id: sessionRow.id,
    user_id: sessionRow.user_id,
    trigger_type: triggerType,
    action: 'check',
    http_status: checkRes.httpStatus,
    result_code: checkRes.resultCode || 'ERROR',
    message: safeMsg,
    created_at: now,
  });

  return {
    sessionId: sessionRow.id,
    name: sessionRow.name,
    status: 'error',
    httpStatus: checkRes.httpStatus,
    resultCode: checkRes.resultCode || 'ERROR',
    message: safeMsg,
    remainingHours: sessionRow.last_remaining_hours ?? null,
  };
}

export async function renewUserSessions(env, userId, triggerType = 'web', options = {}) {
  const now = options.now ?? nowUnix();
  const sessions = await listUserSessionsWithSecret(env.DB, userId, true);

  if (triggerType !== 'admin' && triggerType !== 'cron') {
    await updateUserLastBulkRenew(env.DB, userId, now);
  }

  const results = [];
  let ok = 0;
  let error = 0;
  let expired = 0;

  for (const row of sessions) {
    const res = await processSessionRenew(env, row, triggerType, { ...options, now });
    results.push(res);
    if (res.status === 'ok') ok += 1;
    else if (res.status === 'expired') expired += 1;
    else error += 1;
  }

  return {
    total: results.length,
    ok,
    error,
    expired,
    results,
  };
}

export async function runScheduledRenew(env, options = {}) {
  const now = options.now ?? nowUnix();
  const summary = {
    processed: 0,
    ok: 0,
    error: 0,
    expired: 0,
    failures: [],
    results: [],
    prunedLogs: 0,
  };

  try {
    const settings = await getSystemSettings(env.DB);
    const batchSize = Math.max(1, Math.min(100, Number(settings.cron_batch_size) || 20));
    const dueSessions = await getDueSessionsWithSecret(env.DB, now, batchSize);

    for (const row of dueSessions) {
      const res = await processSessionRenew(env, row, 'cron', { ...options, now });
      summary.processed += 1;
      summary.results.push(res);
      if (res.status === 'ok') {
        summary.ok += 1;
      } else if (res.status === 'expired') {
        summary.expired += 1;
        summary.failures.push(res);
      } else {
        summary.error += 1;
        summary.failures.push(res);
      }
    }

    if (summary.failures.length > 0) {
      await safeNotifyAdmin(env, formatAdminCronDigest(summary));
    }

    try {
      const settingsForLogs = await getSystemSettings(env.DB);
      const retentionDays = Math.max(
        MIN_LOG_RETENTION_DAYS,
        Math.min(MAX_LOG_RETENTION_DAYS, Number(settingsForLogs.log_retention_days) || LOG_RETENTION_DAYS),
      );
      const maxRows = Math.max(
        MIN_LOG_MAX_ROWS,
        Math.min(MAX_LOG_MAX_ROWS, Number(settingsForLogs.log_max_rows) || DEFAULT_LOG_MAX_ROWS),
      );
      const cutoff = now - retentionDays * 86400;
      const prunedByAge = await pruneOldLogs(env.DB, cutoff);
      const prunedByCap = await pruneExcessLogs(env.DB, maxRows);
      summary.prunedLogs = prunedByAge + prunedByCap;
    } catch {
      // Log pruning failure should never break cron
    }

    try {
      const r2Cfg = await getR2BackupConfig(env);
      if (r2Cfg.enabled && r2Cfg.schedule_interval_hours > 0) {
        const lastAtRaw = await getRawSetting(env.DB, R2_LAST_BACKUP_AT_KEY);
        const lastAt = lastAtRaw ? Number(lastAtRaw) : 0;
        if (!lastAt || now - lastAt >= r2Cfg.schedule_interval_hours * 3600) {
          summary.r2Backup = await runR2Backup(env, {
            fetchFn: options.s3FetchFn ?? env.__s3Fetch ?? fetch,
          });
        }
      }
    } catch (r2Err) {
      const safeR2Msg = sanitizeErrorMessage(r2Err?.message || 'Lỗi sao lưu R2/S3 định kỳ');
      summary.r2BackupError = safeR2Msg;
      await safeNotifyAdmin(env, formatAdminSystemError('cron.r2Backup', safeR2Msg));
    }
  } catch (err) {
    const safeMsg = sanitizeErrorMessage(err?.message || 'Unexpected cron error');
    await safeNotifyAdmin(env, formatAdminSystemError('cron.runScheduledRenew', safeMsg));
    summary.fatalError = safeMsg;
  }

  return summary;
}
