//! Markdown destinations of imported files rewritten as Notium references.

use std::collections::BTreeMap;

use notium_attachments::reference;
use percent_encoding::{percent_decode_str, utf8_percent_encode};

use super::{
    export::{SUFFIX_ESCAPE, wiki_replacement},
    parse::parse_with_images,
    paths::split_destination,
};

/// Replaces link and image destinations that name attachment files with
/// references to the attachments.
///
/// `attachment` receives each destination path, without its `#` or `?`
/// suffix and with Markdown link paths percent-decoded, and returns the
/// attachment it names, if any. Destinations with a URL scheme are left
/// unchanged. Wikilinks that are rewritten become Markdown links that keep
/// their label, and every rewritten destination keeps its suffix.
pub fn link_attachments(
    markdown: &str,
    mut attachment: impl FnMut(&str) -> Option<String>,
) -> String {
    let mut edits = BTreeMap::new();
    for link in parse_with_images(markdown) {
        let (path, suffix) = split_destination(&link.destination);
        let has_scheme = path
            .split('/')
            .next()
            .is_some_and(|first| first.contains(':'));
        if path.is_empty() || has_scheme || path.starts_with("//") {
            continue;
        }
        let path = if link.wikilink {
            path.to_owned()
        } else {
            match percent_decode_str(path).decode_utf8() {
                Ok(path) => path.into_owned(),
                Err(_) => continue,
            }
        };
        let Some(id) = attachment(&path) else {
            continue;
        };
        if link.wikilink {
            let destination = format!(
                "{}{}",
                reference(&id),
                utf8_percent_encode(suffix, SUFFIX_ESCAPE)
            );
            if let Some(replacement) = wiki_replacement(markdown, &link, None, &destination) {
                edits.insert(link.span.start, (link.span.end, replacement));
            }
        } else if let Some(range) = link.source_range {
            edits.insert(
                range.start,
                (range.end, format!("{}{suffix}", reference(&id))),
            );
        }
    }

    let mut rewritten = String::with_capacity(markdown.len());
    let mut position = 0;
    for (start, (end, replacement)) in edits {
        if start < position {
            continue;
        }
        rewritten.push_str(&markdown[position..start]);
        rewritten.push_str(&replacement);
        position = end;
    }
    rewritten.push_str(&markdown[position..]);
    rewritten
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn links_attachment_files() {
        let markdown = "![Diagram](attachments/my%20diagram.png) [Report](../report.pdf#page=2) \
                        ![[my diagram.png]] [[report.pdf#page=3|the report]] [[Plan]] \
                        [web](https://example.com/report.pdf) [ref](notium:attachment/x) \
                        ![missing](missing.png)\n";
        let rewritten = link_attachments(markdown, |path| match path {
            "attachments/my diagram.png" | "my diagram.png" => Some("d".to_owned()),
            "../report.pdf" | "report.pdf" => Some("r".to_owned()),
            _ => None,
        });
        assert_eq!(
            rewritten,
            "![Diagram](notium:attachment/d) [Report](notium:attachment/r#page=2) \
             ![my diagram.png](notium:attachment/d) [the report](notium:attachment/r#page=3) \
             [[Plan]] [web](https://example.com/report.pdf) [ref](notium:attachment/x) \
             ![missing](missing.png)\n"
        );
    }
}
