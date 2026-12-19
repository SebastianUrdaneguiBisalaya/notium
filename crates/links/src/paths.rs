use std::collections::HashMap;

use percent_encoding::{
    AsciiSet, CONTROLS, NON_ALPHANUMERIC, percent_decode_str, utf8_percent_encode,
};
use turso::{Connection, Result};

use super::{LinkItemKind, parse::Link};

const ID_PREFIX: &str = "notium:document/";
const CANVAS_ID_PREFIX: &str = "notium:canvas/";
/// The extension that makes a link destination name a canvas.
const CANVAS_EXTENSION: &str = ".canvas";
const WIKI_ESCAPE: &AsciiSet = &CONTROLS
    .add(b'%')
    .add(b'/')
    .add(b'\\')
    .add(b'[')
    .add(b']')
    .add(b'|')
    .add(b'<')
    .add(b'>')
    .add(b'#')
    .add(b'?')
    .add(b'&');

struct Folder {
    parent: Option<String>,
    name: String,
    active: bool,
}

/// A note or canvas as seen by links.
#[derive(Clone)]
pub(super) struct Item {
    pub kind: LinkItemKind,
    pub title: String,
    pub revision: i32,
    pub active: bool,
    directory: Vec<String>,
}

impl Item {
    /// The name links use for the item: a note's title, or a canvas title
    /// with the `.canvas` extension.
    fn name(&self) -> String {
        match self.kind {
            LinkItemKind::Note => self.title.clone(),
            LinkItemKind::Canvas => format!("{}{CANVAS_EXTENSION}", self.title),
        }
    }

    fn path(&self) -> Vec<String> {
        let mut path = self.directory.clone();
        path.push(self.name());
        path
    }
}

/// A workspace's note and canvas locations as seen in one transaction.
#[derive(Clone)]
pub struct Snapshot {
    pub(super) items: HashMap<String, Item>,
}

impl Snapshot {
    /// Reads workspace paths and visibility before a location change.
    ///
    /// # Errors
    ///
    /// Returns an error if storage fails or the folder hierarchy is invalid.
    pub async fn load(connection: &Connection, workspace_id: &str) -> Result<Self> {
        let workspace_active =
            notium_workspaces::location_is_active(connection, workspace_id, None).await?;
        let mut rows = connection
            .query(
                "SELECT id, parent_id, name, deleted_at IS NULL FROM folders WHERE workspace_id = ?1",
                [workspace_id],
            )
            .await?;
        let mut folders = HashMap::new();
        while let Some(row) = rows.next().await? {
            folders.insert(
                row.get::<String>(0)?,
                Folder {
                    parent: row.get(1)?,
                    name: row.get(2)?,
                    active: row.get::<i64>(3)? != 0,
                },
            );
        }
        let mut items = HashMap::new();
        for (kind, sql) in [
            (
                LinkItemKind::Note,
                "SELECT d.id, d.folder_id, r.title, r.revision, d.deleted_at IS NULL
                 FROM documents d JOIN document_revisions r
                    ON r.document_id = d.id AND r.revision = d.current_revision
                 WHERE d.workspace_id = ?1",
            ),
            (
                LinkItemKind::Canvas,
                "SELECT c.id, c.folder_id, r.title, r.revision, c.deleted_at IS NULL
                 FROM canvases c JOIN canvas_revisions r
                    ON r.canvas_id = c.id AND r.revision = c.current_revision
                 WHERE c.workspace_id = ?1",
            ),
        ] {
            load_items(
                connection,
                workspace_id,
                workspace_active,
                &folders,
                kind,
                sql,
                &mut items,
            )
            .await?;
        }
        Ok(Self { items })
    }

    pub(crate) fn rename(&mut self, id: &str, title: &str) {
        if let Some(item) = self.items.get_mut(id) {
            item.title = title.to_owned();
        }
    }

    /// The kind of a note or canvas in the snapshot.
    pub(super) fn kind(&self, id: &str) -> Option<LinkItemKind> {
        self.items.get(id).map(|item| item.kind)
    }
}

