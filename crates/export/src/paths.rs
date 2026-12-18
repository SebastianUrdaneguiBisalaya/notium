//! Notes, canvases, and attachments found by their file path in an export or
//! another folder of Markdown and JSON Canvas files.

use std::collections::HashMap;

use turso::Connection;

use notium_canvases::references::CanvasTarget;

use crate::layout::{ATTACHMENTS_DIR, portable_name, split_extension};

enum Slot<T> {
    One(T),
    Many,
}

fn add<T>(map: &mut HashMap<String, Slot<T>>, key: String, item: T) {
    map.entry(key)
        .and_modify(|slot| *slot = Slot::Many)
        .or_insert(Slot::One(item));
}

fn lookup<'a, T>(map: &'a HashMap<String, Slot<T>>, key: &str) -> Option<Option<&'a T>> {
    map.get(key).map(|slot| match slot {
        Slot::One(item) => Some(item),
        Slot::Many => None,
    })
}

/// Items found by file paths such as `Projects/Plan.md`, with `/` between
/// folder names.
///
/// A path matches an item when it names the item exactly, when it names the
/// item as an export writes it, with names made portable and case ignored,
/// or, failing both, when its file name matches the file name of only one
/// item. A path that matches more than one item in the first way that finds
/// any is unresolved.
pub struct PathIndex<T> {
    exact: HashMap<String, Slot<T>>,
    portable: HashMap<String, Slot<T>>,
    names: HashMap<String, Slot<T>>,
}

impl<T> Default for PathIndex<T> {
    fn default() -> Self {
        Self {
            exact: HashMap::new(),
            portable: HashMap::new(),
            names: HashMap::new(),
        }
    }
}

impl<T: Clone> PathIndex<T> {
    /// Adds an item stored as `file` in `directory`.
    pub fn insert(&mut self, directory: &[String], file: &str, item: T) {
        let mut segments = directory.to_vec();
        segments.push(file.to_owned());
        add(&mut self.exact, segments.join("/"), item.clone());
        add(&mut self.portable, portable_path(&segments), item.clone());
        add(&mut self.names, portable_file(file), item);
    }
}

impl<T> PathIndex<T> {
    /// Finds the item at a path from the root.
    pub fn find(&self, path: &str) -> Option<&T> {
        self.find_from(&[], path)
    }

    /// Finds the item at a path from `directory`, where `.` and `..` name
    /// the current and parent folders and a leading `/` starts at the root,
    /// then at the same path from the root.
    pub fn find_from(&self, directory: &[String], path: &str) -> Option<&T> {
        let mut candidates = Vec::with_capacity(2);
        if let Some(relative) = resolve(directory, path) {
            candidates.push(relative);
        }
        if let Some(rooted) = resolve(&[], path)
            && !candidates.contains(&rooted)
        {
            candidates.push(rooted);
        }
        for segments in &candidates {
            if let Some(found) = lookup(&self.exact, &segments.join("/")) {
                return found;
            }
            if let Some(found) = lookup(&self.portable, &portable_path(segments)) {
                return found;
            }
        }
        let file = candidates.first()?.last()?;
        lookup(&self.names, &portable_file(file)).flatten()
    }
}

