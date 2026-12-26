import { clearSessionCookie } from './auth/crypto.js';
import { authenticateWebRequest, requireAdmin } from './auth/guard.js';
import { runScheduledRenew } from './cron/renewer.js';
import { ensureSchema } from './db/repository.js';
import { resolveRuntimeEnv } from './db/runtime-env.js';
import { handleTelegramWebhook } from './telegram/handlers.js';
import { handleApiRequest } from './web/api.js';
import { renderAdminPage, renderDashboardPage, renderLoginPage } from './web/pages.js';

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'same-origin',
};

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
    },
  });
}

function htmlResponse(html, status = 200, extraHeaders = {}) {
  return new Response(html, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      ...SECURITY_HEADERS,
      ...extraHeaders,
    },
  });
}

function redirectResponse(location, clearCookie = false) {
  const headers = {
    Location: location,
    ...SECURITY_HEADERS,
  };
  if (clearCookie) {
    headers['Set-Cookie'] = clearSessionCookie();
  }
  return new Response(null, { status: 302, headers });
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;
    const method = request.method.toUpperCase();

    if (path === '/healthz' && (method === 'GET' || method === 'HEAD')) {
      const deep = url.searchParams.get('deep') === '1';
      if (!env?.DB) {
        return jsonResponse(
          { ok: false, status: 'not_ready', reason: 'MISSING_DB_BINDING', service: 'renew-lgdev-telebot' },
          503,
        );
      }
      if (!deep) {
        return jsonResponse({ ok: true, status: 'ready', schema_ok: true, service: 'renew-lgdev-telebot' });
      }
      try {
        await ensureSchema(env.DB);
        const { results } = await env.DB.prepare(
          "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('users', 'dev_sessions', 'system_settings')",
        ).all();
        const found = new Set((results ?? []).map((r) => r.name));
        const schemaOk = found.has('users') && found.has('dev_sessions') && found.has('system_settings');
        if (!schemaOk) {
          return jsonResponse(
            {
              ok: false,
              status: 'not_ready',
              reason: 'SCHEMA_NOT_READY',
              schema_ok: false,
              service: 'renew-lgdev-telebot',
            },
            503,
          );
        }
        return jsonResponse({ ok: true, status: 'ready', schema_ok: true, service: 'renew-lgdev-telebot' });
      } catch {
        return jsonResponse(
          {
            ok: false,
            status: 'not_ready',
            reason: 'DB_PROBE_FAILED',
            schema_ok: false,
            service: 'renew-lgdev-telebot',
          },
          503,
        );
      }
    }

    if (!env?.DB) {
      return jsonResponse(
        { error: 'Thiếu D1 database binding `DB`. Vui lòng kiểm tra cấu hình wrangler.jsonc.' },
        503,
      );
    }

    const runtimeEnv = await resolveRuntimeEnv(env);

    if (path === '/api/telegram/webhook' && method === 'POST') {
      return handleTelegramWebhook(request, runtimeEnv);
    }

    if (path.startsWith('/api/')) {
      const response = await handleApiRequest(request, runtimeEnv, url);
      const headers = new Headers(response.headers);
      for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
        if (!headers.has(k)) headers.set(k, v);
      }
      return new Response(response.body, {
        status: response.status,
        headers,
      });
    }

    if (path === '/login' && method === 'GET') {
      const auth = await authenticateWebRequest(request, runtimeEnv);
      if (auth.ok) {
        return redirectResponse('/');
      }
      const extra = auth.clearCookie ? { 'Set-Cookie': clearSessionCookie() } : {};
      return htmlResponse(renderLoginPage(), 200, extra);
    }

    if (path === '/' && method === 'GET') {
      const auth = await authenticateWebRequest(request, runtimeEnv);
      if (!auth.ok) {
        return redirectResponse('/login', Boolean(auth.clearCookie));
      }
      return htmlResponse(renderDashboardPage(auth.user));
    }

    if (path === '/admin' && method === 'GET') {
      const auth = await requireAdmin(request, runtimeEnv);
      if (!auth.ok) {
        if (auth.status === 401) {
          return redirectResponse('/login', Boolean(auth.clearCookie));
        }
        return redirectResponse('/', Boolean(auth.clearCookie));
      }
      return htmlResponse(renderAdminPage(auth.user));
    }

    return htmlResponse(
      '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>404</title></head><body style="font-family:sans-serif;padding:40px"><h1>404 — Không tìm thấy trang</h1><p><a href="/">Về trang chủ</a></p></body></html>',
      404,
    );
  },

  async scheduled(controller, env, ctx) {
    const task = (async () => {
      if (!env?.DB) return undefined;
      const runtimeEnv = await resolveRuntimeEnv(env);
      return runScheduledRenew(runtimeEnv);
    })();
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(task);
      return undefined;
    }
    return task;
  },
};
