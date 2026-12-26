import { SESSION_COOKIE_NAME, SESSION_TTL_SECONDS, nowUnix } from '../config.js';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export const aesKeyCache = new Map();
const hmacKeyCache = new Map();

const PBKDF2_ITERATIONS = 100000;
const PBKDF2_KEY_BYTES = 32;
const PBKDF2_SALT_BYTES = 16;
const AES_IV_BYTES = 12;
const OTP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // 32 chars (exact divisor of 256)

export function bytesToBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export function base64ToBytes(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function bytesToBase64Url(bytes) {
  return bytesToBase64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function base64UrlToBytes(input) {
  let base64 = input.replace(/-/g, '+').replace(/_/g, '/');
  while (base64.length % 4 !== 0) {
    base64 += '=';
  }
  return base64ToBytes(base64);
}

function hexToBytes(hex) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

export function timingSafeEqualBytes(a, b) {
  if (!(a instanceof Uint8Array) || !(b instanceof Uint8Array)) return false;
  const maxLen = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < maxLen; i += 1) {
    diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  }
  return diff === 0;
}

export function timingSafeEqualStrings(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return timingSafeEqualBytes(encoder.encode(a), encoder.encode(b));
}

async function deriveMasterKeyBytes(masterKey) {
  if (typeof masterKey !== 'string' || masterKey.trim().length < 16) {
    throw new Error('MASTER_KEY chưa được cấu hình hoặc quá ngắn (tối thiểu 16 ký tự).');
  }
  const trimmed = masterKey.trim();

  if (/^[a-f0-9]{64}$/i.test(trimmed)) {
    return hexToBytes(trimmed);
  }

  try {
    const decoded = base64ToBytes(trimmed);
    if (decoded.length === 32) {
      return decoded;
    }
  } catch {
    // Fallback to SHA-256 derivation for passphrase secrets
  }

  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(trimmed));
  return new Uint8Array(digest);
}

export async function getAesKey(masterKey) {
  if (typeof masterKey !== 'string' || masterKey.trim().length < 16) {
    throw new Error('MASTER_KEY chưa được cấu hình hoặc quá ngắn (tối thiểu 16 ký tự).');
  }
  const cacheKey = masterKey.trim();
  const cached = aesKeyCache.get(cacheKey);
  if (cached) return cached;

  const keyBytes = await deriveMasterKeyBytes(cacheKey);
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'AES-GCM' },
    false,
    ['encrypt', 'decrypt'],
  );
  aesKeyCache.set(cacheKey, cryptoKey);
  return cryptoKey;
}

export async function encryptToken(masterKey, plaintext) {
  const key = await getAesKey(masterKey);
  const iv = crypto.getRandomValues(new Uint8Array(AES_IV_BYTES));
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    key,
    encoder.encode(String(plaintext)),
  );
  return {
    tokenEncrypted: bytesToBase64(new Uint8Array(ciphertext)),
    tokenIv: bytesToBase64(iv),
  };
}

export async function decryptToken(masterKey, tokenEncrypted, tokenIv) {
  const key = await getAesKey(masterKey);
  const iv = base64ToBytes(tokenIv);
  const ciphertext = base64ToBytes(tokenEncrypted);
  const plaintextBuffer = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv },
    key,
    ciphertext,
  );
  return decoder.decode(plaintextBuffer);
}

export function computeTokenHint(token) {
  const clean = String(token ?? '').trim();
  if (clean.length <= 8) return '****';
  return `${clean.slice(0, 4)}...${clean.slice(-4)}`;
}

