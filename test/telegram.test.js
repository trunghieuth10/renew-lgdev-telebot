import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import {
  adminUpdateUser,
  createLinkToken,
  createUser,
  getUserById,
  listUserSessions,
} from '../src/db/repository.js';
import { escapeHtml } from '../src/telegram/templates.js';
import { createTestEnv } from './helpers/mock-d1.js';

const VALID_TOKEN = 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789';

async function sendWebhook(env, update, secret = env.TELEGRAM_WEBHOOK_SECRET) {
  const req = new Request('https://example.workers.dev/api/telegram/webhook', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(secret ? { 'X-Telegram-Bot-Api-Secret-Token': secret } : {}),
    },
    body: JSON.stringify(update),
  });
  return worker.fetch(req, env, {});
}

test('Telegram webhook rejects missing/invalid secret header with 401', async () => {
  const { env } = createTestEnv();
  const resNoHeader = await sendWebhook(env, { message: { chat: { id: 1 }, text: '/start' } }, '');
  assert.equal(resNoHeader.status, 401);

  const resWrong = await sendWebhook(env, { message: { chat: { id: 1 }, text: '/start' } }, 'wrong-secret');
  assert.equal(resWrong.status, 401);

  const resOk = await sendWebhook(env, { message: { chat: { id: 1 }, from: { username: 'hi' }, text: '/start' } });
  assert.equal(resOk.status, 200);
});

test('/add 2-step flow calls deleteMessage immediately on token message and escapes HTML in TV names', async () => {
  const { env, tgCalls } = createTestEnv();

  await sendWebhook(env, {
    message: { message_id: 1, chat: { id: 1001 }, from: { username: 'alice' }, text: '/start' },
  });
  await sendWebhook(env, {
    message: { message_id: 2, chat: { id: 1001 }, from: { username: 'alice' }, text: '/add' },
  });
  await sendWebhook(env, {
    message: { message_id: 3, chat: { id: 1001 }, from: { username: 'alice' }, text: '<script>alert(1)</script> LG' },
  });

  // Step 2: send invalid token first -> must still delete message!
  await sendWebhook(env, {
    message: { message_id: 4, chat: { id: 1001 }, from: { username: 'alice' }, text: 'not-a-valid-hex-token' },
  });
  assert.ok(
    tgCalls.some((c) => c.method === 'deleteMessage' && c.body.message_id === 4),
    'Invalid token message must still be deleted',
  );

  // Step 2: send token with spaces and /media/developer $ suffix -> auto-cleaned, deleted, and saved
  await sendWebhook(env, {
    message: {
      message_id: 5,
      chat: { id: 1001 },
      from: { username: 'alice' },
      text: ` ${VALID_TOKEN.slice(0, 20)} ${VALID_TOKEN.slice(20)}/media/developer $ `,
    },
  });
  assert.ok(
    tgCalls.some((c) => c.method === 'deleteMessage' && c.body.message_id === 5),
    'Valid token message must be deleted immediately',
  );

  const confirmMsg = tgCalls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.equal(confirmMsg.body.text.includes('<script>'), false);
  assert.ok(confirmMsg.body.text.includes('&lt;script&gt;'));
  assert.equal(confirmMsg.body.text.includes(VALID_TOKEN), false);

  // Verify /list escapes HTML too
  await sendWebhook(env, {
    message: { message_id: 6, chat: { id: 1001 }, from: { username: 'alice' }, text: '/list' },
  });
  const listMsg = tgCalls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.equal(listMsg.body.text.includes('<script>'), false);
  assert.ok(listMsg.body.text.includes('&lt;script&gt;'));
});

