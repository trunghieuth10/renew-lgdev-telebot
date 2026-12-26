import { LG_TIMEOUT_MS } from '../config.js';

const LG_RESET_URL = 'https://developer.lge.com/secure/ResetDevModeSession.dev';
const LG_CHECK_URL = 'https://developer.lge.com/secure/CheckDevModeSession.dev';

const EXPIRED_ERROR_CODES = new Set(['401', '403', '404', 'ERROR_01', 'ERROR_02', 'ERROR_03']);
const EXPIRED_MESSAGE_RE =
  /invalid|expired|not\s*exist|not\s*found|unauthorized|no\s*session|session\s*(?:is\s*)?(?:end|expired|closed|terminated)|wrong\s*token|token.*(?:invalid|expired)|does\s*not\s*exist/i;

export function sanitizeErrorMessage(text, token = '') {
  let out = String(text ?? '').trim();
  if (!out) return '';

  if (token) {
    const raw = String(token);
    const encoded = encodeURIComponent(raw);
    out = out.split(raw).join('[REDACTED]');
    out = out.split(encoded).join('[REDACTED]');
    // Case-insensitive scrub for hex token variations
    try {
      const escaped = raw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escaped, 'gi'), '[REDACTED]');
    } catch {
      // Ignore regex construction failures
    }
  }

  out = out.replace(/sessionToken=[^&\s"'#]+/gi, 'sessionToken=[REDACTED]');
  out = out.replace(/https?:\/\/developer\.lge\.com\/[^\s"']+/gi, '[LG_ENDPOINT]');
  out = out.replace(/\s+/g, ' ').trim();

  if (out.length > 300) {
    out = `${out.slice(0, 297)}...`;
  }
  return out;
}

export function parseRemainingHours(json) {
  if (!json || typeof json !== 'object') return null;

  const numericCandidates = [
    json.remainingHours,
    json.remaining_hours,
    json.remainHours,
    json.hours,
  ];
  for (const val of numericCandidates) {
    if (val !== undefined && val !== null && val !== '') {
      const num = Number(val);
      if (Number.isFinite(num) && num >= 0 && num <= 100000) {
        return Math.round(num * 100) / 100;
      }
    }
  }

  const textCandidates = [json.remainingTime, json.remainTime, json.time, json.errorMsg];
  for (const raw of textCandidates) {
    if (typeof raw !== 'string') continue;
    const text = raw.trim();
    if (!text) continue;

    // HH:MM:SS
    const hms = text.match(/(\d{1,5}):(\d{1,2}):(\d{1,2})/);
    if (hms) {
      const hours = Number(hms[1]);
      const mins = Number(hms[2]);
      const secs = Number(hms[3]);
      if (Number.isFinite(hours) && mins < 60 && secs < 60) {
        return Math.round((hours + mins / 60 + secs / 3600) * 100) / 100;
      }
    }

    // HH:MM
    const hm = text.match(/(?:^|\s)(\d{1,5}):(\d{1,2})(?:\s|$)/);
    if (hm) {
      const hours = Number(hm[1]);
      const mins = Number(hm[2]);
      if (Number.isFinite(hours) && mins < 60) {
        return Math.round((hours + mins / 60) * 100) / 100;
      }
    }

    // Explicit hours unit (e.g. "72.5 hours", "48h", "12 giờ")
    const hourUnit = text.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours|giờ)\b/i);
    if (hourUnit) {
      const num = Number(hourUnit[1]);
      if (Number.isFinite(num) && num >= 0) {
        return Math.round(num * 100) / 100;
      }
    }

    // Days unit (e.g. "3 days", "2 ngày")
    const dayUnit = text.match(/(\d+(?:\.\d+)?)\s*(?:d|day|days|ngày)\b/i);
    if (dayUnit) {
      const num = Number(dayUnit[1]);
      if (Number.isFinite(num) && num >= 0) {
        return Math.round(num * 24 * 100) / 100;
      }
    }
  }

  return null;
}

function isExpiredPayload(httpStatus, errorCode, errorMsg) {
  if (httpStatus === 401 || httpStatus === 403 || httpStatus === 404) return true;
  if (errorCode && EXPIRED_ERROR_CODES.has(String(errorCode).trim().toUpperCase())) return true;
  if (errorMsg && EXPIRED_MESSAGE_RE.test(String(errorMsg))) return true;
  return false;
}

async function callLgEndpoint(baseUrl, token, options = {}) {
  const timeoutMs = Number(options.timeoutMs ?? LG_TIMEOUT_MS);
  const fetchFn = options.fetchFn ?? fetch;
  const url = `${baseUrl}?sessionToken=${encodeURIComponent(String(token ?? ''))}`;

  let response;
  try {
    response = await fetchFn(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    const isTimeout =
      err?.name === 'TimeoutError' ||
      err?.name === 'AbortError' ||
      /timeout|aborted/i.test(String(err?.message ?? ''));
    return {
      status: 'error',
      httpStatus: null,
      resultCode: isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
      message: isTimeout
        ? `Quá thời gian chờ phản hồi từ LG (${timeoutMs}ms).`
        : sanitizeErrorMessage(err?.message || 'Lỗi kết nối tới máy chủ LG.', token),
      rawErrorMsg: '',
      json: null,
    };
  }

  const httpStatus = Number(response?.status ?? 0);
  let bodyText = '';
  try {
    bodyText = await response.text();
  } catch (err) {
    return {
      status: 'error',
      httpStatus,
      resultCode: 'READ_ERROR',
      message: sanitizeErrorMessage(err?.message || 'Không đọc được phản hồi từ LG.', token),
      rawErrorMsg: '',
      json: null,
    };
  }

  if (httpStatus >= 500) {
    return {
      status: 'error',
      httpStatus,
      resultCode: `HTTP_${httpStatus}`,
      message: `Máy chủ LG đang gặp lỗi (HTTP ${httpStatus}).`,
      rawErrorMsg: sanitizeErrorMessage(bodyText, token),
      json: null,
    };
  }

  if (httpStatus === 429) {
    return {
      status: 'error',
      httpStatus,
      resultCode: 'HTTP_429',
      message: 'Máy chủ LG giới hạn tần suất yêu cầu (HTTP 429).',
      rawErrorMsg: '',
      json: null,
    };
  }

  let json = null;
  try {
    json = bodyText ? JSON.parse(bodyText) : null;
  } catch {
    json = null;
  }

  if (!json || typeof json !== 'object') {
    if (httpStatus === 401 || httpStatus === 403 || httpStatus === 404) {
      return {
        status: 'expired',
        httpStatus,
        resultCode: `HTTP_${httpStatus}`,
        message: 'Session token không hợp lệ hoặc đã hết hạn trên hệ thống LG.',
        rawErrorMsg: sanitizeErrorMessage(bodyText, token),
        json: null,
      };
    }
    return {
      status: 'error',
      httpStatus,
      resultCode: 'INVALID_JSON',
      message: `Phản hồi từ LG không phải JSON hợp lệ (HTTP ${httpStatus}).`,
      rawErrorMsg: sanitizeErrorMessage(bodyText, token),
      json: null,
    };
  }

  const resultValue = String(json.result ?? '').trim().toLowerCase();
  const errorCode = json.errorCode !== undefined && json.errorCode !== null ? String(json.errorCode).trim() : '';
  const rawErrorMsg =
    json.errorMsg !== undefined && json.errorMsg !== null ? sanitizeErrorMessage(String(json.errorMsg), token) : '';

  if (httpStatus === 200 && resultValue === 'success') {
    return {
      status: 'ok',
      httpStatus,
      resultCode: errorCode || '200',
      message: rawErrorMsg ? `Thành công (${rawErrorMsg}).` : 'Thành công.',
      rawErrorMsg,
      json,
    };
  }

  if (isExpiredPayload(httpStatus, errorCode, rawErrorMsg)) {
    return {
      status: 'expired',
      httpStatus,
      resultCode: errorCode || `HTTP_${httpStatus || 'EXPIRED'}`,
      message: rawErrorMsg
        ? `Token không hợp lệ hoặc đã hết hạn: ${rawErrorMsg}`
        : 'Session token không hợp lệ hoặc đã hết hạn.',
      rawErrorMsg,
      json,
    };
  }

  return {
    status: 'error',
    httpStatus,
    resultCode: errorCode || (resultValue ? resultValue.toUpperCase() : `HTTP_${httpStatus}`),
    message: rawErrorMsg
      ? `LG trả về lỗi (${errorCode || resultValue || httpStatus}): ${rawErrorMsg}`
      : `LG trả về kết quả không mong đợi (HTTP ${httpStatus}).`,
    rawErrorMsg,
    json,
  };
}

export async function resetDevModeSession(token, options = {}) {
  const res = await callLgEndpoint(LG_RESET_URL, token, options);
  return {
    status: res.status,
    httpStatus: res.httpStatus,
    resultCode: res.resultCode,
    message: sanitizeErrorMessage(res.message, token),
    rawErrorMsg: res.rawErrorMsg,
  };
}

export async function checkDevModeSession(token, options = {}) {
  const res = await callLgEndpoint(LG_CHECK_URL, token, options);
  const remainingHours = res.status === 'ok' ? parseRemainingHours(res.json) : null;
  let message = res.message;
  if (res.status === 'ok' && remainingHours !== null) {
    message = `Còn lại khoảng ${remainingHours} giờ.`;
  }
  return {
    status: res.status,
    httpStatus: res.httpStatus,
    resultCode: res.resultCode,
    message: sanitizeErrorMessage(message, token),
    remainingHours,
    rawErrorMsg: res.rawErrorMsg,
  };
}
