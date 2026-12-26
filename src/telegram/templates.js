export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function formatUnixTime(unixSec) {
  const num = Number(unixSec);
  if (!Number.isFinite(num) || num <= 0) return '—';
  // Shift to Asia/Ho_Chi_Minh (UTC+7) without locale/ICU dependencies
  const d = new Date((num + 7 * 3600) * 1000);
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const min = String(d.getUTCMinutes()).padStart(2, '0');
  return `${dd}/${mm} ${hh}:${min}`;
}

export function formatStatusBadge(status) {
  switch (status) {
    case 'ok':
      return '🟢 OK';
    case 'error':
      return '🟠 Lỗi';
    case 'expired':
      return '🔴 Hết hạn';
    default:
      return '⚪ Chưa chạy';
  }
}

export function formatRemainingText(hours) {
  if (hours === null || hours === undefined || !Number.isFinite(Number(hours))) {
    return 'Không rõ';
  }
  const h = Number(hours);
  if (h >= 24) {
    const days = Math.floor(h / 24);
    const rem = Math.round(h - days * 24);
    return `${h.toFixed(1)}h (~${days}d ${rem}h)`;
  }
  return `${h.toFixed(1)}h`;
}

export function formatExpiredAlert(session, result) {
  const text = [
    '🚨 <b>SESSION LG DEV MODE ĐÃ HẾT HẠN</b>',
    '',
    `📺 TV: <b>${escapeHtml(session.name)}</b> (<code>${escapeHtml(session.token_hint)}</code>)`,
    `🆔 Mã lỗi: <code>${escapeHtml(result.resultCode || 'EXPIRED')}</code>${result.httpStatus ? ` (HTTP ${escapeHtml(result.httpStatus)})` : ''}`,
    `📝 Chi tiết: ${escapeHtml(result.message || 'Token không hợp lệ hoặc đã hết hạn.')}`,
    '',
    '⏸ Hệ thống đã <b>tạm tắt tự động renew</b> cho TV này để tránh spam lỗi.',
    '',
    '<b>Hướng dẫn lấy lại token mới:</b>',
    '1. Mở ứng dụng <b>Developer Mode</b> trên TV LG và bật lại <b>Dev Mode Status</b>.',
    '2. Đảm bảo <b>Key Server</b> đang bật và đăng nhập tài khoản LG Developer.',
    '3. Lấy <code>sessionToken</code> mới (bot tự bỏ khoảng trắng và đuôi <code>/media/developer $</code> nếu có).',
    '4. Bấm nút bên dưới hoặc cập nhật trên Web Dashboard.',
  ].join('\n');

  const reply_markup = {
    inline_keyboard: [
      [{ text: '🔑 Cập nhật token ngay', callback_data: `sess:update_token:${session.id}` }],
      [{ text: '📋 Xem danh sách TV', callback_data: 'nav:list' }],
    ],
  };

  return { text, reply_markup };
}

export function formatErrorAlert(session, result, failCount, backoffHours, nextRenewAt) {
  const text = [
    '⚠️ <b>LỖI TỰ ĐỘNG RENEW LG DEV MODE</b>',
    '',
    `📺 TV: <b>${escapeHtml(session.name)}</b> (<code>${escapeHtml(session.token_hint)}</code>)`,
    `🆔 Mã lỗi: <code>${escapeHtml(result.resultCode || 'ERROR')}</code>${result.httpStatus ? ` (HTTP ${escapeHtml(result.httpStatus)})` : ''}`,
    `📝 Chi tiết: ${escapeHtml(result.message || 'Lỗi không xác định.')}`,
    `🔁 Số lần lỗi liên tiếp: <b>${escapeHtml(failCount)}</b>`,
    `⏳ Tự thử lại sau: <b>${escapeHtml(backoffHours)} giờ</b> (${escapeHtml(formatUnixTime(nextRenewAt))} GMT+7)`,
  ].join('\n');

  const reply_markup = {
    inline_keyboard: [
      [
        { text: '🔄 Thử renew lại', callback_data: `sess:renew:${session.id}` },
        { text: '⏱ Kiểm tra', callback_data: `sess:check:${session.id}` },
      ],
      [{ text: '🔑 Đổi token', callback_data: `sess:update_token:${session.id}` }],
    ],
  };

  return { text, reply_markup };
}