async fn load_items(
    connection: &Connection,
    workspace_id: &str,
    workspace_active: bool,
    folders: &HashMap<String, Folder>,
    kind: LinkItemKind,
    sql: &str,
    items: &mut HashMap<String, Item>,
) -> Result<()> {
    let mut rows = connection.query(sql, [workspace_id]).await?;
    {
        while let Some(row) = rows.next().await? {
            let folder = row.get::<Option<String>>(1)?;
            let mut folder = folder.as_deref();
            let mut directory = Vec::new();
            let mut active = workspace_active && row.get::<i64>(4)? != 0;
            while let Some(id) = folder {
                let entry = folders.get(id).ok_or_else(|| {
                    turso::Error::Corrupt("Folder hierarchy is incomplete".into())
                })?;
                if directory.len() >= folders.len() {
                    return Err(turso::Error::Corrupt(
                        "Folder hierarchy contains a cycle".into(),
                    ));
                }
                active &= entry.active;
                directory.push(entry.name.clone());
                folder = entry.parent.as_deref();
            }
            directory.reverse();
            items.insert(
                row.get::<String>(0)?,
                Item {
                    kind,
                    title: row.get(2)?,
                    revision: row.get(3)?,
                    active,
                    directory,
                },
            );
        }
    }
    Ok(())
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Resolution<'a> {
    Found(&'a str),
    Missing,
    Ambiguous,
}

pub(super) struct Resolver<'a> {
    snapshot: &'a Snapshot,
    titles: HashMap<String, Resolution<'a>>,
    /// The same titles in lowercase, for links typed in another case.
    folded: HashMap<String, Resolution<'a>>,
    paths: HashMap<Vec<String>, Resolution<'a>>,
}

impl<'a> Resolver<'a> {
    pub fn new(snapshot: &'a Snapshot) -> Self {
        let mut titles = HashMap::new();
        let mut folded = HashMap::new();
        let mut paths = HashMap::new();
        for (id, item) in snapshot.items.iter().filter(|(_, item)| item.active) {
            titles
                .entry(item.name())
                .and_modify(|entry| *entry = Resolution::Ambiguous)
                .or_insert(Resolution::Found(id));
            folded
                .entry(item.name().to_lowercase())
                .and_modify(|entry| *entry = Resolution::Ambiguous)
                .or_insert(Resolution::Found(id));
            paths
                .entry(item.path())
                .and_modify(|entry| *entry = Resolution::Ambiguous)
                .or_insert(Resolution::Found(id));
        }
        Self {
            snapshot,
            titles,
            folded,
            paths,
        }
    }

