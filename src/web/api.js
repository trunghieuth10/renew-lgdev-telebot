import {
  DEFAULT_LOG_MAX_ROWS,
  LOG_RETENTION_DAYS,
  MAX_LOG_MAX_ROWS,
  MAX_LOG_RETENTION_DAYS,
  MAX_RENEW_INTERVAL_HOURS,
  MIN_LOG_MAX_ROWS,
  MIN_LOG_RETENTION_DAYS,
  MIN_RENEW_INTERVAL_HOURS,
  OTP_TTL_SECONDS,
  nowUnix,
} from '../config.js';
import {
  buildSessionCookie,
  bytesToBase64,
  clearSessionCookie,
  decryptToken,
  encryptToken,
  generateOtpCode,
  hashPassword,
  normalizeAndValidateToken,
  signSessionToken,
  timingSafeEqualStrings,
  verifyPassword,
} from '../auth/crypto.js';
import {
  authenticateWebRequest,
  checkBulkRenewCooldown,
  checkSessionManualCooldown,
  checkSessionOwnership,
  checkSessionQuota,
  requireAdmin,
} from '../auth/guard.js';
import {
  adminUpdateUser,
  clearLogs,
  countAllLogs,
  countUsers,
  createLinkToken,
  createSession,
  createUser,
  deleteSession,
  deleteUser,
  getAdminOverviewStats,
  getSessionPublic,
  getSessionWithSecret,
  getSystemSettings,
  getUserByEmail,
  getUserById,
  getUserByTelegramChatId,
  getUserByUsername,
  getUserWithPasswordById,
  getUserWithPasswordByIdentifier,
  listActiveTelegramUsers,
  listAllSessionsAdmin,
  listRecentFailureLogs,
  listUserLogs,
  listUserSessions,
  listUserSessionsByHintWithSecret,
  listUsersWithSessionCounts,
  pruneExcessLogs,
  pruneOldLogs,
  updateSession,
  updateSystemSettings,
  updateUserLastActive,
  updateUserPassword,
  updateUserProfile,
  updateUserTelegramLink,
} from '../db/repository.js';
import {
  exportFullBackup,
  getR2BackupConfig,
  getR2BackupPublicStatus,
  restoreFullBackup,
  runR2Backup,
  saveR2BackupConfig,
} from '../db/backup.js';
import { s3DeleteObject, s3GetObject, s3ListObjects } from '../db/s3.js';
import { getTelegramRuntimeStatus, saveTelegramRuntimeConfig } from '../db/runtime-env.js';
import { processSessionCheck, processSessionRenew, renewUserSessions, runScheduledRenew } from '../cron/renewer.js';
import {
  DEFAULT_BOT_COMMANDS,
  getMe,
  sendMessage,
  setMyCommands,
  setWebhook,
} from '../telegram/api.js';
import { escapeHtml, formatAdminPendingUserNotice } from '../telegram/templates.js';

function jsonResponse(data, status = 200, extraHeaders = {}) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders,
  });
  return new Response(JSON.stringify(data), { status, headers });
}

function authErrorResponse(auth) {
  const headers = auth.clearCookie ? { 'Set-Cookie': clearSessionCookie() } : {};
  return jsonResponse({ error: auth.error }, auth.status, headers);
}

async function readJsonBody(request) {
  try {
    const text = await request.text();
    if (!text.trim()) return { ok: true, data: {} };
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { ok: false, error: 'Dữ liệu JSON phải là một object.' };
    }
    return { ok: true, data: parsed };
  } catch {
    return { ok: false, error: 'Dữ liệu JSON không hợp lệ.' };
  }
}

function clampIntervalHours(value, fallback = 24) {
  const num = Number(value ?? fallback);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(MIN_RENEW_INTERVAL_HOURS, Math.min(MAX_RENEW_INTERVAL_HOURS, Math.round(num)));
}

function formatPublicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    role: user.role,
    status: user.status,
    max_sessions: Number(user.max_sessions ?? 5),
    notify_on_success: Number(user.notify_on_success ?? 0) === 1,
    telegram_linked: Boolean(user.telegram_chat_id),
    telegram_username: user.telegram_username ?? null,
    created_at: user.created_at,
    last_active_at: user.last_active_at,
  };
}

async function isDuplicateToken(env, userId, token, hint, excludeSessionId = null) {
  const rows = await listUserSessionsByHintWithSecret(env.DB, userId, hint);
  for (const row of rows) {
    if (excludeSessionId !== null && Number(row.id) === Number(excludeSessionId)) continue;
    try {
      const existing = await decryptToken(env.MASTER_KEY, row.token_encrypted, row.token_iv);
      if (timingSafeEqualStrings(existing, token)) {
        return true;
      }
    } catch {
      // Skip legacy undecryptable rows
    }
  }
  return false;
}

async function notifyAdminPending(env, user) {
  const adminChatId = String(env?.ADMIN_TELEGRAM_ID ?? '').trim();
  if (!adminChatId || adminChatId.startsWith('<') || !env?.TELEGRAM_BOT_TOKEN) return;
  try {
    const notice = formatAdminPendingUserNotice(user);
    await sendMessage(env, adminChatId, notice.text, { reply_markup: notice.reply_markup });
  } catch {
    // Non-fatal
  }
}