export function formatLowHoursWarning(session, remainingHours) {
  const text = [
    '⏳ <b>CẢNH BÁO THỜI GIAN DEV MODE SẮP HẾT</b>',
    '',
    `📺 TV: <b>${escapeHtml(session.name)}</b> (<code>${escapeHtml(session.token_hint)}</code>)`,
    `🕒 Thời gian còn lại: <b>${escapeHtml(formatRemainingText(remainingHours))}</b>`,
    '',
    'Hãy kiểm tra kết nối mạng TV hoặc thử renew thủ công sớm để tránh mất ứng dụng đã cài.',
  ].join('\n');

  const reply_markup = {
    inline_keyboard: [
      [
        { text: '🔄 Renew ngay', callback_data: `sess:renew:${session.id}` },
        { text: '⏱ Kiểm tra', callback_data: `sess:check:${session.id}` },
      ],
    ],
  };

  return { text, reply_markup };
}

export function formatSuccessAlert(session, remainingHours, nextRenewAt) {
  const lines = [
    '✅ <b>RENEW LG DEV MODE THÀNH CÔNG</b>',
    '',
    `📺 TV: <b>${escapeHtml(session.name)}</b> (<code>${escapeHtml(session.token_hint)}</code>)`,
  ];
  if (remainingHours !== null && remainingHours !== undefined) {
    lines.push(`🕒 Thời gian còn lại: <b>${escapeHtml(formatRemainingText(remainingHours))}</b>`);
  }
  lines.push(`⏭ Lần renew tiếp theo: <b>${escapeHtml(formatUnixTime(nextRenewAt))} GMT+7</b>`);
  return { text: lines.join('\n') };
}

export function formatAdminCronDigest(summary) {
  const failures = Array.isArray(summary.failures) ? summary.failures : [];
  const header = [
    '🚨 <b>[ADMIN] BÁO CÁO LỖI CRON AUTO-RENEW</b>',
    '',
    `📊 Đã xử lý: <b>${escapeHtml(summary.processed)}</b> | 🟢 OK: <b>${escapeHtml(summary.ok)}</b> | 🟠 Lỗi: <b>${escapeHtml(summary.error)}</b> | 🔴 Hết hạn: <b>${escapeHtml(summary.expired)}</b>`,
    '',
    '<b>Chi tiết session gặp sự cố:</b>',
  ];

  const bodyLines = [];
  let charBudget = 3600 - header.join('\n').length;
  let shown = 0;

  for (const item of failures) {
    const icon = item.status === 'expired' ? '🔴' : '🟠';
    const owner = item.ownerUsername ? `@${item.ownerUsername}` : `user#${item.userId}`;
    const line = `${icon} <b>${escapeHtml(item.name)}</b> (${escapeHtml(owner)}, #${escapeHtml(item.sessionId)}) — <code>${escapeHtml(item.resultCode || item.status)}</code>: ${escapeHtml(String(item.message ?? '').slice(0, 140))}`;
    if (charBudget - (line.length + 1) < 80) {
      break;
    }
    bodyLines.push(line);
    charBudget -= line.length + 1;
    shown += 1;
  }

  const remaining = failures.length - shown;
  if (remaining > 0) {
    bodyLines.push(`<i>...và ${remaining} mục lỗi khác (xem chi tiết trên trang /admin).</i>`);
  }

  return header.concat(bodyLines).join('\n');
}

export function formatAdminSystemError(context, errorMsg) {
  return [
    '🔥 <b>[ADMIN] LỖI HỆ THỐNG NGHIÊM TRỌNG</b>',
    '',
    `📍 Ngữ cảnh: <code>${escapeHtml(context)}</code>`,
    `📝 Chi tiết: ${escapeHtml(String(errorMsg ?? 'Unknown error').slice(0, 500))}`,
    `🕒 Thời điểm: ${escapeHtml(formatUnixTime(Math.floor(Date.now() / 1000)))} GMT+7`,
  ].join('\n');
}

