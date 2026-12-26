import { nowUnix } from '../config.js';
import {
  decryptToken,
  encryptToken,
  normalizeAndValidateToken,
  timingSafeEqualStrings,
} from '../auth/crypto.js';
import {
  checkBulkRenewCooldown,
  checkSessionManualCooldown,
  checkSessionOwnership,
  checkSessionQuota,
  resolveTelegramUser,
  verifyTelegramWebhook,
} from '../auth/guard.js';
import {
  adminUpdateUser,
  clearTelegramState,
  consumeLinkToken,
  countUserSessions,
  createSession,
  createUser,
  deleteSession,
  deleteUser,
  getAdminOverviewStats,
  getSessionPublic,
  getSessionWithSecret,
  getSystemSettings,
  getTelegramState,
  getUserById,
  getUserByIdOrChatId,
  listActiveTelegramUsers,
  listPendingUsers,
  listUserSessions,
  listUserSessionsByHintWithSecret,
  listUserSessionsWithSecret,
  listUsersWithSessionCounts,
  setTelegramState,
  updateSession,
  updateUserProfile,
  updateUserTelegramLink,
} from '../db/repository.js';
import { processSessionCheck, processSessionRenew, renewUserSessions, runScheduledRenew } from '../cron/renewer.js';
import { answerCallbackQuery, deleteMessage, editMessageText, sendMessage } from './api.js';
import {
  escapeHtml,
  formatAdminCronDigest,
  formatAdminOverview,
  formatAdminPendingList,
  formatAdminPendingUserNotice,
  formatAdminUserList,
  formatBulkRenewSummary,
  formatHelpMessage,
  formatRenewResult,
  formatSessionList,
  formatSettingsMessage,
  formatStatusReport,
  formatWelcomeMessage,
} from './templates.js';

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
      // Ignore unreadable legacy rows
    }
  }
  return false;
}

async function notifyAdminPending(env, user) {
  const adminChatId = String(env?.ADMIN_TELEGRAM_ID ?? '').trim();
  if (!adminChatId || adminChatId.startsWith('<')) return;
  const notice = formatAdminPendingUserNotice(user);
  await sendMessage(env, adminChatId, notice.text, { reply_markup: notice.reply_markup });
}

function parseCommand(text) {
  const trimmed = String(text ?? '').trim();
  if (!trimmed.startsWith('/')) return null;
  const spaceIdx = trimmed.indexOf(' ');
  const head = spaceIdx === -1 ? trimmed : trimmed.slice(0, spaceIdx);
  const args = spaceIdx === -1 ? '' : trimmed.slice(spaceIdx + 1).trim();
  const cmd = head.split('@')[0].toLowerCase();
  return { cmd, args };
}

async function handleOtpLink(env, chatId, fromUser, resolved, otpCode) {
  const now = nowUnix();
  const existing = resolved.user;
  const username = fromUser?.username ? String(fromUser.username) : null;

  if (existing && existing.status === 'blocked') {
    await sendMessage(env, chatId, '🚫 Tài khoản Telegram này đã bị khóa.');
    return;
  }

  let canMigrateStub = false;
  if (existing) {
    const isStub =
      !existing.has_password &&
      existing.role === 'user' &&
      (await countUserSessions(env.DB, existing.id)) === 0;
    if (!isStub) {
      await sendMessage(
        env,
        chatId,
        '⚠️ Telegram này đã được liên kết với một tài khoản khác có dữ liệu. Nếu cần chuyển liên kết, vui lòng liên hệ Admin.',
      );
      return;
    }
    canMigrateStub = true;
  }

  const tokenRow = await consumeLinkToken(env.DB, otpCode, now);
  if (!tokenRow) {
    await sendMessage(
      env,
      chatId,
      '❌ Mã OTP liên kết không hợp lệ, đã sử dụng hoặc đã hết hạn (hiệu lực 10 phút). Vui lòng tạo mã mới trên Web Dashboard.',
    );
    return;
  }

  const targetUser = await getUserById(env.DB, tokenRow.user_id);
  if (!targetUser) {
    await sendMessage(env, chatId, '❌ Không tìm thấy tài khoản Web tương ứng.');
    return;
  }
  if (targetUser.status === 'blocked') {
    await sendMessage(env, chatId, '🚫 Tài khoản Web này đã bị khóa.');
    return;
  }

  if (canMigrateStub && existing && Number(existing.id) !== Number(targetUser.id)) {
    await deleteUser(env.DB, existing.id);
  }

  const linkedUser = await updateUserTelegramLink(env.DB, targetUser.id, chatId, username);
  const welcome = formatWelcomeMessage(linkedUser, linkedUser.role === 'admin');
  await sendMessage(
    env,
    chatId,
    `✅ <b>Liên kết Telegram thành công</b> với tài khoản <b>${escapeHtml(linkedUser.username || linkedUser.email || `#${linkedUser.id}`)}</b>!\n\n${welcome.text}`,
    { reply_markup: welcome.reply_markup },
  );
}

