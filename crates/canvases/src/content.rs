//! The nodes and edges of a canvas, their validation, and their stored form.
//!
//! The model follows [JSON Canvas 1.0](https://jsoncanvas.org) so canvases can
//! be exported and imported, with Notium references in place of file paths.
//! Positions and sizes are whole pixels, as in JSON Canvas.

use std::collections::HashSet;

use serde::{Deserialize, Serialize};
use specta::Type;

/// The most nodes a canvas can hold.
pub const MAX_NODES: usize = 10_000;
/// The most edges a canvas can hold.
pub const MAX_EDGES: usize = 20_000;
/// The largest stored content of one canvas, in bytes of JSON.
pub const MAX_CONTENT_BYTES: usize = 8 * 1024 * 1024;
/// The largest width or height of a node, in pixels.
pub const MAX_NODE_DIMENSION: u32 = 1_000_000;
/// The smallest scale of the content of a node, in percent.
pub const MIN_SCALE: u32 = 10;
/// The largest scale of the content of a node, in percent.
pub const MAX_SCALE: u32 = 10_000;
/// The longest node, edge, or referenced item ID, in bytes.
pub const MAX_ID_BYTES: usize = 128;

/// The nodes and edges of a canvas.
///
/// Nodes are listed from back to front: later nodes are drawn above earlier ones.
#[derive(Clone, Debug, Default, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CanvasContent {
    /// Every node on the canvas, from back to front.
    pub nodes: Vec<CanvasNode>,
    /// Every edge between two nodes.
    pub edges: Vec<CanvasEdge>,
}

/// A positioned element on a canvas.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CanvasNode {
    /// Identifier that is unique among the nodes and edges of the canvas.
    pub id: String,
    /// Horizontal position of the left edge, in pixels.
    pub x: i32,
    /// Vertical position of the top edge, in pixels.
    pub y: i32,
    /// Width in pixels, at least one.
    pub width: u32,
    /// Height in pixels, at least one.
    pub height: u32,
    /// Optional color.
    pub color: Option<CanvasColor>,
    /// How much the content is enlarged, in percent. Absent means 100.
    #[serde(default)]
    pub scale: Option<u32>,
    /// What the node shows.
    pub content: NodeContent,
}

/// What a canvas node shows.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
pub enum NodeContent {
    /// A card with its own Markdown.
    Text {
        /// Markdown shown in the card.
        text: String,
    },
    /// A note from the same workspace.
    Note {
        /// The referenced note.
        note_id: String,
        /// Part of the note to show, such as `#Heading`, or the whole note.
        subpath: Option<String>,
    },
    /// An attachment from the same workspace.
    Attachment {
        /// The referenced attachment.
        attachment_id: String,
    },
    /// Another canvas from the same workspace.
    Canvas {
        /// The referenced canvas, which cannot be the canvas itself.
        canvas_id: String,
    },
    /// An external web address.
    Link {
        /// The address to show.
        url: String,
    },
    /// A labeled frame that groups the nodes inside it.
    Group {
        /// Text shown with the group.
        label: Option<String>,
        /// An attachment shown as the group background.
        background: Option<String>,
        /// How the background fills the group. Requires a background.
        background_style: Option<BackgroundStyle>,
    },
    /// Text written straight on the canvas, without a card around it.
    FreeText {
        /// The written text.
        text: String,
    },
    /// An outlined figure.
    Shape {
        /// The figure to draw.
        shape: ShapeKind,
        /// Text written inside the figure.
        #[serde(default)]
        text: String,
    },
    /// An arrow across the node, not attached to other nodes.
    ///
    /// It points from the top left to the bottom right unless reversed.
    Arrow {
        /// The arrow starts on the right and points left.
        reverse_x: bool,
        /// The arrow starts at the bottom and points up.
        reverse_y: bool,
    },
}

/// The figure of a shape node.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum ShapeKind {
    /// A rectangle or square.
    Rectangle,
    /// An ellipse or circle.
    Ellipse,
    /// A rhombus.
    Diamond,
}

/// How a group background image fills the group.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum BackgroundStyle {
    /// Covers the whole group, cropping the image if needed.
    Cover,
    /// Fits the image inside the group and keeps its aspect ratio.
    Ratio,
    /// Repeats the image to fill the group.
    Repeat,
}

/// A connection between two nodes.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct CanvasEdge {
    /// Identifier that is unique among the nodes and edges of the canvas.
    pub id: String,
    /// The node where the edge starts.
    pub from_node: String,
    /// The side of the start node, or a side chosen when drawing.
    pub from_side: Option<NodeSide>,
    /// The shape at the start. JSON Canvas shows no shape by default.
    pub from_end: Option<EdgeEnd>,
    /// The node where the edge ends.
    pub to_node: String,
    /// The side of the end node, or a side chosen when drawing.
    pub to_side: Option<NodeSide>,
    /// The shape at the end. JSON Canvas shows an arrow by default.
    pub to_end: Option<EdgeEnd>,
    /// Text shown on the edge.
    pub label: Option<String>,
    /// Optional color.
    pub color: Option<CanvasColor>,
}

