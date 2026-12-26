import test from 'node:test';
import assert from 'node:assert/strict';
import { encryptToken, computeTokenHint } from '../src/auth/crypto.js';
import {
  createSession,
  createUser,
  getSessionPublic,
  listUserLogs,
  updateSystemSettings,
} from '../src/db/repository.js';
import {
  computeBackoffSeconds,
  processSessionRenew,
  renewUserSessions,
  runScheduledRenew,
} from '../src/cron/renewer.js';
import { createTestEnv } from './helpers/mock-d1.js';

const TOK_OK = '1111111111111111111111111111111111111111111111111111111111111111';
const TOK_ERR = '2222222222222222222222222222222222222222222222222222222222222222';
const TOK_EXP = '3333333333333333333333333333333333333333333333333333333333333333';
const TOK_LOW = '4444444444444444444444444444444444444444444444444444444444444444';
const TOK_BLK = '5555555555555555555555555555555555555555555555555555555555555555';

async function seedSession(env, userId, name, token, nextRenewAt) {
  const enc = await encryptToken(env.MASTER_KEY, token);
  return createSession(env.DB, {
    user_id: userId,
    name,
    token_encrypted: enc.tokenEncrypted,
    token_iv: enc.tokenIv,
    token_hint: computeTokenHint(token),
    enabled: 1,
    renew_interval_hours: 24,
    next_renew_at: nextRenewAt,
  });
}

test('computeBackoffSeconds applies exponential backoff capped at 24h', () => {
  assert.equal(computeBackoffSeconds(1), 7200);
  assert.equal(computeBackoffSeconds(2), 14400);
  assert.equal(computeBackoffSeconds(3), 28800);
  assert.equal(computeBackoffSeconds(4), 57600);
  assert.equal(computeBackoffSeconds(5), 86400);
  assert.equal(computeBackoffSeconds(10), 86400);
});

test('runScheduledRenew handles mixed ok/error/expired, skips blocked users, notifies user and sends single Admin Digest', async () => {
  const { env, tgCalls } = createTestEnv();
  const now = 1790000000;

  const activeUser = await createUser(env.DB, {
    username: 'viewer1',
    role: 'user',
    status: 'active',
    telegram_chat_id: '111222',
    notify_on_success: 1,
  });

  const blockedUser = await createUser(env.DB, {
    username: 'banned1',
    role: 'user',
    status: 'blocked',
    telegram_chat_id: '333444',
  });

  const sOk = await seedSession(env, activeUser.id, 'TV OK', TOK_OK, now - 300);
  const sErr = await seedSession(env, activeUser.id, 'TV ERR', TOK_ERR, now - 200);
  const sExp = await seedSession(env, activeUser.id, 'TV EXP', TOK_EXP, now - 100);
  const sBlk = await seedSession(env, blockedUser.id, 'TV BLOCKED', TOK_BLK, now - 500);

  const mockFetch = async (url) => {
    if (url.includes(TOK_OK)) {
      if (url.includes('CheckDevModeSession')) {
        return new Response(JSON.stringify({ result: 'success', errorCode: '200', errorMsg: '96:00:00' }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: 'success', errorCode: '200', errorMsg: 'GNL' }), { status: 200 });
    }
    if (url.includes(TOK_ERR)) {
      return new Response('Internal Error', { status: 500 });
    }
    if (url.includes(TOK_EXP)) {
      return new Response(JSON.stringify({ result: 'fail', errorCode: 'ERROR_01', errorMsg: 'Session expired' }), { status: 200 });
    }
    throw new Error(`Unexpected fetch for ${url}`);
  };

  const summary = await runScheduledRenew(env, { now, fetchFn: mockFetch });
  assert.equal(summary.processed, 3);
  assert.equal(summary.ok, 1);
  assert.equal(summary.error, 1);
  assert.equal(summary.expired, 1);

  const okAfter = await getSessionPublic(env.DB, sOk.id);
  assert.equal(okAfter.last_status, 'ok');
  assert.equal(okAfter.last_remaining_hours, 96);
  assert.equal(okAfter.next_renew_at, now + 24 * 3600);

  const errAfter = await getSessionPublic(env.DB, sErr.id);
  assert.equal(errAfter.last_status, 'error');
  assert.equal(errAfter.fail_count, 1);
  assert.equal(errAfter.enabled, 1);
  assert.equal(errAfter.next_renew_at, now + computeBackoffSeconds(1));

  const expAfter = await getSessionPublic(env.DB, sExp.id);
  assert.equal(expAfter.last_status, 'expired');
  assert.equal(expAfter.enabled, 0, 'Expired session must be auto-disabled');
  assert.equal(expAfter.next_renew_at, now + 86400);

  const blkAfter = await getSessionPublic(env.DB, sBlk.id);
  assert.equal(blkAfter.last_status, 'unknown', 'Blocked user session must be skipped');

  // Verify Telegram notifications: success + error + expired for user, and ONE admin digest
  const userMsgs = tgCalls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === '111222');
  const adminMsgs = tgCalls.filter((c) => c.method === 'sendMessage' && c.body.chat_id === env.ADMIN_TELEGRAM_ID);
  assert.equal(userMsgs.length, 3);
  assert.equal(adminMsgs.length, 1, 'Admin must receive exactly one compact digest per cron run');
  assert.match(adminMsgs[0].body.text, /TV ERR/);
  assert.match(adminMsgs[0].body.text, /TV EXP/);

  // Ensure raw tokens never leaked into logs or Telegram messages
  const logs = await listUserLogs(env.DB, activeUser.id, null, 20);
  assert.equal(logs.length, 3);
  const serialized = JSON.stringify({ logs, tgCalls });
  for (const tok of [TOK_OK, TOK_ERR, TOK_EXP, TOK_BLK]) {
    assert.equal(serialized.includes(tok), false);
  }
});

