//! `#tags` written in the text of Markdown.

use pulldown_cmark::{Event, Options, Parser, Tag, TagEnd};

/// Whether a character can be part of a tag name.
fn is_tag_character(character: char) -> bool {
    character.is_alphanumeric() || matches!(character, '_' | '-' | '/')
}

/// The tags of a run of text, without the `#`.
fn collect(text: &str, found: &mut Vec<String>) {
    for (position, _) in text.match_indices('#') {
        let joined = text[..position]
            .chars()
            .next_back()
            .is_some_and(|previous| is_tag_character(previous) || matches!(previous, '#' | '['));
        if joined {
            continue;
        }
        let rest = &text[position + 1..];
        let end = rest
            .find(|character| !is_tag_character(character))
            .unwrap_or(rest.len());
        let name = &rest[..end];
        // A number alone, such as `#12`, is not a tag.
        if name.chars().any(char::is_alphabetic) {
            found.push(name.to_owned());
        }
    }
}

/// Lists the tags of the prose in Markdown, leaving out code and link text.
pub(super) fn tags(markdown: &str) -> Vec<String> {
    let parser = Parser::new_ext(
        markdown,
        Options::ENABLE_WIKILINKS | Options::ENABLE_TABLES | Options::ENABLE_FOOTNOTES,
    );
    let mut found = Vec::new();
    // The parser can split one word into several text events.
    let mut run = String::new();
    let mut skipped = 0_usize;
    for event in parser {
        match event {
            Event::Text(text) if skipped == 0 => run.push_str(&text),
            Event::Start(Tag::CodeBlock(_) | Tag::Link { .. } | Tag::Image { .. }) => {
                skipped += 1;
            }
            Event::End(TagEnd::CodeBlock | TagEnd::Link | TagEnd::Image) => {
                skipped = skipped.saturating_sub(1);
            }
            _ => {
                collect(&run, &mut found);
                run.clear();
            }
        }
    }
    collect(&run, &mut found);
    found
}

#[cfg(test)]
mod tests {
    use super::tags;

    #[test]
    fn reads_tags_from_prose_only() {
        let markdown = "# Title\n\n#Rust and (#web/ui_v2), not a#b or #12.\n\n\
                        `#code` [#label](x.md) [[#heading]]\n\n```\n#block\n```";
        assert_eq!(tags(markdown), ["Rust", "web/ui_v2"]);
    }
}
