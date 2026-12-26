# webOS Dev Renew (`renew-lgdev-telebot`)

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/trunghieuth10/renew-lgdev-telebot)
[![Import Repo on Cloudflare](https://img.shields.io/badge/Cloudflare-Import%20Repo%20(No%20Clone)-F38020?logo=cloudflare&logoColor=white)](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create)
[![CI](https://github.com/trunghieuth10/renew-lgdev-telebot/actions/workflows/ci.yml/badge.svg)](https://github.com/trunghieuth10/renew-lgdev-telebot/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> Hệ thống **Web Dashboard + Telegram Bot** đa người dùng giúp **tự động gia hạn LG webOS Developer Mode** cho nhiều TV cùng lúc, kèm cơ chế exponential backoff, bảng quản trị Admin và **thông báo lỗi/cảnh báo hết hạn đầy đủ về Telegram** — chạy trọn gói không cần build, không runtime dependency trên **1 Cloudflare Worker + 1 D1 SQLite**.

---

## Tính năng chính

### 1. Đa người dùng & Đa session TV (`1:N`)
- Mỗi người dùng có thể đăng ký qua **Web** (`/login`) hoặc **Telegram** (`/start`), liên kết cả 2 tài khoản bằng **mã OTP deep-link** (8 ký tự, hiệu lực 10 phút).
- Tự động gom tài khoản Telegram trống nếu người dùng lỡ bấm `/start` trước khi liên kết với tài khoản Web.
- Quản lý độc lập nhiều TV LG cho mỗi user (tên gợi nhớ, chu kỳ renew 6–168 giờ, bật/tắt riêng, xem số giờ còn lại, đổi token, xóa, xem log theo từng TV) và hỗ trợ **Renew tất cả**.
- Hạn mức `max_sessions` per-user và rate limit cooldown **5 phút** (Admin được bỏ qua cooldown khi Force Renew).

### 2. Tự động Renew & Thông báo lỗi đầy đủ qua Telegram
- **Cron Trigger (`0 */6 * * *`)** xử lý theo batch (`cron_batch_size`, mặc định `20`), ưu tiên session đến hạn sớm nhất (`next_renew_at ASC`), bỏ qua hoàn toàn session của user `blocked`.
- **Phân loại kết quả phòng thủ** từ LG `ResetDevModeSession.dev` và `CheckDevModeSession.dev` (timeout 10 giây, lọc sạch raw token/URL):
  - **🟢 Thành công (`ok`):** Cập nhật `last_remaining_hours`, reset `fail_count = 0`, lên lịch chu kỳ kế tiếp. Chỉ báo tin khi `notify_on_success = 1`.
  - **⏳ Sắp hết hạn (`< 48h`):** Chủ động gửi cảnh báo ngay trên Telegram kể cả khi `notify_on_success = 0` và renew trả về `ok`.
  - **🔴 Hết hạn (`expired`):** Tự động tạm tắt (`enabled = 0`) để không spam token chết, đồng thời gửi cảnh báo ngay kèm hướng dẫn lấy token mới trên TV và nút inline **`[🔑 Cập nhật token ngay]`**.
  - **🟠 Lỗi tạm thời (`error`):** Áp dụng exponential backoff (`2h, 4h, 8h, 16h, tối đa 24h`), cảnh báo user ở lần lỗi đầu tiên và mỗi 3 lần lỗi liên tiếp (`1, 3, 6, ...`) kèm nút **`[🔄 Thử renew lại]`** & **`[⏱ Kiểm tra]`**.
- **Admin Digest & Lỗi hệ thống:** Gom tất cả lỗi/hết hạn trong 1 đợt cron thành **1 tin nhắn tóm tắt duy nhất** (< 4000 ký tự) gửi tới `ADMIN_TELEGRAM_ID`. Nếu cron gặp lỗi ngoại lệ nghiêm trọng, tự động gửi cảnh báo khẩn cấp tới Admin.
- Tự động dọn dẹp `renew_logs` theo cấu hình (mặc định **14 ngày**, tối đa **2.000 dòng** — tùy chỉnh được trên `/admin`) và hỗ trợ xóa log trực tiếp.

### 3. Bảng quản trị Admin (`/admin` & Telegram `/admin`)
- Người đăng ký đầu tiên trên Web (hoặc `ADMIN_TELEGRAM_ID` trên Telegram) tự động có quyền `admin`.
- **Tổng quan:** KPI users/sessions, danh sách lỗi gần đây kèm nút **Force Renew** (bỏ qua cooldown), nút **Chạy Cron ngay**.
- **Quản lý Users:** Tìm kiếm/lọc theo trạng thái (`active`, `pending`, `blocked`), duyệt tài khoản chờ, khóa/mở khóa (tự động gửi thông báo Telegram cho user), chỉnh `max_sessions`, xóa user.
- **Tất cả Sessions:** Giám sát toàn bộ session TV của mọi user, xem lỗi cuối và Force Renew trực tiếp.
- **Cài đặt hệ thống & Đồng bộ Telegram Bot 1-Click:** Bật/tắt đăng ký công khai, yêu cầu Admin duyệt, hạn mức/chu kỳ mặc định, `cron_batch_size`, và **cấu hình/đồng bộ Telegram Bot (`getMe`, `setWebhook`, `setMyCommands`) ngay trên Web Admin** (tự mã hóa AES-GCM lưu D1, không bắt buộc đặt biến môi trường).
- **Broadcast Telegram:** Phát thông báo HTML an toàn tới toàn bộ user đang hoạt động có liên kết Telegram, trả thống kê số lượng thành công/thất bại.

### 4. Giao diện Web hiện đại (Responsive + Dark Mode)
- Vanilla HTML/CSS/JS phục vụ trực tiếp từ Worker (zero build step), ưu tiên mobile-first.
- Tự động thích ứng `prefers-color-scheme: dark` kèm nút chuyển đổi Sáng/Tối lưu `localStorage`.
- Bảo vệ CSP-friendly headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`) và escape HTML nghiêm ngặt phía client lẫn Telegram.

---

## Triển khai lên Cloudflare

### Cách 1: 1-Click Deploy to Cloudflare *(Tự clone repo mới — Dành cho người cài từ template)*

> **Lưu ý:** Nút **Deploy to Cloudflare** là tính năng template của Cloudflare nên sẽ **luôn clone/tạo một repository mới** trong GitHub của bạn để tự cấp phát D1 & Workers Builds. Nếu bạn muốn dùng **trực tiếp repo có sẵn** (không clone), hãy chọn **Cách 2** bên dưới.

1. Nhấn nút **Deploy to Cloudflare** ở đầu trang (hoặc mở [link triển khai](https://deploy.workers.cloudflare.com/?url=https://github.com/trunghieuth10/renew-lgdev-telebot)).
2. Cloudflare tự động cấp phát **1 Worker (`renew-lgdev-telebot`) + 1 D1 Database (`webos-dev-renew-db`)** theo `wrangler.jsonc` (`placement: smart`, `observability` logs & traces, cron `0 */6 * * *`).
3. **Không cần khai báo bất kỳ secret hay biến môi trường nào trước khi deploy:**
   - Hàm `ensureSchema()` tự động khởi tạo toàn bộ 6 bảng D1, indexes và seed cấu hình mặc định ngay ở request/cron đầu tiên (có cache `WeakMap` và fast-path kiểm tra `schema_version`).
   - `MASTER_KEY` (32-byte AES-GCM) tự động sinh ngẫu nhiên và lưu an toàn trong D1 nếu bạn không đặt Worker Secret `MASTER_KEY`.
4. Mở URL Worker sau khi deploy:
   - Đăng ký tài khoản đầu tiên tại `/login` (tự động là **Admin**).
   - Nhắn `/newbot` cho `@BotFather` để lấy **Bot Token** (không cần gõ `/setcommands` thủ công).
   - Vào **`/admin` → Cài đặt hệ thống → Cấu hình & Đồng bộ Telegram Bot (1-Click)**, điền **Bot Token** (và **Admin Telegram User ID** nếu muốn nhận Digest lỗi), bấm **Lưu & Đồng bộ Telegram Bot**.
   - Hệ thống tự gọi `getMe`, tự sinh & mã hóa `TELEGRAM_WEBHOOK_SECRET`, đăng ký `setWebhook` trỏ về `https://<domain>/api/telegram/webhook` và đồng bộ menu lệnh qua `setMyCommands`.
5. *(Tùy chọn)* Kiểm tra sức khỏe sâu DB + schema bất kỳ lúc nào:
   ```bash
   curl -fsS "https://<your-worker-domain>/healthz?deep=1"
   ```

### Cách 2: Import trực tiếp repo có sẵn *(Không clone — Khuyên dùng cho chủ repo)*

1. Nhấn nút **Cloudflare — Import Repo (No Clone)** ở đầu trang (hoặc mở [Cloudflare Workers → Create](https://dash.cloudflare.com/?to=/:account/workers-and-pages/create)).
2. Chọn **Workers** → **Import a repository** → chọn thẳng repo của bạn (ví dụ `trunghieuth10/renew-lgdev-telebot`, nhánh `main`).
3. Ở bước cấu hình build:
   - **Build command:** để trống (hoặc `npm run check`)
   - **Deploy command:** `npx wrangler deploy`
4. Deploy xong, vào tab **Settings → Bindings** của Worker → thêm **D1 Database** với tên binding chính xác là **`DB`** (chọn DB có sẵn hoặc tạo mới). `ensureSchema()` sẽ tự khởi tạo bảng ở request đầu tiên.
5. Sau đó thực hiện **bước 4 của Cách 1** để tạo Admin và đồng bộ Telegram Bot.

### Cách 3: Triển khai bằng Wrangler CLI

```bash
git clone https://github.com/trunghieuth10/renew-lgdev-telebot.git
cd renew-lgdev-telebot
npm install
npx wrangler login
npx wrangler d1 create webos-dev-renew-db --location=apac
```

Sau khi tạo D1, điền `database_id` vào `wrangler.jsonc` (khuyến nghị **không commit `database_id` thật** lên repo công khai), rồi chạy:

```bash
# Dry-run kiểm tra cú pháp & bundle trước khi deploy
node scripts/deploy.mjs --dry-run

# Tự động migrate D1 remote + deploy Worker + kiểm tra /healthz?deep=1
npm run deploy -- --smoke-url https://<your-worker-domain>
```

#### Tùy chọn Worker Secrets (ghi đè cấu hình D1)
Nếu muốn quản lý bí mật qua Cloudflare Secrets thay vì lưu mã hóa trong D1 (`env.*` luôn được ưu tiên cao hơn):

```bash
npx wrangler secret put MASTER_KEY              # openssl rand -base64 32
npx wrangler secret put SESSION_SECRET          # openssl rand -base64 32
npx wrangler secret put TELEGRAM_BOT_TOKEN      # Token từ @BotFather
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET # Chuỗi ngẫu nhiên bảo mật
```

Sau đó đăng ký Webhook thủ công (nếu không dùng nút 1-Click trên `/admin`):

```bash
curl -fsS -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
  -H "Content-Type: application/json" \
  -d '{
    "url": "https://<your-worker-domain>/api/telegram/webhook",
    "secret_token": "<TELEGRAM_WEBHOOK_SECRET>",
    "allowed_updates": ["message", "callback_query"]
  }'
```

---

## Danh sách lệnh Telegram Bot

### Lệnh người dùng
| Lệnh | Mô tả |
| :--- | :--- |
| `/start [OTP]` | Khởi động menu chính hoặc liên kết với tài khoản Web bằng mã OTP 8 ký tự |
| `/add` | Thêm TV LG mới (2 bước: tên TV → `sessionToken`). **Tự động xóa ngay tin nhắn chứa token** |
| `/list` | Xem danh sách TV kèm nút bấm `[🔄 Renew]`, `[⏱ Check]`, `[⏸ Tắt/▶ Bật]`, `[🗑 Xóa]`, `[🔄 Renew tất cả]` |
| `/renew` | Renew ngay toàn bộ TV đang bật (cooldown 5 phút, Admin bỏ qua) |
| `/status` | Kiểm tra thời gian Dev Mode còn lại của tất cả TV đang bật |
| `/settings` | Bật/tắt thông báo khi renew thành công (lỗi, hết hạn và `< 48h` luôn bật) |
| `/cancel` | Hủy thao tác đang nhập dở (`/add`, cập nhật token) |
| `/help` | Hiển thị hướng dẫn chi tiết toàn bộ lệnh |

### Lệnh quản trị (Admin)
| Lệnh | Mô tả |
| :--- | :--- |
| `/admin` | Mở menu quản trị: `[📊 Thống kê]`, `[👥 Chờ duyệt]`, `[🚫 Quản lý user]`, `[⚡ Chạy renew ngay]` |
| `/approve <id_hoặc_chat_id>` | Duyệt / kích hoạt tài khoản và thông báo cho user |
| `/block <id_hoặc_chat_id>` | Khóa tài khoản ngay lập tức trên cả Web và Telegram |
| `/unblock <id_hoặc_chat_id>` | Mở khóa tài khoản |
| `/broadcast <nội dung>` | Gửi thông báo toàn hệ thống tới mọi user đang hoạt động có liên kết Telegram |

---

## REST API chính

| Nhóm | Endpoint | Mô tả |
| :--- | :--- | :--- |
| Hệ thống | `GET /healthz[?deep=1]` | Kiểm tra sống và probe schema D1 (`users`, `dev_sessions`, `system_settings`) |
| Webhook | `POST /api/telegram/webhook` | Nhận update Telegram (xác thực `X-Telegram-Bot-Api-Secret-Token` constant-time) |
| Xác thực | `POST /api/auth/register`, `login`, `logout` | Đăng ký (user đầu tiên là Admin), đăng nhập HMAC cookie, đăng xuất |
| Tài khoản | `GET / PATCH /api/me`, `POST /api/me/telegram-link` | Xem/sửa thông tin, đổi mật khẩu, bật/tắt thông báo, sinh OTP liên kết Telegram |
| Sessions | `GET / POST /api/sessions`, `PATCH / DELETE /api/sessions/:id` | CRUD nhiều session TV (chỉ trả `token_hint`, chống trùng token & giới hạn `max_sessions`) |
| Thao tác TV | `POST /api/sessions/:id/renew`, `check`, `POST /api/sessions/renew-all`, `GET /api/logs` | Renew/Check từng TV hoặc tất cả (rate-limit 5 phút), xem nhật ký theo TV |
| Admin | `GET /api/admin/overview`, `GET / PATCH / DELETE /api/admin/users/:id` | Thống kê, lọc/duyệt/khóa/xóa user, chỉnh `role` và `max_sessions` |
| Admin | `GET /api/admin/sessions`, `POST /api/admin/sessions/:id/renew` | Giám sát toàn bộ TV và Force Renew (bỏ qua cooldown) |
| Admin | `GET / PATCH /api/admin/settings`, `POST /api/admin/cron/run`, `POST /api/admin/broadcast` | Cấu hình hệ thống, chạy cron thủ công, gửi broadcast Telegram |
| Admin Bot | `GET /api/admin/telegram/config`, `POST /api/admin/telegram/sync` | Xem trạng thái Bot và đồng bộ 1-Click (`getMe`, `setWebhook`, `setMyCommands`) |

---

## Kiến trúc & Cấu trúc thư mục

```text
renew-lgdev-telebot/
├── wrangler.jsonc                 # Cấu hình Worker, D1 (migrations_dir), smart placement, Cron, Observability
├── package.json                   # Scripts cross-platform & metadata cloudflare.bindings
├── .dev.vars.example              # Hướng dẫn zero-env-var & biến tùy chọn khi dev local
├── migrations/
│   └── 0001_init.sql              # Schema D1 6 bảng + indexes + seed system_settings
├── scripts/
│   ├── check.mjs                  # Kiểm tra cú pháp ESM trên Windows/macOS/Linux
│   └── deploy.mjs                 # Orchestrator deploy Cloudflare + migration + smoke check /healthz?deep=1
├── src/
│   ├── index.js                   # Worker entry (healthz deep probe, runtimeEnv bootstrap, router, scheduled)
│   ├── config.js                  # Hằng số & cấu hình mặc định
│   ├── auth/
│   │   ├── crypto.js              # AES-GCM (aesKeyCache), PBKDF2-SHA256, HMAC cookie, validation hex token
│   │   └── guard.js               # Auth, RBAC, blocked/pending guard, webhook secret, quota, cooldown
│   ├── db/
│   │   ├── repository.js          # ensureSchema() auto-migration + truy vấn D1 parameterized
│   │   └── runtime-env.js         # Zero-env-var resolver (tự sinh MASTER_KEY, giải mã cấu hình Telegram từ D1)
│   ├── lg/
│   │   └── devmode.js             # Client LG Reset/Check, timeout 10s, parse giờ còn lại, lọc raw token
│   ├── cron/
│   │   └── renewer.js             # Batch auto-renew, backoff, cảnh báo < 48h, Admin Digest, dọn log 30 ngày
│   ├── telegram/
│   │   ├── api.js                 # Telegram API wrapper + getMe / setWebhook / setMyCommands
│   │   ├── handlers.js            # Webhook commands, /add xóa token tức thời, OTP link, inline callbacks
│   │   └── templates.js           # Mẫu HTML tiếng Việt an toàn (escapeHtml)
│   └── web/
│       ├── api.js                 # REST API đầy đủ (auth, sessions, logs, admin, telegram sync)
│       └── pages.js               # SSR HTML/CSS/JS (/login, /, /admin) mobile-first, Dark Mode
├── test/
│   ├── helpers/mock-d1.js         # Mock D1 in-memory dựa trên node:sqlite (foreign keys + chặn undefined)
│   ├── crypto.test.js
│   ├── devmode.test.js
│   ├── renewer.test.js
│   ├── auth-guard.test.js
│   ├── telegram.test.js
│   └── deploy-bootstrap.test.js   # Test ensureSchema, /healthz?deep=1, zero-env bootstrap & 1-click Bot sync
└── .github/
    ├── workflows/ci.yml           # CI tự động chạy trên Ubuntu & Windows (Node 22)
    ├── ISSUE_TEMPLATE/
    └── PULL_REQUEST_TEMPLATE.md
```

---

## Bảo mật
- **Mã hóa lưu nghỉ:** Toàn bộ `sessionToken`, `TELEGRAM_BOT_TOKEN` và `TELEGRAM_WEBHOOK_SECRET` được mã hóa **AES-GCM** với IV 12-byte ngẫu nhiên mỗi lần ghi; chỉ trả về `token_hint` (ví dụ `16f0...84f1`).
- **Mật khẩu & Phiên:** Mật khẩu băm **PBKDF2-SHA256** (100.000 vòng, salt 16-byte); cookie ký **HMAC-SHA256** (`HttpOnly; Secure; SameSite=Lax`).
- **Vệ sinh token Telegram:** Tin nhắn gửi `sessionToken` qua `/add` hoặc cập nhật token bị gọi `deleteMessage` xóa ngay lập tức (cả khi sai định dạng hoặc còn dính `/media/developer $`).
- **Kiểm soát truy cập nghiêm ngặt:** Mọi thao tác trên session đều kiểm tra quyền sở hữu `user_id`; tài khoản `blocked` và `pending` bị chặn ngay trên cả Web API lẫn Telegram webhook.
- **Zero-leak logging:** Hàm `sanitizeErrorMessage()` loại bỏ hoàn toàn token gốc và URL chứa `sessionToken=` trước khi ghi `renew_logs` hoặc gửi cảnh báo Telegram.

---

## Phát triển & Kiểm thử cục bộ

```bash
# Kiểm tra cú pháp toàn bộ src/, scripts/, test/ (hỗ trợ Windows/macOS/Linux)
npm run check

# Chạy toàn bộ bộ test (Node.js 22 built-in test runner + node:sqlite)
npm test

# Chạy migration local & khởi động Wrangler dev server
npm run db:migrate:local
npm run dev

# Chạy Wrangler dev kèm giả lập Cron Trigger
npm run dev:cron
```

---

## Đóng góp, Bảo mật & Giấy phép
- **Đóng góp & PR:** Xem [CONTRIBUTING.md](CONTRIBUTING.md).
- **Báo cáo lỗ hổng bảo mật:** Xem [SECURITY.md](SECURITY.md).
- **Giấy phép:** [MIT License](LICENSE) © 2026 trunghieuth10.
