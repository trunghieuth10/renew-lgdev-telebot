import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aesKeyCache,
  computeTokenHint,
  decryptToken,
  encryptToken,
  generateOtpCode,
  getAesKey,
  hashPassword,
  normalizeAndValidateToken,
  signSessionToken,
  timingSafeEqualStrings,
  verifyPassword,
  verifySessionToken,
} from '../src/auth/crypto.js';

const TEST_MASTER_KEY = Buffer.alloc(32, 0x1a).toString('base64');
const TEST_ENV = {
  MASTER_KEY: TEST_MASTER_KEY,
  SESSION_SECRET: 'super-secret-session-signing-key-2026',
};

test('AES-GCM encrypt/decrypt roundtrip with unique IV and aesKeyCache reuse', async () => {
  aesKeyCache.clear();
  const token = '16f0aabbccddeeff00112233445566778899aabbccddeeff00112233445584f1';

  const key1 = await getAesKey(TEST_MASTER_KEY);
  const key2 = await getAesKey(TEST_MASTER_KEY);
  assert.strictEqual(key1, key2, 'aesKeyCache must reuse imported CryptoKey');
  assert.equal(aesKeyCache.size, 1);

  const enc1 = await encryptToken(TEST_MASTER_KEY, token);
  const enc2 = await encryptToken(TEST_MASTER_KEY, token);

  assert.notEqual(enc1.tokenIv, enc2.tokenIv, 'Each encryption must use a fresh random IV');
  assert.notEqual(enc1.tokenEncrypted, enc2.tokenEncrypted, 'Ciphertext must differ with unique IV');
  assert.equal(enc1.tokenEncrypted.includes(token), false);

  const dec1 = await decryptToken(TEST_MASTER_KEY, enc1.tokenEncrypted, enc1.tokenIv);
  const dec2 = await decryptToken(TEST_MASTER_KEY, enc2.tokenEncrypted, enc2.tokenIv);
  assert.equal(dec1, token);
  assert.equal(dec2, token);

  assert.equal(computeTokenHint(token), '16f0...84f1');
});

test('AES-GCM rejects tampered ciphertext and wrong key', async () => {
  const token = 'abcdef0123456789abcdef0123456789';
  const enc = await encryptToken(TEST_MASTER_KEY, token);
  const otherKey = Buffer.alloc(32, 0x2b).toString('base64');

  await assert.rejects(() => decryptToken(otherKey, enc.tokenEncrypted, enc.tokenIv));
  const tampered = enc.tokenEncrypted.slice(0, -2) + 'AA';
  await assert.rejects(() => decryptToken(TEST_MASTER_KEY, tampered, enc.tokenIv));
});

test('PBKDF2 password hashing and verification', async () => {
  const hash = await hashPassword('MatKhauManh@123');
  assert.ok(hash.startsWith('pbkdf2$sha256$100000$'));

  assert.equal(await verifyPassword('MatKhauManh@123', hash), true);
  assert.equal(await verifyPassword('SaiMatKhau', hash), false);
  assert.equal(await verifyPassword('MatKhauManh@123', 'bad$format'), false);
});

test('HMAC session token verify, tamper rejection, and expiry check', async () => {
  const futureExp = Math.floor(Date.now() / 1000) + 3600;
  const token = await signSessionToken(TEST_ENV, { uid: 42, role: 'admin', exp: futureExp });

  const payload = await verifySessionToken(TEST_ENV, token);
  assert.ok(payload);
  assert.equal(payload.uid, 42);
  assert.equal(payload.role, 'admin');

  // Tamper signature
  const [body, sig] = token.split('.');
  const badSig = sig[0] === 'A' ? `B${sig.slice(1)}` : `A${sig.slice(1)}`;
  assert.equal(await verifySessionToken(TEST_ENV, `${body}.${badSig}`), null);

  // Tamper payload
  const forgedBody = Buffer.from(JSON.stringify({ uid: 1, role: 'admin', exp: futureExp })).toString('base64url');
  assert.equal(await verifySessionToken(TEST_ENV, `${forgedBody}.${sig}`), null);

  // Expired token
  const expiredToken = await signSessionToken(TEST_ENV, {
    uid: 42,
    role: 'user',
    exp: Math.floor(Date.now() / 1000) - 10,
  });
  assert.equal(await verifySessionToken(TEST_ENV, expiredToken), null);
});

test('Token validation auto-cleans spaces, newlines, zero-width chars, and /media/developer $ prompt', () => {
  const validHex = '16f0aabbccddeeff00112233445566778899aabbccddeeff00112233445584f1';
  const ok = normalizeAndValidateToken(`  ${validHex}\n`);
  assert.equal(ok.ok, true);
  assert.equal(ok.token, validHex);
  assert.equal(ok.hint, '16f0...84f1');

  const withPrompt = normalizeAndValidateToken(`${validHex}/media/developer $`);
  assert.equal(withPrompt.ok, true);
  assert.equal(withPrompt.token, validHex);

  const withPromptHash = normalizeAndValidateToken(`${validHex} /media/developer #`);
  assert.equal(withPromptHash.ok, true);
  assert.equal(withPromptHash.token, validHex);

  const withTrailingDollar = normalizeAndValidateToken(`${validHex} ~ $ `);
  assert.equal(withTrailingDollar.ok, true);
  assert.equal(withTrailingDollar.token, validHex);

  const withSpaces = normalizeAndValidateToken(`  ${validHex.slice(0, 16)} \n ${validHex.slice(16)}  `);
  assert.equal(withSpaces.ok, true);
  assert.equal(withSpaces.token, validHex);

  const withPrefixAndZw = normalizeAndValidateToken(`\u200BsessionToken=${validHex}/media/developer $`);
  assert.equal(withPrefixAndZw.ok, true);
  assert.equal(withPrefixAndZw.token, validHex);

  const onlyPrompt = normalizeAndValidateToken('/media/developer $');
  assert.equal(onlyPrompt.ok, false);

  const tooShort = normalizeAndValidateToken('abcdef123456');
  assert.equal(tooShort.ok, false);

  const nonHex = normalizeAndValidateToken('zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz');
  assert.equal(nonHex.ok, false);
});

test('OTP generation and constant-time string compare', () => {
  const code = generateOtpCode(8);
  assert.match(code, /^[A-Z2-9]{8}$/);
  assert.equal(timingSafeEqualStrings('secret', 'secret'), true);
  assert.equal(timingSafeEqualStrings('secret', 'secreT'), false);
  assert.equal(timingSafeEqualStrings('short', 'longer'), false);
});
