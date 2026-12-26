# Hướng dẫn Đóng góp (Contributing)

Cảm ơn bạn đã quan tâm và đóng góp cho **webOS Dev Renew (`renew-lgdev-telebot`)**!

## Thiết lập môi trường phát triển

1. Fork repository và clone về máy:
   ```bash
   git clone https://github.com/<username>/renew-lgdev-telebot.git
   cd renew-lgdev-telebot
   ```
2. Cài đặt devDependencies (chỉ cần khi chạy/deploy bằng Wrangler):
   ```bash
   npm install
   ```
3. Kiểm tra cú pháp và chạy toàn bộ bộ test trước & sau khi sửa mã:
   ```bash
   npm run check
   npm test
   ```
4. Chạy thử cục bộ với Wrangler:
   ```bash
   npm run db:migrate:local
   npm run dev        # HTTP server
   npm run dev:cron   # Kèm giả lập Cron Trigger
   ```

## Quy tắc khi gửi Pull Request

- **Giữ mã nguồn zero-dependency trong `src/`:** Chỉ dùng Web Standard APIs chạy trực tiếp trên Cloudflare Workers (không import `node:*` trong `src/`).
- **Không đưa dữ liệu thật hoặc bí mật vào repo:** Tuyệt đối không commit `database_id` thật, `.dev.vars`, `sessionToken`, `TELEGRAM_BOT_TOKEN` hoặc `MASTER_KEY`.
- **Không log thông tin nhạy cảm:** Luôn đi qua `sanitizeErrorMessage()` và chỉ hiển thị `token_hint`.
- **Bổ sung unit test:** Mỗi tính năng mới hoặc bản vá nên có test tương ứng trong `test/*.test.js` (dùng `test/helpers/mock-d1.js`).
- **Đảm bảo CI xanh:** `npm run check && npm test` phải đạt 100% trước khi mở PR.
- **Cập nhật tài liệu:** Cập nhật `README.md` nếu có thay đổi lệnh Bot, REST API, biến môi trường hoặc luồng triển khai.
