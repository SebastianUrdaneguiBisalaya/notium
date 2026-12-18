-- The notes, attachments, and canvases that the current revision of each canvas
-- references, one row per node. A group node references its background
-- attachment. Rows are replaced whenever a canvas revision is written and
-- removed with the canvas. Targets have no foreign key: a reference to a
-- missing or unavailable target is kept and reported when the canvas is read.
CREATE TABLE canvas_references (
    canvas_id TEXT NOT NULL REFERENCES canvases(id),
    node_id TEXT NOT NULL,
    target_kind TEXT NOT NULL CHECK (target_kind IN ('note', 'attachment', 'canvas')),
    target_id TEXT NOT NULL,
    PRIMARY KEY (canvas_id, node_id)
);

CREATE INDEX canvas_references_by_target ON canvas_references(target_kind, target_id);
