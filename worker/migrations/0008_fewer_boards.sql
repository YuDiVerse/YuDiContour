-- Every account gets the number that new ones get from the code, see `accountBoards` in src/core/board/limits.ts.
-- Boards above it stay, and can be opened, changed and saved.
UPDATE users SET max_boards = 25;
