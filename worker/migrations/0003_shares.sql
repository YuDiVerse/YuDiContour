-- A board without a row in shares is private, so nothing has to say it.
ALTER TABLE boards DROP COLUMN visibility;

-- Boards that others can open. What they see is a copy of its own in R2, so saving the board changes nothing of it.
CREATE TABLE shares (
  owner TEXT NOT NULL,
  board TEXT NOT NULL,
  -- 144 random bits, made by the Worker. The only way to a board that is not public
  link TEXT NOT NULL UNIQUE,
  visibility TEXT NOT NULL CHECK (visibility IN ('link', 'public')),
  -- Public boards are in the gallery after an administrator has looked at them. Nobody can open a hidden one
  review TEXT NOT NULL DEFAULT 'waiting' CHECK (review IN ('waiting', 'approved', 'hidden')),
  title TEXT NOT NULL,
  -- The title for the search, see searchable() in shares.ts
  search TEXT NOT NULL,
  about TEXT NOT NULL,
  subject TEXT NOT NULL,
  -- The mark of the board when it was shared, see markOf() in src/core/board/content.ts
  mark TEXT NOT NULL,
  -- The random name of the copy in R2. Every update gets a new one, so whoever has the name has the right files
  files TEXT NOT NULL,
  shared_at INTEGER NOT NULL,
  PRIMARY KEY (owner, board),
  FOREIGN KEY (owner, board) REFERENCES boards (owner, id) ON DELETE CASCADE
) WITHOUT ROWID;

-- What the gallery shows, and what waits for an administrator
CREATE INDEX public_shares ON shares (review, shared_at) WHERE visibility = 'public';

-- What visitors say about a shared board. Nothing says who it was. It belongs to the board, so that nobody gets rid of it by sharing the board again
CREATE TABLE reports (
  owner TEXT NOT NULL,
  board TEXT NOT NULL,
  id TEXT NOT NULL,
  reported_at INTEGER NOT NULL,
  reason TEXT NOT NULL,
  text TEXT NOT NULL,
  PRIMARY KEY (owner, board, id),
  FOREIGN KEY (owner, board) REFERENCES boards (owner, id) ON DELETE CASCADE
) WITHOUT ROWID;

-- Switches for the administrators. The row 'public-off' turns off everything that visitors can open
CREATE TABLE switches (
  name TEXT PRIMARY KEY,
  since INTEGER NOT NULL
) WITHOUT ROWID;
