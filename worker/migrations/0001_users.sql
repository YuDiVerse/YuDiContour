-- One row for each account. All times are milliseconds since 1970.
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  firebase_uid TEXT NOT NULL UNIQUE,
  email TEXT,
  name TEXT NOT NULL,
  picture TEXT,
  -- When the user confirmed to be 18 or older. Without it there is no account
  adult_confirmed_at INTEGER NOT NULL,
  -- The limit of the plan. Phase 10 checks it
  max_boards INTEGER NOT NULL DEFAULT 200,
  created_at INTEGER NOT NULL,
  blocked_at INTEGER
) WITHOUT ROWID;
