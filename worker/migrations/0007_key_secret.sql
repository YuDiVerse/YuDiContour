-- Half of what opens the keys for AI providers that a browser keeps, see src/storage/keys.ts. The other half never leaves
-- that browser, and the keys never come here. Null until the account asks for it for the first time.
ALTER TABLE users ADD COLUMN key_secret TEXT;