test('/start <OTP> links account cleanly including empty Telegram-only stub migration', async () => {
  const { env } = createTestEnv();

  // User created a web account first
  const webUser = await createUser(env.DB, {
    username: 'web_bob',
    email: 'bob@example.com',
    password_hash: 'pbkdf2$sha256$100000$AAAA$BBBB',
    role: 'user',
    status: 'active',
  });
  await createLinkToken(env.DB, 'ABCD2345', webUser.id, Math.floor(Date.now() / 1000) + 600);

  // User previously tapped /start on Telegram (creates empty stub)
  await sendWebhook(env, {
    message: { message_id: 10, chat: { id: 2002 }, from: { username: 'bob_tg' }, text: '/start' },
  });

  // Now links via OTP
  await sendWebhook(env, {
    message: { message_id: 11, chat: { id: 2002 }, from: { username: 'bob_tg' }, text: '/start ABCD2345' },
  });

  const updated = await getUserById(env.DB, webUser.id);
  assert.equal(updated.telegram_chat_id, '2002');
  assert.equal(updated.telegram_username, 'bob_tg');
});

test('Blocked user is prevented from executing commands and callbacks', async () => {
  const { env, tgCalls } = createTestEnv();
  const blocked = await createUser(env.DB, {
    username: 'badguy',
    role: 'user',
    status: 'blocked',
    telegram_chat_id: '3003',
  });

  await sendWebhook(env, {
    message: { message_id: 20, chat: { id: 3003 }, from: { username: 'badguy' }, text: '/add' },
  });
  assert.equal((await listUserSessions(env.DB, blocked.id)).length, 0);
  const lastMsg = tgCalls.filter((c) => c.method === 'sendMessage').at(-1);
  assert.match(lastMsg.body.text, /khóa/i);

  await sendWebhook(env, {
    callback_query: {
      id: 'cb1',
      from: { id: 3003, username: 'badguy' },
      message: { message_id: 21, chat: { id: 3003 } },
      data: 'nav:renew_all',
    },
  });
  const cbAnswer = tgCalls.filter((c) => c.method === 'answerCallbackQuery').at(-1);
  assert.equal(cbAnswer.body.show_alert, true);
});

test('Admin commands /approve, /block, /unblock, /broadcast work with RBAC', async () => {
  const { env, tgCalls } = createTestEnv();
  const u1 = await createUser(env.DB, {
    username: 'member1',
    role: 'user',
    status: 'pending',
    telegram_chat_id: '4001',
  });

  // Non-admin cannot run /admin or /broadcast
  await sendWebhook(env, {
    message: { message_id: 30, chat: { id: 4001 }, from: { username: 'member1' }, text: '/admin' },
  });
  await adminUpdateUser(env.DB, u1.id, { status: 'active' });
  await sendWebhook(env, {
    message: { message_id: 31, chat: { id: 4001 }, from: { username: 'member1' }, text: '/broadcast hi' },
  });
  assert.match(tgCalls.filter((c) => c.method === 'sendMessage').at(-1).body.text, /không có quyền/i);

  // Admin bootstraps via ADMIN_TELEGRAM_ID (900001) and approves/blocks/unblocks/broadcasts
  await adminUpdateUser(env.DB, u1.id, { status: 'pending' });
  await sendWebhook(env, {
    message: { message_id: 40, chat: { id: 900001 }, from: { username: 'boss' }, text: `/approve ${u1.id}` },
  });
  assert.equal((await getUserById(env.DB, u1.id)).status, 'active');

  await sendWebhook(env, {
    message: { message_id: 41, chat: { id: 900001 }, from: { username: 'boss' }, text: `/block ${u1.id}` },
  });
  assert.equal((await getUserById(env.DB, u1.id)).status, 'blocked');

  await sendWebhook(env, {
    message: { message_id: 42, chat: { id: 900001 }, from: { username: 'boss' }, text: `/unblock ${u1.id}` },
  });
  assert.equal((await getUserById(env.DB, u1.id)).status, 'active');

  tgCalls.length = 0;
  await sendWebhook(env, {
    message: { message_id: 43, chat: { id: 900001 }, from: { username: 'boss' }, text: '/broadcast Bảo trì <b>ngay</b>' },
  });
  const bcToUser = tgCalls.find((c) => c.method === 'sendMessage' && c.body.chat_id === '4001');
  assert.ok(bcToUser, 'Active linked user must receive broadcast');
  assert.ok(bcToUser.body.text.includes('&lt;b&gt;ngay&lt;/b&gt;'));
  assert.equal(escapeHtml('<script>x</script>'), '&lt;script&gt;x&lt;/script&gt;');
});
