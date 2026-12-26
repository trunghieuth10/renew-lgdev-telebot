import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { createUser, getUserById, listUserSessions, updateUserTelegramLink } from '../src/db/repository.js';
import { decryptBackupPayload, encryptBackupPayload } from '../src/db/backup.js';
import { validateS3Endpoint } from '../src/db/s3.js';
import { createTestEnv } from './helpers/mock-d1.js';

function extractCookie(response) {
  return (response.headers.get('Set-Cookie') || '').split(';')[0];
}

async function apiCall(env, path, { method = 'GET', body = undefined, cookie = '' } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const req = new Request(`https://renew.example.com${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env, {});
  const text = await res.text();
  let json = {};
  try {
    json = JSON.parse(text);
  } catch {
    json = {};
  }
  return { res, json, text };
}

test('Admin Telegram ID links to existing Web Admin (no duplicate user) and revokes old Telegram admin role when cleared', async () => {
  const { env, tgCalls } = createTestEnv({
    ADMIN_TELEGRAM_ID: '',
    TELEGRAM_BOT_TOKEN: '',
    TELEGRAM_WEBHOOK_SECRET: '',
    __telegramFetch: async (url, init) => {
      const method = String(url).split('/').pop();
      const body = init?.body ? JSON.parse(init.body) : {};
      tgCalls.push({ method, body });
      if (method === 'getMe') {
        return new Response(JSON.stringify({ ok: true, result: { username: 'lg_sync_bot' } }), { status: 200 });
      }
      return new Response(JSON.stringify({ ok: true, result: true }), { status: 200 });
    },
  });

  // 1. Register Web Admin (#1)
  const regAdmin = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'admin', password: 'password123' },
  });
  assert.equal(regAdmin.res.status, 201);
  const adminCookie = extractCookie(regAdmin.res);
  const adminId = regAdmin.json.user.id;

  // 2. Sync Telegram Bot with admin_telegram_id = 554395315 (should link directly to #1 admin!)
  const sync1 = await apiCall(env, '/api/admin/telegram/sync', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      bot_token: '123456:FAKE_BOT_TOKEN_FOR_TEST',
      admin_telegram_id: '554395315',
      link_current_admin: true,
    },
  });
  assert.equal(sync1.res.status, 200);
  assert.equal(sync1.json.admin_linked_user.id, adminId);

  const webAdminAfter = await getUserById(env.DB, adminId);
  assert.equal(webAdminAfter.telegram_chat_id, '554395315');

  // 3. Create another user (#2) who holds admin role via Telegram ID 888999
  const tgAdmin = await createUser(env.DB, {
    username: 'tg_other',
    role: 'admin',
    status: 'active',
    telegram_chat_id: '888999',
  });
  await updateUserTelegramLink(env.DB, adminId, null, null); // unlink #1 so we test switching admin ID to #2 then clearing

  const sync2 = await apiCall(env, '/api/admin/telegram/sync', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      admin_telegram_id: '888999',
      link_current_admin: false,
    },
  });
  assert.equal(sync2.res.status, 200);

  // Clear admin_telegram_id -> #2 must be demoted to role='user' automatically!
  const sync3 = await apiCall(env, '/api/admin/telegram/sync', {
    method: 'POST',
    cookie: adminCookie,
    body: {
      admin_telegram_id: '',
      link_current_admin: false,
    },
  });
  assert.equal(sync3.res.status, 200);
  assert.equal(sync3.json.demoted_user.id, tgAdmin.id);

  const oldAdminAfter = await getUserById(env.DB, tgAdmin.id);
  assert.equal(oldAdminAfter.role, 'user', 'Old Telegram admin must be demoted when admin_telegram_id is cleared');
  assert.equal(oldAdminAfter.status, 'active', 'Account remains active as normal user');
});

test('Unlimited quota (-1) allows creating unlimited sessions and Telegram /nangcap & /role work', async () => {
  const { env } = createTestEnv();

  const regAdmin = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'boss', password: 'password123' },
  });
  const adminCookie = extractCookie(regAdmin.res);

  const regUser = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'vipuser', password: 'password123' },
  });
  const userCookie = extractCookie(regUser.res);
  const userId = regUser.json.user.id;

  // Grant unlimited quota (-1) via Admin API
  const patchRes = await apiCall(env, `/api/admin/users/${userId}`, {
    method: 'PATCH',
    cookie: adminCookie,
    body: { max_sessions: -1 },
  });
  assert.equal(patchRes.res.status, 200);
  assert.equal(patchRes.json.user.max_sessions, -1);

  // Create 6 sessions (exceeds default 5)
  for (let i = 1; i <= 6; i += 1) {
    const tok = String(i).repeat(64);
    const created = await apiCall(env, '/api/sessions', {
      method: 'POST',
      cookie: userCookie,
      body: { name: `TV ${i}`, token: tok },
    });
    assert.equal(created.res.status, 201, `Session ${i} must succeed with unlimited quota`);
  }
  assert.equal((await listUserSessions(env.DB, userId)).length, 6);

  // Test Telegram /nangcap & /role by bootstrap admin (900001)
  const hook = (text) =>
    worker.fetch(
      new Request('https://renew.example.com/api/telegram/webhook', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Telegram-Bot-Api-Secret-Token': env.TELEGRAM_WEBHOOK_SECRET,
        },
        body: JSON.stringify({
          message: { message_id: 1, chat: { id: 900001 }, from: { username: 'boss_tg' }, text },
        }),
      }),
      env,
      {},
    );

  await hook(`/nangcap ${userId} 12`);
  assert.equal((await getUserById(env.DB, userId)).max_sessions, 12);

  await hook(`/nangcap ${userId} unlimited`);
  assert.equal((await getUserById(env.DB, userId)).max_sessions, -1);

  await hook(`/role ${userId} admin`);
  assert.equal((await getUserById(env.DB, userId)).role, 'admin');

  await hook(`/role ${userId} user`);
  assert.equal((await getUserById(env.DB, userId)).role, 'user');
});

test('Encrypted backup export/restore preserves users, sessions, and Telegram config; rejects wrong password', async () => {
  const { env } = createTestEnv();

  const reg = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'owner', password: 'password123' },
  });
  const cookie = extractCookie(reg.res);
  const ownerId = reg.json.user.id;

  const tvTok = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';
  await apiCall(env, '/api/sessions', {
    method: 'POST',
    cookie,
    body: { name: 'LG C3', token: tvTok },
  });

  // Encrypt export
  const exportRes = await apiCall(env, '/api/admin/backup/export', {
    method: 'POST',
    cookie,
    body: { password: 'BackupPassword123', include_logs: true },
  });
  assert.equal(exportRes.res.status, 200);
  assert.equal(exportRes.json.encrypted, true);
  assert.equal(exportRes.text.includes('LG C3'), false, 'Encrypted backup must hide plaintext data');

  // Wrong password must fail
  const badRestore = await apiCall(env, '/api/admin/backup/restore', {
    method: 'POST',
    cookie,
    body: { backup: exportRes.json, password: 'WrongPassword!' },
  });
  assert.equal(badRestore.res.status, 400);

  // Delete session then restore from encrypted backup
  const sessionsBefore = await listUserSessions(env.DB, ownerId);
  assert.equal(sessionsBefore.length, 1);
  await apiCall(env, `/api/sessions/${sessionsBefore[0].id}`, { method: 'DELETE', cookie });
  assert.equal((await listUserSessions(env.DB, ownerId)).length, 0);

  const okRestore = await apiCall(env, '/api/admin/backup/restore', {
    method: 'POST',
    cookie,
    body: { backup: exportRes.json, password: 'BackupPassword123' },
  });
  assert.equal(okRestore.res.status, 200);
  assert.equal((await listUserSessions(env.DB, ownerId)).length, 1);
  assert.equal((await listUserSessions(env.DB, ownerId))[0].name, 'LG C3');

  // Helper roundtrip
  const envPlain = await encryptBackupPayload({ hello: 'world' }, '');
  assert.deepEqual(await decryptBackupPayload(envPlain), { hello: 'world' });
});

test('R2/S3 SSRF guards, encrypted config, backup upload, list, restore, and delete work cleanly', async () => {
  assert.throws(() => validateS3Endpoint('http://example.com'));
  assert.throws(() => validateS3Endpoint('https://127.0.0.1'));
  assert.throws(() => validateS3Endpoint('https://169.254.169.254'));
  assert.equal(validateS3Endpoint('https://acct.r2.cloudflarestorage.com/'), 'https://acct.r2.cloudflarestorage.com');

  const store = new Map();
  const mockS3Fetch = async (url, init) => {
    const u = new URL(url);
    const method = (init?.method || 'GET').toUpperCase();
    if (method === 'PUT') {
      const key = u.pathname.replace(/^\/my-bucket\//, '');
      const text = new TextDecoder().decode(init.body);
      store.set(key, text);
      return new Response('', { status: 200 });
    }
    if (method === 'GET' && u.searchParams.get('list-type') === '2') {
      const itemsXml = [...store.entries()]
        .map(
          ([k, v]) =>
            `<Contents><Key>${k}</Key><Size>${v.length}</Size><LastModified>2026-12-26T10:00:00.000Z</LastModified></Contents>`,
        )
        .join('');
      return new Response(
        `<?xml version="1.0"?><ListBucketResult><IsTruncated>false</IsTruncated>${itemsXml}</ListBucketResult>`,
        { status: 200, headers: { 'Content-Type': 'application/xml' } },
      );
    }
    if (method === 'GET') {
      const key = u.pathname.replace(/^\/my-bucket\//, '');
      if (!store.has(key)) return new Response('Not Found', { status: 404 });
      return new Response(store.get(key), { status: 200 });
    }
    if (method === 'DELETE') {
      const key = u.pathname.replace(/^\/my-bucket\//, '');
      store.delete(key);
      return new Response(null, { status: 204 });
    }
    return new Response('Method Not Allowed', { status: 405 });
  };

  const { env } = createTestEnv({ __s3Fetch: mockS3Fetch });
  const reg = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'admin', password: 'password123' },
  });
  const cookie = extractCookie(reg.res);

  // Save R2 config
  const cfgRes = await apiCall(env, '/api/admin/backup/r2/config', {
    method: 'PATCH',
    cookie,
    body: {
      enabled: true,
      endpoint: 'https://acct.r2.cloudflarestorage.com',
      bucket: 'my-bucket',
      region: 'auto',
      prefix: 'webos-backups/',
      access_key_id: 'AKIAIOSFODNN7EXAMPLE',
      secret_access_key: 'SUPER_SECRET_R2_KEY_123456',
      backup_password: 'R2BackupPassword99',
      max_backups: 2,
      schedule_interval_hours: 24,
    },
  });
  assert.equal(cfgRes.res.status, 200);
  assert.equal(cfgRes.text.includes('SUPER_SECRET_R2_KEY_123456'), false, 'Secret key must never leak');
  assert.equal(cfgRes.text.includes('R2BackupPassword99'), false, 'Backup password must never leak');

  // Run backup now
  const runRes = await apiCall(env, '/api/admin/backup/r2/run', { method: 'POST', cookie });
  assert.equal(runRes.res.status, 200);
  assert.equal(runRes.json.ok, true);
  assert.equal(store.size, 1);

  const listRes = await apiCall(env, '/api/admin/backup/r2/list', { cookie });
  assert.equal(listRes.res.status, 200);
  assert.equal(listRes.json.items.length, 1);
  const key = listRes.json.items[0].key;

  // Restore from R2 using saved backup password
  const restoreRes = await apiCall(env, '/api/admin/backup/r2/restore', {
    method: 'POST',
    cookie,
    body: { key },
  });
  assert.equal(restoreRes.res.status, 200);
  assert.equal(restoreRes.json.ok, true);

  // Delete from R2
  const delRes = await apiCall(env, '/api/admin/backup/r2/object', {
    method: 'DELETE',
    cookie,
    body: { key },
  });
  assert.equal(delRes.res.status, 200);
  assert.equal(store.size, 0);
});

test('Log retention settings, max row cap pruning, user-scoped DELETE /api/logs, and admin prune/clear work properly', async () => {
  const { env } = createTestEnv();
  const { insertRenewLog, countAllLogs } = await import('../src/db/repository.js');

  const regAdmin = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'logadmin', password: 'password123' },
  });
  const adminCookie = extractCookie(regAdmin.res);
  const adminId = regAdmin.json.user.id;

  const regUser = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'loguser', password: 'password123' },
  });
  const userCookie = extractCookie(regUser.res);
  const userId = regUser.json.user.id;

  // Validate bounds in PATCH /api/admin/settings
  const badDays = await apiCall(env, '/api/admin/settings', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { log_retention_days: 999 },
  });
  assert.equal(badDays.res.status, 400);

  const badCap = await apiCall(env, '/api/admin/settings', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { log_max_rows: 10 },
  });
  assert.equal(badCap.res.status, 400);

  const goodSettings = await apiCall(env, '/api/admin/settings', {
    method: 'PATCH',
    cookie: adminCookie,
    body: { log_retention_days: 7, log_max_rows: 100 },
  });
  assert.equal(goodSettings.res.status, 200);
  assert.equal(goodSettings.json.settings.log_retention_days, '7');
  assert.equal(goodSettings.json.settings.log_max_rows, '100');

  const now = Math.floor(Date.now() / 1000);
  // Insert 2 old logs (>7 days), 105 recent admin logs, and 3 recent user logs
  await insertRenewLog(env.DB, { user_id: adminId, trigger_type: 'cron', action: 'renew', result_code: '200', message: 'old1', created_at: now - 10 * 86400 });
  await insertRenewLog(env.DB, { user_id: adminId, trigger_type: 'cron', action: 'renew', result_code: '200', message: 'old2', created_at: now - 8 * 86400 });
  for (let i = 0; i < 105; i += 1) {
    await insertRenewLog(env.DB, { user_id: adminId, trigger_type: 'cron', action: 'renew', result_code: '200', message: `a${i}`, created_at: now - 60 + i });
  }
  for (let i = 0; i < 3; i += 1) {
    await insertRenewLog(env.DB, { user_id: userId, trigger_type: 'web', action: 'renew', result_code: '200', message: `u${i}`, created_at: now + 100 + i });
  }
  assert.equal(await countAllLogs(env.DB), 110);

  // Admin prune removes 2 old + 8 exceeding 100 -> leaves 100
  const pruneRes = await apiCall(env, '/api/admin/logs/prune', { method: 'POST', cookie: adminCookie });
  assert.equal(pruneRes.res.status, 200);
  assert.equal(pruneRes.json.deleted_by_age, 2);
  assert.equal(pruneRes.json.deleted_by_cap, 8);
  assert.equal(pruneRes.json.remaining, 100);

  // User clears only their own logs (3 rows), leaving admin's 97 rows untouched
  const delUserLogs = await apiCall(env, '/api/logs', { method: 'DELETE', cookie: userCookie });
  assert.equal(delUserLogs.res.status, 200);
  assert.equal(delUserLogs.json.deleted, 3);
  assert.equal(await countAllLogs(env.DB), 97);

  // Non-admin cannot clear all logs or call admin prune
  assert.equal((await apiCall(env, '/api/admin/logs', { method: 'DELETE', cookie: userCookie })).res.status, 403);
  assert.equal((await apiCall(env, '/api/admin/logs/prune', { method: 'POST', cookie: userCookie })).res.status, 403);

  // Admin clears all remaining logs
  const clearAllRes = await apiCall(env, '/api/admin/logs', { method: 'DELETE', cookie: adminCookie });
  assert.equal(clearAllRes.res.status, 200);
  assert.equal(clearAllRes.json.deleted, 97);
  assert.equal(clearAllRes.json.remaining, 0);
  assert.equal(await countAllLogs(env.DB), 0);
});
