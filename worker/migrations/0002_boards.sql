-- The boards of an account. The owner is the first part of every key, so each query is for one account only,
-- and the list needs no index of its own. An index would add a written row to every save.
CREATE TABLE boards (
  owner TEXT NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  id TEXT NOT NULL,
  -- From the settings of the board, for the list
  title TEXT NOT NULL,
  folder TEXT NOT NULL DEFAULT '',
  -- Phase 11 adds the other ones
  visibility TEXT NOT NULL DEFAULT 'private' CHECK (visibility IN ('private')),
  -- One more with every save. A save names the version that it is based on
  version INTEGER NOT NULL,
  -- The version in board_content that is the present one
  content_version INTEGER NOT NULL,
  -- Which editing session saved last. The browser makes the id
  session TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  -- When the present picture came. Null: there is none
  pictured_at INTEGER,
  -- In the trash since then
  deleted_at INTEGER,
  PRIMARY KEY (owner, id)
) WITHOUT ROWID;

-- Only boards in the trash are in it, so a save does not write to it
CREATE INDEX trash ON boards (deleted_at) WHERE deleted_at IS NOT NULL;

-- The present content and the older ones. Saves of one session replace each other.
CREATE TABLE board_content (
  owner TEXT NOT NULL,
  board TEXT NOT NULL,
  version INTEGER NOT NULL,
  saved_at INTEGER NOT NULL,
  -- JSON, compressed with gzip, see src/core/board/content.ts
  content BLOB NOT NULL,
  PRIMARY KEY (owner, board, version),
  FOREIGN KEY (owner, board) REFERENCES boards (owner, id) ON DELETE CASCADE
) WITHOUT ROWID;
