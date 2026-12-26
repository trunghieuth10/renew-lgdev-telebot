import test from 'node:test';
import assert from 'node:assert/strict';
import {
  checkDevModeSession,
  parseRemainingHours,
  resetDevModeSession,
} from '../src/lg/devmode.js';

const RAW_TOKEN = 'deadbeef0123456789abcdef0123456789abcdef0123456789abcdef12345678';

test('resetDevModeSession classifies ok response', async () => {
  const res = await resetDevModeSession(RAW_TOKEN, {
    fetchFn: async (url) => {
      assert.ok(url.includes('ResetDevModeSession.dev'));
      return new Response(
        JSON.stringify({ result: 'success', errorCode: '200', errorMsg: 'GNL' }),
        { status: 200 },
      );
    },
  });
  assert.equal(res.status, 'ok');
  assert.equal(res.httpStatus, 200);
  assert.equal(res.resultCode, '200');
  assert.equal(res.message.includes(RAW_TOKEN), false);
});

test('resetDevModeSession classifies expired response and scrubs raw token', async () => {
  const res = await resetDevModeSession(RAW_TOKEN, {
    fetchFn: async () =>
      new Response(
        JSON.stringify({
          result: 'fail',
          errorCode: 'ERROR_01',
          errorMsg: `Invalid sessionToken=${RAW_TOKEN} expired`,
        }),
        { status: 200 },
      ),
  });
  assert.equal(res.status, 'expired');
  assert.equal(res.resultCode, 'ERROR_01');
  assert.equal(res.message.includes(RAW_TOKEN), false, 'Raw token must never appear in error message');
});

test('resetDevModeSession classifies HTTP 500 and timeout as error without leaking token', async () => {
  const res500 = await resetDevModeSession(RAW_TOKEN, {
    fetchFn: async () =>
      new Response(`Server error for ${RAW_TOKEN}`, { status: 500 }),
  });
  assert.equal(res500.status, 'error');
  assert.equal(res500.httpStatus, 500);
  assert.equal(res500.resultCode, 'HTTP_500');
  assert.equal(res500.message.includes(RAW_TOKEN), false);

  const resTimeout = await resetDevModeSession(RAW_TOKEN, {
    fetchFn: async () => {
      const err = new Error(`Request timed out https://developer.lge.com/secure/ResetDevModeSession.dev?sessionToken=${RAW_TOKEN}`);
      err.name = 'TimeoutError';
      throw err;
    },
  });
  assert.equal(resTimeout.status, 'error');
  assert.equal(resTimeout.resultCode, 'TIMEOUT');
  assert.equal(resTimeout.message.includes(RAW_TOKEN), false);
});

test('checkDevModeSession parses HH:MM:SS, numeric hours, and tolerates missing fields', async () => {
  assert.equal(parseRemainingHours({ errorMsg: '49:30:00' }), 49.5);
  assert.equal(parseRemainingHours({ remainingHours: 12.25 }), 12.25);
  assert.equal(parseRemainingHours({ errorMsg: '3 days remaining' }), 72);
  assert.equal(parseRemainingHours({ errorMsg: 'GNL' }), null);
  assert.equal(parseRemainingHours(null), null);

  const checkOk = await checkDevModeSession(RAW_TOKEN, {
    fetchFn: async () =>
      new Response(
        JSON.stringify({ result: 'success', errorCode: '200', errorMsg: '72:00:00' }),
        { status: 200 },
      ),
  });
  assert.equal(checkOk.status, 'ok');
  assert.equal(checkOk.remainingHours, 72);
  assert.equal(checkOk.message.includes(RAW_TOKEN), false);

  const checkMissing = await checkDevModeSession(RAW_TOKEN, {
    fetchFn: async () => new Response(JSON.stringify({ result: 'success' }), { status: 200 }),
  });
  assert.equal(checkMissing.status, 'ok');
  assert.equal(checkMissing.remainingHours, null);
});
