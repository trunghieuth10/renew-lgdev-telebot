import { TELEGRAM_TIMEOUT_MS } from '../config.js';

function sanitizeBotError(msg, botToken) {
  let out = String(msg ?? 'Lỗi Telegram API');
  if (botToken) {
    out = out.split(botToken).join('[BOT_TOKEN]');
  }
  out = out.replace(/\/bot[^/\s]+\//g, '/bot[BOT_TOKEN]/');
  return out.slice(0, 300);
}

export async function callTelegramApi(env, method, payload = {}) {
  const botToken = env?.TELEGRAM_BOT_TOKEN;
  if (!botToken || String(botToken).trim().length === 0) {
    return { ok: false, description: 'TELEGRAM_BOT_TOKEN chưa được cấu hình.' };
  }

  const fetchFn = env.__telegramFetch ?? fetch;
  const url = `https://api.telegram.org/bot${botToken}/${method}`;

  try {
    const response = await fetchFn(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TELEGRAM_TIMEOUT_MS),
    });

    const data = await response.json().catch(() => null);
    if (!data || typeof data !== 'object') {
      return { ok: false, description: `Phản hồi Telegram không hợp lệ (HTTP ${response.status}).` };
    }
    if (!data.ok && data.description) {
      return { ...data, description: sanitizeBotError(data.description, botToken) };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      description: sanitizeBotError(err?.message || 'Không thể kết nối Telegram API.', botToken),
    };
  }
}

export async function sendMessage(env, chatId, text, options = {}) {
  if (!chatId) return { ok: false, description: 'Thiếu chat_id.' };
  const payload = {
    chat_id: String(chatId),
    text: String(text ?? '').slice(0, 4096),
    parse_mode: options.parse_mode ?? 'HTML',
    disable_web_page_preview: options.disable_web_page_preview ?? true,
  };
  if (options.reply_markup) {
    payload.reply_markup = options.reply_markup;
  }
  return callTelegramApi(env, 'sendMessage', payload);
}

export async function editMessageText(env, chatId, messageId, text, options = {}) {
  if (!chatId || !messageId) return { ok: false, description: 'Thiếu chat_id hoặc message_id.' };
  const payload = {
    chat_id: String(chatId),
    message_id: Number(messageId),
    text: String(text ?? '').slice(0, 4096),
    parse_mode: options.parse_mode ?? 'HTML',
    disable_web_page_preview: options.disable_web_page_preview ?? true,
  };
  if (options.reply_markup) {
    payload.reply_markup = options.reply_markup;
  }
  return callTelegramApi(env, 'editMessageText', payload);
}

export async function answerCallbackQuery(env, callbackQueryId, text = '', showAlert = false) {
  if (!callbackQueryId) return { ok: false };
  const payload = {
    callback_query_id: String(callbackQueryId),
    show_alert: Boolean(showAlert),
  };
  if (text) {
    payload.text = String(text).slice(0, 200);
  }
  return callTelegramApi(env, 'answerCallbackQuery', payload);
}

export async function deleteMessage(env, chatId, messageId) {
  if (!chatId || !messageId) return { ok: false };
  return callTelegramApi(env, 'deleteMessage', {
    chat_id: String(chatId),
    message_id: Number(messageId),
  });
}

export const DEFAULT_BOT_COMMANDS = [
  { command: 'start', description: 'Bắt đầu hoặc liên kết tài khoản bằng OTP' },
  { command: 'add', description: 'Thêm TV LG mới (tự xóa tin chứa token)' },
  { command: 'list', description: 'Danh sách TV và nút thao tác nhanh' },
  { command: 'renew', description: 'Renew ngay tất cả TV đang bật' },
  { command: 'status', description: 'Kiểm tra thời gian Dev Mode còn lại' },
  { command: 'settings', description: 'Cài đặt thông báo renew thành công' },
  { command: 'cancel', description: 'Hủy thao tác đang nhập dở' },
  { command: 'help', description: 'Hướng dẫn sử dụng bot' },
];

export async function getMe(env) {
  return callTelegramApi(env, 'getMe', {});
}

export async function setWebhook(env, { url, secretToken }) {
  return callTelegramApi(env, 'setWebhook', {
    url: String(url),
    secret_token: String(secretToken),
    allowed_updates: ['message', 'callback_query'],
  });
}

export async function setMyCommands(env, commands = DEFAULT_BOT_COMMANDS) {
  return callTelegramApi(env, 'setMyCommands', { commands });
}