    /// Returns no resolution for links outside the document namespace.
    pub fn resolve(
        &self,
        source: &str,
        destination: &str,
        wikilink: bool,
    ) -> Option<Resolution<'a>> {
        let path = split_destination(destination).0;
        for (prefix, kind) in [
            (ID_PREFIX, LinkItemKind::Note),
            (CANVAS_ID_PREFIX, LinkItemKind::Canvas),
        ] {
            if let Some(id) = path.strip_prefix(prefix) {
                return Some(
                    self.snapshot
                        .items
                        .get_key_value(id)
                        .filter(|(_, item)| item.active && item.kind == kind)
                        .map_or(Resolution::Missing, |(id, _)| Resolution::Found(id)),
                );
            }
        }
        let absolute = path.starts_with('/');
        let relative = path.starts_with("./") || path.starts_with("../");
        if path.is_empty() || path.starts_with("//") {
            return None;
        }
        let path = if wikilink {
            path
        } else {
            markdown_note_path(path)?
        };
        let path = path.strip_prefix('/').unwrap_or(path);
        if wikilink && !absolute && !relative && !path.contains('/') {
            let title = percent_decode_str(path).decode_utf8().ok()?;
            return Some(
                self.titles
                    .get(title.as_ref())
                    .or_else(|| self.folded.get(&title.to_lowercase()))
                    .copied()
                    .unwrap_or(Resolution::Missing),
            );
        }
        let mut parts = if absolute || (wikilink && !relative) {
            Vec::new()
        } else {
            self.snapshot.items.get(source)?.directory.clone()
        };
        for segment in path.split('/') {
            match segment {
                "." => {}
                ".." if parts.pop().is_some() => {}
                ".." | "" => return Some(Resolution::Missing),
                segment => parts.push(percent_decode_str(segment).decode_utf8().ok()?.into_owned()),
            }
        }
        Some(
            self.paths
                .get(&parts)
                .copied()
                .unwrap_or(Resolution::Missing),
        )
    }

    /// Returns the current title of a note or canvas in the snapshot.
    pub fn title(&self, id: &str) -> Option<&'a str> {
        self.snapshot.items.get(id).map(|item| item.title.as_str())
    }

    /// Returns the kind of a note or canvas in the snapshot.
    pub fn kind(&self, id: &str) -> Option<LinkItemKind> {
        self.snapshot.kind(id)
    }

    pub fn replacement(&self, source: &str, link: &Link, target: &str) -> Option<String> {
        let from = self.snapshot.items.get(source)?;
        let to = self.snapshot.items.get(target)?;
        let path = to.path();
        let candidate = if link.wikilink {
            format!("/{}", encoded_path(&path, WIKI_ESCAPE))
        } else {
            let shared = from
                .directory
                .iter()
                .zip(&to.directory)
                .take_while(|(a, b)| a == b)
                .count();
            // The extension is added after encoding, so its dot stays readable.
            let mut segments = to.directory[shared..].to_vec();
            segments.push(to.title.clone());
            let extension = match to.kind {
                LinkItemKind::Note => ".md",
                LinkItemKind::Canvas => CANVAS_EXTENSION,
            };
            format!(
                "{}{}{extension}",
                "../".repeat(from.directory.len() - shared),
                encoded_path(&segments, NON_ALPHANUMERIC),
            )
        };
        let destination =
            if self.resolve(source, &candidate, link.wikilink) == Some(Resolution::Found(target)) {
                candidate
            } else {
                let prefix = match to.kind {
                    LinkItemKind::Note => ID_PREFIX,
                    LinkItemKind::Canvas => CANVAS_ID_PREFIX,
                };
                format!("{prefix}{target}")
            };
        Some(destination + split_destination(&link.destination).1)
    }
}

fn markdown_note_path(path: &str) -> Option<&str> {
    if path.split('/').next()?.contains(':') {
        return None;
    }
    let filename = path.rsplit('/').next()?;
    match filename.rsplit_once('.') {
        Some((_, extension)) if extension.eq_ignore_ascii_case("md") => {
            Some(&path[..path.len() - 3])
        }
        // Canvas paths keep their extension, which is part of the canvas's link name.
        Some((_, "canvas")) => Some(path),
        Some(_) => None,
        None => Some(path),
    }
}

fn encoded_path(parts: &[String], escape: &'static AsciiSet) -> String {
    parts
        .iter()
        .map(|part| {
            if part == "." || part == ".." {
                "%2E".repeat(part.len())
            } else {
                utf8_percent_encode(part, escape).to_string()
            }
        })
        .collect::<Vec<_>>()
        .join("/")
}

pub(super) fn split_destination(destination: &str) -> (&str, &str) {
    let destination = destination.trim();
    destination.split_at(destination.find(['#', '?']).unwrap_or(destination.len()))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn note(title: &str) -> Item {
        Item {
            kind: LinkItemKind::Note,
            title: title.to_owned(),
            revision: 1,
            active: true,
            directory: Vec::new(),
        }
    }

    #[test]
    fn matches_titles_in_any_case_preferring_the_exact_one() {
        let snapshot = Snapshot {
            items: HashMap::from([
                ("a".to_owned(), note("Ópera")),
                ("b".to_owned(), note("Plan")),
                ("c".to_owned(), note("plan")),
            ]),
        };
        let resolver = Resolver::new(&snapshot);
        let resolve = |title| resolver.resolve("a", title, true);
        assert!(resolve("óPERA") == Some(Resolution::Found("a")));
        assert!(resolve("plan") == Some(Resolution::Found("c")));
        assert!(resolve("PLAN") == Some(Resolution::Ambiguous));
    }
}
