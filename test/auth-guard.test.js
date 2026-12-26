import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';
import { adminUpdateUser, updateSystemSettings } from '../src/db/repository.js';
import { renderAdminPage, renderDashboardPage, renderLoginPage } from '../src/web/pages.js';
import { createTestEnv } from './helpers/mock-d1.js';

const TOK_A = 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const TOK_B = 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const TOK_C = 'cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc';

function extractCookie(response) {
  const raw = response.headers.get('Set-Cookie') || '';
  return raw.split(';')[0];
}

async function apiCall(env, path, { method = 'GET', body = undefined, cookie = '' } = {}) {
  const headers = {};
  if (cookie) headers.Cookie = cookie;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const req = new Request(`https://example.workers.dev${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const res = await worker.fetch(req, env, {});
  const json = await res.json().catch(() => ({}));
  return { res, json };
}

test('Web API enforces RBAC, ownership isolation, max_sessions, duplicate token, cooldown, blocked & pending checks', async () => {
  const { env } = createTestEnv({
    __lgFetch: async (url) => {
      if (url.includes('CheckDevModeSession')) {
        return new Response(JSON.stringify({ result: 'success', errorCode: '200', errorMsg: '100:00:00' }), { status: 200 });
      }
      return new Response(JSON.stringify({ result: 'success', errorCode: '200', errorMsg: 'GNL' }), { status: 200 });
    },
  });

  // First registered user becomes admin
  const regAdmin = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'admin1', email: 'admin@example.com', password: 'password123' },
  });
  assert.equal(regAdmin.res.status, 201);
  assert.equal(regAdmin.json.user.role, 'admin');
  const adminCookie = extractCookie(regAdmin.res);
  assert.ok(adminCookie.includes('webos_session='));

  // Set default max_sessions = 2 for new users
  await updateSystemSettings(env.DB, { default_max_sessions: '2' });

  // Register user1 and user2
  const regU1 = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'user1', email: 'u1@example.com', password: 'password123' },
  });
  assert.equal(regU1.res.status, 201);
  assert.equal(regU1.json.user.role, 'user');
  const u1Cookie = extractCookie(regU1.res);

  const regU2 = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'user2', email: 'u2@example.com', password: 'password123' },
  });
  assert.equal(regU2.res.status, 201);
  const u2Cookie = extractCookie(regU2.res);

  // User1 creates 1st session -> no secret fields returned
  const s1Create = await apiCall(env, '/api/sessions', {
    method: 'POST',
    cookie: u1Cookie,
    body: { name: 'LG C2', token: TOK_A },
  });
  assert.equal(s1Create.res.status, 201);
  assert.equal(s1Create.json.session.token_encrypted, undefined);
  assert.equal(s1Create.json.session.token_iv, undefined);
  assert.equal(s1Create.json.session.token_hint, 'aaaa...aaaa');
  const s1Id = s1Create.json.session.id;

  // Duplicate token rejected (409)
  const dupCreate = await apiCall(env, '/api/sessions', {
    method: 'POST',
    cookie: u1Cookie,
    body: { name: 'Duplicate TV', token: TOK_A },
  });
  assert.equal(dupCreate.res.status, 409);

  // User1 creates 2nd session -> reaches max_sessions=2
  const s2Create = await apiCall(env, '/api/sessions', {
    method: 'POST',
    cookie: u1Cookie,
    body: { name: 'LG G3', token: TOK_B },
  });
  assert.equal(s2Create.res.status, 201);

  // 3rd session exceeds quota (403)
  const s3Create = await apiCall(env, '/api/sessions', {
    method: 'POST',
    cookie: u1Cookie,
    body: { name: 'LG B3', token: TOK_C },
  });
  assert.equal(s3Create.res.status, 403);

  // User2 cannot read/patch/renew/delete User1's session
  assert.equal((await apiCall(env, `/api/sessions/${s1Id}`, { method: 'PATCH', cookie: u2Cookie, body: { name: 'Hack' } })).res.status, 403);
  assert.equal((await apiCall(env, `/api/sessions/${s1Id}/renew`, { method: 'POST', cookie: u2Cookie })).res.status, 403);
  assert.equal((await apiCall(env, `/api/sessions/${s1Id}`, { method: 'DELETE', cookie: u2Cookie })).res.status, 403);
  assert.equal((await apiCall(env, '/api/admin/overview', { cookie: u1Cookie })).res.status, 403);

  // Manual renew cooldown enforced for normal user, bypassed by admin
  const firstRenew = await apiCall(env, `/api/sessions/${s1Id}/renew`, { method: 'POST', cookie: u1Cookie });
  assert.equal(firstRenew.res.status, 200);
  const secondRenew = await apiCall(env, `/api/sessions/${s1Id}/renew`, { method: 'POST', cookie: u1Cookie });
  assert.equal(secondRenew.res.status, 429);

  const adminForce = await apiCall(env, `/api/admin/sessions/${s1Id}/renew`, { method: 'POST', cookie: adminCookie });
  assert.equal(adminForce.res.status, 200);
  assert.equal(adminForce.json.result.status, 'ok');

  // Bulk renew cooldown enforced
  const bulk1 = await apiCall(env, '/api/sessions/renew-all', { method: 'POST', cookie: u1Cookie });
  assert.equal(bulk1.res.status, 200);
  const bulk2 = await apiCall(env, '/api/sessions/renew-all', { method: 'POST', cookie: u1Cookie });
  assert.equal(bulk2.res.status, 429);

  // Blocked user gets 403 and cleared cookie
  await adminUpdateUser(env.DB, regU2.json.user.id, { status: 'blocked' });
  const blkMe = await apiCall(env, '/api/me', { cookie: u2Cookie });
  assert.equal(blkMe.res.status, 403);
  assert.match(blkMe.res.headers.get('Set-Cookie') || '', /Max-Age=0/);

  // Pending user gets 403
  await updateSystemSettings(env.DB, { require_admin_approval: '1' });
  const regU3 = await apiCall(env, '/api/auth/register', {
    method: 'POST',
    body: { username: 'pending3', password: 'password123' },
  });
  assert.equal(regU3.res.status, 201);
  assert.equal(regU3.json.pending, true);
  const loginU3 = await apiCall(env, '/api/auth/login', {
    method: 'POST',
    body: { identifier: 'pending3', password: 'password123' },
  });
  assert.equal(loginU3.res.status, 403);

  // Admin can list all users/sessions and trigger settings update
  const overview = await apiCall(env, '/api/admin/overview', { cookie: adminCookie });
  assert.equal(overview.res.status, 200);
  assert.equal(overview.json.stats.users.total, 4);
});

test('SSR HTML pages render cleanly and inline scripts are syntactically valid', () => {
  const pages = [
    renderLoginPage(),
    renderDashboardPage({ id: 1, username: 'admin', role: 'admin' }),
    renderAdminPage({ id: 1, username: 'admin', role: 'admin' }),
  ];

  for (const html of pages) {
    assert.ok(html.includes('<!DOCTYPE html>'));
    assert.ok(html.includes('<h1'));
    const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
    assert.ok(scripts.length >= 1);
    for (const match of scripts) {
      assert.doesNotThrow(() => new Function(match[1]), 'Inline script must have valid JS syntax');
    }
    const combinedScript = scripts.map((m) => m[1]).join('\n');
    const definedFns = new Set([...combinedScript.matchAll(/\bfunction\s+([a-zA-Z_$][a-zA-Z0-9_$]*)\s*\(/g)].map((m) => m[1]));
    const handlerRefs = [...html.matchAll(/\bon(?:click|submit|change)="([a-zA-Z_$][a-zA-Z0-9_$]*)\(/g)].map((m) => m[1]);
    for (const fnName of handlerRefs) {
      assert.ok(definedFns.has(fnName), `Inline handler ${fnName}() must be defined in page script`);
    }
  }
});
