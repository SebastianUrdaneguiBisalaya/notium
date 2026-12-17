CREATE TABLE document_links (
    workspace_id TEXT NOT NULL REFERENCES workspaces(id),
    source_id TEXT NOT NULL REFERENCES documents(id),
    position INTEGER NOT NULL,
    destination TEXT NOT NULL,
    is_wikilink INTEGER NOT NULL,
    target_id TEXT REFERENCES documents(id),
    ambiguous INTEGER NOT NULL,
    PRIMARY KEY (source_id, position)
);

CREATE INDEX document_links_by_workspace ON document_links(workspace_id);
CREATE INDEX document_links_by_target ON document_links(workspace_id, target_id);