/// A side of a node where an edge connects.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum NodeSide {
    /// The top side.
    Top,
    /// The right side.
    Right,
    /// The bottom side.
    Bottom,
    /// The left side.
    Left,
}

/// The shape at one end of an edge.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub enum EdgeEnd {
    /// No shape.
    None,
    /// An arrowhead.
    Arrow,
}

/// A JSON Canvas color: a preset from `1` to `6`, or a hex color such as `#ff8800`.
#[derive(Clone, Debug, PartialEq, Eq, Deserialize, Serialize, Type)]
#[serde(transparent)]
pub struct CanvasColor(pub String);

impl CanvasColor {
    fn is_valid(&self) -> bool {
        let value = self.0.as_str();
        if let Some(hex) = value.strip_prefix('#') {
            return matches!(hex.len(), 3 | 6) && hex.bytes().all(|byte| byte.is_ascii_hexdigit());
        }
        matches!(value, "1" | "2" | "3" | "4" | "5" | "6")
    }
}

/// Checks canvas content and returns its stored JSON form.
///
/// `canvas_id` is the canvas being saved, if it already exists, so a canvas
/// node cannot show the canvas itself.
///
/// # Errors
///
/// Returns a description of the first problem found.
pub fn validate(content: &CanvasContent, canvas_id: Option<&str>) -> Result<String, String> {
    if content.nodes.len() > MAX_NODES {
        return Err(format!("A canvas can have at most {MAX_NODES} nodes"));
    }
    if content.edges.len() > MAX_EDGES {
        return Err(format!("A canvas can have at most {MAX_EDGES} edges"));
    }

    let mut ids = HashSet::with_capacity(content.nodes.len() + content.edges.len());
    for node in &content.nodes {
        require_id(&node.id, "Node ID")?;
        if !ids.insert(node.id.as_str()) {
            return Err(format!("ID {} is used more than once", node.id));
        }
        if !(1..=MAX_NODE_DIMENSION).contains(&node.width)
            || !(1..=MAX_NODE_DIMENSION).contains(&node.height)
        {
            return Err(format!(
                "Node {} must be between 1 and {MAX_NODE_DIMENSION} pixels wide and high",
                node.id
            ));
        }
        require_color(node.color.as_ref(), &node.id)?;
        if node
            .scale
            .is_some_and(|scale| !(MIN_SCALE..=MAX_SCALE).contains(&scale))
        {
            return Err(format!(
                "Node {} must be scaled between {MIN_SCALE} and {MAX_SCALE} percent",
                node.id
            ));
        }
        validate_node_content(node, canvas_id)?;
    }

    let node_ids: HashSet<&str> = content.nodes.iter().map(|node| node.id.as_str()).collect();
    for edge in &content.edges {
        require_id(&edge.id, "Edge ID")?;
        if !ids.insert(edge.id.as_str()) {
            return Err(format!("ID {} is used more than once", edge.id));
        }
        for node in [&edge.from_node, &edge.to_node] {
            if !node_ids.contains(node.as_str()) {
                return Err(format!("Edge {} connects to missing node {node}", edge.id));
            }
        }
        require_color(edge.color.as_ref(), &edge.id)?;
    }

    let json = serde_json::to_string(content).map_err(|error| error.to_string())?;
    if json.len() > MAX_CONTENT_BYTES {
        return Err(format!(
            "Canvas content must be at most {} MiB",
            MAX_CONTENT_BYTES / 1024 / 1024
        ));
    }
    Ok(json)
}

/// Reads content stored by [`validate`].
///
/// # Errors
///
/// Returns an error if the stored JSON is not valid canvas content.
pub fn parse(json: &str) -> serde_json::Result<CanvasContent> {
    serde_json::from_str(json)
}

fn validate_node_content(node: &CanvasNode, canvas_id: Option<&str>) -> Result<(), String> {
    match &node.content {
        NodeContent::Text { .. }
        | NodeContent::FreeText { .. }
        | NodeContent::Shape { .. }
        | NodeContent::Arrow { .. } => {}
        NodeContent::Note { note_id, subpath } => {
            require_id(note_id, "Note ID")?;
            if subpath
                .as_deref()
                .is_some_and(|subpath| subpath.len() < 2 || !subpath.starts_with('#'))
            {
                return Err(format!(
                    "The subpath of node {} must start with # and name a part of the note",
                    node.id
                ));
            }
        }
        NodeContent::Attachment { attachment_id } => require_id(attachment_id, "Attachment ID")?,
        NodeContent::Canvas {
            canvas_id: target_id,
        } => {
            require_id(target_id, "Canvas ID")?;
            if canvas_id == Some(target_id.as_str()) {
                return Err(format!("Node {} cannot show its own canvas", node.id));
            }
        }
        NodeContent::Link { url } => {
            if url.trim().is_empty() {
                return Err(format!("Link node {} needs a URL", node.id));
            }
        }
        NodeContent::Group {
            background,
            background_style,
            ..
        } => match background {
            Some(attachment_id) => require_id(attachment_id, "Background attachment ID")?,
            None if background_style.is_some() => {
                return Err(format!(
                    "Group {} has a background style but no background",
                    node.id
                ));
            }
            None => {}
        },
    }
    Ok(())
}

