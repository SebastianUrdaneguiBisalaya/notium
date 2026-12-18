-- Canvases of connected nodes. Like documents, each canvas points to its
-- current revision, and every revision stores the full title and content.
CREATE TABLE canvases (
    id TEXT PRIMARY KEY NOT NULL,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id),
    folder_id TEXT,
    current_revision INTEGER NOT NULL CHECK (current_revision BETWEEN 1 AND 2147483647),
    -- The last viewport, which changes without creating revisions. The three
    -- columns are either all set or all NULL.
    viewport_x INTEGER,
    viewport_y INTEGER,
    viewport_zoom_percent INTEGER CHECK (viewport_zoom_percent BETWEEN 1 AND 10000),
    deleted_at TEXT,
    FOREIGN KEY (workspace_id, folder_id) REFERENCES folders(workspace_id, id),
    CHECK (
        (viewport_x IS NULL AND viewport_y IS NULL AND viewport_zoom_percent IS NULL) OR
        (viewport_x IS NOT NULL AND viewport_y IS NOT NULL AND viewport_zoom_percent IS NOT NULL)
    )
);

CREATE INDEX canvases_by_location ON canvases(workspace_id, folder_id);

CREATE TABLE canvas_revisions (
    canvas_id TEXT NOT NULL REFERENCES canvases(id),
    revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 2147483647),
    title TEXT NOT NULL,
    -- The validated nodes and edges as canonical JSON.
    content TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (canvas_id, revision)
);

CREATE VIEW active_canvases AS
SELECT c.id, c.workspace_id, c.folder_id, c.current_revision, c.deleted_at
FROM canvases c JOIN workspaces w ON w.id = c.workspace_id
WHERE c.deleted_at IS NULL AND w.deleted_at IS NULL AND (
    c.folder_id IS NULL OR
    EXISTS (
        SELECT 1 FROM active_folders f
        WHERE f.workspace_id = c.workspace_id AND f.id = c.folder_id
    )
);