async function handlePlainStart(env, chatId, fromUser, resolved) {
  if (resolved.user) {
    if (resolved.user.status === 'pending') {
      await sendMessage(
        env,
        chatId,
        '⏳ Tài khoản của bạn đang chờ Admin duyệt. Bot sẽ gửi thông báo ngay khi được kích hoạt.',
      );
      return;
    }
    const welcome = formatWelcomeMessage(resolved.user, resolved.isAdmin);
    await sendMessage(env, chatId, welcome.text, { reply_markup: welcome.reply_markup });
    return;
  }

  const settings = await getSystemSettings(env.DB);
  if (settings.allow_public_signup !== '1') {
    await sendMessage(
      env,
      chatId,
      '🔒 Hiện tại hệ thống đang tạm đóng đăng ký mới qua Telegram. Nếu bạn đã có tài khoản Web, hãy dùng link liên kết OTP từ Dashboard.',
    );
    return;
  }

  const status = settings.require_admin_approval === '1' ? 'pending' : 'active';
  const defaultMax = Math.max(1, Number(settings.default_max_sessions) || 5);
  const username = fromUser?.username ? String(fromUser.username) : null;

  const newUser = await createUser(env.DB, {
    username: null,
    email: null,
    password_hash: null,
    role: 'user',
    status,
    telegram_chat_id: String(chatId),
    telegram_username: username,
    max_sessions: defaultMax,
    notify_on_success: 0,
  });

  if (status === 'pending') {
    await sendMessage(
      env,
      chatId,
      '⏳ Đã tạo tài khoản thành công! Hiện tại tài khoản đang <b>chờ Admin duyệt</b> trước khi sử dụng.',
    );
    await notifyAdminPending(env, newUser);
    return;
  }

  const welcome = formatWelcomeMessage(newUser, false);
  await sendMessage(env, chatId, welcome.text, { reply_markup: welcome.reply_markup });
}

async function startAddFlow(env, chatId, user) {
  const quota = await checkSessionQuota(env.DB, user);
  if (!quota.ok) {
    await sendMessage(env, chatId, `⚠️ ${escapeHtml(quota.error)}`);
    return;
  }
  await setTelegramState(env.DB, chatId, 'await_name', {});
  await sendMessage(
    env,
    chatId,
    [
      '➕ <b>THÊM TV LG WEBOS MỚI (Bước 1/2)</b>',
      '',
      'Hãy nhập <b>tên gợi nhớ</b> cho TV (ví dụ: <code>LG C2 Phòng khách</code>).',
      'Gõ /cancel để hủy.',
    ].join('\n'),
  );
}

