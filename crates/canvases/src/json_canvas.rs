//! Canvases mapped to and from [JSON Canvas 1.0](https://jsoncanvas.org) files.
//!
//! JSON Canvas refers to notes, attachments, and other canvases by file paths
//! relative to the root of a vault, while Notium refers to them by ID. Callers
//! supply the mapping between the two in each direction.

use serde::{Deserialize, Serialize};

use super::{
    CanvasContent,
    content::{
        BackgroundStyle, CanvasColor, CanvasEdge, CanvasNode, EdgeEnd, NodeContent, NodeSide,
        ShapeKind,
    },
    references::CanvasTarget,
};

/// The text of an exported node whose note is unavailable.
pub const UNAVAILABLE_NOTE: &str = "Unavailable note";
/// The text of an exported node whose attachment is unavailable.
pub const UNAVAILABLE_ATTACHMENT: &str = "Unavailable attachment";
/// The text of an exported node whose canvas is unavailable.
pub const UNAVAILABLE_CANVAS: &str = "Unavailable canvas";

/// The nodes and edges of a JSON Canvas file.
#[derive(Debug, Deserialize, Serialize)]
pub struct JsonCanvas {
    #[serde(default)]
    nodes: Vec<JsonNode>,
    #[serde(default)]
    edges: Vec<JsonEdge>,
}

#[derive(Debug, Deserialize, Serialize)]
struct JsonNode {
    id: String,
    #[serde(flatten)]
    kind: JsonNodeKind,
    x: i32,
    y: i32,
    width: u32,
    height: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    color: Option<CanvasColor>,
    /// The content scale of Notium. Other apps ignore it.
    #[serde(
        default,
        rename = "notiumScale",
        skip_serializing_if = "Option::is_none"
    )]
    scale: Option<u32>,
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum JsonNodeKind {
    Text {
        text: String,
        /// What Notium draws instead of a card. Other apps ignore it.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        notium: Option<Element>,
    },
    File {
        file: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        subpath: Option<String>,
    },
    Link {
        url: String,
    },
    Group {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        label: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        background: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        background_style: Option<BackgroundStyle>,
    },
}

/// A Notium element that JSON Canvas has no node type for.
#[derive(Debug, Deserialize, Serialize)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
enum Element {
    FreeText,
    Shape { shape: ShapeKind },
    Arrow { reverse_x: bool, reverse_y: bool },
}

#[derive(Debug, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
struct JsonEdge {
    id: String,
    from_node: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    from_side: Option<NodeSide>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    from_end: Option<EdgeEnd>,
    to_node: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    to_side: Option<NodeSide>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    to_end: Option<EdgeEnd>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    color: Option<CanvasColor>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    label: Option<String>,
}

impl JsonCanvas {
    /// Maps canvas content to JSON Canvas.
    ///
    /// `path` returns the file path, relative to the export root, of a
    /// referenced note, attachment, or canvas, or nothing when it is not
    /// exported. Nodes whose target has no path become text nodes that say
    /// so, and group backgrounds without a path are left out.
    pub fn from_content(
        content: &CanvasContent,
        mut path: impl FnMut(&CanvasTarget) -> Option<String>,
    ) -> Self {
        let nodes = content
            .nodes
            .iter()
            .map(|node| {
                let kind = match &node.content {
                    NodeContent::Text { text } => text_node(text.clone(), None),
                    NodeContent::FreeText { text } => {
                        text_node(text.clone(), Some(Element::FreeText))
                    }
                    NodeContent::Shape { shape, text } => {
                        text_node(text.clone(), Some(Element::Shape { shape: *shape }))
                    }
                    NodeContent::Arrow {
                        reverse_x,
                        reverse_y,
                    } => text_node(
                        String::new(),
                        Some(Element::Arrow {
                            reverse_x: *reverse_x,
                            reverse_y: *reverse_y,
                        }),
                    ),
                    NodeContent::Note { note_id, subpath } => file_node(
                        path(&CanvasTarget::Note(note_id.clone())),
                        subpath.clone(),
                        UNAVAILABLE_NOTE,
                    ),
                    NodeContent::Attachment { attachment_id } => file_node(
                        path(&CanvasTarget::Attachment(attachment_id.clone())),
                        None,
                        UNAVAILABLE_ATTACHMENT,
                    ),
                    NodeContent::Canvas { canvas_id } => file_node(
                        path(&CanvasTarget::Canvas(canvas_id.clone())),
                        None,
                        UNAVAILABLE_CANVAS,
                    ),
                    NodeContent::Link { url } => JsonNodeKind::Link { url: url.clone() },
                    NodeContent::Group {
                        label,
                        background,
                        background_style,
                    } => {
                        let background = background
                            .as_ref()
                            .and_then(|id| path(&CanvasTarget::Attachment(id.clone())));
                        JsonNodeKind::Group {
                            label: label.clone(),
                            background_style: background_style.filter(|_| background.is_some()),
                            background,
                        }
                    }
                };
                JsonNode {
                    id: node.id.clone(),
                    kind,
                    x: node.x,
                    y: node.y,
                    width: node.width,
                    height: node.height,
                    color: node.color.clone(),
                    scale: node.scale,
                }
            })
            .collect();
        let edges = content
            .edges
            .iter()
            .map(|edge| JsonEdge {
                id: edge.id.clone(),
                from_node: edge.from_node.clone(),
                from_side: edge.from_side,
                from_end: edge.from_end,
                to_node: edge.to_node.clone(),
                to_side: edge.to_side,
                to_end: edge.to_end,
                color: edge.color.clone(),
                label: edge.label.clone(),
            })
            .collect();
        Self { nodes, edges }
    }

