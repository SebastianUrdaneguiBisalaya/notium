//! Markdown destinations rewritten as relative paths for portable exports.

use std::collections::BTreeMap;

use notium_attachments::REFERENCE_PREFIX;
use percent_encoding::{AsciiSet, CONTROLS, utf8_percent_encode};

use super::{
    LinkItemKind,
    parse::{Link, parse_with_images},
    paths::{Resolution, Resolver, Snapshot, split_destination},
};

const NOTIUM_SCHEME: &str = "notium:";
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
pub(super) const SUFFIX_ESCAPE: &AsciiSet = &CONTROLS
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
    /// A uniquely resolved active canvas.
    Canvas(&'a str),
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
    /// nothing to leave it unchanged. Wikilinks that are rewritten become
    /// Markdown links that keep their label. Links whose `notium:` destination
    /// is not rewritten become their plain text, since they only work in Notium.
    pub fn rewrite(
        &self,
        source: &str,
        markdown: &str,
        mut relative_path: impl FnMut(ExportTarget<'_>) -> Option<Vec<String>>,
    ) -> String {
        let mut edits = BTreeMap::new();
        for link in parse_with_images(markdown) {
            let target = match attachment_id(&link) {
                Some(id) => Some(ExportTarget::Attachment(id)),
                None => match self
                    .resolver
                    .resolve(source, &link.destination, link.wikilink)
                {
                    Some(Resolution::Found(id)) => match self.resolver.kind(id) {
                        Some(LinkItemKind::Canvas) => Some(ExportTarget::Canvas(id)),
                        _ => Some(ExportTarget::Note(id)),
                    },
                    _ => None,
                },
            };
            let Some(segments) = target.and_then(&mut relative_path) else {
                // Notium-only destinations would be broken links outside the app.
                if split_destination(&link.destination)
                    .0
                    .starts_with(NOTIUM_SCHEME)
                {
                    let text = self.plain_text(markdown, &link, target);
                    edits.insert(link.span.start, (link.span.end, text));
                }
                continue;
            };
            let suffix = split_destination(&link.destination).1;
            let mut destination = encode_segments(&segments);
            if link.wikilink {
                destination.push_str(&utf8_percent_encode(suffix, SUFFIX_ESCAPE).to_string());
                let label = self.bare_wiki_label(markdown, &link, target, Some(&segments));
                if let Some(replacement) =
                    wiki_replacement(markdown, &link, label.as_deref(), &destination)
                {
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

impl Exporter<'_> {
    /// Returns the visible text of a link, or a note's title for a bare wikilink.
    fn plain_text(&self, markdown: &str, link: &Link, target: Option<ExportTarget<'_>>) -> String {
        if let Some(label) = self.bare_wiki_label(markdown, link, target, None) {
            return label;
        }
        link.label_range
            .clone()
            .and_then(|range| markdown.get(range))
            .unwrap_or_default()
            .to_owned()
    }

    /// Names a wikilink that has no alias and whose target is a `notium:` reference,
    /// using the note's title or the exported attachment's file name.
    fn bare_wiki_label(
        &self,
        markdown: &str,
        link: &Link,
        target: Option<ExportTarget<'_>>,
        segments: Option<&[String]>,
    ) -> Option<String> {
        let has_alias = markdown
            .get(link.span.clone())
            .is_none_or(|raw| raw.contains('|'));
        if !link.wikilink
            || has_alias
            || !split_destination(&link.destination)
                .0
                .starts_with(NOTIUM_SCHEME)
        {
            return None;
        }
        match target? {
            ExportTarget::Note(id) | ExportTarget::Canvas(id) => {
                self.resolver.title(id).map(str::to_owned)
            }
            ExportTarget::Attachment(_) => segments?.last().cloned(),
        }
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

pub(super) fn wiki_replacement(
    markdown: &str,
    link: &Link,
    label: Option<&str>,
    destination: &str,
) -> Option<String> {
    let raw = markdown.get(link.span.clone())?;
    let (bang, raw) = match raw.strip_prefix('!') {
        Some(raw) => ("!", raw),
        None => ("", raw),
    };
    let inner = raw.strip_prefix("[[")?.strip_suffix("]]")?;
    let label = label.unwrap_or_else(|| inner.split_once('|').map_or(inner, |(_, label)| label));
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
