-- The apps that somebody has connected with OAuth, such as Claude. The tokens are in KV. A token without its row here is worth
-- nothing, so deleting the row disconnects the app at once, while KV can answer from a cache for a minute.
CREATE TABLE connections (
  owner TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  -- The id of the grant in KV
  id TEXT NOT NULL,
  -- The address that says who the app is, and the name that stands there
  client TEXT NOT NULL,
  name TEXT NOT NULL,
  can_write INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  -- Exact to an hour, because every change of it is a write that costs something
  used_at INTEGER NOT NULL,
  PRIMARY KEY (owner, id)
) WITHOUT ROWID;

-- How often tokens were made for somebody on a day. Each time writes to KV, which has room for 1,000 writes a day for all of us
CREATE TABLE token_counts (
  owner TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  -- Days since 1970
  day INTEGER NOT NULL,
  count INTEGER NOT NULL
) WITHOUT ROWID;
