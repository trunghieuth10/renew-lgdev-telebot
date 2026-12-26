function escAttr(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const SHARED_CSS = `
:root {
  --bg: #f6f7f9;
  --surface: #ffffff;
  --surface-subtle: #f0f2f5;
  --surface-elevated: #ffffff;
  --border: #dfe3ea;
  --border-strong: #c7ceda;
  --text: #151922;
  --text-secondary: #515b6d;
  --text-muted: #768196;
  --accent: #c8104e;
  --accent-hover: #a80c41;
  --accent-soft: #fdecf2;
  --ok: #137345;
  --ok-bg: #e7f6ee;
  --warn: #a05a00;
  --warn-bg: #fff4e0;
  --err: #b42318;
  --err-bg: #feeceb;
  --neutral-bg: #eef1f5;
  --shadow-sm: 0 1px 2px rgba(15, 23, 42, 0.05);
  --shadow-md: 0 8px 24px rgba(15, 23, 42, 0.09);
  --radius: 12px;
  --radius-sm: 8px;
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme="light"]) {
    --bg: #0d1117;
    --surface: #151b23;
    --surface-subtle: #1c2430;
    --surface-elevated: #1b222c;
    --border: #2a3342;
    --border-strong: #39465a;
    --text: #e8edf5;
    --text-secondary: #a2afc2;
    --text-muted: #77859b;
    --accent: #ee3f76;
    --accent-hover: #ff588c;
    --accent-soft: #311521;
    --ok: #46c989;
    --ok-bg: #112a1f;
    --warn: #f4b24e;
    --warn-bg: #2e220f;
    --err: #f87171;
    --err-bg: #321616;
    --neutral-bg: #222b38;
    --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
    --shadow-md: 0 12px 32px rgba(0, 0, 0, 0.5);
  }
}

:root[data-theme="dark"] {
  --bg: #0d1117;
  --surface: #151b23;
  --surface-subtle: #1c2430;
  --surface-elevated: #1b222c;
  --border: #2a3342;
  --border-strong: #39465a;
  --text: #e8edf5;
  --text-secondary: #a2afc2;
  --text-muted: #77859b;
  --accent: #ee3f76;
  --accent-hover: #ff588c;
  --accent-soft: #311521;
  --ok: #46c989;
  --ok-bg: #112a1f;
  --warn: #f4b24e;
  --warn-bg: #2e220f;
  --err: #f87171;
  --err-bg: #321616;
  --neutral-bg: #222b38;
  --shadow-sm: 0 1px 2px rgba(0, 0, 0, 0.35);
  --shadow-md: 0 12px 32px rgba(0, 0, 0, 0.5);
}

*, *::before, *::after {
  box-sizing: border-box;
}

html, body {
  margin: 0;
  padding: 0;
  background: var(--bg);
  color: var(--text);
  font-family: "Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 14px;
  line-height: 1.5;
  -webkit-font-smoothing: antialiased;
}

a {
  color: var(--accent);
  text-decoration: none;
}

a:hover {
  text-decoration: underline;
}

code, .mono {
  font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.9em;
}

.topbar {
  position: sticky;
  top: 0;
  z-index: 40;
  background: var(--surface);
  border-bottom: 1px solid var(--border);
  box-shadow: var(--shadow-sm);
}

.topbar-inner {
  max-width: 1120px;
  margin: 0 auto;
  padding: 12px 16px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
}

.brand {
  display: flex;
  align-items: center;
  gap: 10px;
  font-weight: 700;
  font-size: 16px;
  color: var(--text);
  letter-spacing: -0.02em;
}

.brand-mark {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: var(--accent);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-weight: 800;
  font-size: 13px;
  letter-spacing: -0.04em;
  flex-shrink: 0;
}

.nav-actions {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.container {
  max-width: 1120px;
  margin: 0 auto;
  padding: 20px 16px 48px;
}

.page-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}

.page-head h1 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: -0.025em;
}

.page-head p {
  margin: 4px 0 0;
  color: var(--text-secondary);
  font-size: 13.5px;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 8px 14px;
  font-family: inherit;
  font-size: 13px;
  font-weight: 600;
  border-radius: var(--radius-sm);
  border: 1px solid var(--border);
  background: var(--surface);
  color: var(--text);
  cursor: pointer;
  transition: background-color 0.15s ease, border-color 0.15s ease, transform 0.08s ease;
  white-space: nowrap;
}

.btn:hover:not(:disabled) {
  background: var(--surface-subtle);
  border-color: var(--border-strong);
  text-decoration: none;
}

.btn:active:not(:disabled) {
  transform: translateY(1px);
}

.btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.btn-primary {
  background: var(--accent);
  border-color: var(--accent);
  color: #fff;
}

.btn-primary:hover:not(:disabled) {
  background: var(--accent-hover);
  border-color: var(--accent-hover);
}

.btn-danger {
  color: var(--err);
  border-color: var(--border);
}

.btn-danger:hover:not(:disabled) {
  background: var(--err-bg);
  border-color: var(--err);
}

.btn-ghost {
  border-color: transparent;
  background: transparent;
  color: var(--text-secondary);
}

.btn-ghost:hover:not(:disabled) {
  background: var(--surface-subtle);
  color: var(--text);
}

.btn-sm {
  padding: 5px 10px;
  font-size: 12px;
}

.btn-icon {
  padding: 7px 9px;
}

.kpi-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 12px;
  margin-bottom: 20px;
}

.kpi-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px 16px;
  box-shadow: var(--shadow-sm);
}

.kpi-label {
  font-size: 12px;
  font-weight: 500;
  color: var(--text-secondary);
}

.kpi-value {
  margin-top: 4px;
  font-size: 24px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.15;
}

.kpi-value.ok { color: var(--ok); }
.kpi-value.warn { color: var(--warn); }
.kpi-value.err { color: var(--err); }

.tabs {
  display: flex;
  gap: 4px;
  border-bottom: 1px solid var(--border);
  margin-bottom: 18px;
  overflow-x: auto;
  scrollbar-width: none;
}

.tabs::-webkit-scrollbar { display: none; }

.tab-btn {
  padding: 10px 14px;
  font-family: inherit;
  font-size: 13.5px;
  font-weight: 600;
  border: none;
  border-bottom: 2px solid transparent;
  background: transparent;
  color: var(--text-secondary);
  cursor: pointer;
  white-space: nowrap;
  transition: color 0.15s ease, border-color 0.15s ease;
}

.tab-btn:hover {
  color: var(--text);
}

.tab-btn.active {
  color: var(--accent);
  border-bottom-color: var(--accent);
}

.panel {
  display: none;
}

.panel.active {
  display: block;
}

.card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 18px;
  box-shadow: var(--shadow-sm);
  margin-bottom: 16px;
}

.card h2 {
  margin: 0 0 12px;
  font-size: 15.5px;
  font-weight: 700;
  letter-spacing: -0.015em;
}

.session-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(310px, 1fr));
  gap: 14px;
}

.session-card {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 16px;
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.session-card.is-disabled {
  opacity: 0.78;
}

.session-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.session-title {
  margin: 0;
  font-size: 15px;
  font-weight: 700;
  word-break: break-word;
}

.session-hint {
  margin-top: 2px;
  font-size: 12px;
  color: var(--text-muted);
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11.5px;
  font-weight: 700;
  white-space: nowrap;
}

.badge-ok { background: var(--ok-bg); color: var(--ok); }
.badge-error { background: var(--warn-bg); color: var(--warn); }
.badge-expired { background: var(--err-bg); color: var(--err); }
.badge-unknown, .badge-off { background: var(--neutral-bg); color: var(--text-secondary); }
.badge-active { background: var(--ok-bg); color: var(--ok); }
.badge-pending { background: var(--warn-bg); color: var(--warn); }
.badge-blocked { background: var(--err-bg); color: var(--err); }
.badge-admin { background: var(--accent-soft); color: var(--accent); }

.meta-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px 12px;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.meta-item strong {
  display: block;
  color: var(--text);
  font-weight: 600;
  margin-top: 1px;
}

.error-box {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--err-bg);
  color: var(--err);
  font-size: 12px;
  word-break: break-word;
}

.warn-box {
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--warn-bg);
  color: var(--warn);
  font-size: 12px;
}

.session-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

.table-wrap {
  overflow-x: auto;
  border: 1px solid var(--border);
  border-radius: var(--radius);
  background: var(--surface);
}

table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

th, td {
  padding: 10px 12px;
  text-align: left;
  border-bottom: 1px solid var(--border);
  vertical-align: top;
}

th {
  background: var(--surface-subtle);
  font-size: 12px;
  font-weight: 600;
  color: var(--text-secondary);
  white-space: nowrap;
}

tr:last-child td {
  border-bottom: none;
}

.field {
  margin-bottom: 14px;
}

.field label {
  display: block;
  font-size: 12.5px;
  font-weight: 600;
  margin-bottom: 5px;
  color: var(--text);
}

.field-hint {
  font-size: 12px;
  color: var(--text-muted);
  margin-top: 4px;
}

input[type="text"],
input[type="email"],
input[type="password"],
input[type="number"],
select,
textarea {
  width: 100%;
  padding: 9px 11px;
  font-family: inherit;
  font-size: 13.5px;
  color: var(--text);
  background: var(--surface);
  border: 1px solid var(--border-strong);
  border-radius: var(--radius-sm);
  outline: none;
  transition: border-color 0.15s ease, box-shadow 0.15s ease;
}

input:focus, select:focus, textarea:focus {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px var(--accent-soft);
}

.checkbox-row {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  cursor: pointer;
}

.checkbox-row input {
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
}

.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-bottom: 14px;
}

.toolbar-group {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}

.toolbar-group input,
.toolbar-group select {
  width: auto;
  min-width: 150px;
}

.empty-state {
  text-align: center;
  padding: 36px 20px;
  background: var(--surface);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius);
  color: var(--text-secondary);
}

.empty-state p {
  margin: 6px 0 16px;
}

.modal-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(10, 14, 22, 0.56);
  display: none;
  align-items: center;
  justify-content: center;
  padding: 16px;
  z-index: 100;
}

.modal-backdrop.open {
  display: flex;
}

.modal {
  width: 100%;
  max-width: 460px;
  max-height: 92vh;
  overflow-y: auto;
  background: var(--surface-elevated);
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 20px;
  box-shadow: var(--shadow-md);
}

.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
}

.modal-head h2 {
  margin: 0;
  font-size: 17px;
}

.modal-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  margin-top: 16px;
}

.banner {
  padding: 10px 13px;
  border-radius: var(--radius-sm);
  font-size: 13px;
  margin-bottom: 14px;
  display: none;
}

.banner.show { display: block; }
.banner-ok { background: var(--ok-bg); color: var(--ok); }
.banner-err { background: var(--err-bg); color: var(--err); }
.banner-warn { background: var(--warn-bg); color: var(--warn); }

.otp-box {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  padding: 12px 14px;
  background: var(--surface-subtle);
  border: 1px solid var(--border);
  border-radius: var(--radius-sm);
  margin-top: 12px;
}

.otp-code {
  font-family: "JetBrains Mono", monospace;
  font-size: 20px;
  font-weight: 700;
  letter-spacing: 0.14em;
  color: var(--accent);
}

.toast {
  position: fixed;
  bottom: 20px;
  right: 20px;
  z-index: 200;
  max-width: 340px;
  padding: 11px 16px;
  border-radius: 10px;
  background: #18202c;
  color: #fff;
  font-size: 13px;
  font-weight: 500;
  box-shadow: var(--shadow-md);
  opacity: 0;
  transform: translateY(10px);
  pointer-events: none;
  transition: opacity 0.18s ease, transform 0.18s ease;
}

.toast.show {
  opacity: 1;
  transform: translateY(0);
}

.toast.err { background: #a8201a; }
.toast.ok { background: #136b3f; }

.auth-wrap {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px 16px;
}

.auth-card {
  width: 100%;
  max-width: 420px;
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 16px;
  padding: 28px 24px;
  box-shadow: var(--shadow-md);
}

.auth-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 8px;
}

.auth-card h1 {
  margin: 0;
  font-size: 21px;
  font-weight: 700;
  letter-spacing: -0.025em;
}

.auth-sub {
  margin: 0 0 18px;
  color: var(--text-secondary);
  font-size: 13px;
}

.auth-note {
  margin-top: 16px;
  font-size: 12px;
  color: var(--text-muted);
  text-align: center;
}

.users-mobile-list {
  display: none;
  flex-direction: column;
  gap: 10px;
}

.user-mcard {
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 13px 14px;
  box-shadow: var(--shadow-sm);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.user-mcard-head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 8px;
}

.user-mcard-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 12px;
  font-size: 12.5px;
  color: var(--text-secondary);
}

.user-mcard-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  padding-top: 8px;
  border-top: 1px solid var(--border);
}

@media (max-width: 640px) {
  .topbar-inner { padding: 10px 12px; }
  .container { padding: 14px 12px 40px; }
  .session-grid { grid-template-columns: 1fr; }
  .kpi-grid { grid-template-columns: repeat(2, 1fr); }
  .page-head h1 { font-size: 19px; }
  .desktop-users-table { display: none; }
  .users-mobile-list { display: flex; }
}
`;

const SHARED_CLIENT_JS = `
(function() {
  try {
    var savedTheme = localStorage.getItem('webos_theme');
    if (savedTheme === 'dark' || savedTheme === 'light') {
      document.documentElement.setAttribute('data-theme', savedTheme);
    }
  } catch (e) {}
})();

function toggleTheme() {
  var cur = document.documentElement.getAttribute('data-theme');
  var isDark = cur === 'dark' || (!cur && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  var next = isDark ? 'light' : 'dark';
  document.documentElement.setAttribute('data-theme', next);
  try { localStorage.setItem('webos_theme', next); } catch (e) {}
}

function escHtml(val) {
  return String(val == null ? '' : val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtTime(sec) {
  var n = Number(sec);
  if (!n || !isFinite(n)) return '—';
  var d = new Date(n * 1000);
  var dd = String(d.getDate()).padStart(2, '0');
  var mm = String(d.getMonth() + 1).padStart(2, '0');
  var hh = String(d.getHours()).padStart(2, '0');
  var min = String(d.getMinutes()).padStart(2, '0');
  return dd + '/' + mm + ' ' + hh + ':' + min;
}

function fmtCountdown(sec) {
  var n = Number(sec);
  if (!n || !isFinite(n)) return '—';
  var diff = n - Math.floor(Date.now() / 1000);
  if (diff <= 0) return 'Sắp chạy';
  var h = Math.floor(diff / 3600);
  var m = Math.floor((diff % 3600) / 60);
  if (h >= 24) return Math.floor(h / 24) + 'd ' + (h % 24) + 'h nữa';
  if (h > 0) return h + 'h ' + m + 'p nữa';
  return m + ' phút nữa';
}

function fmtRemain(hours) {
  if (hours == null || !isFinite(Number(hours))) return 'Chưa kiểm tra';
  var h = Number(hours);
  if (h >= 24) return h.toFixed(1) + 'h (~' + Math.floor(h / 24) + 'd ' + Math.round(h % 24) + 'h)';
  return h.toFixed(1) + 'h';
}

var toastTimer = null;
function showToast(msg, kind) {
  var el = document.getElementById('toast');
  if (!el) return;
  el.textContent = msg;
  el.className = 'toast show' + (kind ? ' ' + kind : '');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function() {
    el.className = 'toast';
  }, 3600);
}

function apiFetch(url, options) {
  var opts = options || {};
  opts.credentials = 'same-origin';
  opts.headers = opts.headers || {};
  if (opts.body && typeof opts.body !== 'string') {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(opts.body);
  }
  return fetch(url, opts).then(function(res) {
    return res.json().catch(function() { return {}; }).then(function(data) {
      if (res.status === 401 && url.indexOf('/api/auth/') === -1) {
        window.location.href = '/login';
        throw new Error(data.error || 'Chưa đăng nhập.');
      }
      if (!res.ok) {
        throw new Error(data.error || ('Lỗi HTTP ' + res.status));
      }
      return data;
    });
  });
}

function logout() {
  apiFetch('/api/auth/logout', { method: 'POST' }).then(function() {
    window.location.href = '/login';
  }).catch(function() {
    window.location.href = '/login';
  });
}
`;

function renderShell(title, description, bodyHtml, pageScript) {
  return `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escAttr(title)}</title>
  <meta name="description" content="${escAttr(description)}">
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
  <style>${SHARED_CSS}</style>
</head>
<body>
${bodyHtml}
<div id="toast" class="toast" role="status" aria-live="polite"></div>
<script>${SHARED_CLIENT_JS}\n${pageScript}</script>
</body>
</html>`;
}

export function renderLoginPage() {
  const body = `
<main class="auth-wrap">
  <div class="auth-card">
    <div class="auth-brand">
      <span class="brand-mark">LG</span>
      <h1>webOS Dev Renew</h1>
    </div>
    <p class="auth-sub">Tự động gia hạn Developer Mode cho nhiều TV LG và nhận cảnh báo lỗi tức thời qua Telegram.</p>

    <div class="tabs" role="tablist">
      <button id="tab-login-btn" class="tab-btn active" type="button" onclick="switchAuthTab('login')">Đăng nhập</button>
      <button id="tab-register-btn" class="tab-btn" type="button" onclick="switchAuthTab('register')">Đăng ký</button>
    </div>

    <div id="auth-banner" class="banner" role="alert"></div>

    <form id="login-form" onsubmit="submitLogin(event)">
      <div class="field">
        <label for="login-identifier">Tên đăng nhập hoặc Email</label>
        <input id="login-identifier" type="text" autocomplete="username" required placeholder="ví dụ: nguyenvana">
      </div>
      <div class="field">
        <label for="login-password">Mật khẩu</label>
        <input id="login-password" type="password" autocomplete="current-password" required placeholder="••••••">
      </div>
      <button id="login-submit-btn" class="btn btn-primary" style="width:100%" type="submit">Đăng nhập</button>
    </form>

    <form id="register-form" style="display:none" onsubmit="submitRegister(event)">
      <div class="field">
        <label for="reg-username">Tên đăng nhập</label>
        <input id="reg-username" type="text" autocomplete="username" required placeholder="3–32 ký tự chữ, số, _, ., -">
      </div>
      <div class="field">
        <label for="reg-email">Email (không bắt buộc)</label>
        <input id="reg-email" type="email" autocomplete="email" placeholder="ban@example.com">
      </div>
      <div class="field">
        <label for="reg-password">Mật khẩu</label>
        <input id="reg-password" type="password" autocomplete="new-password" required minlength="6" placeholder="Tối thiểu 6 ký tự">
      </div>
      <button id="reg-submit-btn" class="btn btn-primary" style="width:100%" type="submit">Tạo tài khoản</button>
      <p class="field-hint">Tài khoản đầu tiên đăng ký trên hệ thống sẽ tự động có quyền Admin.</p>
    </form>

    <div class="auth-note">
      <button class="btn btn-ghost btn-sm" type="button" onclick="toggleTheme()">Đổi giao diện Sáng / Tối</button>
    </div>
  </div>
</main>`;

  const script = `
function showAuthBanner(msg, kind) {
  var el = document.getElementById('auth-banner');
  el.textContent = msg;
  el.className = 'banner show banner-' + kind;
}

function switchAuthTab(tab) {
  var isLogin = tab === 'login';
  document.getElementById('tab-login-btn').className = 'tab-btn' + (isLogin ? ' active' : '');
  document.getElementById('tab-register-btn').className = 'tab-btn' + (!isLogin ? ' active' : '');
  document.getElementById('login-form').style.display = isLogin ? 'block' : 'none';
  document.getElementById('register-form').style.display = isLogin ? 'none' : 'block';
  document.getElementById('auth-banner').className = 'banner';
}

function submitLogin(e) {
  e.preventDefault();
  var btn = document.getElementById('login-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Đang xử lý...';
  apiFetch('/api/auth/login', {
    method: 'POST',
    body: {
      identifier: document.getElementById('login-identifier').value.trim(),
      password: document.getElementById('login-password').value
    }
  }).then(function() {
    window.location.href = '/';
  }).catch(function(err) {
    showAuthBanner(err.message, 'err');
  }).finally(function() {
    btn.disabled = false;
    btn.textContent = 'Đăng nhập';
  });
}

function submitRegister(e) {
  e.preventDefault();
  var btn = document.getElementById('reg-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Đang tạo...';
  apiFetch('/api/auth/register', {
    method: 'POST',
    body: {
      username: document.getElementById('reg-username').value.trim(),
      email: document.getElementById('reg-email').value.trim(),
      password: document.getElementById('reg-password').value
    }
  }).then(function(data) {
    if (data.pending) {
      showAuthBanner(data.message || 'Tài khoản đang chờ Admin duyệt.', 'warn');
      return;
    }
    window.location.href = '/';
  }).catch(function(err) {
    showAuthBanner(err.message, 'err');
  }).finally(function() {
    btn.disabled = false;
    btn.textContent = 'Tạo tài khoản';
  });
}
`;

  return renderShell(
    'Đăng nhập — webOS Dev Renew',
    'Đăng nhập hoặc đăng ký tài khoản quản lý tự động renew LG webOS Developer Mode.',
    body,
    script,
  );
}

export function renderDashboardPage(user) {
  const isAdmin = user?.role === 'admin';
  const displayName = user?.username || user?.email || user?.telegram_username || `User #${user?.id ?? ''}`;

  const body = `
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="/">
      <span class="brand-mark">LG</span>
      <span>webOS Dev Renew</span>
    </a>
    <nav class="nav-actions" aria-label="Điều hướng chính">
      ${isAdmin ? '<a id="nav-admin-link" class="btn btn-sm" href="/admin">Quản trị Admin</a>' : ''}
      <button id="theme-toggle-btn" class="btn btn-sm btn-icon" type="button" onclick="toggleTheme()" title="Đổi giao diện Sáng / Tối">◐</button>
      <button id="logout-btn" class="btn btn-sm btn-ghost" type="button" onclick="logout()">Đăng xuất (${escAttr(displayName)})</button>
    </nav>
  </div>
</header>

<main class="container">
  <div class="page-head">
    <div>
      <h1>Quản lý TV LG Developer Mode</h1>
      <p>Tất cả sessionToken được mã hóa AES-GCM an toàn và tự động gia hạn theo lịch.</p>
    </div>
    <div class="toolbar-group">
      <button id="btn-renew-all" class="btn" type="button" onclick="renewAllSessions()">↻ Renew tất cả</button>
      <button id="btn-open-add" class="btn btn-primary" type="button" onclick="openAddModal()">+ Thêm TV</button>
    </div>
  </div>

  <section class="kpi-grid" aria-label="Thống kê nhanh">
    <div class="kpi-card">
      <div class="kpi-label">Số lượng TV / Hạn mức</div>
      <div id="kpi-total" class="kpi-value">—</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Hoạt động tốt (OK)</div>
      <div id="kpi-ok" class="kpi-value ok">—</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Đang lỗi (Retry)</div>
      <div id="kpi-error" class="kpi-value warn">—</div>
    </div>
    <div class="kpi-card">
      <div class="kpi-label">Đã hết hạn token</div>
      <div id="kpi-expired" class="kpi-value err">—</div>
    </div>
  </section>

  <div class="tabs" role="tablist">
    <button id="tab-sessions" class="tab-btn active" type="button" onclick="switchTab('sessions')">Danh sách TV</button>
    <button id="tab-logs" class="tab-btn" type="button" onclick="switchTab('logs')">Nhật ký Renew</button>
    <button id="tab-telegram" class="tab-btn" type="button" onclick="switchTab('telegram')">Telegram &amp; Thông báo</button>
    <button id="tab-account" class="tab-btn" type="button" onclick="switchTab('account')">Tài khoản</button>
  </div>

  <section id="panel-sessions" class="panel active">
    <div id="sessions-container">
      <div class="empty-state">Đang tải danh sách TV...</div>
    </div>
  </section>

  <section id="panel-logs" class="panel">
    <div class="toolbar">
      <div class="toolbar-group">
        <select id="logs-session-filter" onchange="loadLogs()">
          <option value="">Tất cả TV</option>
        </select>
      </div>
      <div class="toolbar-group">
        <button class="btn btn-sm" type="button" onclick="loadLogs()">↻ Làm mới</button>
        <button id="btn-clear-my-logs" class="btn btn-sm btn-danger" type="button" onclick="clearMyLogs()">🗑 Xóa nhật ký</button>
      </div>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Thời gian</th>
            <th>TV</th>
            <th>Nguồn</th>
            <th>Thao tác</th>
            <th>Mã</th>
            <th>Chi tiết</th>
          </tr>
        </thead>
        <tbody id="logs-tbody">
          <tr><td colspan="6">Đang tải nhật ký...</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section id="panel-telegram" class="panel">
    <div class="card">
      <h2>Liên kết Telegram Bot</h2>
      <p id="tg-status-text" style="color:var(--text-secondary);margin:0 0 12px;">Đang kiểm tra trạng thái liên kết...</p>
      <button id="btn-gen-otp" class="btn btn-primary" type="button" onclick="generateTelegramOtp()">Tạo mã OTP liên kết (10 phút)</button>
      <div id="otp-result" style="display:none">
        <div class="otp-box">
          <div>
            <div style="font-size:12px;color:var(--text-secondary)">Mã OTP của bạn</div>
            <div id="otp-code-text" class="otp-code">--------</div>
          </div>
          <div class="toolbar-group">
            <button class="btn btn-sm" type="button" onclick="copyOtp()">Copy mã</button>
            <a id="otp-deeplink" class="btn btn-sm btn-primary" href="#" target="_blank" rel="noopener noreferrer">Mở Telegram Bot</a>
          </div>
        </div>
        <p class="field-hint">Hoặc gửi trực tiếp lệnh <code>/start MÃ_OTP</code> cho bot Telegram.</p>
      </div>
    </div>

    <div class="card">
      <h2>Tùy chọn cảnh báo Telegram</h2>
      <p style="font-size:13px;color:var(--text-secondary);margin:0 0 12px;">
        Cảnh báo <strong>lỗi renew</strong>, <strong>hết hạn token</strong> và <strong>còn dưới 48 giờ</strong> luôn được gửi tự động để bạn không bao giờ bị mất ứng dụng trên TV.
      </p>
      <label class="checkbox-row">
        <input id="chk-notify-success" type="checkbox" onchange="saveNotifySetting()">
        <span>Gửi thêm tin nhắn xác nhận mỗi khi cron renew <strong>thành công</strong></span>
      </label>
    </div>
  </section>

  <section id="panel-account" class="panel">
    <div class="card" style="max-width:480px">
      <h2>Đổi mật khẩu</h2>
      <div id="pwd-banner" class="banner" role="alert"></div>
      <form onsubmit="submitPasswordChange(event)">
        <div class="field">
          <label for="cur-password">Mật khẩu hiện tại</label>
          <input id="cur-password" type="password" autocomplete="current-password" required>
        </div>
        <div class="field">
          <label for="new-password">Mật khẩu mới</label>
          <input id="new-password" type="password" autocomplete="new-password" required minlength="6">
        </div>
        <button id="btn-save-pwd" class="btn btn-primary" type="submit">Cập nhật mật khẩu</button>
      </form>
    </div>
  </section>
</main>

<div id="session-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="modal-title">
  <div class="modal">
    <div class="modal-head">
      <h2 id="modal-title">Thêm TV LG mới</h2>
      <button class="btn btn-ghost btn-sm" type="button" onclick="closeSessionModal()">✕</button>
    </div>
    <div id="modal-banner" class="banner" role="alert"></div>
    <form id="session-form" onsubmit="submitSessionForm(event)">
      <input id="sess-id" type="hidden">
      <div class="field">
        <label for="sess-name">Tên gợi nhớ TV</label>
        <input id="sess-name" type="text" maxlength="64" required placeholder="ví dụ: LG C2 Phòng khách">
      </div>
      <div class="field">
        <label for="sess-token" id="sess-token-label">Session Token (LG webOS)</label>
        <input id="sess-token" type="text" class="mono" placeholder="Dán chuỗi hex 32–128 ký tự">
        <div class="field-hint">Lấy từ file <code>/var/luna/preferences/devmode_enabled</code> hoặc Dev Mode Manager. Hệ thống sẽ tự loại bỏ khoảng trắng, xuống dòng và phần đuôi thừa như <code>/media/developer $</code>.</div>
      </div>
      <div class="field">
        <label for="sess-interval">Chu kỳ tự renew (giờ)</label>
        <input id="sess-interval" type="number" min="6" max="168" value="24" required>
      </div>
      <div class="field" id="sess-enabled-wrap" style="display:none">
        <label class="checkbox-row">
          <input id="sess-enabled" type="checkbox" checked>
          <span>Bật tự động renew cho TV này</span>
        </label>
      </div>
      <div class="modal-foot">
        <button class="btn" type="button" onclick="closeSessionModal()">Hủy</button>
        <button id="sess-save-btn" class="btn btn-primary" type="submit">Lưu lại</button>
      </div>
    </form>
  </div>
</div>`;

  const script = `
var currentSessions = [];
var currentUser = null;
var lastOtpCode = '';

function statusBadgeHtml(s) {
  if (!s.enabled) return '<span class="badge badge-off">Tạm tắt</span>';
  if (s.last_status === 'ok') return '<span class="badge badge-ok">OK</span>';
  if (s.last_status === 'error') return '<span class="badge badge-error">Lỗi (' + escHtml(s.fail_count || 0) + ')</span>';
  if (s.last_status === 'expired') return '<span class="badge badge-expired">Hết hạn</span>';
  return '<span class="badge badge-unknown">Chưa chạy</span>';
}

function switchTab(name) {
  var tabs = ['sessions', 'logs', 'telegram', 'account'];
  for (var i = 0; i < tabs.length; i++) {
    var t = tabs[i];
    document.getElementById('tab-' + t).className = 'tab-btn' + (t === name ? ' active' : '');
    document.getElementById('panel-' + t).className = 'panel' + (t === name ? ' active' : '');
  }
  if (name === 'logs') loadLogs();
}

function loadProfile() {
  return apiFetch('/api/me').then(function(data) {
    currentUser = data.user;
    document.getElementById('chk-notify-success').checked = Boolean(currentUser.notify_on_success);
    var tgEl = document.getElementById('tg-status-text');
    if (currentUser.telegram_linked) {
      tgEl.innerHTML = '<span class="badge badge-ok">Đã liên kết</span> ' +
        (currentUser.telegram_username ? '@' + escHtml(currentUser.telegram_username) : 'Tài khoản Telegram đã sẵn sàng nhận thông báo.');
    } else {
      tgEl.innerHTML = '<span class="badge badge-unknown">Chưa liên kết</span> Tạo mã OTP bên dưới để kết nối Telegram Bot và nhận cảnh báo lỗi.';
    }
  });
}

function loadSessions() {
  return apiFetch('/api/sessions').then(function(data) {
    currentSessions = data.sessions || [];
    var quota = data.quota || { used: currentSessions.length, max: 5 };
    var ok = 0, err = 0, exp = 0;
    for (var i = 0; i < currentSessions.length; i++) {
      var st = currentSessions[i].last_status;
      if (st === 'ok') ok++;
      else if (st === 'error') err++;
      else if (st === 'expired') exp++;
    }
    var isUnlimited = (currentUser && currentUser.role === 'admin') || Number(quota.max) === -1;
    document.getElementById('kpi-total').textContent = quota.used + ' / ' + (isUnlimited ? '∞' : quota.max);
    document.getElementById('kpi-ok').textContent = String(ok);
    document.getElementById('kpi-error').textContent = String(err);
    document.getElementById('kpi-expired').textContent = String(exp);

    var filterSel = document.getElementById('logs-session-filter');
    var prevVal = filterSel.value;
    var optHtml = '<option value="">Tất cả TV</option>';
    for (var j = 0; j < currentSessions.length; j++) {
      optHtml += '<option value="' + escHtml(currentSessions[j].id) + '">' + escHtml(currentSessions[j].name) + '</option>';
    }
    filterSel.innerHTML = optHtml;
    filterSel.value = prevVal;

    var container = document.getElementById('sessions-container');
    if (currentSessions.length === 0) {
      container.innerHTML = '<div class="empty-state"><strong>Chưa có TV LG nào</strong><p>Thêm sessionToken đầu tiên để hệ thống tự động gia hạn Dev Mode.</p><button class="btn btn-primary" type="button" onclick="openAddModal()">+ Thêm TV đầu tiên</button></div>';
      return;
    }

    var html = '<div class="session-grid">';
    for (var k = 0; k < currentSessions.length; k++) {
      var s = currentSessions[k];
      var warnLow = (s.last_remaining_hours != null && Number(s.last_remaining_hours) < 48 && s.last_status === 'ok');
      html += '<article class="session-card' + (s.enabled ? '' : ' is-disabled') + '">';
      html += '<div class="session-head"><div><h3 class="session-title">' + escHtml(s.name) + '</h3><div class="session-hint mono">' + escHtml(s.token_hint) + '</div></div>' + statusBadgeHtml(s) + '</div>';
      html += '<div class="meta-grid">';
      html += '<div class="meta-item">Thời gian còn lại<strong>' + escHtml(fmtRemain(s.last_remaining_hours)) + '</strong></div>';
      html += '<div class="meta-item">Chu kỳ renew<strong>Mỗi ' + escHtml(s.renew_interval_hours) + ' giờ</strong></div>';
      html += '<div class="meta-item">Renew gần nhất<strong>' + escHtml(fmtTime(s.last_renew_at)) + '</strong></div>';
      html += '<div class="meta-item">Kế tiếp<strong>' + (s.enabled ? escHtml(fmtCountdown(s.next_renew_at)) : 'Đã tắt') + '</strong></div>';
      html += '</div>';
      if (s.last_error && (s.last_status === 'error' || s.last_status === 'expired')) {
        html += '<div class="error-box">' + escHtml(s.last_error) + '</div>';
      } else if (warnLow) {
        html += '<div class="warn-box">Sắp hết hạn (&lt; 48h). Hãy thử renew thủ công hoặc kiểm tra TV.</div>';
      }
      html += '<div class="session-actions">';
      html += '<button class="btn btn-sm btn-primary" type="button" onclick="renewOne(' + s.id + ', this)">Renew</button>';
      html += '<button class="btn btn-sm" type="button" onclick="checkOne(' + s.id + ', this)">Check</button>';
      html += '<button class="btn btn-sm" type="button" onclick="toggleOne(' + s.id + ', ' + (s.enabled ? 'false' : 'true') + ')">' + (s.enabled ? 'Tắt' : 'Bật') + '</button>';
      html += '<button class="btn btn-sm" type="button" onclick="openEditModal(' + s.id + ')">Sửa</button>';
      html += '<button class="btn btn-sm btn-danger" type="button" onclick="deleteOne(' + s.id + ')">Xóa</button>';
      html += '</div></article>';
    }
    html += '</div>';
    container.innerHTML = html;
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function clearMyLogs() {
  var sid = document.getElementById('logs-session-filter').value;
  var msg = sid
    ? 'Xóa toàn bộ nhật ký của TV đang chọn?'
    : 'Xóa toàn bộ nhật ký renew của tất cả TV của bạn?';
  if (!window.confirm(msg)) return;
  var btn = document.getElementById('btn-clear-my-logs');
  if (btn) btn.disabled = true;
  var url = '/api/logs' + (sid ? '?session_id=' + encodeURIComponent(sid) : '');
  apiFetch(url, { method: 'DELETE' }).then(function(data) {
    showToast('Đã xóa ' + (data.deleted || 0) + ' dòng nhật ký.', 'ok');
    loadLogs();
  }).catch(function(err) {
    showToast(err.message, 'err');
  }).finally(function() {
    if (btn) btn.disabled = false;
  });
}

function loadLogs() {
  var sid = document.getElementById('logs-session-filter').value;
  var url = '/api/logs?limit=60' + (sid ? '&session_id=' + encodeURIComponent(sid) : '');
  apiFetch(url).then(function(data) {
    var logs = data.logs || [];
    var tbody = document.getElementById('logs-tbody');
    if (logs.length === 0) {
      tbody.innerHTML = '<tr><td colspan="6" style="color:var(--text-muted)">Chưa có nhật ký nào.</td></tr>';
      return;
    }
    var html = '';
    for (var i = 0; i < logs.length; i++) {
      var l = logs[i];
      var isOk = l.result_code === '200' || l.result_code === 'OK';
      html += '<tr>';
      html += '<td style="white-space:nowrap">' + escHtml(fmtTime(l.created_at)) + '</td>';
      html += '<td>' + escHtml(l.session_name || ('#' + (l.session_id || '—'))) + '</td>';
      html += '<td><span class="badge badge-unknown">' + escHtml(l.trigger_type) + '</span></td>';
      html += '<td>' + escHtml(l.action) + '</td>';
      html += '<td><span class="badge ' + (isOk ? 'badge-ok' : 'badge-error') + '">' + escHtml(l.result_code || l.http_status || '—') + '</span></td>';
      html += '<td>' + escHtml(l.message || '') + '</td>';
      html += '</tr>';
    }
    tbody.innerHTML = html;
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function renewOne(id, btn) {
  if (btn) btn.disabled = true;
  apiFetch('/api/sessions/' + id + '/renew', { method: 'POST' }).then(function(data) {
    var r = data.result || {};
    if (r.status === 'ok') showToast('Renew thành công!', 'ok');
    else showToast(r.message || 'Renew thất bại.', 'err');
    return loadSessions();
  }).catch(function(err) {
    showToast(err.message, 'err');
  }).finally(function() {
    if (btn) btn.disabled = false;
  });
}

function checkOne(id, btn) {
  if (btn) btn.disabled = true;
  apiFetch('/api/sessions/' + id + '/check', { method: 'POST' }).then(function(data) {
    var r = data.result || {};
    if (r.status === 'ok') showToast(r.message || 'Kiểm tra thành công.', 'ok');
    else showToast(r.message || 'Kiểm tra thất bại.', 'err');
    return loadSessions();
  }).catch(function(err) {
    showToast(err.message, 'err');
  }).finally(function() {
    if (btn) btn.disabled = false;
  });
}

function toggleOne(id, enabled) {
  apiFetch('/api/sessions/' + id, { method: 'PATCH', body: { enabled: enabled } }).then(function() {
    showToast(enabled ? 'Đã bật tự động renew.' : 'Đã tạm tắt TV.', 'ok');
    return loadSessions();
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function deleteOne(id) {
  if (!window.confirm('Bạn chắc chắn muốn xóa session TV này?')) return;
  apiFetch('/api/sessions/' + id, { method: 'DELETE' }).then(function() {
    showToast('Đã xóa TV.', 'ok');
    return loadSessions();
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function renewAllSessions() {
  var btn = document.getElementById('btn-renew-all');
  btn.disabled = true;
  btn.textContent = 'Đang chạy...';
  apiFetch('/api/sessions/renew-all', { method: 'POST' }).then(function(data) {
    var s = data.summary || {};
    showToast('Xong: ' + (s.ok || 0) + ' OK, ' + (s.error || 0) + ' lỗi, ' + (s.expired || 0) + ' hết hạn.', (s.error || s.expired) ? 'err' : 'ok');
    return loadSessions();
  }).catch(function(err) {
    showToast(err.message, 'err');
  }).finally(function() {
    btn.disabled = false;
    btn.textContent = '↻ Renew tất cả';
  });
}

function openAddModal() {
  document.getElementById('modal-title').textContent = 'Thêm TV LG mới';
  document.getElementById('sess-id').value = '';
  document.getElementById('sess-name').value = '';
  document.getElementById('sess-token').value = '';
  document.getElementById('sess-token').required = true;
  document.getElementById('sess-token-label').textContent = 'Session Token (LG webOS)';
  document.getElementById('sess-interval').value = '24';
  document.getElementById('sess-enabled-wrap').style.display = 'none';
  document.getElementById('modal-banner').className = 'banner';
  document.getElementById('session-modal').className = 'modal-backdrop open';
}

function openEditModal(id) {
  var found = null;
  for (var i = 0; i < currentSessions.length; i++) {
    if (currentSessions[i].id === id) { found = currentSessions[i]; break; }
  }
  if (!found) return;
  document.getElementById('modal-title').textContent = 'Sửa TV: ' + found.name;
  document.getElementById('sess-id').value = String(found.id);
  document.getElementById('sess-name').value = found.name;
  document.getElementById('sess-token').value = '';
  document.getElementById('sess-token').required = false;
  document.getElementById('sess-token-label').textContent = 'Session Token mới (để trống nếu giữ nguyên)';
  document.getElementById('sess-interval').value = String(found.renew_interval_hours || 24);
  document.getElementById('sess-enabled').checked = Boolean(found.enabled);
  document.getElementById('sess-enabled-wrap').style.display = 'block';
  document.getElementById('modal-banner').className = 'banner';
  document.getElementById('session-modal').className = 'modal-backdrop open';
}

function closeSessionModal() {
  document.getElementById('session-modal').className = 'modal-backdrop';
}

function submitSessionForm(e) {
  e.preventDefault();
  var id = document.getElementById('sess-id').value;
  var name = document.getElementById('sess-name').value.trim();
  var token = document.getElementById('sess-token').value.trim();
  var interval = Number(document.getElementById('sess-interval').value);
  var enabled = document.getElementById('sess-enabled').checked;
  var banner = document.getElementById('modal-banner');
  var btn = document.getElementById('sess-save-btn');
  btn.disabled = true;

  var payload = { name: name, renew_interval_hours: interval };
  if (id) {
    payload.enabled = enabled;
    if (token) payload.token = token;
  } else {
    payload.token = token;
  }

  apiFetch(id ? '/api/sessions/' + id : '/api/sessions', {
    method: id ? 'PATCH' : 'POST',
    body: payload
  }).then(function() {
    closeSessionModal();
    showToast(id ? 'Đã cập nhật TV.' : 'Đã thêm TV mới.', 'ok');
    return loadSessions();
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
  });
}

function generateTelegramOtp() {
  var btn = document.getElementById('btn-gen-otp');
  btn.disabled = true;
  apiFetch('/api/me/telegram-link', { method: 'POST' }).then(function(data) {
    lastOtpCode = data.code || '';
    document.getElementById('otp-code-text').textContent = lastOtpCode;
    document.getElementById('otp-deeplink').href = data.deep_link || '#';
    document.getElementById('otp-result').style.display = 'block';
    showToast('Đã tạo mã OTP (hết hạn sau 10 phút).', 'ok');
  }).catch(function(err) {
    showToast(err.message, 'err');
  }).finally(function() {
    btn.disabled = false;
  });
}

function copyOtp() {
  if (!lastOtpCode) return;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(lastOtpCode).then(function() {
      showToast('Đã copy mã OTP.', 'ok');
    });
  } else {
    showToast('Mã OTP: ' + lastOtpCode);
  }
}

function saveNotifySetting() {
  var checked = document.getElementById('chk-notify-success').checked;
  apiFetch('/api/me', { method: 'PATCH', body: { notify_on_success: checked } }).then(function() {
    showToast('Đã lưu cài đặt thông báo.', 'ok');
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function submitPasswordChange(e) {
  e.preventDefault();
  var banner = document.getElementById('pwd-banner');
  var btn = document.getElementById('btn-save-pwd');
  btn.disabled = true;
  apiFetch('/api/me', {
    method: 'PATCH',
    body: {
      current_password: document.getElementById('cur-password').value,
      new_password: document.getElementById('new-password').value
    }
  }).then(function() {
    document.getElementById('cur-password').value = '';
    document.getElementById('new-password').value = '';
    banner.textContent = 'Đổi mật khẩu thành công.';
    banner.className = 'banner show banner-ok';
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
  });
}

loadProfile().then(loadSessions);
`;

  return renderShell(
    'Bảng điều khiển — webOS Dev Renew',
    'Quản lý nhiều session LG webOS Developer Mode, xem nhật ký renew và liên kết Telegram nhận cảnh báo lỗi.',
    body,
    script,
  );
}

export function renderAdminPage(user) {
  const displayName = user?.username || user?.email || `Admin #${user?.id ?? ''}`;

  const body = `
<header class="topbar">
  <div class="topbar-inner">
    <a class="brand" href="/admin">
      <span class="brand-mark">LG</span>
      <span>webOS Dev Renew — Admin</span>
    </a>
    <nav class="nav-actions" aria-label="Điều hướng quản trị">
      <a class="btn btn-sm" href="/">← Dashboard của tôi</a>
      <button class="btn btn-sm btn-icon" type="button" onclick="toggleTheme()" title="Đổi giao diện Sáng / Tối">◐</button>
      <button class="btn btn-sm btn-ghost" type="button" onclick="logout()">Đăng xuất (${escAttr(displayName)})</button>
    </nav>
  </div>
</header>

<main class="container">
  <div class="page-head">
    <div>
      <h1>Quản trị hệ thống</h1>
      <p>Giám sát toàn bộ người dùng, session LG TV, lỗi cron và phát thông báo Telegram.</p>
    </div>
    <button id="btn-run-cron" class="btn btn-primary" type="button" onclick="runCronNow()">⚡ Chạy Cron ngay</button>
  </div>

  <div class="tabs" role="tablist">
    <button id="atab-overview" class="tab-btn active" type="button" onclick="switchAdminTab('overview')">Tổng quan</button>
    <button id="atab-users" class="tab-btn" type="button" onclick="switchAdminTab('users')">Users</button>
    <button id="atab-sessions" class="tab-btn" type="button" onclick="switchAdminTab('sessions')">Tất cả Sessions</button>
    <button id="atab-settings" class="tab-btn" type="button" onclick="switchAdminTab('settings')">Cài đặt hệ thống</button>
    <button id="atab-backup" class="tab-btn" type="button" onclick="switchAdminTab('backup')">Sao lưu &amp; R2/S3</button>
    <button id="atab-broadcast" class="tab-btn" type="button" onclick="switchAdminTab('broadcast')">Broadcast Telegram</button>
  </div>

  <section id="apanel-overview" class="panel active">
    <div id="admin-kpis" class="kpi-grid"></div>
    <div class="card">
      <h2>Lỗi renew gần đây</h2>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Thời gian</th>
              <th>TV / Chủ sở hữu</th>
              <th>Mã</th>
              <th>Chi tiết lỗi</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="admin-failures-tbody">
            <tr><td colspan="5">Đang tải...</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <section id="apanel-users" class="panel">
    <div class="toolbar">
      <div class="toolbar-group">
        <input id="user-search" type="text" placeholder="Tìm username, email, Telegram...">
        <select id="user-status-filter" onchange="loadUsers()">
          <option value="">Tất cả trạng thái</option>
          <option value="active">Đang hoạt động</option>
          <option value="pending">Chờ duyệt</option>
          <option value="blocked">Đã khóa</option>
        </select>
        <button class="btn btn-sm" type="button" onclick="loadUsers()">Lọc</button>
      </div>
    </div>
    <div class="table-wrap desktop-users-table">
      <table>
        <thead>
          <tr>
            <th>ID</th>
            <th>Người dùng</th>
            <th>Vai trò</th>
            <th>Trạng thái</th>
            <th>Telegram</th>
            <th>TV / Hạn mức</th>
            <th>Hành động</th>
          </tr>
        </thead>
        <tbody id="admin-users-tbody">
          <tr><td colspan="7">Đang tải...</td></tr>
        </tbody>
      </table>
    </div>
    <div id="admin-users-mobile" class="users-mobile-list">
      <div class="empty-state">Đang tải...</div>
    </div>
  </section>

  <section id="apanel-sessions" class="panel">
    <div class="toolbar">
      <div class="toolbar-group">
        <input id="sess-search" type="text" placeholder="Tìm tên TV, username...">
        <select id="sess-status-filter" onchange="loadAdminSessions()">
          <option value="">Tất cả trạng thái</option>
          <option value="ok">OK</option>
          <option value="error">Lỗi</option>
          <option value="expired">Hết hạn</option>
          <option value="unknown">Chưa chạy</option>
        </select>
        <button class="btn btn-sm" type="button" onclick="loadAdminSessions()">Lọc</button>
      </div>
    </div>
    <div class="table-wrap">
      <table>
        <thead>
          <tr>
            <th>TV</th>
            <th>Chủ sở hữu</th>
            <th>Trạng thái</th>
            <th>Còn lại</th>
            <th>Kế tiếp</th>
            <th>Lỗi cuối</th>
            <th></th>
          </tr>
        </thead>
        <tbody id="admin-sessions-tbody">
          <tr><td colspan="7">Đang tải...</td></tr>
        </tbody>
      </table>
    </div>
  </section>

  <section id="apanel-settings" class="panel">
    <div class="card" style="max-width:520px">
      <h2>Cấu hình toàn hệ thống</h2>
      <div id="settings-banner" class="banner" role="alert"></div>
      <form onsubmit="saveSystemSettings(event)">
        <div class="field">
          <label class="checkbox-row">
            <input id="set-public-signup" type="checkbox">
            <span>Cho phép đăng ký công khai (Web &amp; Telegram)</span>
          </label>
        </div>
        <div class="field">
          <label class="checkbox-row">
            <input id="set-require-approval" type="checkbox">
            <span>Yêu cầu Admin duyệt tài khoản mới trước khi sử dụng</span>
          </label>
        </div>
        <div class="field">
          <label for="set-default-max">Hạn mức TV mặc định cho user mới</label>
          <input id="set-default-max" type="number" min="1" max="100" required>
        </div>
        <div class="field">
          <label for="set-default-interval">Chu kỳ renew mặc định (giờ)</label>
          <input id="set-default-interval" type="number" min="6" max="168" required>
        </div>
        <div class="field">
          <label for="set-batch-size">Số session tối đa xử lý mỗi lần Cron</label>
          <input id="set-batch-size" type="number" min="1" max="100" required>
        </div>
        <div class="meta-grid" style="margin-bottom:14px">
          <div class="field" style="margin:0">
            <label for="set-log-retention-days">Số ngày lưu nhật ký (1–365)</label>
            <input id="set-log-retention-days" type="number" min="1" max="365" required>
          </div>
          <div class="field" style="margin:0">
            <label for="set-log-max-rows">Giới hạn dòng log tối đa (100–50.000)</label>
            <input id="set-log-max-rows" type="number" min="100" max="50000" required>
          </div>
        </div>
        <div class="field-hint" style="margin-bottom:14px">Mỗi lần Cron chạy, hệ thống tự động xóa log quá hạn ngày và cắt bớt log cũ nhất vượt ngưỡng dòng để không làm đầy D1.</div>
        <button id="btn-save-settings" class="btn btn-primary" type="submit">Lưu cài đặt</button>
      </form>
    </div>

    <div class="card" style="max-width:520px">
      <h2>Dọn dẹp nhật ký renew (D1)</h2>
      <p id="logs-count-text" style="color:var(--text-secondary);margin:0 0 12px;">Đang đếm số dòng log hiện tại...</p>
      <div id="logs-clean-banner" class="banner" role="alert"></div>
      <div class="toolbar-group">
        <button id="btn-prune-logs" class="btn" type="button" onclick="pruneLogsNow()">🧹 Dọn log quá hạn ngay</button>
        <button id="btn-clear-all-logs" class="btn btn-danger" type="button" onclick="clearAllLogsAdmin()">🗑 Xóa toàn bộ log hiện tại</button>
      </div>
    </div>

    <div class="card" style="max-width:520px">
      <h2>Cấu hình &amp; Đồng bộ Telegram Bot (1-Click)</h2>
      <p id="tg-admin-status" style="color:var(--text-secondary);margin:0 0 12px;">Đang tải trạng thái Bot...</p>
      <div id="tg-sync-banner" class="banner" role="alert"></div>
      <form onsubmit="syncTelegramBot(event)">
        <div class="field">
          <label for="tg-bot-token">Telegram Bot Token (từ @BotFather)</label>
          <input id="tg-bot-token" type="password" class="mono" autocomplete="off" placeholder="Để trống nếu giữ nguyên token hiện tại">
          <div class="field-hint">Token và Webhook Secret sẽ được tự mã hóa AES-GCM trong D1. Không cần biến môi trường.</div>
        </div>
        <div class="field">
          <label for="tg-admin-id">Admin Telegram User ID (nhận Digest lỗi)</label>
          <input id="tg-admin-id" type="text" class="mono" placeholder="ví dụ: 123456789 (để trống nếu muốn gỡ)">
          <div class="field-hint">Khi xóa hoặc đổi ID này, tài khoản Telegram cũ sẽ tự động được hạ về quyền <code>user</code> thường (không mất tài khoản TV).</div>
        </div>
        <div class="field">
          <label class="checkbox-row">
            <input id="tg-link-current-admin" type="checkbox" checked>
            <span>Liên kết luôn ID này vào tài khoản Web Admin hiện tại (tránh tạo user Telegram trùng)</span>
          </label>
        </div>
        <button id="btn-sync-tg" class="btn btn-primary" type="submit">Lưu &amp; Đồng bộ Telegram Bot</button>
      </form>
    </div>
  </section>

  <section id="apanel-backup" class="panel">
    <div class="card" style="max-width:640px">
      <h2>Sao lưu toàn bộ hệ thống (Tải về JSON)</h2>
      <p style="font-size:13px;color:var(--text-secondary);margin:0 0 12px;">
        Xuất toàn bộ người dùng, session TV (đã mã hóa AES-GCM), <code>MASTER_KEY</code>, cấu hình Telegram Bot, Admin ID và cấu hình R2/S3.
      </p>
      <div id="bk-export-banner" class="banner" role="alert"></div>
      <form onsubmit="downloadBackup(event)">
        <div class="field">
          <label for="bk-export-pwd">Mật khẩu mã hóa AES-256-GCM (tùy chọn, ≥ 8 ký tự)</label>
          <input id="bk-export-pwd" type="password" autocomplete="new-password" placeholder="Để trống nếu tải JSON thường">
        </div>
        <div class="field">
          <label class="checkbox-row">
            <input id="bk-include-logs" type="checkbox" checked>
            <span>Bao gồm lịch sử <code>renew_logs</code></span>
          </label>
        </div>
        <button id="btn-bk-export" class="btn btn-primary" type="submit">⬇ Tải bản sao lưu (.json)</button>
      </form>
    </div>

    <div class="card" style="max-width:640px">
      <h2>Phục hồi từ tệp JSON</h2>
      <div id="bk-restore-banner" class="banner" role="alert"></div>
      <form onsubmit="restoreBackupFromFile(event)">
        <div class="field">
          <label for="bk-restore-file">Chọn tệp sao lưu (.json)</label>
          <input id="bk-restore-file" type="file" accept=".json,application/json" required>
        </div>
        <div class="field">
          <label for="bk-restore-pwd">Mật khẩu giải mã (nếu tệp được mã hóa)</label>
          <input id="bk-restore-pwd" type="password" autocomplete="off" placeholder="Nhập mật khẩu đã dùng khi sao lưu">
        </div>
        <button id="btn-bk-restore" class="btn btn-danger" type="submit">Phục hồi toàn bộ dữ liệu</button>
      </form>
    </div>

    <div class="card" style="max-width:640px">
      <h2>Cấu hình Sao lưu tự động Cloudflare R2 / S3</h2>
      <p id="r2-status-text" style="font-size:13px;color:var(--text-secondary);margin:0 0 12px;">Đang tải trạng thái R2/S3...</p>
      <div id="r2-banner" class="banner" role="alert"></div>
      <form onsubmit="saveR2Config(event)">
        <div class="field">
          <label class="checkbox-row">
            <input id="r2-enabled" type="checkbox">
            <span>Bật tự động sao lưu mã hóa lên R2/S3 theo lịch Cron</span>
          </label>
        </div>
        <div class="field">
          <label for="r2-endpoint">Endpoint URL (bắt buộc https://)</label>
          <input id="r2-endpoint" type="text" class="mono" placeholder="https://&lt;account_id&gt;.r2.cloudflarestorage.com">
        </div>
        <div class="meta-grid" style="margin-bottom:14px">
          <div class="field" style="margin:0">
            <label for="r2-bucket">Bucket</label>
            <input id="r2-bucket" type="text" class="mono" placeholder="my-backup-bucket">
          </div>
          <div class="field" style="margin:0">
            <label for="r2-region">Region</label>
            <input id="r2-region" type="text" class="mono" value="auto">
          </div>
        </div>
        <div class="field">
          <label for="r2-prefix">Prefix thư mục</label>
          <input id="r2-prefix" type="text" class="mono" value="webos-backups/">
        </div>
        <div class="field">
          <label for="r2-access-key">Access Key ID</label>
          <input id="r2-access-key" type="text" class="mono" autocomplete="off">
        </div>
        <div class="field">
          <label for="r2-secret-key">Secret Access Key</label>
          <input id="r2-secret-key" type="password" class="mono" autocomplete="new-password" placeholder="Để trống nếu giữ nguyên key đã lưu">
        </div>
        <div class="field">
          <label for="r2-backup-pwd">Mật khẩu mã hóa bản sao lưu R2/S3 (≥ 8 ký tự)</label>
          <input id="r2-backup-pwd" type="password" autocomplete="new-password" placeholder="Để trống nếu giữ nguyên mật khẩu đã lưu">
        </div>
        <div class="meta-grid" style="margin-bottom:14px">
          <div class="field" style="margin:0">
            <label for="r2-max-backups">Số bản giữ lại tối đa</label>
            <input id="r2-max-backups" type="number" min="1" max="100" value="10">
          </div>
          <div class="field" style="margin:0">
            <label for="r2-interval">Chu kỳ tự sao lưu</label>
            <select id="r2-interval">
              <option value="0">Chỉ sao lưu thủ công</option>
              <option value="6">Mỗi 6 giờ</option>
              <option value="12">Mỗi 12 giờ</option>
              <option value="24" selected>Mỗi 24 giờ</option>
              <option value="72">Mỗi 3 ngày</option>
              <option value="168">Mỗi 7 ngày</option>
            </select>
          </div>
        </div>
        <div class="toolbar-group">
          <button id="btn-r2-save" class="btn btn-primary" type="submit">Lưu cấu hình R2/S3</button>
          <button id="btn-r2-run" class="btn" type="button" onclick="runR2BackupNow()">☁ Sao lưu lên R2/S3 ngay</button>
        </div>
      </form>
    </div>

    <div class="card">
      <div class="toolbar" style="margin-bottom:10px">
        <h2 style="margin:0">Danh sách bản sao lưu trên R2/S3</h2>
        <button class="btn btn-sm" type="button" onclick="loadR2List()">↻ Tải danh sách</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Tên tệp (key)</th>
              <th>Dung lượng</th>
              <th>Thời gian</th>
              <th></th>
            </tr>
          </thead>
          <tbody id="r2-list-tbody">
            <tr><td colspan="4" style="color:var(--text-muted)">Chưa tải danh sách.</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>

  <section id="apanel-broadcast" class="panel">
    <div class="card" style="max-width:600px">
      <h2>Gửi thông báo tới toàn bộ người dùng Telegram</h2>
      <div id="bc-banner" class="banner" role="alert"></div>
      <form onsubmit="sendBroadcast(event)">
        <div class="field">
          <label for="bc-message">Nội dung thông báo</label>
          <textarea id="bc-message" rows="5" maxlength="3500" required placeholder="Nhập nội dung bảo trì, cập nhật hoặc cảnh báo chung..."></textarea>
        </div>
        <button id="btn-send-bc" class="btn btn-primary" type="submit">Gửi Broadcast</button>
      </form>
    </div>
  </section>
</main>

<div id="user-modal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="umodal-title">
  <div class="modal">
    <div class="modal-head">
      <h2 id="umodal-title">Quản lý người dùng</h2>
      <button class="btn btn-ghost btn-sm" type="button" onclick="closeUserModal()">✕</button>
    </div>
    <div id="umodal-banner" class="banner" role="alert"></div>
    <form onsubmit="submitUserModal(event)">
      <input id="umodal-id" type="hidden">
      <div class="field">
        <label for="umodal-role">Vai trò</label>
        <select id="umodal-role">
          <option value="user">User thường</option>
          <option value="admin">Admin (toàn quyền + không giới hạn)</option>
        </select>
      </div>
      <div class="field">
        <label for="umodal-status">Trạng thái</label>
        <select id="umodal-status">
          <option value="active">Đang hoạt động (active)</option>
          <option value="pending">Chờ duyệt (pending)</option>
          <option value="blocked">Đã khóa (blocked)</option>
        </select>
      </div>
      <div class="field">
        <label class="checkbox-row">
          <input id="umodal-unlimited" type="checkbox" onchange="toggleUserQuotaInput()">
          <span>Phân quyền dùng <strong>Không giới hạn (∞)</strong> số TV &amp; bỏ cooldown</span>
        </label>
      </div>
      <div class="field" id="umodal-quota-wrap">
        <label for="umodal-quota">Hạn mức số TV tối đa (0–200)</label>
        <input id="umodal-quota" type="number" min="0" max="200" value="5">
      </div>
      <div class="field" id="umodal-unlink-wrap" style="display:none">
        <label class="checkbox-row">
          <input id="umodal-unlink-tg" type="checkbox">
          <span>Hủy liên kết Telegram khỏi tài khoản này</span>
        </label>
      </div>
      <div class="field">
        <label for="umodal-new-pwd">Đặt lại mật khẩu Web (tùy chọn, ≥ 6 ký tự)</label>
        <input id="umodal-new-pwd" type="password" autocomplete="new-password" placeholder="Để trống nếu không đổi">
      </div>
      <div class="modal-foot" style="justify-content:space-between">
        <button id="umodal-del-btn" class="btn btn-danger" type="button" onclick="deleteUserFromModal()">Xóa user</button>
        <div class="toolbar-group">
          <button class="btn" type="button" onclick="closeUserModal()">Hủy</button>
          <button id="umodal-save-btn" class="btn btn-primary" type="submit">Lưu thay đổi</button>
        </div>
      </div>
    </form>
  </div>
</div>`;

  const script = `
var adminUsersCache = [];

function switchAdminTab(name) {
  var tabs = ['overview', 'users', 'sessions', 'settings', 'backup', 'broadcast'];
  for (var i = 0; i < tabs.length; i++) {
    var t = tabs[i];
    document.getElementById('atab-' + t).className = 'tab-btn' + (t === name ? ' active' : '');
    document.getElementById('apanel-' + t).className = 'panel' + (t === name ? ' active' : '');
  }
  if (name === 'overview') loadOverview();
  if (name === 'users') loadUsers();
  if (name === 'sessions') loadAdminSessions();
  if (name === 'settings') loadSettings();
  if (name === 'backup') { loadR2Config(); }
}

function loadOverview() {
  apiFetch('/api/admin/overview').then(function(data) {
    var u = data.stats.users;
    var s = data.stats.sessions;
    document.getElementById('admin-kpis').innerHTML =
      '<div class="kpi-card"><div class="kpi-label">Tổng Users</div><div class="kpi-value">' + u.total + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Users Chờ duyệt</div><div class="kpi-value warn">' + u.pending + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Users Đã khóa</div><div class="kpi-value err">' + u.blocked + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Session OK</div><div class="kpi-value ok">' + s.ok + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Session Lỗi</div><div class="kpi-value warn">' + s.error + '</div></div>' +
      '<div class="kpi-card"><div class="kpi-label">Session Hết hạn</div><div class="kpi-value err">' + s.expired + '</div></div>';

    var failures = data.recent_failures || [];
    var tbody = document.getElementById('admin-failures-tbody');
    if (failures.length === 0) {
      tbody.innerHTML = '<tr><td colspan="5" style="color:var(--ok)">Không có lỗi renew nào gần đây.</td></tr>';
      return;
    }
    var html = '';
    for (var i = 0; i < failures.length; i++) {
      var f = failures[i];
      var owner = f.owner_username || f.owner_telegram_username || ('user#' + f.user_id);
      html += '<tr>';
      html += '<td style="white-space:nowrap">' + escHtml(fmtTime(f.created_at)) + '</td>';
      html += '<td><strong>' + escHtml(f.session_name || ('#' + (f.session_id || '—'))) + '</strong><br><span style="color:var(--text-muted);font-size:12px">' + escHtml(owner) + '</span></td>';
      html += '<td><span class="badge badge-error">' + escHtml(f.result_code || f.http_status || 'ERR') + '</span></td>';
      html += '<td>' + escHtml(f.message || '') + '</td>';
      html += '<td>' + (f.session_id ? '<button class="btn btn-sm" type="button" onclick="forceRenew(' + f.session_id + ')">Force Renew</button>' : '') + '</td>';
      html += '</tr>';
    }
    tbody.innerHTML = html;
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function formatQuotaDisplay(u) {
  if (u.role === 'admin' || Number(u.max_sessions) === -1) {
    return escHtml(u.session_count || 0) + ' / <strong>∞</strong>';
  }
  return escHtml(u.session_count || 0) + ' / ' + escHtml(u.max_sessions);
}

function loadUsers() {
  var q = document.getElementById('user-search').value.trim();
  var status = document.getElementById('user-status-filter').value;
  var qs = [];
  if (q) qs.push('q=' + encodeURIComponent(q));
  if (status) qs.push('status=' + encodeURIComponent(status));
  apiFetch('/api/admin/users' + (qs.length ? '?' + qs.join('&') : '')).then(function(data) {
    var users = data.users || [];
    adminUsersCache = users;
    var tbody = document.getElementById('admin-users-tbody');
    var mobile = document.getElementById('admin-users-mobile');
    if (users.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7">Không tìm thấy user nào.</td></tr>';
      mobile.innerHTML = '<div class="empty-state">Không tìm thấy user nào.</div>';
      return;
    }
    var html = '';
    var mhtml = '';
    for (var i = 0; i < users.length; i++) {
      var u = users[i];
      var name = u.username || u.email || u.telegram_username || ('user#' + u.id);
      var tgText = u.telegram_chat_id ? (u.telegram_username ? '@' + u.telegram_username : String(u.telegram_chat_id)) : '—';
      var roleBadge = '<span class="badge ' + (u.role === 'admin' ? 'badge-admin' : 'badge-unknown') + '">' + escHtml(u.role) + '</span>';
      var statusBadge = '<span class="badge badge-' + escHtml(u.status) + '">' + escHtml(u.status) + '</span>';
      var quotaHtml = formatQuotaDisplay(u);

      html += '<tr>';
      html += '<td>#' + escHtml(u.id) + '</td>';
      html += '<td><strong>' + escHtml(name) + '</strong>' + (u.email ? '<br><span style="font-size:12px;color:var(--text-muted)">' + escHtml(u.email) + '</span>' : '') + '</td>';
      html += '<td>' + roleBadge + '</td>';
      html += '<td>' + statusBadge + '</td>';
      html += '<td>' + escHtml(tgText) + '</td>';
      html += '<td>' + quotaHtml + '</td>';
      html += '<td style="white-space:nowrap">';
      html += '<button class="btn btn-sm btn-primary" type="button" onclick="openUserModal(' + u.id + ')">Quản lý</button> ';
      if (u.status === 'pending') html += '<button class="btn btn-sm" type="button" onclick="setUserStatus(' + u.id + ', \\'active\\')">Duyệt</button> ';
      html += '</td></tr>';

      mhtml += '<article class="user-mcard">';
      mhtml += '<div class="user-mcard-head"><div><strong>#' + escHtml(u.id) + ' ' + escHtml(name) + '</strong>' + (u.email ? '<div style="font-size:12px;color:var(--text-muted)">' + escHtml(u.email) + '</div>' : '') + '</div><div class="toolbar-group" style="gap:4px">' + roleBadge + statusBadge + '</div></div>';
      mhtml += '<div class="user-mcard-meta"><span>TG: <strong>' + escHtml(tgText) + '</strong></span><span>TV: ' + quotaHtml + '</span></div>';
      mhtml += '<div class="user-mcard-actions">';
      mhtml += '<button class="btn btn-sm btn-primary" type="button" onclick="openUserModal(' + u.id + ')">Quản lý</button>';
      if (u.status === 'pending') mhtml += '<button class="btn btn-sm" type="button" onclick="setUserStatus(' + u.id + ', \\'active\\')">Duyệt</button>';
      if (u.status !== 'blocked' && u.role !== 'admin') mhtml += '<button class="btn btn-sm btn-danger" type="button" onclick="setUserStatus(' + u.id + ', \\'blocked\\')">Khóa</button>';
      if (u.status === 'blocked') mhtml += '<button class="btn btn-sm" type="button" onclick="setUserStatus(' + u.id + ', \\'active\\')">Mở khóa</button>';
      mhtml += '</div></article>';
    }
    tbody.innerHTML = html;
    mobile.innerHTML = mhtml;
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function toggleUserQuotaInput() {
  var isUnlim = document.getElementById('umodal-unlimited').checked;
  document.getElementById('umodal-quota-wrap').style.display = isUnlim ? 'none' : 'block';
}

function openUserModal(id) {
  var found = null;
  for (var i = 0; i < adminUsersCache.length; i++) {
    if (Number(adminUsersCache[i].id) === Number(id)) { found = adminUsersCache[i]; break; }
  }
  if (!found) return;
  var name = found.username || found.email || found.telegram_username || ('user#' + found.id);
  document.getElementById('umodal-title').textContent = 'Quản lý #' + found.id + ' — ' + name;
  document.getElementById('umodal-id').value = String(found.id);
  document.getElementById('umodal-role').value = found.role || 'user';
  document.getElementById('umodal-status').value = found.status || 'active';
  var isUnlim = Number(found.max_sessions) === -1;
  document.getElementById('umodal-unlimited').checked = isUnlim;
  document.getElementById('umodal-quota').value = isUnlim ? '5' : String(found.max_sessions != null ? found.max_sessions : 5);
  toggleUserQuotaInput();
  document.getElementById('umodal-unlink-wrap').style.display = found.telegram_chat_id ? 'block' : 'none';
  document.getElementById('umodal-unlink-tg').checked = false;
  document.getElementById('umodal-new-pwd').value = '';
  document.getElementById('umodal-del-btn').style.display = found.role === 'admin' ? 'none' : 'inline-flex';
  document.getElementById('umodal-banner').className = 'banner';
  document.getElementById('user-modal').className = 'modal-backdrop open';
}

function closeUserModal() {
  document.getElementById('user-modal').className = 'modal-backdrop';
}

function submitUserModal(e) {
  e.preventDefault();
  var id = Number(document.getElementById('umodal-id').value);
  var btn = document.getElementById('umodal-save-btn');
  var banner = document.getElementById('umodal-banner');
  btn.disabled = true;

  var isUnlim = document.getElementById('umodal-unlimited').checked;
  var payload = {
    role: document.getElementById('umodal-role').value,
    status: document.getElementById('umodal-status').value,
    max_sessions: isUnlim ? -1 : Number(document.getElementById('umodal-quota').value)
  };
  if (document.getElementById('umodal-unlink-tg').checked) {
    payload.unlink_telegram = true;
  }
  var newPwd = document.getElementById('umodal-new-pwd').value;
  if (newPwd) payload.new_password = newPwd;

  apiFetch('/api/admin/users/' + id, { method: 'PATCH', body: payload }).then(function() {
    closeUserModal();
    showToast('Đã lưu thay đổi cho user #' + id, 'ok');
    loadUsers();
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
  });
}

function deleteUserFromModal() {
  var id = Number(document.getElementById('umodal-id').value);
  if (!window.confirm('Xóa user #' + id + ' sẽ xóa toàn bộ TV và logs của họ. Tiếp tục?')) return;
  apiFetch('/api/admin/users/' + id, { method: 'DELETE' }).then(function() {
    closeUserModal();
    showToast('Đã xóa user #' + id, 'ok');
    loadUsers();
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function setUserStatus(id, status) {
  apiFetch('/api/admin/users/' + id, { method: 'PATCH', body: { status: status } }).then(function() {
    showToast('Đã cập nhật trạng thái user #' + id, 'ok');
    loadUsers();
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function removeUser(id) {
  if (!window.confirm('Xóa user #' + id + ' sẽ xóa toàn bộ TV và logs của họ. Tiếp tục?')) return;
  apiFetch('/api/admin/users/' + id, { method: 'DELETE' }).then(function() {
    showToast('Đã xóa user #' + id, 'ok');
    loadUsers();
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function loadAdminSessions() {
  var q = document.getElementById('sess-search').value.trim();
  var status = document.getElementById('sess-status-filter').value;
  var qs = [];
  if (q) qs.push('q=' + encodeURIComponent(q));
  if (status) qs.push('status=' + encodeURIComponent(status));
  apiFetch('/api/admin/sessions' + (qs.length ? '?' + qs.join('&') : '')).then(function(data) {
    var list = data.sessions || [];
    var tbody = document.getElementById('admin-sessions-tbody');
    if (list.length === 0) {
      tbody.innerHTML = '<tr><td colspan="7">Không có session nào.</td></tr>';
      return;
    }
    var html = '';
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      var owner = s.owner_username || s.owner_telegram_username || ('user#' + s.user_id);
      var bCls = s.last_status === 'ok' ? 'badge-ok' : s.last_status === 'error' ? 'badge-error' : s.last_status === 'expired' ? 'badge-expired' : 'badge-unknown';
      html += '<tr>';
      html += '<td><strong>' + escHtml(s.name) + '</strong><br><span class="mono" style="font-size:11.5px;color:var(--text-muted)">' + escHtml(s.token_hint) + '</span></td>';
      html += '<td>' + escHtml(owner) + '</td>';
      html += '<td><span class="badge ' + bCls + '">' + escHtml(s.enabled ? s.last_status : 'tắt') + '</span></td>';
      html += '<td>' + escHtml(fmtRemain(s.last_remaining_hours)) + '</td>';
      html += '<td>' + escHtml(fmtCountdown(s.next_renew_at)) + '</td>';
      html += '<td style="max-width:220px;word-break:break-word;font-size:12px">' + escHtml(s.last_error || '—') + '</td>';
      html += '<td><button class="btn btn-sm" type="button" onclick="forceRenew(' + s.id + ')">Force Renew</button></td>';
      html += '</tr>';
    }
    tbody.innerHTML = html;
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function forceRenew(sessionId) {
  apiFetch('/api/admin/sessions/' + sessionId + '/renew', { method: 'POST' }).then(function(data) {
    var r = data.result || {};
    showToast(r.status === 'ok' ? 'Force renew thành công!' : (r.message || 'Thất bại'), r.status === 'ok' ? 'ok' : 'err');
    loadOverview();
    if (document.getElementById('apanel-sessions').className.indexOf('active') !== -1) loadAdminSessions();
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function runCronNow() {
  var btn = document.getElementById('btn-run-cron');
  btn.disabled = true;
  btn.textContent = 'Đang chạy...';
  apiFetch('/api/admin/cron/run', { method: 'POST' }).then(function(data) {
    var s = data.summary || {};
    showToast('Cron xong: ' + (s.processed || 0) + ' xử lý (' + (s.ok || 0) + ' OK, ' + (s.error || 0) + ' lỗi, ' + (s.expired || 0) + ' hết hạn).', (s.error || s.expired) ? 'err' : 'ok');
    loadOverview();
  }).catch(function(err) {
    showToast(err.message, 'err');
  }).finally(function() {
    btn.disabled = false;
    btn.textContent = '⚡ Chạy Cron ngay';
  });
}

function renderTgAdminStatus(tg) {
  var el = document.getElementById('tg-admin-status');
  if (!el) return;
  if (!tg || !tg.configured) {
    el.innerHTML = '<span class="badge badge-pending">Chưa cấu hình</span> Nhập Bot Token từ @BotFather bên dưới để tự đăng ký Webhook &amp; danh sách lệnh.';
    return;
  }
  var syncBadge = tg.webhook_synced
    ? '<span class="badge badge-ok">Webhook đã đồng bộ</span>'
    : '<span class="badge badge-error">Chưa đồng bộ Webhook</span>';
  var sourceTag = tg.from_env ? ' (Worker Secret)' : ' (D1 encrypted)';
  el.innerHTML = syncBadge + ' <strong>@' + escHtml(tg.bot_username || 'unknown') + '</strong>' + sourceTag;
}

function loadSettings() {
  apiFetch('/api/admin/settings').then(function(data) {
    var st = data.settings || {};
    document.getElementById('set-public-signup').checked = st.allow_public_signup === '1';
    document.getElementById('set-require-approval').checked = st.require_admin_approval === '1';
    document.getElementById('set-default-max').value = st.default_max_sessions || '5';
    document.getElementById('set-default-interval').value = st.default_renew_interval_hours || '24';
    document.getElementById('set-batch-size').value = st.cron_batch_size || '20';
    document.getElementById('set-log-retention-days').value = st.log_retention_days || '14';
    document.getElementById('set-log-max-rows').value = st.log_max_rows || '2000';
    var lc = data.logs_count != null ? data.logs_count : 0;
    document.getElementById('logs-count-text').innerHTML = 'Hiện đang lưu <strong>' + escHtml(lc) + '</strong> dòng nhật ký trong D1.';
  }).catch(function(err) {
    showToast(err.message, 'err');
  });

  apiFetch('/api/admin/telegram/config').then(function(data) {
    var tg = data.telegram || {};
    renderTgAdminStatus(tg);
    document.getElementById('tg-admin-id').value = tg.admin_telegram_id || '';
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function syncTelegramBot(e) {
  e.preventDefault();
  var btn = document.getElementById('btn-sync-tg');
  var banner = document.getElementById('tg-sync-banner');
  btn.disabled = true;
  btn.textContent = 'Đang đồng bộ...';
  var payload = {
    admin_telegram_id: document.getElementById('tg-admin-id').value.trim(),
    link_current_admin: document.getElementById('tg-link-current-admin').checked
  };
  var token = document.getElementById('tg-bot-token').value.trim();
  if (token) payload.bot_token = token;

  apiFetch('/api/admin/telegram/sync', {
    method: 'POST',
    body: payload
  }).then(function(data) {
    document.getElementById('tg-bot-token').value = '';
    renderTgAdminStatus(data.status || {});
    var extra = '';
    if (data.demoted_user) extra += ' · Đã gỡ quyền Admin của #' + data.demoted_user.id;
    if (data.admin_linked_user) extra += ' · Đã gắn Admin ID cho #' + data.admin_linked_user.id;
    if (data.webhook_synced) {
      banner.textContent = 'Đã đồng bộ @' + (data.bot_username || '') + ' thành công!' + extra;
      banner.className = 'banner show banner-ok';
    } else {
      banner.textContent = 'Đã lưu token @' + (data.bot_username || '') + ' nhưng đồng bộ webhook lỗi: ' + (data.webhook_error || 'Không rõ') + extra;
      banner.className = 'banner show banner-warn';
    }
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
    btn.textContent = 'Lưu & Đồng bộ Telegram Bot';
  });
}

function saveSystemSettings(e) {
  e.preventDefault();
  var banner = document.getElementById('settings-banner');
  apiFetch('/api/admin/settings', {
    method: 'PATCH',
    body: {
      allow_public_signup: document.getElementById('set-public-signup').checked,
      require_admin_approval: document.getElementById('set-require-approval').checked,
      default_max_sessions: Number(document.getElementById('set-default-max').value),
      default_renew_interval_hours: Number(document.getElementById('set-default-interval').value),
      cron_batch_size: Number(document.getElementById('set-batch-size').value),
      log_retention_days: Number(document.getElementById('set-log-retention-days').value),
      log_max_rows: Number(document.getElementById('set-log-max-rows').value)
    }
  }).then(function(data) {
    banner.textContent = 'Đã lưu cài đặt hệ thống.';
    banner.className = 'banner show banner-ok';
    if (data && data.logs_count != null) {
      document.getElementById('logs-count-text').innerHTML = 'Hiện đang lưu <strong>' + escHtml(data.logs_count) + '</strong> dòng nhật ký trong D1.';
    }
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  });
}

function pruneLogsNow() {
  var btn = document.getElementById('btn-prune-logs');
  var banner = document.getElementById('logs-clean-banner');
  btn.disabled = true;
  apiFetch('/api/admin/logs/prune', { method: 'POST' }).then(function(data) {
    document.getElementById('logs-count-text').innerHTML = 'Hiện đang lưu <strong>' + escHtml(data.remaining != null ? data.remaining : 0) + '</strong> dòng nhật ký trong D1.';
    banner.textContent = 'Đã dọn ' + (data.deleted || 0) + ' dòng log cũ/vượt ngưỡng (còn lại ' + (data.remaining || 0) + ' dòng).';
    banner.className = 'banner show banner-ok';
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
  });
}

function clearAllLogsAdmin() {
  if (!window.confirm('Xóa TOÀN BỘ nhật ký renew_logs hiện tại trong D1? Thao tác này không thể hoàn tác.')) return;
  var btn = document.getElementById('btn-clear-all-logs');
  var banner = document.getElementById('logs-clean-banner');
  btn.disabled = true;
  apiFetch('/api/admin/logs', { method: 'DELETE' }).then(function(data) {
    document.getElementById('logs-count-text').innerHTML = 'Hiện đang lưu <strong>0</strong> dòng nhật ký trong D1.';
    banner.textContent = 'Đã xóa toàn bộ ' + (data.deleted || 0) + ' dòng nhật ký.';
    banner.className = 'banner show banner-ok';
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
  });
}

function fmtBytes(n) {
  var num = Number(n || 0);
  if (num < 1024) return num + ' B';
  if (num < 1024 * 1024) return (num / 1024).toFixed(1) + ' KB';
  return (num / (1024 * 1024)).toFixed(2) + ' MB';
}

function downloadBackup(e) {
  e.preventDefault();
  var btn = document.getElementById('btn-bk-export');
  var banner = document.getElementById('bk-export-banner');
  btn.disabled = true;
  banner.className = 'banner';
  var pwd = document.getElementById('bk-export-pwd').value.trim();
  var includeLogs = document.getElementById('bk-include-logs').checked;

  fetch('/api/admin/backup/export', {
    method: 'POST',
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: pwd, include_logs: includeLogs })
  }).then(function(res) {
    if (!res.ok) {
      return res.json().catch(function() { return {}; }).then(function(d) {
        throw new Error(d.error || ('Lỗi HTTP ' + res.status));
      });
    }
    var disp = res.headers.get('Content-Disposition') || '';
    var match = disp.match(/filename="([^"]+)"/);
    var fname = match ? match[1] : 'webos-dev-renew-backup.json';
    return res.blob().then(function(blob) {
      var a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = fname;
      document.body.appendChild(a);
      a.click();
      setTimeout(function() {
        URL.revokeObjectURL(a.href);
        a.remove();
      }, 1000);
      banner.textContent = 'Đã tải xuống bản sao lưu: ' + fname + (pwd ? ' (đã mã hóa AES-256-GCM).' : ' (chưa mã hóa).');
      banner.className = 'banner show banner-ok';
    });
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
  });
}

function restoreBackupFromFile(e) {
  e.preventDefault();
  var fileInput = document.getElementById('bk-restore-file');
  var banner = document.getElementById('bk-restore-banner');
  var btn = document.getElementById('btn-bk-restore');
  if (!fileInput.files || !fileInput.files[0]) {
    banner.textContent = 'Vui lòng chọn tệp .json sao lưu.';
    banner.className = 'banner show banner-err';
    return;
  }
  if (!window.confirm('Phục hồi sẽ GHI ĐÈ toàn bộ dữ liệu hiện tại bằng bản sao lưu. Bạn chắc chắn muốn tiếp tục?')) return;

  btn.disabled = true;
  var pwd = document.getElementById('bk-restore-pwd').value.trim();
  var reader = new FileReader();
  reader.onload = function() {
    var envelope;
    try {
      envelope = JSON.parse(String(reader.result || ''));
    } catch (err) {
      banner.textContent = 'Tệp không phải JSON hợp lệ.';
      banner.className = 'banner show banner-err';
      btn.disabled = false;
      return;
    }
    apiFetch('/api/admin/backup/restore', {
      method: 'POST',
      body: { backup: envelope, password: pwd }
    }).then(function(data) {
      banner.textContent = 'Phục hồi thành công (' + (data.total_rows || 0) + ' dòng dữ liệu). Telegram config: ' + (data.telegram_configured ? 'đã khôi phục' : 'chưa có') + '.';
      banner.className = 'banner show banner-ok';
      fileInput.value = '';
      document.getElementById('bk-restore-pwd').value = '';
      loadOverview();
    }).catch(function(err) {
      banner.textContent = err.message;
      banner.className = 'banner show banner-err';
    }).finally(function() {
      btn.disabled = false;
    });
  };
  reader.onerror = function() {
    banner.textContent = 'Không đọc được tệp.';
    banner.className = 'banner show banner-err';
    btn.disabled = false;
  };
  reader.readAsText(fileInput.files[0]);
}

function renderR2Status(r2) {
  var el = document.getElementById('r2-status-text');
  if (!el) return;
  if (!r2 || !r2.enabled) {
    el.innerHTML = '<span class="badge badge-unknown">Đang tắt</span> Bật và điền thông tin R2/S3 để tự động sao lưu mã hóa theo lịch Cron.';
    return;
  }
  var lastText = r2.last_backup_at ? (' · Lần cuối: <strong>' + escHtml(fmtTime(r2.last_backup_at)) + '</strong>') : ' · Chưa chạy lần nào';
  var errText = (r2.last_status && r2.last_status.ok === false) ? (' <span class="badge badge-error">Lỗi: ' + escHtml(r2.last_status.error || '') + '</span>') : '';
  el.innerHTML = '<span class="badge badge-ok">Đang bật</span> Bucket: <strong class="mono">' + escHtml(r2.bucket || '') + '</strong>' + lastText + errText;
}

function loadR2Config() {
  apiFetch('/api/admin/backup/r2/config').then(function(data) {
    var r2 = data.r2 || {};
    document.getElementById('r2-enabled').checked = Boolean(r2.enabled);
    document.getElementById('r2-endpoint').value = r2.endpoint || '';
    document.getElementById('r2-bucket').value = r2.bucket || '';
    document.getElementById('r2-region').value = r2.region || 'auto';
    document.getElementById('r2-prefix').value = r2.prefix || 'webos-backups/';
    document.getElementById('r2-access-key').value = r2.access_key_id || '';
    document.getElementById('r2-secret-key').value = '';
    document.getElementById('r2-backup-pwd').value = '';
    document.getElementById('r2-max-backups').value = String(r2.max_backups || 10);
    document.getElementById('r2-interval').value = String(r2.schedule_interval_hours != null ? r2.schedule_interval_hours : 24);
    renderR2Status(r2);
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function saveR2Config(e) {
  e.preventDefault();
  var btn = document.getElementById('btn-r2-save');
  var banner = document.getElementById('r2-banner');
  btn.disabled = true;
  var payload = {
    enabled: document.getElementById('r2-enabled').checked,
    endpoint: document.getElementById('r2-endpoint').value.trim(),
    bucket: document.getElementById('r2-bucket').value.trim(),
    region: document.getElementById('r2-region').value.trim(),
    prefix: document.getElementById('r2-prefix').value.trim(),
    access_key_id: document.getElementById('r2-access-key').value.trim(),
    max_backups: Number(document.getElementById('r2-max-backups').value),
    schedule_interval_hours: Number(document.getElementById('r2-interval').value)
  };
  var sk = document.getElementById('r2-secret-key').value.trim();
  if (sk) payload.secret_access_key = sk;
  var bp = document.getElementById('r2-backup-pwd').value.trim();
  if (bp) payload.backup_password = bp;

  apiFetch('/api/admin/backup/r2/config', { method: 'PATCH', body: payload }).then(function(data) {
    document.getElementById('r2-secret-key').value = '';
    document.getElementById('r2-backup-pwd').value = '';
    renderR2Status(data.r2 || {});
    banner.textContent = 'Đã lưu cấu hình R2/S3 (mã hóa AES-GCM trong D1).';
    banner.className = 'banner show banner-ok';
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
  });
}

function runR2BackupNow() {
  var btn = document.getElementById('btn-r2-run');
  var banner = document.getElementById('r2-banner');
  btn.disabled = true;
  btn.textContent = 'Đang upload...';
  apiFetch('/api/admin/backup/r2/run', { method: 'POST' }).then(function(data) {
    renderR2Status(data.r2 || {});
    var b = data.backup || {};
    banner.textContent = 'Đã sao lưu thành công: ' + (b.key || '') + ' (' + fmtBytes(b.size) + ', đã dọn ' + (b.deleted_old || 0) + ' bản cũ).';
    banner.className = 'banner show banner-ok';
    loadR2List();
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
    btn.textContent = '☁ Sao lưu lên R2/S3 ngay';
  });
}

function loadR2List() {
  var tbody = document.getElementById('r2-list-tbody');
  tbody.innerHTML = '<tr><td colspan="4">Đang tải danh sách từ R2/S3...</td></tr>';
  apiFetch('/api/admin/backup/r2/list').then(function(data) {
    var items = data.items || [];
    if (items.length === 0) {
      tbody.innerHTML = '<tr><td colspan="4" style="color:var(--text-muted)">Chưa có bản sao lưu nào trên R2/S3.</td></tr>';
      return;
    }
    var html = '';
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      var safeKey = encodeURIComponent(it.key);
      html += '<tr>';
      html += '<td class="mono" style="font-size:12px;word-break:break-all">' + escHtml(it.key) + '</td>';
      html += '<td style="white-space:nowrap">' + escHtml(fmtBytes(it.size)) + '</td>';
      html += '<td style="white-space:nowrap">' + escHtml(it.last_modified ? fmtTime(Math.floor(Date.parse(it.last_modified) / 1000)) : '—') + '</td>';
      html += '<td style="white-space:nowrap">';
      html += '<button class="btn btn-sm" type="button" onclick="restoreFromR2(decodeURIComponent(\\'' + safeKey + '\\'))">Phục hồi</button> ';
      html += '<button class="btn btn-sm btn-danger" type="button" onclick="deleteR2Object(decodeURIComponent(\\'' + safeKey + '\\'))">Xóa</button>';
      html += '</td></tr>';
    }
    tbody.innerHTML = html;
  }).catch(function(err) {
    tbody.innerHTML = '<tr><td colspan="4" style="color:var(--err)">' + escHtml(err.message) + '</td></tr>';
  });
}

function restoreFromR2(key) {
  if (!window.confirm('Phục hồi toàn bộ dữ liệu từ bản sao lưu R2/S3: ' + key + '?')) return;
  var customPwd = window.prompt('Nhập mật khẩu giải mã (bỏ trống để dùng mật khẩu đã lưu trong cấu hình R2/S3):', '');
  if (customPwd === null) return;
  apiFetch('/api/admin/backup/r2/restore', {
    method: 'POST',
    body: { key: key, password: customPwd.trim() }
  }).then(function(data) {
    showToast('Đã phục hồi ' + (data.total_rows || 0) + ' dòng từ R2/S3!', 'ok');
    loadOverview();
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function deleteR2Object(key) {
  if (!window.confirm('Xóa vĩnh viễn tệp trên R2/S3: ' + key + '?')) return;
  apiFetch('/api/admin/backup/r2/object', {
    method: 'DELETE',
    body: { key: key }
  }).then(function() {
    showToast('Đã xóa bản sao lưu trên R2/S3.', 'ok');
    loadR2List();
  }).catch(function(err) {
    showToast(err.message, 'err');
  });
}

function sendBroadcast(e) {
  e.preventDefault();
  var btn = document.getElementById('btn-send-bc');
  var banner = document.getElementById('bc-banner');
  btn.disabled = true;
  apiFetch('/api/admin/broadcast', {
    method: 'POST',
    body: { message: document.getElementById('bc-message').value.trim() }
  }).then(function(data) {
    banner.textContent = 'Đã gửi thành công ' + data.sent + '/' + data.total + ' user (thất bại: ' + data.failed + ').';
    banner.className = 'banner show banner-ok';
    document.getElementById('bc-message').value = '';
  }).catch(function(err) {
    banner.textContent = err.message;
    banner.className = 'banner show banner-err';
  }).finally(function() {
    btn.disabled = false;
  });
}

loadOverview();
`;

  return renderShell(
    'Quản trị Admin — webOS Dev Renew',
    'Bảng điều khiển quản trị hệ thống webOS Dev Renew: quản lý user, session TV, cài đặt và broadcast Telegram.',
    body,
    script,
  );
}