/// Indexes the paths that a workspace export gives the workspace's active
/// notes and canvases and its attachments, from the export root.
///
/// # Errors
///
/// Returns an error if storage fails.
pub async fn workspace_paths(
    connection: &Connection,
    workspace_id: &str,
) -> turso::Result<PathIndex<CanvasTarget>> {
    let mut folders = HashMap::new();
    let mut rows = connection
        .query(
            "SELECT id, parent_id, name FROM active_folders WHERE workspace_id = ?1",
            [workspace_id],
        )
        .await?;
    while let Some(row) = rows.next().await? {
        folders.insert(
            row.get::<String>(0)?,
            (row.get::<Option<String>>(1)?, row.get::<String>(2)?),
        );
    }
    let directory = |folder_id: Option<String>| {
        let mut segments = Vec::new();
        let mut current = folder_id;
        while let Some(id) = current {
            let Some((parent, name)) = folders.get(&id) else {
                break;
            };
            if segments.len() > folders.len() {
                break;
            }
            segments.push(name.clone());
            current = parent.clone();
        }
        segments.reverse();
        segments
    };

    let mut index = PathIndex::default();
    let mut rows = connection
        .query(
            "SELECT d.id, d.folder_id, r.title FROM active_documents d
             JOIN document_revisions r ON r.document_id = d.id AND r.revision = d.current_revision
             WHERE d.workspace_id = ?1",
            [workspace_id],
        )
        .await?;
    while let Some(row) = rows.next().await? {
        let title = row.get::<String>(2)?;
        index.insert(
            &directory(row.get(1)?),
            &format!("{title}.md"),
            CanvasTarget::Note(row.get(0)?),
        );
    }
    let mut rows = connection
        .query(
            "SELECT c.id, c.folder_id, r.title FROM active_canvases c
             JOIN canvas_revisions r ON r.canvas_id = c.id AND r.revision = c.current_revision
             WHERE c.workspace_id = ?1",
            [workspace_id],
        )
        .await?;
    while let Some(row) = rows.next().await? {
        let title = row.get::<String>(2)?;
        index.insert(
            &directory(row.get(1)?),
            &format!("{title}.canvas"),
            CanvasTarget::Canvas(row.get(0)?),
        );
    }
    let attachments = [ATTACHMENTS_DIR.to_owned()];
    let mut rows = connection
        .query(
            "SELECT id, file_name FROM attachments WHERE workspace_id = ?1",
            [workspace_id],
        )
        .await?;
    while let Some(row) = rows.next().await? {
        index.insert(
            &attachments,
            &row.get::<String>(1)?,
            CanvasTarget::Attachment(row.get(0)?),
        );
    }
    Ok(index)
}

/// Applies `path` to `directory`, or to the root when it starts with `/`.
fn resolve(directory: &[String], path: &str) -> Option<Vec<String>> {
    let (mut segments, path) = match path.strip_prefix('/') {
        Some(path) => (Vec::new(), path),
        None => (directory.to_vec(), path),
    };
    for segment in path.split('/') {
        match segment {
            "." => {}
            ".." => {
                segments.pop()?;
            }
            "" => return None,
            segment => segments.push(segment.to_owned()),
        }
    }
    Some(segments)
}

fn portable_path(segments: &[String]) -> String {
    let Some((file, directories)) = segments.split_last() else {
        return String::new();
    };
    let mut parts: Vec<String> = directories
        .iter()
        .map(|directory| portable_name(directory).to_lowercase())
        .collect();
    parts.push(portable_file(file));
    parts.join("/")
}

fn portable_file(file: &str) -> String {
    let (stem, extension) = split_extension(file);
    format!("{}{extension}", portable_name(stem)).to_lowercase()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn dir(parts: &[&str]) -> Vec<String> {
        parts.iter().map(|part| (*part).to_owned()).collect()
    }

    #[test]
    fn finds_exact_portable_and_unique_file_names() {
        let mut index = PathIndex::default();
        index.insert(&dir(&["Projects"]), "Plan.md", 1);
        index.insert(&dir(&["Projects", "Q1: Goals"]), "a/b.md", 2);
        index.insert(&dir(&["Archive"]), "Plan.md", 3);
        index.insert(&dir(&["attachments"]), "diagram.png", 4);

        assert_eq!(index.find("Projects/Plan.md"), Some(&1));
        assert_eq!(index.find("projects/plan.md"), Some(&1));
        assert_eq!(index.find("Projects/Q1- Goals/a-b.md"), Some(&2));
        assert_eq!(index.find("a-b.md"), Some(&2));
        assert_eq!(index.find("diagram.png"), Some(&4));
        assert_eq!(index.find("Plan.md"), None);
        assert_eq!(index.find("Projects/Missing.md"), None);
        assert_eq!(index.find("/Archive/Plan.md"), Some(&3));
        assert_eq!(index.find("Projects//Plan.md"), None);

        let from = dir(&["Projects", "Q1: Goals"]);
        assert_eq!(index.find_from(&from, "../Plan.md"), Some(&1));
        assert_eq!(index.find_from(&from, "./a/b.md"), Some(&2));
        assert_eq!(index.find_from(&from, "a-b.md"), Some(&2));
        assert_eq!(
            index.find_from(&from, "../../attachments/diagram.png"),
            Some(&4)
        );
        assert_eq!(index.find_from(&from, "../../../outside.md"), None);
    }
}
