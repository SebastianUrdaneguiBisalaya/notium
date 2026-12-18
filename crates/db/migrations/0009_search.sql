-- Normalized text of the current revision of every note and canvas, for search.
-- Rows are replaced whenever a revision is written and removed with the item.
-- Visibility is not stored: searches join the active views, so moving items
-- to or from the trash never changes this table.
CREATE TABLE search_entries (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id),
    item_kind TEXT NOT NULL CHECK (item_kind IN ('note', 'canvas')),
    item_id TEXT NOT NULL,
    part TEXT NOT NULL CHECK (part IN ('title', 'content', 'node', 'edge')),
    -- The node or edge ID for canvas parts, or an empty string.
    part_id TEXT NOT NULL DEFAULT '',
    -- Lowercase text without diacritics.
    text TEXT NOT NULL,
    PRIMARY KEY (item_kind, item_id, part, part_id)
);

CREATE INDEX search_entries_by_workspace ON search_entries(workspace_id);