export function formatAdminPendingUserNotice(user) {
  const label = user.username || user.email || user.telegram_username || `User #${user.id}`;
  const text = [
    '👤 <b>[ADMIN] TÀI KHOẢN MỚI CHỜ DUYỆT</b>',
    '',
    `🆔 ID: <code>${escapeHtml(user.id)}</code>`,
    `👤 Tên: <b>${escapeHtml(label)}</b>`,
    user.telegram_chat_id
      ? `💬 Telegram: <code>${escapeHtml(user.telegram_chat_id)}</code>${user.telegram_username ? ` (@${escapeHtml(user.telegram_username)})` : ''}`
      : '💬 Telegram: Chưa liên kết',
  ].join('\n');

  const reply_markup = {
    inline_keyboard: [
      [
        { text: '✅ Duyệt', callback_data: `adm:approve:${user.id}` },
        { text: '🚫 Khóa', callback_data: `adm:block:${user.id}` },
      ],
    ],
  };

  return { text, reply_markup };
}

export function formatWelcomeMessage(user, isAdmin = false) {
  const displayName = user.username || user.telegram_username || `User #${user.id}`;
  const quotaText =
    user.role === 'admin' || Number(user.max_sessions) === -1
      ? 'Không giới hạn (∞)'
      : `${user.max_sessions} session`;
  const lines = [
    `👋 Xin chào <b>${escapeHtml(displayName)}</b>!`,
    '',
    'Bot giúp bạn quản lý và <b>tự động renew LG webOS Developer Mode</b> cho nhiều TV cùng lúc, kèm cảnh báo lỗi tức thời.',
    '',
    `📊 Hạn mức TV: <b>${escapeHtml(quotaText)}</b>`,
    `🔔 Thông báo khi renew thành công: <b>${user.notify_on_success ? 'BẬT' : 'TẮT'}</b> (lỗi/hết hạn luôn gửi cảnh báo)`,
    '',
    'Chọn chức năng bên dưới hoặc gõ /help để xem hướng dẫn.',
  ];

  const rows = [
    [
      { text: '📋 Danh sách TV', callback_data: 'nav:list' },
      { text: '➕ Thêm TV mới', callback_data: 'nav:add' },
    ],
    [
      { text: '🔄 Renew tất cả', callback_data: 'nav:renew_all' },
      { text: '⏱ Kiểm tra trạng thái', callback_data: 'nav:status' },
    ],
    [{ text: '⚙️ Cài đặt thông báo', callback_data: 'nav:settings' }],
  ];

  if (isAdmin) {
    rows.push([{ text: '🛡 Bảng điều khiển Admin', callback_data: 'adm:menu' }]);
  }

  return { text: lines.join('\n'), reply_markup: { inline_keyboard: rows } };
}

export function formatHelpMessage(isAdmin = false) {
  const lines = [
    '📖 <b>HƯỚNG DẪN LỆNH BOT</b>',
    '',
    '/start [OTP] — Bắt đầu hoặc liên kết tài khoản Web bằng mã OTP',
    '/add — Thêm TV LG mới (2 bước; bot tự xóa tin nhắn chứa token)',
    '/list — Xem danh sách TV và nút thao tác nhanh',
    '/renew — Renew ngay tất cả TV đang bật',
    '/status — Kiểm tra thời gian Dev Mode còn lại',
    '/settings — Bật/tắt thông báo khi renew thành công',
    '/cancel — Hủy thao tác đang nhập dở',
    '/help — Xem hướng dẫn này',
  ];
  if (isAdmin) {
    lines.push(
      '',
      '<b>Lệnh Quản trị (Admin):</b>',
      '/admin — Mở menu quản trị',
      '/users — Danh sách user &amp; thao tác nhanh',
      '/nangcap &lt;id&gt; &lt;số_lượng|unlimited&gt; — Đổi hạn mức TV (không giới hạn)',
      '/role &lt;id&gt; &lt;admin|user&gt; — Cấp hoặc gỡ quyền Admin',
      '/approve &lt;id_hoặc_chat_id&gt; — Duyệt tài khoản chờ',
      '/block &lt;id_hoặc_chat_id&gt; — Khóa tài khoản',
      '/unblock &lt;id_hoặc_chat_id&gt; — Mở khóa tài khoản',
      '/broadcast &lt;nội dung&gt; — Gửi thông báo toàn hệ thống',
    );
  }
  return lines.join('\n');
}