export async function handleApiRequest(request, env, url) {
  const path = url.pathname;
  const method = request.method.toUpperCase();

  // ============================================================
  // Auth Endpoints
  // ============================================================
  if (path === '/api/auth/register' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return jsonResponse({ error: body.error }, 400);

    const username = String(body.data.username ?? '').trim();
    const emailRaw = String(body.data.email ?? '').trim().toLowerCase();
    const email = emailRaw || null;
    const password = String(body.data.password ?? '');

    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
      return jsonResponse(
        { error: 'Tên đăng nhập phải dài 3–32 ký tự (chữ cái, số, _, ., -).' },
        400,
      );
    }
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonResponse({ error: 'Địa chỉ email không hợp lệ.' }, 400);
    }
    if (password.length < 6 || password.length > 128) {
      return jsonResponse({ error: 'Mật khẩu phải dài từ 6 đến 128 ký tự.' }, 400);
    }

    const existingUsers = await countUsers(env.DB);
    const isFirstUser = existingUsers === 0;
    const settings = await getSystemSettings(env.DB);

    if (!isFirstUser && settings.allow_public_signup !== '1') {
      return jsonResponse({ error: 'Hệ thống hiện đang tạm đóng đăng ký công khai.' }, 403);
    }

    if (await getUserByUsername(env.DB, username)) {
      return jsonResponse({ error: 'Tên đăng nhập đã được sử dụng.' }, 409);
    }
    if (email && (await getUserByEmail(env.DB, email))) {
      return jsonResponse({ error: 'Email đã được sử dụng.' }, 409);
    }

    const passwordHash = await hashPassword(password);
    const role = isFirstUser ? 'admin' : 'user';
    const status = isFirstUser
      ? 'active'
      : settings.require_admin_approval === '1'
        ? 'pending'
        : 'active';
    const defaultMax = isFirstUser
      ? Math.max(20, Number(settings.default_max_sessions) || 5)
      : Math.max(1, Number(settings.default_max_sessions) || 5);

    const user = await createUser(env.DB, {
      username,
      email,
      password_hash: passwordHash,
      role,
      status,
      max_sessions: defaultMax,
      notify_on_success: 0,
    });

    if (status === 'pending') {
      await notifyAdminPending(env, user);
      return jsonResponse(
        {
          user: formatPublicUser(user),
          pending: true,
          message: 'Đăng ký thành công. Tài khoản đang chờ Admin duyệt.',
        },
        201,
      );
    }

    const sessionToken = await signSessionToken(env, { uid: user.id, role: user.role });
    return jsonResponse(
      { user: formatPublicUser(user), message: 'Đăng ký thành công.' },
      201,
      { 'Set-Cookie': buildSessionCookie(sessionToken) },
    );
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(request);
    if (!body.ok) return jsonResponse({ error: body.error }, 400);

    const identifier = String(body.data.identifier ?? body.data.username ?? body.data.email ?? '').trim();
    const password = String(body.data.password ?? '');

    if (!identifier || !password) {
      return jsonResponse({ error: 'Vui lòng nhập tên đăng nhập/email và mật khẩu.' }, 400);
    }

    const user = await getUserWithPasswordByIdentifier(env.DB, identifier);
    if (!user || !user.password_hash) {
      return jsonResponse({ error: 'Sai tên đăng nhập hoặc mật khẩu.' }, 401);
    }

    const valid = await verifyPassword(password, user.password_hash);
    if (!valid) {
      return jsonResponse({ error: 'Sai tên đăng nhập hoặc mật khẩu.' }, 401);
    }

    if (user.status === 'blocked') {
      return jsonResponse({ error: 'Tài khoản đã bị khóa.' }, 403, {
        'Set-Cookie': clearSessionCookie(),
      });
    }
    if (user.status === 'pending') {
      return jsonResponse({ error: 'Tài khoản đang chờ Admin duyệt.' }, 403);
    }

    await updateUserLastActive(env.DB, user.id);
    const sessionToken = await signSessionToken(env, { uid: user.id, role: user.role });
    return jsonResponse(
      { user: formatPublicUser(user) },
      200,
      { 'Set-Cookie': buildSessionCookie(sessionToken) },
    );
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    return jsonResponse({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie() });
  }

  // ============================================================
  // Profile & Telegram Link
  // ============================================================
  if (path === '/api/me' && method === 'GET') {
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);
    return jsonResponse({ user: formatPublicUser(auth.user) });
  }

  if (path === '/api/me' && method === 'PATCH') {
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    const body = await readJsonBody(request);
    if (!body.ok) return jsonResponse({ error: body.error }, 400);

    let updated = auth.user;

    if (body.data.notify_on_success !== undefined) {
      updated = await updateUserProfile(env.DB, auth.user.id, {
        notify_on_success: Boolean(body.data.notify_on_success),
      });
    }

    if (body.data.new_password !== undefined && String(body.data.new_password).length > 0) {
      const currentPassword = String(body.data.current_password ?? '');
      const newPassword = String(body.data.new_password ?? '');
      if (newPassword.length < 6 || newPassword.length > 128) {
        return jsonResponse({ error: 'Mật khẩu mới phải dài từ 6 đến 128 ký tự.' }, 400);
      }

      const authRow = await getUserWithPasswordById(env.DB, auth.user.id);
      if (authRow?.password_hash) {
        const match = await verifyPassword(currentPassword, authRow.password_hash);
        if (!match) {
          return jsonResponse({ error: 'Mật khẩu hiện tại không đúng.' }, 400);
        }
      }

      const hash = await hashPassword(newPassword);
      await updateUserPassword(env.DB, auth.user.id, hash);
      updated = await getUserById(env.DB, auth.user.id);
    }

    return jsonResponse({ user: formatPublicUser(updated), message: 'Đã cập nhật thông tin.' });
  }

  if (path === '/api/me/telegram-link' && method === 'POST') {
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    const code = generateOtpCode(8);
    const expiresAt = nowUnix() + OTP_TTL_SECONDS;
    await createLinkToken(env.DB, code, auth.user.id, expiresAt);

    const botUsername = String(env.BOT_USERNAME ?? '').replace(/^@/, '').trim();
    const deepLink =
      botUsername && !botUsername.startsWith('<')
        ? `https://t.me/${botUsername}?start=${code}`
        : `https://t.me/<your_bot_username>?start=${code}`;

    return jsonResponse({
      code,
      expires_at: expiresAt,
      bot_username: botUsername,
      deep_link: deepLink,
    });
  }

  // ============================================================
  // Sessions CRUD & Actions
  // ============================================================
  if (path === '/api/sessions' && method === 'GET') {
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);
    const sessions = await listUserSessions(env.DB, auth.user.id);
    return jsonResponse({
      sessions,
      quota: {
        used: sessions.length,
        max: Number(auth.user.max_sessions ?? 5),
      },
    });
  }

  if (path === '/api/sessions' && method === 'POST') {
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    const body = await readJsonBody(request);
    if (!body.ok) return jsonResponse({ error: body.error }, 400);

    const name = String(body.data.name ?? '').trim();
    if (!name || name.length > 64) {
      return jsonResponse({ error: 'Tên TV phải dài từ 1 đến 64 ký tự.' }, 400);
    }

    const validation = normalizeAndValidateToken(body.data.token);
    if (!validation.ok) {
      return jsonResponse({ error: validation.error }, 400);
    }

    const quota = await checkSessionQuota(env.DB, auth.user);
    if (!quota.ok) {
      return jsonResponse({ error: quota.error }, 403);
    }

    const dup = await isDuplicateToken(env, auth.user.id, validation.token, validation.hint);
    if (dup) {
      return jsonResponse(
        { error: `Session token (${validation.hint}) đã tồn tại trong tài khoản của bạn.` },
        409,
      );
    }

    const settings = await getSystemSettings(env.DB);
    const intervalHours = clampIntervalHours(
      body.data.renew_interval_hours,
      Number(settings.default_renew_interval_hours) || 24,
    );

    const { tokenEncrypted, tokenIv } = await encryptToken(env.MASTER_KEY, validation.token);
    const created = await createSession(env.DB, {
      user_id: auth.user.id,
      name,
      token_encrypted: tokenEncrypted,
      token_iv: tokenIv,
      token_hint: validation.hint,
      enabled: body.data.enabled === undefined ? 1 : body.data.enabled ? 1 : 0,
      renew_interval_hours: intervalHours,
      next_renew_at: nowUnix(),
    });

    return jsonResponse({ session: created }, 201);
  }

  if (path === '/api/sessions/renew-all' && method === 'POST') {
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    const cooldown = checkBulkRenewCooldown(auth.user);
    if (!cooldown.allowed) {
      return jsonResponse(
        { error: cooldown.error, retry_after: cooldown.retryAfter },
        429,
      );
    }

    const summary = await renewUserSessions(env, auth.user.id, 'web');
    return jsonResponse({ summary });
  }

  const sessionMatch = path.match(/^\/api\/sessions\/(\d+)$/);
  if (sessionMatch) {
    const sessionId = Number(sessionMatch[1]);
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    const existing = await getSessionPublic(env.DB, sessionId, null);
    const ownership = checkSessionOwnership(auth.user, existing);
    if (!ownership.ok) {
      return jsonResponse({ error: ownership.error }, ownership.status);
    }

    if (method === 'PATCH') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);

      const patch = {};
      if (body.data.name !== undefined) {
        const name = String(body.data.name ?? '').trim();
        if (!name || name.length > 64) {
          return jsonResponse({ error: 'Tên TV phải dài từ 1 đến 64 ký tự.' }, 400);
        }
        patch.name = name;
      }
      if (body.data.enabled !== undefined) {
        patch.enabled = body.data.enabled ? 1 : 0;
      }
      if (body.data.renew_interval_hours !== undefined) {
        patch.renew_interval_hours = clampIntervalHours(body.data.renew_interval_hours);
      }
      if (body.data.token !== undefined && String(body.data.token).trim() !== '') {
        const validation = normalizeAndValidateToken(String(body.data.token));
        if (!validation.ok) {
          return jsonResponse({ error: validation.error }, 400);
        }
        const dup = await isDuplicateToken(
          env,
          existing.user_id,
          validation.token,
          validation.hint,
          sessionId,
        );
        if (dup) {
          return jsonResponse(
            { error: `Session token (${validation.hint}) đã được sử dụng ở TV khác.` },
            409,
          );
        }
        const { tokenEncrypted, tokenIv } = await encryptToken(env.MASTER_KEY, validation.token);
        patch.token_encrypted = tokenEncrypted;
        patch.token_iv = tokenIv;
        patch.token_hint = validation.hint;
        patch.enabled = 1;
        patch.last_status = 'unknown';
        patch.last_error = null;
        patch.fail_count = 0;
        patch.next_renew_at = nowUnix();
      }

      const ownerScope = auth.user.role === 'admin' ? null : auth.user.id;
      const updated = await updateSession(env.DB, sessionId, ownerScope, patch);
      return jsonResponse({ session: updated });
    }

    if (method === 'DELETE') {
      const ownerScope = auth.user.role === 'admin' ? null : auth.user.id;
      await deleteSession(env.DB, sessionId, ownerScope);
      return jsonResponse({ ok: true });
    }
  }

  const sessionActionMatch = path.match(/^\/api\/sessions\/(\d+)\/(renew|check)$/);
  if (sessionActionMatch && method === 'POST') {
    const sessionId = Number(sessionActionMatch[1]);
    const action = sessionActionMatch[2];
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    const sessionRow = await getSessionWithSecret(env.DB, sessionId, null);
    const ownership = checkSessionOwnership(auth.user, sessionRow);
    if (!ownership.ok) {
      return jsonResponse({ error: ownership.error }, ownership.status);
    }

    if (action === 'renew') {
      const cooldown = checkSessionManualCooldown(auth.user, sessionRow);
      if (!cooldown.allowed) {
        return jsonResponse(
          { error: cooldown.error, retry_after: cooldown.retryAfter },
          429,
        );
      }
      const result = await processSessionRenew(env, sessionRow, 'web');
      const updated = await getSessionPublic(env.DB, sessionId, null);
      return jsonResponse({ result, session: updated });
    }

    const result = await processSessionCheck(env, sessionRow, 'web');
    const updated = await getSessionPublic(env.DB, sessionId, null);
    return jsonResponse({ result, session: updated });
  }

  if (path === '/api/logs' && method === 'GET') {
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    const sessionIdParam = url.searchParams.get('session_id');
    const sessionId =
      sessionIdParam && /^\d+$/.test(sessionIdParam) ? Number(sessionIdParam) : null;
    const limitParam = Number(url.searchParams.get('limit') ?? 50);
    const logs = await listUserLogs(env.DB, auth.user.id, sessionId, limitParam);
    return jsonResponse({ logs });
  }

  if (path === '/api/logs' && method === 'DELETE') {
    const auth = await authenticateWebRequest(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    const sessionIdParam = url.searchParams.get('session_id');
    const sessionId =
      sessionIdParam && /^\d+$/.test(sessionIdParam) ? Number(sessionIdParam) : null;
    const deleted = await clearLogs(env.DB, { userId: auth.user.id, sessionId });
    return jsonResponse({ ok: true, deleted });
  }

  // ============================================================
  // Admin Endpoints
  // ============================================================
  if (path.startsWith('/api/admin/')) {
    const auth = await requireAdmin(request, env);
    if (!auth.ok) return authErrorResponse(auth);

    if (path === '/api/admin/overview' && method === 'GET') {
      const [stats, recentFailures, settings, logsCount] = await Promise.all([
        getAdminOverviewStats(env.DB),
        listRecentFailureLogs(env.DB, 20),
        getSystemSettings(env.DB),
        countAllLogs(env.DB),
      ]);
      return jsonResponse({ stats, recent_failures: recentFailures, settings, logs_count: logsCount });
    }

    if (path === '/api/admin/users' && method === 'GET') {
      const users = await listUsersWithSessionCounts(env.DB, {
        status: url.searchParams.get('status') || undefined,
        role: url.searchParams.get('role') || undefined,
        q: url.searchParams.get('q') || undefined,
      });
      return jsonResponse({ users });
    }

    const adminUserMatch = path.match(/^\/api\/admin\/users\/(\d+)$/);
    if (adminUserMatch) {
      const targetUserId = Number(adminUserMatch[1]);
      const targetUser = await getUserById(env.DB, targetUserId);
      if (!targetUser) {
        return jsonResponse({ error: 'Không tìm thấy người dùng.' }, 404);
      }

      if (method === 'PATCH') {
        const body = await readJsonBody(request);
        if (!body.ok) return jsonResponse({ error: body.error }, 400);

        const patch = {};
        if (body.data.status !== undefined) {
          if (!['active', 'pending', 'blocked'].includes(body.data.status)) {
            return jsonResponse({ error: 'Trạng thái không hợp lệ.' }, 400);
          }
          if (targetUserId === auth.user.id && body.data.status === 'blocked') {
            return jsonResponse({ error: 'Không thể tự khóa tài khoản Admin đang đăng nhập.' }, 400);
          }
          patch.status = body.data.status;
        }
        if (body.data.role !== undefined) {
          if (!['admin', 'user'].includes(body.data.role)) {
            return jsonResponse({ error: 'Vai trò không hợp lệ.' }, 400);
          }
          if (targetUserId === auth.user.id && body.data.role !== 'admin') {
            return jsonResponse({ error: 'Không thể tự hạ quyền Admin của chính mình.' }, 400);
          }
          patch.role = body.data.role;
        }
        if (body.data.unlimited === true) {
          patch.max_sessions = -1;
        } else if (body.data.max_sessions !== undefined) {
          const max = Number(body.data.max_sessions);
          if (!Number.isInteger(max) || max < -1 || max > 200) {
            return jsonResponse({ error: 'max_sessions phải là -1 (không giới hạn) hoặc số nguyên từ 0 đến 200.' }, 400);
          }
          patch.max_sessions = max;
        }

        let updated = await adminUpdateUser(env.DB, targetUserId, patch);

        if (body.data.unlink_telegram === true) {
          updated = await updateUserTelegramLink(env.DB, targetUserId, null, null);
        }

        if (body.data.new_password !== undefined && String(body.data.new_password).trim() !== '') {
          const newPwd = String(body.data.new_password);
          if (newPwd.length < 6 || newPwd.length > 128) {
            return jsonResponse({ error: 'Mật khẩu mới phải dài từ 6 đến 128 ký tự.' }, 400);
          }
          const pwdHash = await hashPassword(newPwd);
          await updateUserPassword(env.DB, targetUserId, pwdHash);
        }

        if (updated.telegram_chat_id && env.TELEGRAM_BOT_TOKEN) {
          const notices = [];
          if (patch.status && patch.status !== targetUser.status) {
            if (patch.status === 'active') notices.push('🎉 Tài khoản của bạn đã được Admin kích hoạt! Gõ /start để sử dụng.');
            if (patch.status === 'blocked') notices.push('🚫 Tài khoản của bạn đã bị Admin khóa.');
          }
          if (patch.role && patch.role !== targetUser.role) {
            notices.push(
              patch.role === 'admin'
                ? '🛡 Tài khoản của bạn đã được cấp quyền <b>Admin</b>.'
                : 'ℹ️ Quyền Admin của tài khoản bạn đã được gỡ bỏ (về quyền <b>User</b> thường).',
            );
          }
          if (patch.max_sessions !== undefined && patch.max_sessions !== targetUser.max_sessions) {
            const quotaLabel = patch.max_sessions === -1 ? 'Không giới hạn (∞)' : `${patch.max_sessions} TV`;
            notices.push(`📊 Hạn mức TV của bạn đã được cập nhật thành: <b>${escapeHtml(quotaLabel)}</b>.`);
          }
          if (notices.length > 0) {
            await sendMessage(env, updated.telegram_chat_id, notices.join('\n'));
          }
        }
        return jsonResponse({ user: formatPublicUser(updated) });
      }

      if (method === 'DELETE') {
        if (targetUserId === auth.user.id) {
          return jsonResponse({ error: 'Không thể tự xóa tài khoản Admin đang đăng nhập.' }, 400);
        }
        await deleteUser(env.DB, targetUserId);
        return jsonResponse({ ok: true });
      }
    }

    if (path === '/api/admin/sessions' && method === 'GET') {
      const sessions = await listAllSessionsAdmin(env.DB, {
        status: url.searchParams.get('status') || undefined,
        user_id: url.searchParams.get('user_id') || undefined,
        q: url.searchParams.get('q') || undefined,
      });
      return jsonResponse({ sessions });
    }

    const adminRenewMatch = path.match(/^\/api\/admin\/sessions\/(\d+)\/renew$/);
    if (adminRenewMatch && method === 'POST') {
      const sessionId = Number(adminRenewMatch[1]);
      const sessionRow = await getSessionWithSecret(env.DB, sessionId, null);
      if (!sessionRow) {
        return jsonResponse({ error: 'Không tìm thấy session.' }, 404);
      }
      // Admin bypasses manual renew cooldown
      const result = await processSessionRenew(env, sessionRow, 'admin');
      const updated = await getSessionPublic(env.DB, sessionId, null);
      return jsonResponse({ result, session: updated });
    }

    if (path === '/api/admin/settings' && method === 'GET') {
      const [settings, logsCount] = await Promise.all([
        getSystemSettings(env.DB),
        countAllLogs(env.DB),
      ]);
      return jsonResponse({ settings, logs_count: logsCount });
    }

    if (path === '/api/admin/settings' && method === 'PATCH') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);

      const patch = {};
      if (body.data.allow_public_signup !== undefined) {
        patch.allow_public_signup =
          body.data.allow_public_signup === true || body.data.allow_public_signup === '1' || body.data.allow_public_signup === 1
            ? '1'
            : '0';
      }
      if (body.data.require_admin_approval !== undefined) {
        patch.require_admin_approval =
          body.data.require_admin_approval === true || body.data.require_admin_approval === '1' || body.data.require_admin_approval === 1
            ? '1'
            : '0';
      }
      if (body.data.default_max_sessions !== undefined) {
        const v = Number(body.data.default_max_sessions);
        if (!Number.isInteger(v) || v < 1 || v > 100) {
          return jsonResponse({ error: 'default_max_sessions phải từ 1 đến 100.' }, 400);
        }
        patch.default_max_sessions = String(v);
      }
      if (body.data.default_renew_interval_hours !== undefined) {
        const v = Number(body.data.default_renew_interval_hours);
        if (!Number.isInteger(v) || v < MIN_RENEW_INTERVAL_HOURS || v > MAX_RENEW_INTERVAL_HOURS) {
          return jsonResponse(
            {
              error: `default_renew_interval_hours phải từ ${MIN_RENEW_INTERVAL_HOURS} đến ${MAX_RENEW_INTERVAL_HOURS}.`,
            },
            400,
          );
        }
        patch.default_renew_interval_hours = String(v);
      }
      if (body.data.cron_batch_size !== undefined) {
        const v = Number(body.data.cron_batch_size);
        if (!Number.isInteger(v) || v < 1 || v > 100) {
          return jsonResponse({ error: 'cron_batch_size phải từ 1 đến 100.' }, 400);
        }
        patch.cron_batch_size = String(v);
      }
      if (body.data.log_retention_days !== undefined) {
        const v = Number(body.data.log_retention_days);
        if (!Number.isInteger(v) || v < MIN_LOG_RETENTION_DAYS || v > MAX_LOG_RETENTION_DAYS) {
          return jsonResponse(
            {
              error: `log_retention_days phải từ ${MIN_LOG_RETENTION_DAYS} đến ${MAX_LOG_RETENTION_DAYS} ngày.`,
            },
            400,
          );
        }
        patch.log_retention_days = String(v);
      }
      if (body.data.log_max_rows !== undefined) {
        const v = Number(body.data.log_max_rows);
        if (!Number.isInteger(v) || v < MIN_LOG_MAX_ROWS || v > MAX_LOG_MAX_ROWS) {
          return jsonResponse(
            {
              error: `log_max_rows phải từ ${MIN_LOG_MAX_ROWS} đến ${MAX_LOG_MAX_ROWS} dòng.`,
            },
            400,
          );
        }
        patch.log_max_rows = String(v);
      }

      const [settings, logsCount] = await Promise.all([
        updateSystemSettings(env.DB, patch),
        countAllLogs(env.DB),
      ]);
      return jsonResponse({ settings, logs_count: logsCount });
    }

    if (path === '/api/admin/logs/prune' && method === 'POST') {
      const settings = await getSystemSettings(env.DB);
      const retentionDays = Math.max(
        MIN_LOG_RETENTION_DAYS,
        Math.min(MAX_LOG_RETENTION_DAYS, Number(settings.log_retention_days) || LOG_RETENTION_DAYS),
      );
      const maxRows = Math.max(
        MIN_LOG_MAX_ROWS,
        Math.min(MAX_LOG_MAX_ROWS, Number(settings.log_max_rows) || DEFAULT_LOG_MAX_ROWS),
      );
      const cutoff = nowUnix() - retentionDays * 86400;
      const deletedByAge = await pruneOldLogs(env.DB, cutoff);
      const deletedByCap = await pruneExcessLogs(env.DB, maxRows);
      const remaining = await countAllLogs(env.DB);
      return jsonResponse({
        ok: true,
        deleted_by_age: deletedByAge,
        deleted_by_cap: deletedByCap,
        deleted: deletedByAge + deletedByCap,
        remaining,
      });
    }

    if (path === '/api/admin/logs' && method === 'DELETE') {
      const deleted = await clearLogs(env.DB);
      return jsonResponse({ ok: true, deleted, remaining: 0 });
    }

    if (path === '/api/admin/cron/run' && method === 'POST') {
      const summary = await runScheduledRenew(env);
      return jsonResponse({ summary });
    }

    if (path === '/api/admin/telegram/config' && method === 'GET') {
      const status = await getTelegramRuntimeStatus(env);
      return jsonResponse({ telegram: status });
    }

    if (path === '/api/admin/telegram/sync' && method === 'POST') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);

      const inputToken = String(body.data.bot_token ?? '').trim();
      const inputAdminId =
        body.data.admin_telegram_id !== undefined
          ? String(body.data.admin_telegram_id ?? '').trim()
          : undefined;

      if (inputAdminId !== undefined && inputAdminId !== '' && !/^-?\d+$/.test(inputAdminId)) {
        return jsonResponse({ error: 'Admin Telegram ID phải là chuỗi số hợp lệ.' }, 400);
      }

      const activeToken = inputToken || String(env.TELEGRAM_BOT_TOKEN ?? '').trim();
      if (!activeToken) {
        return jsonResponse(
          { error: 'Vui lòng nhập Bot Token từ @BotFather trước khi đồng bộ.' },
          400,
        );
      }

      const probeEnv = { ...env, TELEGRAM_BOT_TOKEN: activeToken };
      const meRes = await getMe(probeEnv);
      if (!meRes?.ok || !meRes?.result?.username) {
        return jsonResponse(
          {
            error: `Token Telegram không hợp lệ hoặc không kết nối được: ${meRes?.description || 'Lỗi getMe'}`,
          },
          400,
        );
      }
      const botUsername = String(meRes.result.username).replace(/^@/, '').trim();

      let webhookSecret = String(env.TELEGRAM_WEBHOOK_SECRET ?? '').trim();
      if (!webhookSecret) {
        const randBytes = crypto.getRandomValues(new Uint8Array(32));
        webhookSecret = bytesToBase64(randBytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
      }

      const webhookUrl = `${url.origin}/api/telegram/webhook`;
      const webhookRes = await setWebhook(probeEnv, { url: webhookUrl, secretToken: webhookSecret });
      const webhookSynced = Boolean(webhookRes?.ok);

      const cmdRes = await setMyCommands(probeEnv, DEFAULT_BOT_COMMANDS);
      const commandsSynced = Boolean(cmdRes?.ok);

      const previousAdminId = String(env.ADMIN_TELEGRAM_ID ?? '').trim();
      const linkCurrentAdmin = body.data.link_current_admin !== false;
      const adminIdFromEnv = Boolean(env.__rawEnvFlags?.adminIdFromEnv);

      await saveTelegramRuntimeConfig(env, {
        botToken: inputToken || (env.__rawEnvFlags?.botTokenFromEnv ? undefined : activeToken),
        webhookSecret: env.__rawEnvFlags?.webhookSecretFromEnv ? undefined : webhookSecret,
        botUsername,
        adminTelegramId: adminIdFromEnv ? undefined : inputAdminId,
        webhookSynced,
      });

      let demotedUser = null;
      let adminLinkedUser = null;

      // Reconcile admin role when admin_telegram_id is changed or removed via Web Admin
      if (!adminIdFromEnv && inputAdminId !== undefined && inputAdminId !== previousAdminId) {
        if (previousAdminId) {
          const oldHolder = await getUserByTelegramChatId(env.DB, previousAdminId);
          if (oldHolder && Number(oldHolder.id) !== Number(auth.user.id) && oldHolder.role === 'admin') {
            demotedUser = await adminUpdateUser(env.DB, oldHolder.id, { role: 'user' });
            if (oldHolder.telegram_chat_id) {
              await sendMessage(
                probeEnv,
                oldHolder.telegram_chat_id,
                'ℹ️ ID Telegram của bạn đã được gỡ khỏi cấu hình Admin. Tài khoản của bạn đã chuyển về quyền <b>User</b> thường.',
              );
            }
          }
        }

        if (inputAdminId) {
          const existingHolder = await getUserByTelegramChatId(env.DB, inputAdminId);
          if (existingHolder) {
            if (existingHolder.role !== 'admin' || existingHolder.status !== 'active') {
              adminLinkedUser = await adminUpdateUser(env.DB, existingHolder.id, {
                role: 'admin',
                status: 'active',
                max_sessions: -1,
              });
            } else {
              adminLinkedUser = existingHolder;
            }
          } else if (linkCurrentAdmin && !auth.user.telegram_chat_id) {
            // Link directly to current Web Admin account so bot never creates a duplicate tg_* user
            adminLinkedUser = await updateUserTelegramLink(env.DB, auth.user.id, inputAdminId, null);
          }
        }
      }

      const effectiveAdminId = adminIdFromEnv
        ? env.ADMIN_TELEGRAM_ID
        : inputAdminId !== undefined
          ? inputAdminId
          : env.ADMIN_TELEGRAM_ID;

      const updatedEnv = {
        ...env,
        TELEGRAM_BOT_TOKEN: activeToken,
        TELEGRAM_WEBHOOK_SECRET: webhookSecret,
        BOT_USERNAME: botUsername,
        ADMIN_TELEGRAM_ID: effectiveAdminId,
      };
      const status = await getTelegramRuntimeStatus(updatedEnv);

      return jsonResponse({
        ok: true,
        bot_username: botUsername,
        webhook_url: webhookUrl,
        webhook_synced: webhookSynced,
        webhook_error: webhookSynced ? null : webhookRes?.description || 'Không thể đăng ký webhook.',
        commands_synced: commandsSynced,
        admin_id_from_env: adminIdFromEnv,
        demoted_user: demotedUser ? formatPublicUser(demotedUser) : null,
        admin_linked_user: adminLinkedUser ? formatPublicUser(adminLinkedUser) : null,
        status,
      });
    }

    // ============================================================
    // Backup & Restore (Download JSON + Cloudflare R2 / S3)
    // ============================================================
    if (path === '/api/admin/backup/export' && method === 'POST') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);
      const password = String(body.data.password ?? '').trim();
      const includeLogs = body.data.include_logs !== false;
      try {
        const envelope = await exportFullBackup(env, { password, includeLogs });
        const dateTag = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const filename = `webos-dev-renew-backup-${dateTag}.json`;
        return new Response(JSON.stringify(envelope, null, 2), {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Content-Disposition': `attachment; filename="${filename}"`,
            'Cache-Control': 'no-store',
          },
        });
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Không thể tạo bản sao lưu.' }, 400);
      }
    }

    if (path === '/api/admin/backup/restore' && method === 'POST') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);
      const envelope = body.data.backup;
      const password = String(body.data.password ?? '').trim();
      if (!envelope || typeof envelope !== 'object') {
        return jsonResponse({ error: 'Thiếu dữ liệu tệp sao lưu (trường backup).' }, 400);
      }
      try {
        const result = await restoreFullBackup(env, envelope, { password });
        return jsonResponse(result);
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Phục hồi sao lưu thất bại.' }, 400);
      }
    }

    if (path === '/api/admin/backup/r2/config' && method === 'GET') {
      const status = await getR2BackupPublicStatus(env);
      return jsonResponse({ r2: status });
    }

    if (path === '/api/admin/backup/r2/config' && method === 'PATCH') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);
      try {
        await saveR2BackupConfig(env, body.data);
        const status = await getR2BackupPublicStatus(env);
        return jsonResponse({ r2: status, message: 'Đã lưu cấu hình R2/S3.' });
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Cấu hình R2/S3 không hợp lệ.' }, 400);
      }
    }

    if (path === '/api/admin/backup/r2/run' && method === 'POST') {
      try {
        const result = await runR2Backup(env, {
          fetchFn: env.__s3Fetch ?? fetch,
          force: true,
        });
        const status = await getR2BackupPublicStatus(env);
        return jsonResponse({ ok: true, backup: result, r2: status });
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Sao lưu lên R2/S3 thất bại.' }, 400);
      }
    }

    if (path === '/api/admin/backup/r2/list' && method === 'GET') {
      try {
        const cfg = await getR2BackupConfig(env);
        const items = await s3ListObjects(cfg, { fetchFn: env.__s3Fetch ?? fetch });
        return jsonResponse({ items });
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Không thể liệt kê bản sao lưu R2/S3.' }, 400);
      }
    }

    if (path === '/api/admin/backup/r2/restore' && method === 'POST') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);
      const key = String(body.data.key ?? '').trim();
      if (!key) return jsonResponse({ error: 'Thiếu đường dẫn tệp (key).' }, 400);
      try {
        const cfg = await getR2BackupConfig(env);
        const rawJson = await s3GetObject(cfg, key, { fetchFn: env.__s3Fetch ?? fetch });
        const envelope = JSON.parse(rawJson);
        const password = String(body.data.password ?? '').trim() || cfg.backup_password || '';
        const result = await restoreFullBackup(env, envelope, { password });
        return jsonResponse(result);
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Phục hồi từ R2/S3 thất bại.' }, 400);
      }
    }

    if (path === '/api/admin/backup/r2/object' && method === 'DELETE') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);
      const key = String(body.data.key ?? '').trim();
      if (!key) return jsonResponse({ error: 'Thiếu đường dẫn tệp (key).' }, 400);
      try {
        const cfg = await getR2BackupConfig(env);
        await s3DeleteObject(cfg, key, { fetchFn: env.__s3Fetch ?? fetch });
        return jsonResponse({ ok: true, key });
      } catch (err) {
        return jsonResponse({ error: err?.message || 'Xóa bản sao lưu trên R2/S3 thất bại.' }, 400);
      }
    }

    if (path === '/api/admin/broadcast' && method === 'POST') {
      const body = await readJsonBody(request);
      if (!body.ok) return jsonResponse({ error: body.error }, 400);
      const message = String(body.data.message ?? '').trim();
      if (!message || message.length > 3500) {
        return jsonResponse({ error: 'Nội dung thông báo phải dài từ 1 đến 3500 ký tự.' }, 400);
      }

      const recipients = await listActiveTelegramUsers(env.DB);
      const formatted = `📢 <b>THÔNG BÁO TỪ ADMIN</b>\n\n${escapeHtml(message)}`;
      let sent = 0;
      let failed = 0;
      const errors = [];

      for (const r of recipients) {
        const res = await sendMessage(env, r.telegram_chat_id, formatted);
        if (res?.ok) {
          sent += 1;
        } else {
          failed += 1;
          errors.push({ user_id: r.id, reason: res?.description || 'Failed' });
        }
      }

      return jsonResponse({
        total: recipients.length,
        sent,
        failed,
        errors: errors.slice(0, 10),
      });
    }
  }

  return jsonResponse({ error: 'Không tìm thấy API endpoint.' }, 404);
}
