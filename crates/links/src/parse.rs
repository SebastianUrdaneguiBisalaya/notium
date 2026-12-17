use std::ops::Range;

use pulldown_cmark::{Event, LinkType, Options, Parser, Tag, TagEnd};

pub(super) struct Link {
    pub destination: String,
    pub wikilink: bool,
    /// The source of the whole link or image.
    pub span: Range<usize>,
    pub source_range: Option<Range<usize>>,
    /// The source of the link text or image description, when it is not empty.
    pub label_range: Option<Range<usize>>,
}

/// Parses links outside image descriptions.
pub(super) fn parse(markdown: &str, track_ranges: bool) -> Vec<Link> {
    parse_with(markdown, track_ranges, false)
}

/// Parses links and images with the source range of each destination.
pub(super) fn parse_with_images(markdown: &str) -> Vec<Link> {
    parse_with(markdown, true, true)
}

fn parse_with(markdown: &str, track_ranges: bool, include_images: bool) -> Vec<Link> {
    let parser = Parser::new_ext(
        markdown,
        Options::ENABLE_WIKILINKS | Options::ENABLE_TABLES | Options::ENABLE_FOOTNOTES,
    );
    let mut events = parser.into_offset_iter();
    let mut image_depth = 0;
    let mut links: Vec<Link> = Vec::new();
    // One entry per open link or image: the index of its parsed link, if recorded.
    let mut open: Vec<Option<usize>> = Vec::new();
    while let Some((event, span)) = events.next() {
        let start = match event {
            Event::Start(Tag::Image {
                link_type,
                dest_url,
                id,
                ..
            }) => {
                image_depth += 1;
                (include_images && image_depth == 1).then_some((link_type, dest_url, id))
            }
            Event::Start(Tag::Link {
                link_type,
                dest_url,
                id,
                ..
            }) => (image_depth == 0).then_some((link_type, dest_url, id)),
            Event::End(TagEnd::Image | TagEnd::Link) => {
                if matches!(event, Event::End(TagEnd::Image)) {
                    image_depth -= 1;
                }
                open.pop();
                extend_labels(&mut links, &open, &span);
                continue;
            }
            _ => {
                extend_labels(&mut links, &open, &span);
                continue;
            }
        };
        extend_labels(&mut links, &open, &span);
        let Some((link_type, dest_url, id)) = start else {
            open.push(None);
            continue;
        };
        let wikilink = match link_type {
            LinkType::WikiLink { .. } => true,
            LinkType::Inline | LinkType::Reference | LinkType::Shortcut | LinkType::Collapsed => {
                false
            }
            _ => {
                open.push(None);
                continue;
            }
        };
        let source_range = if !track_ranges {
            None
        } else if wikilink {
            wiki_range(markdown, &span)
        } else if link_type == LinkType::Inline {
            inline_range(markdown, &span, &dest_url)
        } else {
            events
                .reference_definitions()
                .get(&id)
                .and_then(|definition| reference_range(markdown, &definition.span))
        };
        open.push(Some(links.len()));
        links.push(Link {
            destination: dest_url.into_string(),
            wikilink,
            span,
            source_range,
            label_range: None,
        });
    }
    links
}

fn extend_labels(links: &mut [Link], open: &[Option<usize>], span: &Range<usize>) {
    for index in open.iter().flatten() {
        let label = &mut links[*index].label_range;
        *label = Some(match label.take() {
            Some(range) => range.start.min(span.start)..range.end.max(span.end),
            None => span.clone(),
        });
    }
}

fn wiki_range(markdown: &str, span: &Range<usize>) -> Option<Range<usize>> {
    let raw = markdown.get(span.clone())?;
    let prefix = if raw.starts_with('!') { 3 } else { 2 };
    let target = raw.get(prefix..)?.strip_suffix("]]")?;
    let target = target.split_once('|').map_or(target, |(target, _)| target);
    let start = span.start + prefix;
    Some(start..start + target.len())
}

fn inline_range(markdown: &str, span: &Range<usize>, dest_url: &str) -> Option<Range<usize>> {
    let raw = markdown.get(span.clone())?;
    for (offset, _) in raw.rmatch_indices("](") {
        // The label can itself contain brackets or an image. Validate the
        // candidate suffix against the parser's destination and full link span.
        let candidate = format!("[x]{}", &raw[offset + 1..]);
        let matches = Parser::new(&candidate).into_offset_iter().any(|(event, range)| {
            range == (0..candidate.len())
                && matches!(event, Event::Start(Tag::Link { dest_url: url, .. }) if url.as_ref() == dest_url)
        });
        if matches {
            return destination_range(markdown, span.start + offset + 2, span.end);
        }
    }
    None
}

fn reference_range(markdown: &str, span: &Range<usize>) -> Option<Range<usize>> {
    let raw = markdown.get(span.clone())?;
    let offset = unescaped_characters(raw)
        .find(|(offset, character)| *character == ']' && raw[*offset + 1..].starts_with(':'))?
        .0;
    destination_range(markdown, span.start + offset + 2, span.end)
}

fn destination_range(markdown: &str, start: usize, end: usize) -> Option<Range<usize>> {
    let raw = markdown.get(start..end)?;
    let destination = raw.trim_start_matches(|character: char| character.is_ascii_whitespace());
    let start = start + raw.len() - destination.len();
    if let Some(angle) = destination.strip_prefix('<') {
        let end = unescaped_characters(angle)
            .find(|(_, character)| *character == '>')?
            .0;
        return Some(start + 1..start + 1 + end);
    }

    let mut depth = 0;
    for (offset, character) in unescaped_characters(destination) {
        match character {
            '(' => depth += 1,
            ')' if depth == 0 => return Some(start..start + offset),
            ')' => depth -= 1,
            character if character.is_ascii_whitespace() => return Some(start..start + offset),
            _ => {}
        }
    }
    Some(start..start + destination.len())
}

fn unescaped_characters(raw: &str) -> impl Iterator<Item = (usize, char)> {
    let mut characters = raw.char_indices().peekable();
    std::iter::from_fn(move || {
        while let Some((offset, character)) = characters.next() {
            if character == '\\'
                && characters
                    .peek()
                    .is_some_and(|(_, next)| next.is_ascii_punctuation())
            {
                characters.next();
            } else {
                return Some((offset, character));
            }
        }
        None
    })
}