export function normalizeAndValidateToken(input) {
  if (typeof input !== 'string') {
    return { ok: false, error: 'Session token không hợp lệ.' };
  }

  let cleaned = input
    // Remove invisible zero-width characters and BOM from mobile/web copy-paste
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim();

  if (!cleaned) {
    return { ok: false, error: 'Vui lòng nhập sessionToken của LG webOS.' };
  }

  // Strip optional "sessionToken=" prefix if copied from a URL
  cleaned = cleaned.replace(/^sessionToken\s*=\s*/i, '');

  // Strip trailing LG/shell prompts (e.g. "/media/developer $", "/media/developer #", "~ $", "$")
  cleaned = cleaned
    .replace(/\s*\/media\/developer[\s\S]*$/i, '')
    .replace(/\s*(?:~|\/[^\s]*)\s*[$#]\s*$/, '')
    .replace(/\s*[$#]\s*$/, '');

  // Remove all spaces, tabs, and line breaks (e.g. wrapped terminal output)
  cleaned = cleaned.replace(/\s+/g, '');

  if (!cleaned) {
    return { ok: false, error: 'Vui lòng nhập sessionToken của LG webOS.' };
  }

  if (!/^[a-f0-9]{32,128}$/i.test(cleaned)) {
    return {
      ok: false,
      error:
        'Định dạng sessionToken không hợp lệ (chỉ chấp nhận 32–128 ký tự hex a-f, 0-9). Hệ thống đã tự bỏ khoảng trắng và phần đuôi thừa "/media/developer $" nhưng chuỗi còn lại vẫn chưa đúng.',
    };
  }

  return {
    ok: true,
    token: cleaned,
    hint: computeTokenHint(cleaned),
  };
}

export async function hashPassword(password) {
  if (typeof password !== 'string' || password.length < 6) {
    throw new Error('Mật khẩu phải có ít nhất 6 ký tự.');
  }
  const salt = crypto.getRandomValues(new Uint8Array(PBKDF2_SALT_BYTES));
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    PBKDF2_KEY_BYTES * 8,
  );
  const hashBytes = new Uint8Array(derivedBits);
  return `pbkdf2$sha256$${PBKDF2_ITERATIONS}$${bytesToBase64(salt)}$${bytesToBase64(hashBytes)}`;
}

export async function verifyPassword(password, storedHash) {
  if (typeof password !== 'string' || typeof storedHash !== 'string') return false;
  const parts = storedHash.split('$');
  if (parts.length !== 5 || parts[0] !== 'pbkdf2' || parts[1] !== 'sha256') return false;

  const iterations = Number(parts[2]);
  if (!Number.isInteger(iterations) || iterations < 1000 || iterations > 1000000) return false;

  let salt;
  let expectedHash;
  try {
    salt = base64ToBytes(parts[3]);
    expectedHash = base64ToBytes(parts[4]);
  } catch {
    return false;
  }

  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const derivedBits = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    expectedHash.length * 8,
  );
  return timingSafeEqualBytes(new Uint8Array(derivedBits), expectedHash);
}

function resolveSessionSecret(env) {
  if (env?.SESSION_SECRET && String(env.SESSION_SECRET).trim().length >= 16) {
    return String(env.SESSION_SECRET).trim();
  }
  if (env?.MASTER_KEY && String(env.MASTER_KEY).trim().length >= 16) {
    return `session-cookie-v1:${String(env.MASTER_KEY).trim()}`;
  }
  throw new Error('SESSION_SECRET hoặc MASTER_KEY chưa được cấu hình.');
}

async function getHmacKey(secret) {
  const cached = hmacKeyCache.get(secret);
  if (cached) return cached;
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  hmacKeyCache.set(secret, key);
  return key;
}

export async function signSessionToken(env, payload) {
  const secret = resolveSessionSecret(env);
  const key = await getHmacKey(secret);
  const body = {
    uid: Number(payload.uid),
    role: payload.role === 'admin' ? 'admin' : 'user',
    exp: Number(payload.exp ?? nowUnix() + SESSION_TTL_SECONDS),
  };
  const encodedBody = bytesToBase64Url(encoder.encode(JSON.stringify(body)));
  const sigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedBody));
  const encodedSig = bytesToBase64Url(new Uint8Array(sigBuffer));
  return `${encodedBody}.${encodedSig}`;
}

export async function verifySessionToken(env, token) {
  if (typeof token !== 'string') return null;
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0 || token.indexOf('.', dotIdx + 1) !== -1) return null;

  const encodedBody = token.slice(0, dotIdx);
  const encodedSig = token.slice(dotIdx + 1);

  let secret;
  try {
    secret = resolveSessionSecret(env);
  } catch {
    return null;
  }

  let providedSig;
  try {
    providedSig = base64UrlToBytes(encodedSig);
  } catch {
    return null;
  }

  const key = await getHmacKey(secret);
  const expectedSigBuffer = await crypto.subtle.sign('HMAC', key, encoder.encode(encodedBody));
  const expectedSig = new Uint8Array(expectedSigBuffer);
  if (!timingSafeEqualBytes(providedSig, expectedSig)) return null;

  let payload;
  try {
    payload = JSON.parse(decoder.decode(base64UrlToBytes(encodedBody)));
  } catch {
    return null;
  }

  if (!payload || typeof payload.uid !== 'number' || typeof payload.exp !== 'number') {
    return null;
  }
  if (payload.exp <= nowUnix()) {
    return null;
  }
  return payload;
}

export function parseCookies(request) {
  const cookieHeader = request?.headers?.get('Cookie') || request?.headers?.get('cookie') || '';
  const cookies = {};
  if (!cookieHeader) return cookies;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const eqIdx = pair.indexOf('=');
    if (eqIdx === -1) continue;
    const name = pair.slice(0, eqIdx).trim();
    const value = pair.slice(eqIdx + 1).trim();
    if (!name) continue;
    try {
      cookies[name] = decodeURIComponent(value);
    } catch {
      cookies[name] = value;
    }
  }
  return cookies;
}

export function buildSessionCookie(token, maxAge = SESSION_TTL_SECONDS) {
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
}

export function clearSessionCookie() {
  return `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`;
}

export function generateOtpCode(length = 8) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  let out = '';
  for (let i = 0; i < length; i += 1) {
    out += OTP_ALPHABET[bytes[i] & 31];
  }
  return out;
}