export function formatSessionList(sessions, user) {
  if (!sessions || sessions.length === 0) {
    return {
      text: [
        '📋 <b>DANH SÁCH TV CỦA BẠN</b>',
        '',
        'Chưa có session LG Dev Mode nào.',
        'Nhấn nút <b>➕ Thêm TV mới</b> hoặc gõ /add để bắt đầu.',
      ].join('\n'),
      reply_markup: {
        inline_keyboard: [[{ text: '➕ Thêm TV mới', callback_data: 'nav:add' }]],
      },
    };
  }

  const lines = [
    `📋 <b>DANH SÁCH TV (${sessions.length}/${escapeHtml(user.max_sessions)})</b>`,
    '',
  ];
  const keyboard = [];

  for (const s of sessions.slice(0, 12)) {
    const stateIcon = s.enabled ? formatStatusBadge(s.last_status) : '⏸ Đã tắt';
    const remain = s.last_remaining_hours !== null && s.last_remaining_hours !== undefined
      ? ` · Còn ${formatRemainingText(s.last_remaining_hours)}`
      : '';
    lines.push(
      `• <b>${escapeHtml(s.name)}</b> (<code>${escapeHtml(s.token_hint)}</code>)`,
    );
    lines.push(
      `  ${stateIcon}${remain} · Kế tiếp: ${escapeHtml(formatUnixTime(s.next_renew_at))}`,
    );
    if (s.last_error && (s.last_status === 'error' || s.last_status === 'expired')) {
      lines.push(`  <i>↳ ${escapeHtml(String(s.last_error).slice(0, 120))}</i>`);
    }
    keyboard.push([
      { text: `🔄 ${s.name.slice(0, 10)}`, callback_data: `sess:renew:${s.id}` },
      { text: '⏱ Check', callback_data: `sess:check:${s.id}` },
      { text: s.enabled ? '⏸ Tắt' : '▶ Bật', callback_data: `sess:toggle:${s.id}` },
      { text: '🗑 Xóa', callback_data: `sess:del_ask:${s.id}` },
    ]);
  }

  if (sessions.length > 12) {
    lines.push('');
    lines.push(`<i>...và ${sessions.length - 12} TV khác (xem đầy đủ trên Web Dashboard).</i>`);
  }

  keyboard.push([
    { text: '🔄 Renew tất cả', callback_data: 'nav:renew_all' },
    { text: '➕ Thêm TV', callback_data: 'nav:add' },
  ]);

  return { text: lines.join('\n'), reply_markup: { inline_keyboard: keyboard } };
}

export function formatRenewResult(sessionName, result) {
  if (result.status === 'ok') {
    const parts = [
      `✅ <b>${escapeHtml(sessionName)}</b>: Renew thành công!`,
    ];
    if (result.remainingHours !== null && result.remainingHours !== undefined) {
      parts.push(`🕒 Thời gian còn lại: <b>${escapeHtml(formatRemainingText(result.remainingHours))}</b>`);
    }
    if (result.nextRenewAt) {
      parts.push(`⏭ Lần tiếp theo: ${escapeHtml(formatUnixTime(result.nextRenewAt))} GMT+7`);
    }
    return parts.join('\n');
  }
  if (result.status === 'expired') {
    return [
      `🔴 <b>${escapeHtml(sessionName)}</b>: Token ĐÃ HẾT HẠN / không hợp lệ!`,
      `🆔 Mã: <code>${escapeHtml(result.resultCode || 'EXPIRED')}</code>`,
      `📝 ${escapeHtml(result.message)}`,
      '',
      '⏸ Đã tạm tắt auto-renew. Vui lòng lấy token mới trên TV và cập nhật.',
    ].join('\n');
  }
  return [
    `🟠 <b>${escapeHtml(sessionName)}</b>: Renew thất bại!`,
    `🆔 Mã: <code>${escapeHtml(result.resultCode || 'ERROR')}</code>`,
    `📝 ${escapeHtml(result.message)}`,
    result.nextRenewAt
      ? `⏳ Tự thử lại lúc: ${escapeHtml(formatUnixTime(result.nextRenewAt))} GMT+7`
      : '',
  ]
    .filter(Boolean)
    .join('\n');
}

