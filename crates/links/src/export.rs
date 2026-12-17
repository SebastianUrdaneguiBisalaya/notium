//! Markdown destinations rewritten as relative paths for portable exports.

use std::collections::BTreeMap;

use notium_attachments::REFERENCE_PREFIX;
use percent_encoding::{AsciiSet, CONTROLS, utf8_percent_encode};

use super::{
    parse::{Link, parse_with_images},
    paths::{Resolution, Resolver, Snapshot, split_destination},
};

const PATH_ESCAPE: &AsciiSet = &CONTROLS
    .add(b' ')
    .add(b'"')
    .add(b'#')
    .add(b'%')
    .add(b'(')
    .add(b')')
    .add(b'<')
    .add(b'>')
    .add(b'?')
    .add(b'[')
    .add(b'\\')
    .add(b']')
    .add(b'^')
    .add(b'`')
    .add(b'{')
    .add(b'|')
    .add(b'}');
const SUFFIX_ESCAPE: &AsciiSet = &CONTROLS
    .add(b' ')
    .add(b'"')
    .add(b'(')
    .add(b')')
    .add(b'<')
    .add(b'>')
    .add(b'[')
    .add(b'\\')
    .add(b']')
    .add(b'`');

/// A link or image destination that an export can replace.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ExportTarget<'a> {
    /// A uniquely resolved active note.
    Note(&'a str),
    /// An attachment referenced by identifier.
    Attachment(&'a str),
}

/// Lists the attachments referenced by links and images, without duplicates.
pub fn attachment_references(markdown: &str) -> Vec<String> {
    let mut references = Vec::new();
    for link in parse_with_images(markdown) {
        if let Some(id) = attachment_id(&link)
            && !references.iter().any(|reference| reference == id)
        {
            references.push(id.to_owned());
        }
    }
    references
}

/// Rewrites note and attachment destinations in one workspace snapshot.
pub struct Exporter<'a> {
    resolver: Resolver<'a>,
}

impl<'a> Exporter<'a> {
    /// Prepares link resolution for the notes in a workspace snapshot.
    pub fn new(snapshot: &'a Snapshot) -> Self {
        Self {
            resolver: Resolver::new(snapshot),
        }
    }

    /// Replaces destinations with relative paths chosen by the caller.
    ///
    /// `relative_path` receives each note or attachment target and returns the
    /// path segments from the source note's directory, using `..` to go up, or
    /// nothing to keep the original destination. Wikilinks that are rewritten
    /// become Markdown links that keep their label.
    pub fn rewrite(
        &self,
        source: &str,
        markdown: &str,
        mut relative_path: impl FnMut(ExportTarget<'_>) -> Option<Vec<String>>,
    ) -> String {
        let mut edits = BTreeMap::new();
        for link in parse_with_images(markdown) {
            let target = match attachment_id(&link) {
                Some(id) => ExportTarget::Attachment(id),
                None => match self
                    .resolver
                    .resolve(source, &link.destination, link.wikilink)
                {
                    Some(Resolution::Found(id)) => ExportTarget::Note(id),
                    _ => continue,
                },
            };
            let Some(segments) = relative_path(target) else {
                continue;
            };
            let suffix = split_destination(&link.destination).1;
            let mut destination = encode_segments(&segments);
            if link.wikilink {
                destination.push_str(&utf8_percent_encode(suffix, SUFFIX_ESCAPE).to_string());
                if let Some(replacement) = wiki_replacement(markdown, &link, &destination) {
                    edits.insert(link.span.start, (link.span.end, replacement));
                }
            } else if let Some(range) = link.source_range {
                destination.push_str(suffix);
                edits.insert(range.start, (range.end, destination));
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
}

fn attachment_id(link: &Link) -> Option<&str> {
    split_destination(&link.destination)
        .0
        .strip_prefix(REFERENCE_PREFIX)
        .filter(|id| !id.is_empty())
}

fn encode_segments(segments: &[String]) -> String {
    segments
        .iter()
        .map(|segment| {
            if segment == ".." {
                segment.clone()
            } else {
                utf8_percent_encode(segment, PATH_ESCAPE).to_string()
            }
        })
        .collect::<Vec<_>>()
        .join("/")
}

fn wiki_replacement(markdown: &str, link: &Link, destination: &str) -> Option<String> {
    let raw = markdown.get(link.span.clone())?;
    let (bang, raw) = match raw.strip_prefix('!') {
        Some(raw) => ("!", raw),
        None => ("", raw),
    };
    let inner = raw.strip_prefix("[[")?.strip_suffix("]]")?;
    let label = inner.split_once('|').map_or(inner, |(_, label)| label);
    let mut escaped = String::with_capacity(label.len());
    for character in label.chars() {
        if matches!(character, '[' | ']' | '\\') {
            escaped.push('\\');
        }
        escaped.push(character);
    }
    Some(format!("{bang}[{escaped}]({destination})"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn lists_attachment_references_once_in_order() {
        let markdown = "![a](notium:attachment/one) [b](notium:attachment/two#page=2)\n\
                        [[notium:attachment/one]] [c](notium:attachment/)";
        assert_eq!(attachment_references(markdown), ["one", "two"]);
    }
}
