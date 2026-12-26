export const SESSION_COOKIE_NAME = 'webos_session';
export const SESSION_TTL_SECONDS = 604800; // 7 days
export const OTP_TTL_SECONDS = 600; // 10 minutes
export const MANUAL_RENEW_COOLDOWN_SECONDS = 300; // 5 minutes
export const BULK_RENEW_COOLDOWN_SECONDS = 300; // 5 minutes
export const LOW_REMAINING_HOURS_THRESHOLD = 48;
export const LG_TIMEOUT_MS = 10000;
export const TELEGRAM_TIMEOUT_MS = 10000;
export const LOG_RETENTION_DAYS = 14;
export const MIN_LOG_RETENTION_DAYS = 1;
export const MAX_LOG_RETENTION_DAYS = 365;
export const DEFAULT_LOG_MAX_ROWS = 2000;
export const MIN_LOG_MAX_ROWS = 100;
export const MAX_LOG_MAX_ROWS = 50000;
export const MAX_BACKOFF_SECONDS = 86400; // 24 hours
export const MIN_RENEW_INTERVAL_HOURS = 6;
export const MAX_RENEW_INTERVAL_HOURS = 168; // 7 days

export const DEFAULT_SETTINGS = Object.freeze({
  allow_public_signup: '1',
  require_admin_approval: '0',
  default_max_sessions: '5',
  default_renew_interval_hours: '24',
  cron_batch_size: '20',
  log_retention_days: String(LOG_RETENTION_DAYS),
  log_max_rows: String(DEFAULT_LOG_MAX_ROWS),
});

export function nowUnix() {
  return Math.floor(Date.now() / 1000);
}