export function formatBulkRenewSummary(summary) {
  if (!summary || summary.total === 0) {
    return 'ℹ️ Bạn chưa có session TV nào đang bật để renew.';
  }
  const lines = [
    '🔄 <b>KẾT QUẢ RENEW TẤT CẢ</b>',
    '',
    `Tổng: <b>${summary.total}</b> | 🟢 OK: <b>${summary.ok}</b> | 🟠 Lỗi: <b>${summary.error}</b> | 🔴 Hết hạn: <b>${summary.expired}</b>`,
    '',
  ];
  for (const r of (summary.results ?? []).slice(0, 15)) {
    const icon = r.status === 'ok' ? '🟢' : r.status === 'expired' ? '🔴' : '🟠';
    const extra = r.status === 'ok' && r.remainingHours !== null && r.remainingHours !== undefined
      ? ` (${formatRemainingText(r.remainingHours)})`
      : r.status !== 'ok'
        ? `: ${String(r.message ?? '').slice(0, 100)}`
        : '';
    lines.push(`${icon} <b>${escapeHtml(r.name)}</b>${escapeHtml(extra)}`);
  }
  if ((summary.results ?? []).length > 15) {
    lines.push(`<i>...và ${summary.results.length - 15} TV khác.</i>`);
  }
  return lines.join('\n');
}

export function formatStatusReport(results) {
  if (!results || results.length === 0) {
    return 'ℹ️ Không có TV nào đang bật để kiểm tra.';
  }
  const lines = ['⏱ <b>TRẠNG THÁI LG DEV MODE</b>', ''];
  for (const r of results.slice(0, 15)) {
    const icon = r.status === 'ok' ? '🟢' : r.status === 'expired' ? '🔴' : '🟠';
    const detail = r.status === 'ok'
      ? `Còn ${formatRemainingText(r.remainingHours)}`
      : String(r.message ?? r.resultCode ?? 'Lỗi').slice(0, 100);
    lines.push(`${icon} <b>${escapeHtml(r.name)}</b> — ${escapeHtml(detail)}`);
  }
  if (results.length > 15) {
    lines.push(`<i>...và ${results.length - 15} TV khác.</i>`);
  }
  return lines.join('\n');
}

export function formatSettingsMessage(user) {
  const on = Number(user.notify_on_success) === 1;
  return {
    text: [
      '⚙️ <b>CÀI ĐẶT THÔNG BÁO</b>',
      '',
      `• Cảnh báo lỗi &amp; hết hạn: <b>LUÔN BẬT</b>`,
      `• Cảnh báo sắp hết (&lt; 48h): <b>LUÔN BẬT</b>`,
      `• Báo tin khi renew thành công: <b>${on ? 'BẬT' : 'TẮT'}</b>`,
    ].join('\n'),
    reply_markup: {
      inline_keyboard: [
        [
          {
            text: on ? '🔕 Tắt thông báo thành công' : '🔔 Bật thông báo thành công',
            callback_data: 'set:toggle_notify',
          },
        ],
        [{ text: '⬅️ Quay lại', callback_data: 'nav:home' }],
      ],
    },
  };
}

