//! Portable, unique file and directory names for an export.

use std::collections::{HashMap, HashSet};

use sanitize_filename::{Options, sanitize_with_options};

/// Directory, at the export root, that holds copied attachments.
pub(crate) const ATTACHMENTS_DIR: &str = "attachments";

// Leaves room for a uniqueness suffix and an extension within common 255-byte limits.
const MAX_BASE_LEN: usize = 200;

/// Assigns names that are valid on common file systems and unique per directory,
/// ignoring case.
#[derive(Default)]
pub(crate) struct Layout {
    taken: HashMap<Vec<String>, HashSet<String>>,
}

impl Layout {
    /// Creates a layout whose root reserves the attachments directory name.
    pub(crate) fn new() -> Self {
        let mut layout = Self::default();
        layout
            .taken
            .entry(Vec::new())
            .or_default()
            .insert(ATTACHMENTS_DIR.to_owned());
        layout
    }

    /// Returns an unused name in `directory` derived from `name` and `extension`.
    pub(crate) fn allocate(&mut self, directory: &[String], name: &str, extension: &str) -> String {
        let base = portable_name(name);
        let taken = self.taken.entry(directory.to_vec()).or_default();
        let mut counter = 1;
        loop {
            let candidate = if counter == 1 {
                format!("{base}{extension}")
            } else {
                format!("{base} {counter}{extension}")
            };
            if taken.insert(candidate.to_lowercase()) {
                return candidate;
            }
            counter += 1;
        }
    }
}

/// Splits a file name into its stem and extension, keeping the dot with the extension.
pub(crate) fn split_extension(file_name: &str) -> (&str, &str) {
    match file_name.rfind('.') {
        Some(index) if index > 0 => file_name.split_at(index),
        _ => (file_name, ""),
    }
}

/// Returns a name that is valid on common file systems.
pub(crate) fn portable_name(name: &str) -> String {
    let options = Options {
        windows: true,
        truncate: false,
        replacement: "-",
    };
    let mut base = sanitize_with_options(name.trim(), options);
    if base.len() > MAX_BASE_LEN {
        let mut end = MAX_BASE_LEN;
        while !base.is_char_boundary(end) {
            end -= 1;
        }
        base.truncate(end);
    }
    if base.is_empty() {
        "Untitled".to_owned()
    } else {
        base
    }
}

/// Returns the path segments from one directory to a file.
pub(crate) fn relative_path(from: &[String], directory: &[String], file: &str) -> Vec<String> {
    let shared = from
        .iter()
        .zip(directory)
        .take_while(|(left, right)| left == right)
        .count();
    let mut segments = vec!["..".to_owned(); from.len() - shared];
    segments.extend(directory[shared..].iter().cloned());
    segments.push(file.to_owned());
    segments
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allocates_portable_unique_names() {
        let mut layout = Layout::new();
        assert_eq!(layout.allocate(&[], "Attachments", ""), "Attachments 2");
        assert_eq!(layout.allocate(&[], "a/b: c?", ".md"), "a-b- c-.md");
        assert_eq!(layout.allocate(&[], "A-B- C-", ".md"), "A-B- C- 2.md");
        assert_eq!(layout.allocate(&[], "CON", ".md"), "-.md");
        assert_eq!(layout.allocate(&[], "  ", ".md"), "Untitled.md");
        assert_eq!(
            layout.allocate(&["x".to_owned()], "Untitled", ".md"),
            "Untitled.md"
        );
    }

    #[test]
    fn computes_relative_paths() {
        let dir = |parts: &[&str]| {
            parts
                .iter()
                .map(|part| (*part).to_owned())
                .collect::<Vec<_>>()
        };
        assert_eq!(
            relative_path(&dir(&["a", "b"]), &dir(&["a", "c"]), "n.md"),
            ["..", "c", "n.md"]
        );
        assert_eq!(relative_path(&[], &dir(&["a"]), "n.md"), ["a", "n.md"]);
        assert_eq!(
            split_extension("report.final.pdf"),
            ("report.final", ".pdf")
        );
        assert_eq!(split_extension(".env"), (".env", ""));
    }
}