async function handleStatefulInput(env, chatId, messageId, text, user, stateRow) {
  if (stateRow.state === 'await_name') {
    const tvName = String(text ?? '').trim();
    if (!tvName || tvName.length > 64) {
      await sendMessage(env, chatId, '⚠️ Tên TV phải dài từ 1 đến 64 ký tự. Vui lòng nhập lại hoặc gõ /cancel.');
      return;
    }
    await setTelegramState(env.DB, chatId, 'await_token', { name: tvName });
    await sendMessage(
      env,
      chatId,
      [
        `📺 Tên TV: <b>${escapeHtml(tvName)}</b>`,
        '',
        '🔑 <b>Bước 2/2:</b> Gửi mã <code>sessionToken</code> của LG webOS Developer Mode.',
        '<i>Lưu ý: Hệ thống tự loại bỏ khoảng trắng và đuôi <code>/media/developer $</code> nếu bị dính. Bot sẽ <b>xóa ngay</b> tin nhắn chứa token để bảo mật.</i>',
      ].join('\n'),
    );
    return;
  }

  if (stateRow.state === 'await_token') {
    // Delete token message immediately regardless of validity
    await deleteMessage(env, chatId, messageId);

    const validation = normalizeAndValidateToken(text);
    if (!validation.ok) {
      await sendMessage(env, chatId, `❌ ${escapeHtml(validation.error)}\n\nTin nhắn chứa token đã được xóa. Hãy gửi lại mã hợp lệ hoặc gõ /cancel.`);
      return;
    }

    const quota = await checkSessionQuota(env.DB, user);
    if (!quota.ok) {
      await clearTelegramState(env.DB, chatId);
      await sendMessage(env, chatId, `⚠️ ${escapeHtml(quota.error)}`);
      return;
    }

    const dup = await isDuplicateToken(env, user.id, validation.token, validation.hint);
    if (dup) {
      await clearTelegramState(env.DB, chatId);
      await sendMessage(env, chatId, `⚠️ Token (<code>${escapeHtml(validation.hint)}</code>) đã tồn tại trong danh sách TV của bạn.`);
      return;
    }

    const settings = await getSystemSettings(env.DB);
    const intervalHours = Math.max(6, Math.min(168, Number(settings.default_renew_interval_hours) || 24));
    const { tokenEncrypted, tokenIv } = await encryptToken(env.MASTER_KEY, validation.token);
    const tvName = String(stateRow.payload?.name ?? 'TV LG').trim().slice(0, 64);

    const created = await createSession(env.DB, {
      user_id: user.id,
      name: tvName,
      token_encrypted: tokenEncrypted,
      token_iv: tokenIv,
      token_hint: validation.hint,
      enabled: 1,
      renew_interval_hours: intervalHours,
      next_renew_at: nowUnix(),
    });
    await clearTelegramState(env.DB, chatId);

    await sendMessage(
      env,
      chatId,
      [
        '✅ <b>Đã thêm TV thành công!</b>',
        '',
        `📺 Tên: <b>${escapeHtml(created.name)}</b>`,
        `🔑 Token: <code>${escapeHtml(created.token_hint)}</code> (đã mã hóa AES-GCM)`,
        `🛡 Tin nhắn chứa token đã được xóa khỏi lịch sử chat.`,
        `⏱ Chu kỳ tự renew: mỗi <b>${intervalHours} giờ</b>`,
      ].join('\n'),
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: '🔄 Renew ngay', callback_data: `sess:renew:${created.id}` },
              { text: '📋 Danh sách TV', callback_data: 'nav:list' },
            ],
          ],
        },
      },
    );
    return;
  }

  if (stateRow.state === 'await_update_token') {
    await deleteMessage(env, chatId, messageId);

    const sessionId = Number(stateRow.payload?.sessionId);
    const session = await getSessionPublic(env.DB, sessionId, user.role === 'admin' ? null : user.id);
    if (!session) {
      await clearTelegramState(env.DB, chatId);
      await sendMessage(env, chatId, '❌ Không tìm thấy TV để cập nhật token.');
      return;
    }

    const validation = normalizeAndValidateToken(text);
    if (!validation.ok) {
      await sendMessage(env, chatId, `❌ ${escapeHtml(validation.error)}\n\nTin nhắn đã được xóa. Vui lòng gửi lại hoặc gõ /cancel.`);
      return;
    }

    const dup = await isDuplicateToken(env, session.user_id, validation.token, validation.hint, session.id);
    if (dup) {
      await clearTelegramState(env.DB, chatId);
      await sendMessage(env, chatId, `⚠️ Token này (<code>${escapeHtml(validation.hint)}</code>) đã được dùng ở một TV khác của tài khoản.`);
      return;
    }

    const { tokenEncrypted, tokenIv } = await encryptToken(env.MASTER_KEY, validation.token);
    await updateSession(env.DB, session.id, user.role === 'admin' ? null : user.id, {
      token_encrypted: tokenEncrypted,
      token_iv: tokenIv,
      token_hint: validation.hint,
      enabled: 1,
      last_status: 'unknown',
      last_error: null,
      fail_count: 0,
      next_renew_at: nowUnix(),
    });
    await clearTelegramState(env.DB, chatId);

    await sendMessage(
      env,
      chatId,
      [
        `✅ Đã cập nhật token mới cho <b>${escapeHtml(session.name)}</b> (<code>${escapeHtml(validation.hint)}</code>)!`,
        '🛡 Tin nhắn chứa token đã được xóa. Đã bật lại auto-renew.',
      ].join('\n'),
      {
        reply_markup: {
          inline_keyboard: [
            [
              { text: '🔄 Renew ngay', callback_data: `sess:renew:${session.id}` },
              { text: '📋 Danh sách TV', callback_data: 'nav:list' },
            ],
          ],
        },
      },
    );
  }
}

async function handleStatusCommand(env, chatId, user) {
  const sessions = await listUserSessionsWithSecret(env.DB, user.id, true);
  if (sessions.length === 0) {
    await sendMessage(env, chatId, 'ℹ️ Bạn chưa có TV nào đang bật. Gõ /add để thêm TV.');
    return;
  }
  const results = [];
  for (const row of sessions) {
    results.push(await processSessionCheck(env, row, 'telegram'));
  }
  await sendMessage(env, chatId, formatStatusReport(results));
}

