-- The bytes of all versions of a board together. An account has room for so many, or a few of them could fill the
-- database, and then nobody could save any more.
ALTER TABLE boards ADD COLUMN bytes INTEGER NOT NULL DEFAULT 0;
UPDATE boards SET bytes = (SELECT COALESCE(SUM(length(content)), 0) FROM board_content WHERE board_content.owner = boards.owner AND board_content.board = boards.id);

-- 20 MB, see ACCOUNT_BYTES in worker/platform/boards.ts. A trigger ends the whole save, also when many come at the same moment
CREATE TRIGGER room_for_new_board AFTER INSERT ON boards
WHEN (SELECT SUM(bytes) FROM boards WHERE owner = NEW.owner) > 20971520
BEGIN SELECT RAISE(ABORT, 'no room for boards'); END;
CREATE TRIGGER room_for_board AFTER UPDATE OF bytes ON boards
WHEN NEW.bytes > OLD.bytes AND (SELECT SUM(bytes) FROM boards WHERE owner = NEW.owner) > 20971520
BEGIN SELECT RAISE(ABORT, 'no room for boards'); END;

-- How much an account has written today, see worker/budget.ts
CREATE TABLE day_counts (
  owner TEXT PRIMARY KEY REFERENCES users (id) ON DELETE CASCADE,
  -- Days since 1970
  day INTEGER NOT NULL,
  work INTEGER NOT NULL
) WITHOUT ROWID;
