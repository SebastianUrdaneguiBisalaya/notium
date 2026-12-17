CREATE TABLE documents (
    id TEXT PRIMARY KEY NOT NULL,
    workspace_id TEXT NOT NULL REFERENCES workspaces(id),
    folder_id TEXT,
    current_revision INTEGER NOT NULL CHECK (current_revision BETWEEN 1 AND 2147483647),
    deleted_at TEXT,
    FOREIGN KEY (workspace_id, folder_id) REFERENCES folders(workspace_id, id)
);

CREATE INDEX documents_by_location ON documents(workspace_id, folder_id);

CREATE TABLE document_revisions (
    document_id TEXT NOT NULL REFERENCES documents(id),
    revision INTEGER NOT NULL CHECK (revision BETWEEN 1 AND 2147483647),
    title TEXT NOT NULL,
    markdown TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    PRIMARY KEY (document_id, revision)
);

CREATE VIEW active_documents AS
SELECT d.id, d.workspace_id, d.folder_id, d.current_revision, d.deleted_at
FROM documents d JOIN workspaces w ON w.id = d.workspace_id
WHERE d.deleted_at IS NULL AND w.deleted_at IS NULL AND (
    d.folder_id IS NULL OR
    EXISTS (
        SELECT 1 FROM active_folders f
        WHERE f.workspace_id = d.workspace_id AND f.id = d.folder_id
    )
);