async function handleBulkRenewCommand(env, chatId, user) {
  const cooldown = checkBulkRenewCooldown(user);
  if (!cooldown.allowed) {
    await sendMessage(env, chatId, `⏳ ${escapeHtml(cooldown.error)}`);
    return;
  }
  const summary = await renewUserSessions(env, user.id, 'telegram');
  await sendMessage(env, chatId, formatBulkRenewSummary(summary));
}

async function handleAdminStatusChange(env, adminChatId, targetArg, targetStatus) {
  if (!targetArg) {
    await sendMessage(env, adminChatId, `⚠️ Vui lòng nhập ID hoặc Telegram Chat ID.`);
    return;
  }
  const target = await getUserByIdOrChatId(env.DB, targetArg);
  if (!target) {
    await sendMessage(env, adminChatId, `❌ Không tìm thấy người dùng: <code>${escapeHtml(targetArg)}</code>`);
    return;
  }
  if (target.role === 'admin' && targetStatus === 'blocked') {
    await sendMessage(env, adminChatId, '⚠️ Không thể khóa tài khoản Admin.');
    return;
  }

  const updated = await adminUpdateUser(env.DB, target.id, { status: targetStatus });
  const label = updated.username || updated.email || updated.telegram_username || `User #${updated.id}`;
  const msgMap = {
    active: `✅ Đã kích hoạt/duyệt tài khoản <b>${escapeHtml(label)}</b> (#${updated.id}).`,
    blocked: `🚫 Đã khóa tài khoản <b>${escapeHtml(label)}</b> (#${updated.id}).`,
  };
  await sendMessage(env, adminChatId, msgMap[targetStatus] || 'Đã cập nhật.');

  if (updated.telegram_chat_id && String(updated.telegram_chat_id) !== String(adminChatId)) {
    const userMsg =
      targetStatus === 'active'
        ? '🎉 Tài khoản của bạn đã được Admin kích hoạt! Gõ /start để bắt đầu sử dụng.'
        : '🚫 Tài khoản của bạn đã bị Admin tạm khóa.';
    await sendMessage(env, updated.telegram_chat_id, userMsg);
  }
}

async function handleBroadcastCommand(env, adminChatId, content) {
  const message = String(content ?? '').trim();
  if (!message) {
    await sendMessage(env, adminChatId, '⚠️ Cú pháp: <code>/broadcast &lt;nội dung thông báo&gt;</code>');
    return;
  }
  const recipients = await listActiveTelegramUsers(env.DB);
  const formatted = `📢 <b>THÔNG BÁO TỪ ADMIN</b>\n\n${escapeHtml(message)}`;
  let sent = 0;
  let failed = 0;

  for (const r of recipients) {
    const res = await sendMessage(env, r.telegram_chat_id, formatted);
    if (res?.ok) sent += 1;
    else failed += 1;
  }

  await sendMessage(
    env,
    adminChatId,
    `📨 Đã gửi broadcast xong: <b>${sent}</b> thành công / <b>${failed}</b> thất bại (tổng ${recipients.length} user liên kết Telegram).`,
  );
}

