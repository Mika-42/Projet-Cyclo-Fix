CREATE TABLE IF NOT EXISTS users (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  first_name text NOT NULL,
  last_name text NOT NULL,
  email text UNIQUE NOT NULL CHECK (email = lower(btrim(email)) AND email !~ '[[:space:]]'),
  password_hash text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
