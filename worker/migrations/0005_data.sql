-- The tables of data that the boards of an account use. Their name is the hash of their bytes, which are in R2.
CREATE TABLE tables (
  owner TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  hash TEXT NOT NULL,
  -- Its name in R2. Each upload has another one, so removing an old table never takes the bytes of a new one with the same hash
  file TEXT NOT NULL,
  -- In bytes, for the room of the account
  size INTEGER NOT NULL,
  stored_at INTEGER NOT NULL,
  PRIMARY KEY (owner, hash)
) WITHOUT ROWID;

-- Which versions of the boards use which table. A table that none of them uses is removed. It goes away with the version
CREATE TABLE table_uses (
  owner TEXT NOT NULL,
  hash TEXT NOT NULL,
  board TEXT NOT NULL,
  version INTEGER NOT NULL,
  PRIMARY KEY (owner, hash, board, version),
  FOREIGN KEY (owner, board, version) REFERENCES board_content (owner, board, version) ON DELETE CASCADE
) WITHOUT ROWID;
-- For the versions that are removed or replaced
CREATE INDEX uses_of_version ON table_uses (owner, board, version);

-- Whether others get the data together with the board
ALTER TABLE shares ADD COLUMN has_data INTEGER NOT NULL DEFAULT 0;
