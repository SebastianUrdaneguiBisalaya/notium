use std::collections::HashMap;

use percent_encoding::{
    AsciiSet, CONTROLS, NON_ALPHANUMERIC, percent_decode_str, utf8_percent_encode,
};
use turso::{Connection, Result};

use super::parse::Link;

const ID_PREFIX: &str = "notium:document/";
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

#[derive(Clone)]
pub(super) struct Note {
    pub title: String,
    pub revision: i32,
    pub active: bool,
    directory: Vec<String>,
}

impl Note {
    fn path(&self) -> Vec<String> {
        let mut path = self.directory.clone();
        path.push(self.title.clone());
        path
    }
}

/// A workspace's note locations as seen in one transaction.
#[derive(Clone)]
pub struct Snapshot {
    pub(super) notes: HashMap<String, Note>,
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
        let mut rows = connection
            .query(
                "SELECT d.id, d.folder_id, r.title, r.revision, d.deleted_at IS NULL
                 FROM documents d JOIN document_revisions r
                    ON r.document_id = d.id AND r.revision = d.current_revision
                 WHERE d.workspace_id = ?1",
                [workspace_id],
            )
            .await?;
        let mut notes = HashMap::new();
        while let Some(row) = rows.next().await? {
            let folder = row.get::<Option<String>>(1)?;
            let mut folder = folder.as_deref();
            let mut directory = Vec::new();
            let mut active = workspace_active && row.get::<i64>(4)? != 0;
            while let Some(id) = folder {
                let entry = folders.get(id).ok_or_else(|| {
                    turso::Error::Corrupt("Document folder hierarchy is incomplete".into())
                })?;
                if directory.len() >= folders.len() {
                    return Err(turso::Error::Corrupt(
                        "Document folder hierarchy contains a cycle".into(),
                    ));
                }
                active &= entry.active;
                directory.push(entry.name.clone());
                folder = entry.parent.as_deref();
            }
            directory.reverse();
            notes.insert(
                row.get::<String>(0)?,
                Note {
                    title: row.get(2)?,
                    revision: row.get(3)?,
                    active,
                    directory,
                },
            );
        }
        Ok(Self { notes })
    }

    pub(crate) fn rename(&mut self, document_id: &str, title: &str) {
        if let Some(note) = self.notes.get_mut(document_id) {
            note.title = title.to_owned();
        }
    }
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Resolution<'a> {
    Found(&'a str),
    Missing,
    Ambiguous,
}

pub(super) struct Resolver<'a> {
    snapshot: &'a Snapshot,
    titles: HashMap<&'a str, Resolution<'a>>,
    paths: HashMap<Vec<String>, Resolution<'a>>,
}

impl<'a> Resolver<'a> {
    pub fn new(snapshot: &'a Snapshot) -> Self {
        let mut titles = HashMap::new();
        let mut paths = HashMap::new();
        for (id, note) in snapshot.notes.iter().filter(|(_, note)| note.active) {
            titles
                .entry(note.title.as_str())
                .and_modify(|entry| *entry = Resolution::Ambiguous)
                .or_insert(Resolution::Found(id));
            paths
                .entry(note.path())
                .and_modify(|entry| *entry = Resolution::Ambiguous)
                .or_insert(Resolution::Found(id));
        }
        Self {
            snapshot,
            titles,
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
        if let Some(id) = path.strip_prefix(ID_PREFIX) {
            return Some(
                self.snapshot
                    .notes
                    .get_key_value(id)
                    .filter(|(_, note)| note.active)
                    .map_or(Resolution::Missing, |(id, _)| Resolution::Found(id)),
            );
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
                    .copied()
                    .unwrap_or(Resolution::Missing),
            );
        }
        let mut parts = if absolute || (wikilink && !relative) {
            Vec::new()
        } else {
            self.snapshot.notes.get(source)?.directory.clone()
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

    /// Returns the current title of a note in the snapshot.
    pub fn title(&self, id: &str) -> Option<&'a str> {
        self.snapshot.notes.get(id).map(|note| note.title.as_str())
    }

    pub fn replacement(&self, source: &str, link: &Link, target: &str) -> Option<String> {
        let from = self.snapshot.notes.get(source)?;
        let to = self.snapshot.notes.get(target)?;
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
            format!(
                "{}{}.md",
                "../".repeat(from.directory.len() - shared),
                encoded_path(&path[shared..], NON_ALPHANUMERIC),
            )
        };
        let destination =
            if self.resolve(source, &candidate, link.wikilink) == Some(Resolution::Found(target)) {
                candidate
            } else {
                format!("{ID_PREFIX}{target}")
            };
        Some(destination + split_destination(&link.destination).1)
    }
}

/// Finds active notes by their file path from the workspace root.
pub struct NotePaths<'a> {
    resolver: Resolver<'a>,
}

impl<'a> NotePaths<'a> {
    /// Prepares path lookups for the notes in a workspace snapshot.
    pub fn new(snapshot: &'a Snapshot) -> Self {
        Self {
            resolver: Resolver::new(snapshot),
        }
    }

    /// Returns the only active note at a path such as `Projects/Plan.md`:
    /// folder names separated by `/`, then the note title with a `.md`
    /// extension. Paths are not percent-decoded.
    pub fn find(&self, path: &str) -> Option<&'a str> {
        let (directory, file) = path.rsplit_once('/').unwrap_or(("", path));
        let (title, extension) = file.rsplit_once('.')?;
        if !extension.eq_ignore_ascii_case("md") {
            return None;
        }
        let mut parts: Vec<String> = if directory.is_empty() {
            Vec::new()
        } else {
            directory.split('/').map(str::to_owned).collect()
        };
        parts.push(title.to_owned());
        match self.resolver.paths.get(&parts) {
            Some(Resolution::Found(id)) => Some(id),
            _ => None,
        }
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