export function formatAdminOverview(stats) {
  const text = [
    '🛡 <b>BẢNG ĐIỀU KHIỂN ADMIN</b>',
    '',
    `👥 Người dùng: <b>${stats.users.total}</b> (🟢 ${stats.users.active} · ⏳ ${stats.users.pending} chờ duyệt · 🚫 ${stats.users.blocked} khóa)`,
    `💬 Đã liên kết Telegram: <b>${stats.users.telegram_linked}</b>`,
    `📺 Sessions: <b>${stats.sessions.total}</b> (Đang bật: ${stats.sessions.enabled})`,
    `   🟢 OK: <b>${stats.sessions.ok}</b> | 🟠 Lỗi: <b>${stats.sessions.error}</b> | 🔴 Hết hạn: <b>${stats.sessions.expired}</b> | ⚪ Chưa chạy: <b>${stats.sessions.unknown}</b>`,
  ].join('\n');

  const reply_markup = {
    inline_keyboard: [
      [
        { text: '📊 Thống kê', callback_data: 'adm:stats' },
        { text: `👥 Chờ duyệt (${stats.users.pending})`, callback_data: 'adm:pending' },
      ],
      [
        { text: '🚫 Quản lý user', callback_data: 'adm:users' },
        { text: '⚡ Chạy renew ngay', callback_data: 'adm:cron_run' },
      ],
    ],
  };

  return { text, reply_markup };
}

export function formatAdminPendingList(users) {
  if (!users || users.length === 0) {
    return {
      text: '✅ Không có tài khoản nào đang chờ duyệt.',
      reply_markup: {
        inline_keyboard: [[{ text: '⬅️ Menu Admin', callback_data: 'adm:menu' }]],
      },
    };
  }
  const lines = [`👥 <b>TÀI KHOẢN CHỜ DUYỆT (${users.length})</b>`, ''];
  const rows = [];
  for (const u of users.slice(0, 10)) {
    const label = u.username || u.email || u.telegram_username || `user#${u.id}`;
    lines.push(`• #${escapeHtml(u.id)} — <b>${escapeHtml(label)}</b>${u.telegram_chat_id ? ` (TG: <code>${escapeHtml(u.telegram_chat_id)}</code>)` : ''}`);
    rows.push([
      { text: `✅ Duyệt #${u.id}`, callback_data: `adm:approve:${u.id}` },
      { text: `🚫 Khóa #${u.id}`, callback_data: `adm:block:${u.id}` },
    ]);
  }
  rows.push([{ text: '⬅️ Menu Admin', callback_data: 'adm:menu' }]);
  return { text: lines.join('\n'), reply_markup: { inline_keyboard: rows } };
}

export function formatAdminUserList(users) {
  if (!users || users.length === 0) {
    return {
      text: 'Chưa có người dùng nào.',
      reply_markup: {
        inline_keyboard: [[{ text: '⬅️ Menu Admin', callback_data: 'adm:menu' }]],
      },
    };
  }
  const lines = [`👤 <b>DANH SÁCH NGƯỜI DÙNG (${users.length})</b>`, ''];
  const rows = [];
  for (const u of users.slice(0, 10)) {
    const st = u.status === 'active' ? '🟢' : u.status === 'pending' ? '⏳' : '🚫';
    const label = u.username || u.email || u.telegram_username || `user#${u.id}`;
    const roleTag = u.role === 'admin' ? ' [ADMIN]' : '';
    const isUnlimited = u.role === 'admin' || Number(u.max_sessions) === -1;
    const quotaText = isUnlimited ? '∞' : String(u.max_sessions);
    lines.push(
      `${st} #${escapeHtml(u.id)} <b>${escapeHtml(label)}</b>${roleTag} — ${escapeHtml(u.session_count ?? 0)}/${escapeHtml(quotaText)} TV`,
    );
    if (u.role !== 'admin') {
      const btnRow = [
        u.status === 'blocked'
          ? { text: `🔓 Mở #${u.id}`, callback_data: `adm:unblock:${u.id}` }
          : { text: `🚫 Khóa #${u.id}`, callback_data: `adm:block:${u.id}` },
      ];
      if (u.status === 'pending') {
        btnRow.push({ text: `✅ Duyệt #${u.id}`, callback_data: `adm:approve:${u.id}` });
      }
      if (!isUnlimited) {
        btnRow.push({ text: `♾ Unlimited #${u.id}`, callback_data: `adm:unlimited:${u.id}` });
      }
      rows.push(btnRow);
    }
  }
  if (users.length > 10) {
    lines.push(`<i>...và ${users.length - 10} người dùng khác (xem trên /admin).</i>`);
  }
  rows.push([{ text: '⬅️ Menu Admin', callback_data: 'adm:menu' }]);
  return { text: lines.join('\n'), reply_markup: { inline_keyboard: rows } };
}