async function handleMessage(env, message) {
  const chatId = message?.chat?.id;
  if (chatId === undefined || chatId === null) return;
  const chatIdStr = String(chatId);
  const fromUser = message.from ?? null;
  const text = String(message.text ?? '').trim();
  const messageId = message.message_id;

  const resolved = await resolveTelegramUser(env, chatIdStr, fromUser);
  if (resolved.blocked) {
    await sendMessage(env, chatIdStr, '🚫 Tài khoản của bạn đã bị khóa.');
    return;
  }

  const parsed = parseCommand(text);

  if (parsed) {
    if (parsed.cmd === '/start') {
      await clearTelegramState(env.DB, chatIdStr);
      if (parsed.args) {
        await handleOtpLink(env, chatIdStr, fromUser, resolved, parsed.args);
      } else {
        await handlePlainStart(env, chatIdStr, fromUser, resolved);
      }
      return;
    }

    if (parsed.cmd === '/cancel') {
      await clearTelegramState(env.DB, chatIdStr);
      await sendMessage(env, chatIdStr, '✅ Đã hủy thao tác đang chờ.');
      return;
    }

    if (parsed.cmd === '/help') {
      await sendMessage(env, chatIdStr, formatHelpMessage(resolved.isAdmin));
      return;
    }

    if (!resolved.user) {
      await sendMessage(env, chatIdStr, '👋 Vui lòng gõ /start để đăng ký hoặc gửi /start &lt;OTP&gt; để liên kết tài khoản Web.');
      return;
    }

    if (resolved.user.status === 'pending') {
      await sendMessage(env, chatIdStr, '⏳ Tài khoản của bạn đang chờ Admin duyệt.');
      return;
    }

    const user = resolved.user;
    const isAdmin = resolved.isAdmin;

    switch (parsed.cmd) {
      case '/add':
        await startAddFlow(env, chatIdStr, user);
        return;
      case '/list': {
        const sessions = await listUserSessions(env.DB, user.id);
        const view = formatSessionList(sessions, user);
        await sendMessage(env, chatIdStr, view.text, { reply_markup: view.reply_markup });
        return;
      }
      case '/renew':
        await handleBulkRenewCommand(env, chatIdStr, user);
        return;
      case '/status':
        await handleStatusCommand(env, chatIdStr, user);
        return;
      case '/settings': {
        const view = formatSettingsMessage(user);
        await sendMessage(env, chatIdStr, view.text, { reply_markup: view.reply_markup });
        return;
      }
      case '/admin': {
        if (!isAdmin) {
          await sendMessage(env, chatIdStr, '⛔ Bạn không có quyền sử dụng lệnh Admin.');
          return;
        }
        const stats = await getAdminOverviewStats(env.DB);
        const view = formatAdminOverview(stats);
        await sendMessage(env, chatIdStr, view.text, { reply_markup: view.reply_markup });
        return;
      }
      case '/users': {
        if (!isAdmin) {
          await sendMessage(env, chatIdStr, '⛔ Bạn không có quyền sử dụng lệnh Admin.');
          return;
        }
        const users = await listUsersWithSessionCounts(env.DB);
        const view = formatAdminUserList(users);
        await sendMessage(env, chatIdStr, view.text, { reply_markup: view.reply_markup });
        return;
      }
      case '/nangcap': {
        if (!isAdmin) {
          await sendMessage(env, chatIdStr, '⛔ Bạn không có quyền sử dụng lệnh Admin.');
          return;
        }
        const parts = parsed.args.split(/\s+/).filter(Boolean);
        if (parts.length < 2) {
          await sendMessage(env, chatIdStr, '⚠️ Cú pháp: <code>/nangcap &lt;id_hoặc_chat_id&gt; &lt;số_lượng|unlimited&gt;</code>');
          return;
        }
        const target = await getUserByIdOrChatId(env.DB, parts[0]);
        if (!target) {
          await sendMessage(env, chatIdStr, `❌ Không tìm thấy người dùng: <code>${escapeHtml(parts[0])}</code>`);
          return;
        }
        const rawQuota = parts[1].toLowerCase();
        let nextMax;
        if (rawQuota === 'unlimited' || rawQuota === 'inf' || rawQuota === 'khonggioihan' || rawQuota === '-1') {
          nextMax = -1;
        } else if (/^\d+$/.test(rawQuota) && Number(rawQuota) >= 0 && Number(rawQuota) <= 200) {
          nextMax = Number(rawQuota);
        } else {
          await sendMessage(env, chatIdStr, '⚠️ Hạn mức phải là <code>unlimited</code> hoặc số từ 0 đến 200.');
          return;
        }
        const updated = await adminUpdateUser(env.DB, target.id, { max_sessions: nextMax });
        const label = updated.username || updated.email || updated.telegram_username || `User #${updated.id}`;
        const quotaLabel = nextMax === -1 ? 'Không giới hạn (∞)' : `${nextMax} TV`;
        await sendMessage(env, chatIdStr, `✅ Đã đặt hạn mức cho <b>${escapeHtml(label)}</b> (#${updated.id}): <b>${escapeHtml(quotaLabel)}</b>.`);
        if (updated.telegram_chat_id && String(updated.telegram_chat_id) !== chatIdStr) {
          await sendMessage(env, updated.telegram_chat_id, `📊 Hạn mức TV của bạn đã được Admin cập nhật thành: <b>${escapeHtml(quotaLabel)}</b>.`);
        }
        return;
      }
      case '/role': {
        if (!isAdmin) {
          await sendMessage(env, chatIdStr, '⛔ Bạn không có quyền sử dụng lệnh Admin.');
          return;
        }
        const parts = parsed.args.split(/\s+/).filter(Boolean);
        if (parts.length < 2 || !['admin', 'user'].includes(parts[1].toLowerCase())) {
          await sendMessage(env, chatIdStr, '⚠️ Cú pháp: <code>/role &lt;id_hoặc_chat_id&gt; &lt;admin|user&gt;</code>');
          return;
        }
        const target = await getUserByIdOrChatId(env.DB, parts[0]);
        if (!target) {
          await sendMessage(env, chatIdStr, `❌ Không tìm thấy người dùng: <code>${escapeHtml(parts[0])}</code>`);
          return;
        }
        const nextRole = parts[1].toLowerCase();
        if (Number(target.id) === Number(user.id) && nextRole !== 'admin') {
          await sendMessage(env, chatIdStr, '⚠️ Không thể tự gỡ quyền Admin của chính mình.');
          return;
        }
        const updated = await adminUpdateUser(env.DB, target.id, { role: nextRole });
        const label = updated.username || updated.email || updated.telegram_username || `User #${updated.id}`;
        await sendMessage(env, chatIdStr, `✅ Đã cập nhật vai trò <b>${escapeHtml(label)}</b> (#${updated.id}) → <b>${escapeHtml(nextRole.toUpperCase())}</b>.`);
        if (updated.telegram_chat_id && String(updated.telegram_chat_id) !== chatIdStr) {
          await sendMessage(
            env,
            updated.telegram_chat_id,
            nextRole === 'admin'
              ? '🛡 Tài khoản của bạn đã được cấp quyền <b>Admin</b>.'
              : 'ℹ️ Quyền Admin của tài khoản bạn đã được gỡ bỏ (về quyền <b>User</b> thường).',
          );
        }
        return;
      }
      case '/approve':
        if (!isAdmin) {
          await sendMessage(env, chatIdStr, '⛔ Bạn không có quyền sử dụng lệnh Admin.');
          return;
        }
        await handleAdminStatusChange(env, chatIdStr, parsed.args, 'active');
        return;
      case '/block':
        if (!isAdmin) {
          await sendMessage(env, chatIdStr, '⛔ Bạn không có quyền sử dụng lệnh Admin.');
          return;
        }
        await handleAdminStatusChange(env, chatIdStr, parsed.args, 'blocked');
        return;
      case '/unblock':
        if (!isAdmin) {
          await sendMessage(env, chatIdStr, '⛔ Bạn không có quyền sử dụng lệnh Admin.');
          return;
        }
        await handleAdminStatusChange(env, chatIdStr, parsed.args, 'active');
        return;
      case '/broadcast':
        if (!isAdmin) {
          await sendMessage(env, chatIdStr, '⛔ Bạn không có quyền sử dụng lệnh Admin.');
          return;
        }
        await handleBroadcastCommand(env, chatIdStr, parsed.args);
        return;
      default:
        await sendMessage(env, chatIdStr, '❓ Không rõ lệnh. Gõ /help để xem danh sách lệnh hỗ trợ.');
        return;
    }
  }

  // Non-command message: check multi-step state
  if (!resolved.user || resolved.user.status !== 'active') return;
  const stateRow = await getTelegramState(env.DB, chatIdStr);
  if (stateRow) {
    await handleStatefulInput(env, chatIdStr, messageId, text, resolved.user, stateRow);
  }
}

