-- Links can now be written in canvases and point to canvases, so the index
-- no longer references documents. The application rebuilds it after this migration.
DROP TABLE document_links;

CREATE TABLE links (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id),
    source_kind TEXT NOT NULL CHECK (source_kind IN ('note', 'canvas')),
    source_id TEXT NOT NULL,
    -- The text card that contains the link, when the source is a canvas.
    node_id TEXT,
    position INTEGER NOT NULL,
    destination TEXT NOT NULL,
    is_wikilink INTEGER NOT NULL,
    target_kind TEXT CHECK (target_kind IN ('note', 'canvas')),
    target_id TEXT,
    ambiguous INTEGER NOT NULL,
    PRIMARY KEY (source_id, position)
);

CREATE INDEX links_by_workspace ON links(workspace_id);
CREATE INDEX links_by_target ON links(workspace_id, target_id);
