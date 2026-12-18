-- Store every timestamp as ISO 8601 UTC with millisecond precision.
UPDATE workspaces
SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at)
WHERE deleted_at IS NOT NULL AND deleted_at NOT LIKE '%Z';

UPDATE folders
SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', deleted_at)
WHERE deleted_at IS NOT NULL AND deleted_at NOT LIKE '%Z';

-- SQLite cannot add a column with a non-constant default, so new rows set
-- created_at explicitly and existing rows receive the migration time.
ALTER TABLE workspaces ADD COLUMN created_at TEXT;
UPDATE workspaces SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');

ALTER TABLE folders ADD COLUMN created_at TEXT;
UPDATE folders SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now');