fn require_id(id: &str, name: &str) -> Result<(), String> {
    if id.trim().is_empty() || id.len() > MAX_ID_BYTES {
        return Err(format!(
            "{name} must not be blank or longer than {MAX_ID_BYTES} bytes"
        ));
    }
    Ok(())
}

fn require_color(color: Option<&CanvasColor>, owner: &str) -> Result<(), String> {
    if color.is_some_and(|color| !color.is_valid()) {
        return Err(format!(
            "The color of {owner} must be a preset from 1 to 6 or a hex color"
        ));
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn node(id: &str, content: NodeContent) -> CanvasNode {
        CanvasNode {
            scale: None,
            id: id.to_owned(),
            x: -40,
            y: 20,
            width: 200,
            height: 100,
            color: None,
            content,
        }
    }

    fn edge(id: &str, from: &str, to: &str) -> CanvasEdge {
        CanvasEdge {
            id: id.to_owned(),
            from_node: from.to_owned(),
            from_side: Some(NodeSide::Right),
            from_end: None,
            to_node: to.to_owned(),
            to_side: None,
            to_end: Some(EdgeEnd::Arrow),
            label: Some("leads to".to_owned()),
            color: Some(CanvasColor("#f80".to_owned())),
        }
    }

    fn text(id: &str) -> CanvasNode {
        node(
            id,
            NodeContent::Text {
                text: "Idea".to_owned(),
            },
        )
    }

    #[test]
    fn accepts_every_node_type_and_round_trips() {
        let content = CanvasContent {
            nodes: vec![
                node(
                    "group",
                    NodeContent::Group {
                        label: Some("Plan".to_owned()),
                        background: Some("image".to_owned()),
                        background_style: Some(BackgroundStyle::Cover),
                    },
                ),
                text("text"),
                node(
                    "note",
                    NodeContent::Note {
                        note_id: "n".to_owned(),
                        subpath: Some("#Goals".to_owned()),
                    },
                ),
                node(
                    "file",
                    NodeContent::Attachment {
                        attachment_id: "a".to_owned(),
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
            edges: vec![edge("e", "text", "note")],
        };
        let json = validate(&content, Some("self")).expect("valid content");
        assert!(json.contains(r##""type":"note","noteId":"n","subpath":"#Goals""##));
        assert_eq!(parse(&json).expect("stored content"), content);
    }

    #[test]
    fn rejects_inconsistent_content() {
        let invalid = [
            CanvasContent {
                nodes: vec![text("same"), text("same")],
                edges: vec![],
            },
            CanvasContent {
                nodes: vec![text("same")],
                edges: vec![edge("same", "same", "same")],
            },
            CanvasContent {
                nodes: vec![text("a")],
                edges: vec![edge("e", "a", "missing")],
            },
            CanvasContent {
                nodes: vec![CanvasNode {
                    scale: None,
                    width: 0,
                    ..text("a")
                }],
                edges: vec![],
            },
            CanvasContent {
                nodes: vec![text(" ")],
                edges: vec![],
            },
            CanvasContent {
                nodes: vec![CanvasNode {
                    scale: None,
                    color: Some(CanvasColor("red".to_owned())),
                    ..text("a")
                }],
                edges: vec![],
            },
            CanvasContent {
                nodes: vec![node(
                    "a",
                    NodeContent::Canvas {
                        canvas_id: "self".to_owned(),
                    },
                )],
                edges: vec![],
            },
            CanvasContent {
                nodes: vec![node(
                    "a",
                    NodeContent::Note {
                        note_id: "n".to_owned(),
                        subpath: Some("Goals".to_owned()),
                    },
                )],
                edges: vec![],
            },
            CanvasContent {
                nodes: vec![node(
                    "a",
                    NodeContent::Group {
                        label: None,
                        background: None,
                        background_style: Some(BackgroundStyle::Repeat),
                    },
                )],
                edges: vec![],
            },
            CanvasContent {
                nodes: vec![node(
                    "a",
                    NodeContent::Link {
                        url: "  ".to_owned(),
                    },
                )],
                edges: vec![],
            },
        ];
        for content in invalid {
            assert!(validate(&content, Some("self")).is_err(), "{content:?}");
        }
    }

    #[test]
    fn enforces_size_limits() {
        let nodes = (0..=MAX_NODES)
            .map(|index| text(&index.to_string()))
            .collect();
        assert!(
            validate(
                &CanvasContent {
                    nodes,
                    edges: vec![]
                },
                None
            )
            .is_err()
        );
        let large = CanvasContent {
            nodes: vec![node(
                "a",
                NodeContent::Text {
                    text: "x".repeat(MAX_CONTENT_BYTES),
                },
            )],
            edges: vec![],
        };
        assert!(validate(&large, None).is_err());
    }
}
