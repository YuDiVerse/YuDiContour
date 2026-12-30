-- The bytes of all files of a shared copy together. An account may share so many, or a few of them could fill the free storage.
-- The limit is MOST_SHARED_BYTES in worker/platform/shares.ts. What was shared before counts from its next update.
ALTER TABLE shares ADD COLUMN bytes INTEGER NOT NULL DEFAULT 0;