    /// Reads the text of a JSON Canvas file.
    ///
    /// # Errors
    ///
    /// Returns a description of the problem if the text is not a JSON Canvas
    /// file with whole-pixel positions and sizes.
    pub fn parse(json: &str) -> Result<Self, String> {
        // Serde would also accept the fields as a JSON array.
        if !json.trim_start().starts_with('{') {
            return Err("A JSON Canvas file must contain a JSON object".to_owned());
        }
        serde_json::from_str(json).map_err(|error| error.to_string())
    }

    /// Writes the file as indented JSON.
    ///
    /// # Errors
    ///
    /// Returns an error if serialization fails.
    pub fn to_json(&self) -> serde_json::Result<String> {
        serde_json::to_string_pretty(self)
    }

    /// Maps the file to canvas content, which still needs validation.
    ///
    /// `target` returns the note, attachment, or canvas at a file path, if
    /// any. File nodes become nodes that show their target, and a note node
    /// keeps a valid subpath; file nodes without a target become text nodes
    /// that show the path and subpath. A group background keeps its target
    /// when it is an attachment and is left out otherwise.
    pub fn into_content(
        self,
        mut target: impl FnMut(&str) -> Option<CanvasTarget>,
    ) -> CanvasContent {
        let nodes = self
            .nodes
            .into_iter()
            .map(|node| {
                let content = match node.kind {
                    JsonNodeKind::Text { text, notium } => match notium {
                        None => NodeContent::Text { text },
                        Some(Element::FreeText) => NodeContent::FreeText { text },
                        Some(Element::Shape { shape }) => NodeContent::Shape { shape, text },
                        Some(Element::Arrow {
                            reverse_x,
                            reverse_y,
                        }) => NodeContent::Arrow {
                            reverse_x,
                            reverse_y,
                        },
                    },
                    JsonNodeKind::File { file, subpath } => match target(&file) {
                        Some(CanvasTarget::Note(note_id)) => NodeContent::Note {
                            note_id,
                            subpath: subpath
                                .filter(|subpath| subpath.len() > 1 && subpath.starts_with('#')),
                        },
                        Some(CanvasTarget::Attachment(attachment_id)) => {
                            NodeContent::Attachment { attachment_id }
                        }
                        Some(CanvasTarget::Canvas(canvas_id)) => NodeContent::Canvas { canvas_id },
                        None => NodeContent::Text {
                            text: file + subpath.as_deref().unwrap_or_default(),
                        },
                    },
                    JsonNodeKind::Link { url } => NodeContent::Link { url },
                    JsonNodeKind::Group {
                        label,
                        background,
                        background_style,
                    } => {
                        let background =
                            background
                                .as_deref()
                                .and_then(&mut target)
                                .and_then(|target| match target {
                                    CanvasTarget::Attachment(id) => Some(id),
                                    CanvasTarget::Note(_) | CanvasTarget::Canvas(_) => None,
                                });
                        NodeContent::Group {
                            label,
                            background_style: background_style.filter(|_| background.is_some()),
                            background,
                        }
                    }
                };
                CanvasNode {
                    id: node.id,
                    x: node.x,
                    y: node.y,
                    width: node.width,
                    height: node.height,
                    color: node.color,
                    scale: node.scale,
                    content,
                }
            })
            .collect();
        let edges = self
            .edges
            .into_iter()
            .map(|edge| CanvasEdge {
                id: edge.id,
                from_node: edge.from_node,
                from_side: edge.from_side,
                from_end: edge.from_end,
                to_node: edge.to_node,
                to_side: edge.to_side,
                to_end: edge.to_end,
                label: edge.label,
                color: edge.color,
            })
            .collect();
        CanvasContent { nodes, edges }
    }
}

