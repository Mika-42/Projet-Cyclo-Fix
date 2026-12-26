CREATE TABLE IF NOT EXISTS password_reset_codes (
 user_id integer PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 code_ciphertext bytea NOT NULL,
 code_nonce bytea NOT NULL,
 code_tag bytea NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL,
 attempts integer NOT NULL DEFAULT 0
);
