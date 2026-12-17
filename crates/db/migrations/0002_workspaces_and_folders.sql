CREATE TABLE workspaces (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    deleted_at TEXT
);

CREATE TABLE folders (
    id TEXT PRIMARY KEY NOT NULL,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id),
    parent_id TEXT,
    name TEXT NOT NULL,
    deleted_at TEXT,
    UNIQUE (workspace_id, id),
    FOREIGN KEY (workspace_id, parent_id) REFERENCES folders(workspace_id, id),
    CHECK (parent_id IS NULL OR parent_id <> id)
);

CREATE INDEX folders_by_parent ON folders(workspace_id, parent_id);

CREATE VIEW active_folders AS
WITH RECURSIVE visible(id, workspace_id, parent_id, name) AS (
    SELECT f.id, f.workspace_id, f.parent_id, f.name
    FROM folders f JOIN workspaces w ON w.id = f.workspace_id
    WHERE f.parent_id IS NULL AND f.deleted_at IS NULL AND w.deleted_at IS NULL
    UNION ALL
    SELECT f.id, f.workspace_id, f.parent_id, f.name
    FROM folders f JOIN visible parent
        ON parent.workspace_id = f.workspace_id AND parent.id = f.parent_id
    WHERE f.deleted_at IS NULL
)
SELECT id, workspace_id, parent_id, name FROM visible;