fn file_node(file: Option<String>, subpath: Option<String>, missing: &str) -> JsonNodeKind {
    match file {
        Some(file) => JsonNodeKind::File { file, subpath },
        None => text_node(missing.to_owned(), None),
    }
}

fn text_node(text: String, notium: Option<Element>) -> JsonNodeKind {
    JsonNodeKind::Text { text, notium }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn node(id: &str, content: NodeContent) -> CanvasNode {
        CanvasNode {
            scale: None,
            id: id.to_owned(),
            x: -10,
            y: 20,
            width: 300,
            height: 200,
            color: Some(CanvasColor("2".to_owned())),
            content,
        }
    }

    fn content() -> CanvasContent {
        CanvasContent {
            nodes: vec![
                node(
                    "group",
                    NodeContent::Group {
                        label: Some("Plan".to_owned()),
                        background: Some("image".to_owned()),
                        background_style: Some(BackgroundStyle::Cover),
                    },
                ),
                node(
                    "lost",
                    NodeContent::Group {
                        label: None,
                        background: Some("gone".to_owned()),
                        background_style: Some(BackgroundStyle::Repeat),
                    },
                ),
                node(
                    "text",
                    NodeContent::Text {
                        text: "Idea".to_owned(),
                    },
                ),
                node(
                    "note",
                    NodeContent::Note {
                        note_id: "n".to_owned(),
                        subpath: Some("#Goals".to_owned()),
                    },
                ),
                node(
                    "missing",
                    NodeContent::Note {
                        note_id: "trashed".to_owned(),
                        subpath: None,
                    },
                ),
                node(
                    "file",
                    NodeContent::Attachment {
                        attachment_id: "image".to_owned(),
                    },
                ),
                node(
                    "board",
                    NodeContent::Canvas {
                        canvas_id: "other".to_owned(),
                    },
                ),
                node(
                    "link",
                    NodeContent::Link {
                        url: "https://jsoncanvas.org".to_owned(),
                    },
                ),
            ],
            edges: vec![CanvasEdge {
                id: "edge".to_owned(),
                from_node: "text".to_owned(),
                from_side: Some(NodeSide::Right),
                from_end: Some(EdgeEnd::None),
                to_node: "note".to_owned(),
                to_side: Some(NodeSide::Left),
                to_end: Some(EdgeEnd::Arrow),
                label: Some("explains".to_owned()),
                color: Some(CanvasColor("#ff8800".to_owned())),
            }],
        }
    }

    fn export_path(target: &CanvasTarget) -> Option<String> {
        match target {
            CanvasTarget::Note(id) if id == "n" => Some("Projects/Plan.md".to_owned()),
            CanvasTarget::Attachment(id) if id == "image" => {
                Some("attachments/diagram.png".to_owned())
            }
            CanvasTarget::Canvas(id) if id == "other" => Some("Board.canvas".to_owned()),
            _ => None,
        }
    }

    #[test]
    fn exports_json_canvas_with_relative_paths() {
        let json = JsonCanvas::from_content(&content(), export_path)
            .to_json()
            .expect("serializable canvas");
        let value: serde_json::Value = serde_json::from_str(&json).expect("JSON");
        assert_eq!(
            value,
            serde_json::json!({
                "nodes": [
                    {"id": "group", "type": "group", "label": "Plan",
                     "background": "attachments/diagram.png", "backgroundStyle": "cover",
                     "x": -10, "y": 20, "width": 300, "height": 200, "color": "2"},
                    {"id": "lost", "type": "group",
                     "x": -10, "y": 20, "width": 300, "height": 200, "color": "2"},
                    {"id": "text", "type": "text", "text": "Idea",
                     "x": -10, "y": 20, "width": 300, "height": 200, "color": "2"},
                    {"id": "note", "type": "file", "file": "Projects/Plan.md", "subpath": "#Goals",
                     "x": -10, "y": 20, "width": 300, "height": 200, "color": "2"},
                    {"id": "missing", "type": "text", "text": UNAVAILABLE_NOTE,
                     "x": -10, "y": 20, "width": 300, "height": 200, "color": "2"},
                    {"id": "file", "type": "file", "file": "attachments/diagram.png",
                     "x": -10, "y": 20, "width": 300, "height": 200, "color": "2"},
                    {"id": "board", "type": "file", "file": "Board.canvas",
                     "x": -10, "y": 20, "width": 300, "height": 200, "color": "2"},
                    {"id": "link", "type": "link", "url": "https://jsoncanvas.org",
                     "x": -10, "y": 20, "width": 300, "height": 200, "color": "2"}
                ],
                "edges": [
                    {"id": "edge", "fromNode": "text", "fromSide": "right", "fromEnd": "none",
                     "toNode": "note", "toSide": "left", "toEnd": "arrow",
                     "color": "#ff8800", "label": "explains"}
                ]
            })
        );
    }

    #[test]
    fn imports_exported_files() {
        let json = JsonCanvas::from_content(&content(), export_path)
            .to_json()
            .expect("serializable canvas");
        let file = JsonCanvas::parse(&json).expect("valid file");
        let imported = file.into_content(|path| match path {
            "Projects/Plan.md" => Some(CanvasTarget::Note("n".to_owned())),
            "attachments/diagram.png" => Some(CanvasTarget::Attachment("image".to_owned())),
            "Board.canvas" => Some(CanvasTarget::Canvas("other".to_owned())),
            _ => None,
        });
        let mut expected = content();
        expected.nodes[1].content = NodeContent::Group {
            label: None,
            background: None,
            background_style: None,
        };
        expected.nodes[4].content = NodeContent::Text {
            text: UNAVAILABLE_NOTE.to_owned(),
        };
        assert_eq!(imported, expected);
    }

    #[test]
    fn imports_minimal_files_and_rejects_invalid_ones() {
        let empty = JsonCanvas::parse("{}").expect("empty canvas");
        assert_eq!(empty.into_content(|_| None), CanvasContent::default());
        let file = JsonCanvas::parse(
            r##"{"nodes":[{"id":"a","type":"file","file":"Notes/Plan.md","subpath":"#",
                "x":0,"y":0,"width":10,"height":10,"extra":true}]}"##,
        )
        .expect("file node");
        assert_eq!(
            file.into_content(|_| Some(CanvasTarget::Note("n".to_owned())))
                .nodes[0]
                .content,
            NodeContent::Note {
                note_id: "n".to_owned(),
                subpath: None
            }
        );
        for invalid in [
            "",
            "[]",
            r#"{"nodes":{}}"#,
            r#"{"nodes":[{"id":"a","type":"image","x":0,"y":0,"width":1,"height":1}]}"#,
            r#"{"nodes":[{"id":"a","type":"text","x":0,"y":0,"width":1,"height":1}]}"#,
            r#"{"nodes":[{"id":"a","type":"text","text":"","x":0.5,"y":0,"width":1,"height":1}]}"#,
            r#"{"nodes":[{"id":"a","type":"text","text":"","x":0,"y":0,"width":-1,"height":1}]}"#,
            r#"{"edges":[{"id":"e","fromNode":"a"}]}"#,
            r#"{"edges":[{"id":"e","fromNode":"a","toNode":"b","toEnd":"circle"}]}"#,
        ] {
            assert!(JsonCanvas::parse(invalid).is_err(), "{invalid}");
        }
    }

    #[test]
    fn drawn_elements_survive_a_round_trip_as_text_nodes() {
        let elements = [
            NodeContent::FreeText {
                text: "Idea".to_owned(),
            },
            NodeContent::Shape {
                shape: ShapeKind::Diamond,
                text: "**Yes**".to_owned(),
            },
            NodeContent::Arrow {
                reverse_x: true,
                reverse_y: false,
            },
        ];
        let content = CanvasContent {
            nodes: elements
                .into_iter()
                .enumerate()
                .map(|(index, content)| CanvasNode {
                    id: index.to_string(),
                    x: 0,
                    y: 0,
                    width: 20,
                    height: 20,
                    color: None,
                    scale: Some(250),
                    content,
                })
                .collect(),
            edges: Vec::new(),
        };

        let json = JsonCanvas::from_content(&content, |_| None)
            .to_json()
            .expect("canvas should serialize");

        assert_eq!(json.matches(r#""type": "text""#).count(), 3);
        let parsed = JsonCanvas::parse(&json).expect("canvas should parse");
        assert_eq!(parsed.into_content(|_| None), content);
    }
}
