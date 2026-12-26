import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MIGRATION_PATH = path.resolve(__dirname, '../../migrations/0001_init.sql');
const MIGRATION_SQL = fs.readFileSync(MIGRATION_PATH, 'utf8');

function assertNoUndefined(params) {
  for (let i = 0; i < params.length; i += 1) {
    if (params[i] === undefined) {
      throw new TypeError(`D1 mock: bind parameter at index ${i} is undefined`);
    }
  }
}

class MockD1Statement {
  constructor(sqlite, sql, params = []) {
    this.sqlite = sqlite;
    this.sql = sql;
    this.params = params;
  }

  bind(...params) {
    assertNoUndefined(params);
    return new MockD1Statement(this.sqlite, this.sql, params);
  }

  async first(column) {
    const stmt = this.sqlite.prepare(this.sql);
    const row = stmt.get(...this.params);
    if (!row) return null;
    const plain = { ...row };
    if (column) return plain[column] ?? null;
    return plain;
  }

  async all() {
    const stmt = this.sqlite.prepare(this.sql);
    const rows = stmt.all(...this.params);
    return {
      success: true,
      results: rows.map((r) => ({ ...r })),
      meta: {},
    };
  }

  async run() {
    const stmt = this.sqlite.prepare(this.sql);
    const info = stmt.run(...this.params);
    return {
      success: true,
      lastInsertRowid: Number(info.lastInsertRowid),
      changes: Number(info.changes),
      meta: {
        last_row_id: Number(info.lastInsertRowid),
        changes: Number(info.changes),
      },
    };
  }
}

export function createMockD1() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = ON;');
  sqlite.exec(MIGRATION_SQL);

  return {
    _sqlite: sqlite,
    prepare(sql) {
      return new MockD1Statement(sqlite, sql);
    },
    async batch(statements) {
      sqlite.exec('BEGIN;');
      const results = [];
      try {
        for (const st of statements) {
          results.push(await st.run());
        }
        sqlite.exec('COMMIT;');
        return results;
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

export function createTestEnv(overrides = {}) {
  const tgCalls = [];
  const defaultTgFetch = async (url, init) => {
    const method = String(url).split('/').pop();
    const body = init?.body ? JSON.parse(init.body) : {};
    tgCalls.push({ method, body });
    return new Response(
      JSON.stringify({ ok: true, result: { message_id: tgCalls.length } }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  const env = {
    DB: createMockD1(),
    MASTER_KEY: Buffer.alloc(32, 0x42).toString('base64'),
    SESSION_SECRET: 'test-session-secret-key-at-least-32-chars',
    TELEGRAM_BOT_TOKEN: '123456:TEST_BOT_TOKEN_SECRET',
    TELEGRAM_WEBHOOK_SECRET: 'test-webhook-secret-999',
    BOT_USERNAME: 'webos_test_bot',
    ADMIN_TELEGRAM_ID: '900001',
    __telegramFetch: defaultTgFetch,
    ...overrides,
  };

  return { env, tgCalls };
}
