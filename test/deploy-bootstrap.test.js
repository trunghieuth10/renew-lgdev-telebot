import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import worker from '../src/index.js';
import { getRawSetting } from '../src/db/repository.js';

function createEmptyMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');

  function makeStmt(sql, params = []) {
    return {
      bind(...nextParams) {
        return makeStmt(sql, nextParams);
      },
      async first() {
        const row = sqlite.prepare(sql).get(...params);
        return row ? { ...row } : null;
      },
      async all() {
        const rows = sqlite.prepare(sql).all(...params);
        return { success: true, results: rows.map((r) => ({ ...r })), meta: {} };
      },
      async run() {
        const info = sqlite.prepare(sql).run(...params);
        return {
          success: true,
          lastInsertRowid: Number(info.lastInsertRowid),
          changes: Number(info.changes),
          meta: {
            last_row_id: Number(info.lastInsertRowid),
            changes: Number(info.changes),
          },
        };
      },
    };
  }

  return {
    prepare: (sql) => makeStmt(sql),
    async batch(stmts) {
      sqlite.exec('BEGIN;');
      const out = [];
      try {
        for (const s of stmts) out.push(await s.run());
        sqlite.exec('COMMIT;');
        return out;
      } catch (err) {
        sqlite.exec('ROLLBACK;');
        throw err;
      }
    },
    async exec(sql) {
      sqlite.exec(sql);
      return { success: true };
    },
  };
}

test('healthz returns 503 without DB and auto-bootstraps schema with ?deep=1', async () => {
  const noDbRes = await worker.fetch(new Request('https://renew.example.com/healthz?deep=1'), {}, {});
  assert.equal(noDbRes.status, 503);
  const noDbJson = await noDbRes.json();
  assert.equal(noDbJson.reason, 'MISSING_DB_BINDING');

  const emptyDb = createEmptyMockD1();
  const deepRes = await worker.fetch(
    new Request('https://renew.example.com/healthz?deep=1'),
    { DB: emptyDb },
    {},
  );
  assert.equal(deepRes.status, 200);
  const deepJson = await deepRes.json();
  assert.equal(deepJson.ok, true);
  assert.equal(deepJson.schema_ok, true);
  assert.equal(deepJson.service, 'renew-lgdev-telebot');
});

test('zero-env-var bootstrap: auto MASTER_KEY, register admin, 1-click Telegram sync, no secret leaks, webhook verified', async () => {
  const emptyDb = createEmptyMockD1();
  const tgCalls = [];
  let capturedWebhookSecret = '';

  const env = {
    DB: emptyDb,
    __telegramFetch: async (url, init) => {
      const method = String(url).split('/').pop();
      const body = init?.body ? JSON.parse(init.body) : {};
      tgCalls.push({ method, body });
      if (method === 'getMe') {
        return new Response(
          JSON.stringify({ ok: true, result: { username: 'lg_dev_test_bot' } }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (method === 'setWebhook') {
        capturedWebhookSecret = body.secret_token || '';
        return new Response(JSON.stringify({ ok: true, result: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      if (method === 'setMyCommands') {
        return new Response(JSON.stringify({ ok: true, result: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    },
  };

  // Register first user with zero secrets configured in env
  const regRes = await worker.fetch(
    new Request('https://renew.example.com/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'owner', password: 'password123' }),
    }),
    env,
    {},
  );
  assert.equal(regRes.status, 201);
  const regJson = await regRes.json();
  assert.equal(regJson.user.role, 'admin');
  const cookie = (regRes.headers.get('Set-Cookie') || '').split(';')[0];

  // Ensure MASTER_KEY was auto-generated and saved in D1
  const autoKey = await getRawSetting(emptyDb, 'auto_master_key');
  assert.ok(autoKey && autoKey.length >= 32, 'auto_master_key must be persisted in D1');

  // Create a session using auto-generated MASTER_KEY
  const rawTvToken = '9999999999999999999999999999999999999999999999999999999999999999';
  const sessRes = await worker.fetch(
    new Request('https://renew.example.com/api/sessions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ name: 'LG OLED', token: rawTvToken }),
    }),
    env,
    {},
  );
  assert.equal(sessRes.status, 201);

  // Sync Telegram Bot 1-Click from Web Admin
  const fakeBotToken = '999999:SUPER_SECRET_BOT_TOKEN_ABC';
  const syncRes = await worker.fetch(
    new Request('https://renew.example.com/api/admin/telegram/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ bot_token: fakeBotToken, admin_telegram_id: '777888' }),
    }),
    env,
    {},
  );
  assert.equal(syncRes.status, 200);
  const syncJson = await syncRes.json();
  assert.equal(syncJson.ok, true);
  assert.equal(syncJson.bot_username, 'lg_dev_test_bot');
  assert.equal(syncJson.webhook_synced, true);
  assert.equal(syncJson.commands_synced, true);
  assert.ok(capturedWebhookSecret.length >= 32);

  // Verify settings and telegram config endpoints never leak secrets
  const [settingsRes, tgConfigRes] = await Promise.all([
    worker.fetch(
      new Request('https://renew.example.com/api/admin/settings', { headers: { Cookie: cookie } }),
      env,
      {},
    ),
    worker.fetch(
      new Request('https://renew.example.com/api/admin/telegram/config', { headers: { Cookie: cookie } }),
      env,
      {},
    ),
  ]);
  const settingsText = await settingsRes.text();
  const tgConfigText = await tgConfigRes.text();
  for (const text of [settingsText, tgConfigText, JSON.stringify(syncJson)]) {
    assert.equal(text.includes(fakeBotToken), false, 'Bot token must never leak');
    assert.equal(text.includes(capturedWebhookSecret), false, 'Webhook secret must never leak');
    assert.equal(text.includes(autoKey), false, 'auto_master_key must never leak');
  }

  // Verify stored token in D1 is encrypted (not plaintext)
  const storedBotEnc = await getRawSetting(emptyDb, 'telegram_bot_token_enc');
  assert.ok(storedBotEnc && !storedBotEnc.includes(fakeBotToken));

  // Verify webhook authenticates against the D1-stored encrypted secret
  const badHook = await worker.fetch(
    new Request('https://renew.example.com/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Bot-Api-Secret-Token': 'invalid-secret',
      },
      body: JSON.stringify({ message: { chat: { id: 777888 }, text: '/start' } }),
    }),
    env,
    {},
  );
  assert.equal(badHook.status, 401);

  const okHook = await worker.fetch(
    new Request('https://renew.example.com/api/telegram/webhook', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Telegram-Bot-Api-Secret-Token': capturedWebhookSecret,
      },
      body: JSON.stringify({ message: { chat: { id: 777888 }, from: { username: 'boss' }, text: '/start' } }),
    }),
    env,
    {},
  );
  assert.equal(okHook.status, 200);
  assert.ok(tgCalls.some((c) => c.method === 'sendMessage' && c.body.chat_id === '777888'));
});
