CREATE INDEX IF NOT EXISTS password_reset_codes_expiry ON password_reset_codes(expires_at);