test('cron respects cron_batch_size, alerts low remaining hours < 48h, and notifies error only on fail 1 and 3', async () => {
  const { env, tgCalls } = createTestEnv();
  const now = 1790001000;
  await updateSystemSettings(env.DB, { cron_batch_size: '2' });

  const user = await createUser(env.DB, {
    username: 'batchuser',
    role: 'user',
    status: 'active',
    telegram_chat_id: '555666',
    notify_on_success: 0,
  });

  const s1 = await seedSession(env, user.id, 'TV LOW', TOK_LOW, now - 300);
  const s2 = await seedSession(env, user.id, 'TV FAIL', TOK_ERR, now - 200);
  await seedSession(env, user.id, 'TV LATER', TOK_OK, now - 100);

  const mockFetch = async (url) => {
    if (url.includes(TOK_LOW)) {
      if (url.includes('CheckDevModeSession')) {
        return new Response(JSON.stringify({ result: 'success', errorCode: '200', errorMsg: '24:00:00' }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: 'success', errorCode: '200', errorMsg: 'GNL' }), { status: 200 });
    }
    return new Response('Bad Gateway', { status: 502 });
  };

  const run1 = await runScheduledRenew(env, { now, fetchFn: mockFetch });
  assert.equal(run1.processed, 2, 'Must respect cron_batch_size=2');

  // Low hours warning sent even with notify_on_success=0, and error alert sent for fail_count=1
  const userMsgs1 = tgCalls.filter((c) => c.body.chat_id === '555666');
  assert.equal(userMsgs1.length, 2);
  assert.ok(userMsgs1.some((m) => m.body.text.includes('SẮP HẾT')));
  assert.ok(userMsgs1.some((m) => m.body.text.includes('LỖI TỰ ĐỘNG RENEW')));

  // Simulate fail_count = 2 (no user alert expected) and fail_count = 3 (alert expected)
  tgCalls.length = 0;
  const { getSessionWithSecret } = await import('../src/db/repository.js');
  const failRow2 = await getSessionWithSecret(env.DB, s2.id);
  await processSessionRenew(env, failRow2, 'cron', { now: now + 10000, fetchFn: mockFetch });
  assert.equal(tgCalls.filter((c) => c.body.chat_id === '555666').length, 0);

  const failRow3 = await getSessionWithSecret(env.DB, s2.id);
  await processSessionRenew(env, failRow3, 'cron', { now: now + 30000, fetchFn: mockFetch });
  assert.equal(tgCalls.filter((c) => c.body.chat_id === '555666').length, 1);

  // Verify bulk renewUserSessions
  const bulk = await renewUserSessions(env, user.id, 'web', {
    now: now + 40000,
    fetchFn: async () => new Response(JSON.stringify({ result: 'success', errorCode: '200', errorMsg: 'GNL' }), { status: 200 }),
  });
  assert.equal(bulk.total, 3);
  assert.equal(bulk.ok, 3);
  assert.ok(s1.id > 0);
});
