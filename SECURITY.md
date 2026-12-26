# Chính sách Bảo mật (Security Policy)

## Phiên bản được hỗ trợ

Chỉ phiên bản mới nhất trên nhánh `main` được hỗ trợ vá lỗi bảo mật.

## Báo cáo lỗ hổng bảo mật

Vui lòng **không** mở Issue công khai nếu bạn phát hiện lỗ hổng bảo mật (rò rỉ `sessionToken`/`MASTER_KEY`, XSS, vượt quyền RBAC, lỗi xác thực webhook, v.v.).

Thay vào đó, hãy gửi báo cáo riêng tư qua tính năng **GitHub Security Advisories** (*Security → Advisories → Report a vulnerability*) trên repository này, kèm theo:
- Mô tả ngắn gọn lỗ hổng và mức độ ảnh hưởng.
- Các bước tái hiện (PoC) trên môi trường local/test (không đính kèm token TV hoặc dữ liệu tài khoản thật).
- Đề xuất cách khắc phục (nếu có).

## Cơ chế bảo mật tích hợp sẵn
- Mã hóa mọi `sessionToken`, `TELEGRAM_BOT_TOKEN` và `TELEGRAM_WEBHOOK_SECRET` lưu nghỉ trong D1 bằng **AES-GCM** (IV 12-byte ngẫu nhiên mỗi lần mã hóa, cache `CryptoKey` trong `aesKeyCache`).
- Băm mật khẩu người dùng bằng **PBKDF2-SHA256** (100.000 vòng + salt 16-byte ngẫu nhiên, so sánh constant-time).
- Ký cookie phiên Web bằng **HMAC-SHA256** (`HttpOnly; Secure; SameSite=Lax`).
- Tự động gọi `deleteMessage` xóa ngay tin nhắn Telegram chứa `sessionToken` (kể cả khi token sai định dạng).
- Xác minh `X-Telegram-Bot-Api-Secret-Token` theo thời gian hằng (constant-time compare).
- Lọc sạch raw token và URL nhạy cảm khỏi toàn bộ log, API và cảnh báo lỗi gửi về Telegram.
- Cô lập dữ liệu theo `user_id` và chặn tức thời tài khoản `blocked` / `pending` trên cả Web API lẫn Telegram webhook.
