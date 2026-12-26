import {
  BULK_RENEW_COOLDOWN_SECONDS,
  MANUAL_RENEW_COOLDOWN_SECONDS,
  SESSION_COOKIE_NAME,
  nowUnix,
} from '../config.js';
import {
  adminUpdateUser,
  countUserSessions,
  createUser,
  getSystemSettings,
  getUnlinkedAdminUser,
  getUserById,
  getUserByTelegramChatId,
  updateUserLastActive,
  updateUserTelegramLink,
} from '../db/repository.js';
import { parseCookies, timingSafeEqualStrings, verifySessionToken } from './crypto.js';

export async function authenticateWebRequest(request, env) {
  const cookies = parseCookies(request);
  const rawToken = cookies[SESSION_COOKIE_NAME];
  if (!rawToken) {
    return {
      ok: false,
      status: 401,
      error: 'Chưa đăng nhập. Vui lòng đăng nhập lại.',
      clearCookie: false,
    };
  }

  const payload = await verifySessionToken(env, rawToken);
  if (!payload) {
    return {
      ok: false,
      status: 401,
      error: 'Phiên đăng nhập đã hết hạn hoặc không hợp lệ.',
      clearCookie: true,
    };
  }

  const user = await getUserById(env.DB, payload.uid);
  if (!user) {
    return {
      ok: false,
      status: 401,
      error: 'Tài khoản không tồn tại.',
      clearCookie: true,
    };
  }

  if (user.status === 'blocked') {
    return {
      ok: false,
      status: 403,
      error: 'Tài khoản đã bị khóa.',
      clearCookie: true,
    };
  }

  if (user.status === 'pending') {
    return {
      ok: false,
      status: 403,
      error: 'Tài khoản đang chờ Admin duyệt.',
      clearCookie: false,
    };
  }

  return { ok: true, user };
}

export async function requireAdmin(request, env) {
  const auth = await authenticateWebRequest(request, env);
  if (!auth.ok) return auth;
  if (auth.user.role !== 'admin') {
    return {
      ok: false,
      status: 403,
      error: 'Bạn không có quyền truy cập khu vực quản trị.',
      clearCookie: false,
    };
  }
  return auth;
}

export function verifyTelegramWebhook(request, env) {
  const expected = env?.TELEGRAM_WEBHOOK_SECRET;
  if (typeof expected !== 'string' || expected.trim().length === 0) {
    return false;
  }
  const provided =
    request?.headers?.get('X-Telegram-Bot-Api-Secret-Token') ||
    request?.headers?.get('x-telegram-bot-api-secret-token') ||
    '';
  if (!provided) return false;
  return timingSafeEqualStrings(provided, expected);
}

export function isBootstrapAdminChatId(env, chatId) {
  const adminId = String(env?.ADMIN_TELEGRAM_ID ?? '').trim();
  if (!adminId || adminId.startsWith('<')) return false;
  return adminId === String(chatId ?? '').trim();
}

export async function resolveTelegramUser(env, chatId, fromUser = null) {
  const chatIdStr = String(chatId);
  const username = fromUser?.username ? String(fromUser.username) : null;
  const bootstrapAdmin = isBootstrapAdminChatId(env, chatIdStr);

  let user = await getUserByTelegramChatId(env.DB, chatIdStr);

  if (user) {
    if (user.status === 'blocked' && !bootstrapAdmin) {
      return { user, blocked: true, isAdmin: false, created: false };
    }
    if (bootstrapAdmin && (user.role !== 'admin' || user.status !== 'active')) {
      user = await adminUpdateUser(env.DB, user.id, {
        role: 'admin',
        status: 'active',
        telegram_username: username ?? user.telegram_username,
      });
    } else if (user.status === 'blocked') {
      return { user, blocked: true, isAdmin: false, created: false };
    } else {
      await updateUserLastActive(
        env.DB,
        user.id,
        username && username !== user.telegram_username ? username : undefined,
      );
      if (username) user.telegram_username = username;
    }
    return {
      user,
      blocked: false,
      isAdmin: user.role === 'admin' || bootstrapAdmin,
      created: false,
    };
  }

  if (bootstrapAdmin) {
    // Prefer linking to an existing unlinked Web Admin account instead of creating a duplicate user
    const existingAdmin = await getUnlinkedAdminUser(env.DB);
    if (existingAdmin) {
      user = await updateUserTelegramLink(env.DB, existingAdmin.id, chatIdStr, username);
      return { user, blocked: false, isAdmin: true, created: false };
    }

    user = await createUser(env.DB, {
      username: username ? `tg_${username.toLowerCase()}`.slice(0, 32) : `admin_${chatIdStr}`,
      email: null,
      password_hash: null,
      role: 'admin',
      status: 'active',
      telegram_chat_id: chatIdStr,
      telegram_username: username,
      max_sessions: -1,
      notify_on_success: 0,
    });
    return { user, blocked: false, isAdmin: true, created: true };
  }

  return { user: null, blocked: false, isAdmin: false, created: false };
}

export function checkSessionOwnership(user, session) {
  if (!user || !session) {
    return { ok: false, status: 404, error: 'Không tìm thấy session.' };
  }
  if (user.role === 'admin' || Number(session.user_id) === Number(user.id)) {
    return { ok: true };
  }
  return { ok: false, status: 403, error: 'Bạn không có quyền truy cập session này.' };
}

export function checkSessionManualCooldown(user, session, now = nowUnix()) {
  if (user?.role === 'admin' || Number(user?.max_sessions) === -1) {
    return { allowed: true, retryAfter: 0 };
  }
  const last = Number(session?.last_manual_renew_at ?? 0);
  if (!last) return { allowed: true, retryAfter: 0 };
  const elapsed = now - last;
  if (elapsed >= MANUAL_RENEW_COOLDOWN_SECONDS) {
    return { allowed: true, retryAfter: 0 };
  }
  const retryAfter = MANUAL_RENEW_COOLDOWN_SECONDS - elapsed;
  return {
    allowed: false,
    retryAfter,
    error: `Vui lòng chờ ${Math.ceil(retryAfter / 60)} phút (${retryAfter}s) trước khi renew thủ công lại session này.`,
  };
}

export function checkBulkRenewCooldown(user, now = nowUnix()) {
  if (user?.role === 'admin' || Number(user?.max_sessions) === -1) {
    return { allowed: true, retryAfter: 0 };
  }
  const last = Number(user?.last_bulk_renew_at ?? 0);
  if (!last) return { allowed: true, retryAfter: 0 };
  const elapsed = now - last;
  if (elapsed >= BULK_RENEW_COOLDOWN_SECONDS) {
    return { allowed: true, retryAfter: 0 };
  }
  const retryAfter = BULK_RENEW_COOLDOWN_SECONDS - elapsed;
  return {
    allowed: false,
    retryAfter,
    error: `Vui lòng chờ ${Math.ceil(retryAfter / 60)} phút (${retryAfter}s) trước khi renew tất cả lại.`,
  };
}

export async function checkSessionQuota(db, user) {
  const count = await countUserSessions(db, user.id);
  const maxSessions = Number(user.max_sessions ?? 5);
  if (user.role === 'admin' || maxSessions === -1) {
    return { ok: true, count, maxSessions: -1, unlimited: true };
  }
  if (count >= maxSessions) {
    return {
      ok: false,
      count,
      maxSessions,
      unlimited: false,
      error: `Bạn đã đạt giới hạn tối đa ${maxSessions} session TV. Vui lòng xóa bớt hoặc liên hệ Admin tăng hạn mức.`,
    };
  }
  return { ok: true, count, maxSessions, unlimited: false };
}