async function handleCallbackQuery(env, query) {
  const queryId = query?.id;
  const chatId = query?.message?.chat?.id ?? query?.from?.id;
  const messageId = query?.message?.message_id;
  const data = String(query?.data ?? '');
  if (chatId === undefined || chatId === null) {
    await answerCallbackQuery(env, queryId);
    return;
  }
  const chatIdStr = String(chatId);

  const resolved = await resolveTelegramUser(env, chatIdStr, query.from ?? null);
  if (resolved.blocked) {
    await answerCallbackQuery(env, queryId, 'Tài khoản đã bị khóa.', true);
    return;
  }
  if (!resolved.user || resolved.user.status === 'pending') {
    await answerCallbackQuery(env, queryId, 'Tài khoản chưa được kích hoạt.', true);
    return;
  }

  const user = resolved.user;
  const isAdmin = resolved.isAdmin;

  if (data === 'nav:home') {
    await answerCallbackQuery(env, queryId);
    const view = formatWelcomeMessage(user, isAdmin);
    await editMessageText(env, chatIdStr, messageId, view.text, { reply_markup: view.reply_markup });
    return;
  }

  if (data === 'nav:list') {
    await answerCallbackQuery(env, queryId);
    const sessions = await listUserSessions(env.DB, user.id);
    const view = formatSessionList(sessions, user);
    await sendMessage(env, chatIdStr, view.text, { reply_markup: view.reply_markup });
    return;
  }

  if (data === 'nav:add') {
    await answerCallbackQuery(env, queryId);
    await startAddFlow(env, chatIdStr, user);
    return;
  }

  if (data === 'nav:renew_all') {
    const cooldown = checkBulkRenewCooldown(user);
    if (!cooldown.allowed) {
      await answerCallbackQuery(env, queryId, cooldown.error, true);
      return;
    }
    await answerCallbackQuery(env, queryId, 'Đang renew tất cả TV...');
    const summary = await renewUserSessions(env, user.id, 'telegram');
    await sendMessage(env, chatIdStr, formatBulkRenewSummary(summary));
    return;
  }

  if (data === 'nav:status') {
    await answerCallbackQuery(env, queryId, 'Đang kiểm tra...');
    await handleStatusCommand(env, chatIdStr, user);
    return;
  }

  if (data === 'nav:settings') {
    await answerCallbackQuery(env, queryId);
    const view = formatSettingsMessage(user);
    await editMessageText(env, chatIdStr, messageId, view.text, { reply_markup: view.reply_markup });
    return;
  }

  if (data === 'set:toggle_notify') {
    const updated = await updateUserProfile(env.DB, user.id, {
      notify_on_success: Number(user.notify_on_success) === 1 ? 0 : 1,
    });
    await answerCallbackQuery(
      env,
      queryId,
      updated.notify_on_success ? 'Đã bật thông báo thành công' : 'Đã tắt thông báo thành công',
    );
    const view = formatSettingsMessage(updated);
    await editMessageText(env, chatIdStr, messageId, view.text, { reply_markup: view.reply_markup });
    return;
  }

  if (data.startsWith('sess:')) {
    const parts = data.split(':');
    const action = parts[1];
    const sessionId = Number(parts[2]);
    if (!Number.isInteger(sessionId) || sessionId <= 0) {
      await answerCallbackQuery(env, queryId, 'ID session không hợp lệ.', true);
      return;
    }

    const sessionRow = await getSessionWithSecret(
      env.DB,
      sessionId,
      isAdmin ? null : user.id,
    );
    if (!sessionRow) {
      await answerCallbackQuery(env, queryId, 'Không tìm thấy TV.', true);
      return;
    }

    const ownership = checkSessionOwnership(user, sessionRow);
    if (!ownership.ok) {
      await answerCallbackQuery(env, queryId, ownership.error, true);
      return;
    }

    if (action === 'renew') {
      const cooldown = checkSessionManualCooldown(user, sessionRow);
      if (!cooldown.allowed) {
        await answerCallbackQuery(env, queryId, cooldown.error, true);
        return;
      }
      await answerCallbackQuery(env, queryId, 'Đang renew...');
      const res = await processSessionRenew(env, sessionRow, 'telegram');
      await sendMessage(env, chatIdStr, formatRenewResult(sessionRow.name, res));
      return;
    }

    if (action === 'check') {
      await answerCallbackQuery(env, queryId, 'Đang kiểm tra...');
      const res = await processSessionCheck(env, sessionRow, 'telegram');
      await sendMessage(env, chatIdStr, formatStatusReport([res]));
      return;
    }

    if (action === 'toggle') {
      const nextEnabled = sessionRow.enabled ? 0 : 1;
      await updateSession(env.DB, sessionId, isAdmin ? null : user.id, { enabled: nextEnabled });
      await answerCallbackQuery(env, queryId, nextEnabled ? 'Đã bật auto-renew' : 'Đã tạm tắt');
      const sessions = await listUserSessions(env.DB, user.id);
      const view = formatSessionList(sessions, user);
      await editMessageText(env, chatIdStr, messageId, view.text, { reply_markup: view.reply_markup });
      return;
    }

    if (action === 'update_token') {
      await answerCallbackQuery(env, queryId);
      await setTelegramState(env.DB, chatIdStr, 'await_update_token', { sessionId });
      await sendMessage(
        env,
        chatIdStr,
        [
          `🔑 <b>CẬP NHẬT TOKEN CHO: ${escapeHtml(sessionRow.name)}</b>`,
          '',
          'Hãy gửi mã <code>sessionToken</code> mới (tự bỏ khoảng trắng và đuôi <code>/media/developer $</code> nếu bị dính).',
          '<i>Bot sẽ xóa ngay tin nhắn chứa token để bảo mật. Gõ /cancel để hủy.</i>',
        ].join('\n'),
      );
      return;
    }

    if (action === 'del_ask') {
      await answerCallbackQuery(env, queryId);
      await sendMessage(
        env,
        chatIdStr,
        `🗑 Bạn chắc chắn muốn xóa TV <b>${escapeHtml(sessionRow.name)}</b> (<code>${escapeHtml(sessionRow.token_hint)}</code>)?`,
        {
          reply_markup: {
            inline_keyboard: [
              [
                { text: '✅ Xác nhận xóa', callback_data: `sess:del_yes:${sessionId}` },
                { text: '❌ Hủy', callback_data: 'nav:list' },
              ],
            ],
          },
        },
      );
      return;
    }

    if (action === 'del_yes') {
      await deleteSession(env.DB, sessionId, isAdmin ? null : user.id);
      await answerCallbackQuery(env, queryId, 'Đã xóa TV.');
      await editMessageText(env, chatIdStr, messageId, `🗑 Đã xóa TV <b>${escapeHtml(sessionRow.name)}</b>.`);
      return;
    }
  }

  if (data.startsWith('adm:')) {
    if (!isAdmin) {
      await answerCallbackQuery(env, queryId, 'Bạn không có quyền Admin.', true);
      return;
    }

    const parts = data.split(':');
    const action = parts[1];
    const targetId = parts[2];

    if (action === 'menu' || action === 'stats') {
      await answerCallbackQuery(env, queryId);
      const stats = await getAdminOverviewStats(env.DB);
      const view = formatAdminOverview(stats);
      await editMessageText(env, chatIdStr, messageId, view.text, { reply_markup: view.reply_markup });
      return;
    }

    if (action === 'pending') {
      await answerCallbackQuery(env, queryId);
      const pending = await listPendingUsers(env.DB);
      const view = formatAdminPendingList(pending);
      await editMessageText(env, chatIdStr, messageId, view.text, { reply_markup: view.reply_markup });
      return;
    }

    if (action === 'users') {
      await answerCallbackQuery(env, queryId);
      const users = await listUsersWithSessionCounts(env.DB);
      const view = formatAdminUserList(users);
      await editMessageText(env, chatIdStr, messageId, view.text, { reply_markup: view.reply_markup });
      return;
    }

    if (action === 'cron_run') {
      await answerCallbackQuery(env, queryId, 'Đang chạy batch auto-renew...');
      const summary = await runScheduledRenew(env);
      const report =
        summary.failures.length > 0
          ? formatAdminCronDigest(summary)
          : `⚡ <b>CHẠY RENEW HOÀN TẤT</b>\n\nĐã xử lý: <b>${summary.processed}</b> | 🟢 OK: <b>${summary.ok}</b> | 🟠 Lỗi: <b>${summary.error}</b> | 🔴 Hết hạn: <b>${summary.expired}</b>`;
      await sendMessage(env, chatIdStr, report);
      return;
    }

    if (action === 'approve') {
      await answerCallbackQuery(env, queryId, 'Đang duyệt...');
      await handleAdminStatusChange(env, chatIdStr, targetId, 'active');
      return;
    }

    if (action === 'block') {
      await answerCallbackQuery(env, queryId, 'Đang khóa...');
      await handleAdminStatusChange(env, chatIdStr, targetId, 'blocked');
      return;
    }

    if (action === 'unblock') {
      await answerCallbackQuery(env, queryId, 'Đang mở khóa...');
      await handleAdminStatusChange(env, chatIdStr, targetId, 'active');
      return;
    }

    if (action === 'unlimited') {
      const target = await getUserByIdOrChatId(env.DB, targetId);
      if (!target) {
        await answerCallbackQuery(env, queryId, 'Không tìm thấy user.', true);
        return;
      }
      const updated = await adminUpdateUser(env.DB, target.id, { max_sessions: -1 });
      await answerCallbackQuery(env, queryId, 'Đã cấp quyền dùng không giới hạn (∞)');
      const label = updated.username || updated.email || updated.telegram_username || `User #${updated.id}`;
      await sendMessage(env, chatIdStr, `♾ Đã cấp quyền <b>Không giới hạn (∞)</b> TV cho <b>${escapeHtml(label)}</b> (#${updated.id}).`);
      if (updated.telegram_chat_id && String(updated.telegram_chat_id) !== chatIdStr) {
        await sendMessage(env, updated.telegram_chat_id, '♾ Tài khoản của bạn đã được Admin cấp quyền sử dụng <b>Không giới hạn (∞)</b> số lượng TV.');
      }
      return;
    }
  }

  await answerCallbackQuery(env, queryId);
}

export async function handleTelegramWebhook(request, env) {
  if (!verifyTelegramWebhook(request, env)) {
    return new Response(JSON.stringify({ ok: false, error: 'Unauthorized webhook secret.' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  try {
    if (update?.callback_query) {
      await handleCallbackQuery(env, update.callback_query);
    } else if (update?.message) {
      await handleMessage(env, update.message);
    }
  } catch {
    // Always return 200 to Telegram for verified webhooks so Telegram does not retry endlessly
  }

  return new Response(JSON.stringify({ ok: true }), {
    status: 200,
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
  });
}
