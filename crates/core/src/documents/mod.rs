//! Document mutations coordinated with link indexing.

pub mod history;
pub mod import;
pub mod saving;

pub use notium_documents::{Document, DocumentError, DocumentSummary, get, list};
use notium_documents::{read_active, require_current_revision, validate_title, write_revision};
use notium_links as links;
use turso::transaction::Transaction;

use crate::{Database, write};

type Result<T> = std::result::Result<T, DocumentError>;

/// Creates a note, records its initial revision, and indexes its links.
///
/// # Errors
///
/// Returns an error if the title or location is invalid or storage fails.
pub async fn create(
    database: &Database,
    workspace_id: &str,
    folder_id: Option<&str>,
    title: &str,
    markdown: &str,
) -> Result<Document> {
    write(database, async |transaction| {
        let document =
            notium_documents::create(transaction, workspace_id, folder_id, title, markdown).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(document)
    })
    .await
}

/// Saves an edit based on the current revision and updates affected links.
///
/// Identical content keeps its current revision.
///
/// # Errors
///
/// Returns an error if the title is blank, the note or revision is unavailable,
/// the revision limit is reached, or storage fails.
pub async fn save(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
    expected_revision: i32,
    title: &str,
    markdown: &str,
) -> Result<Document> {
    let title = validate_title(title)?;
    write(database, async |transaction| {
        let current = read_active(transaction, workspace_id, document_id).await?;
        require_current_revision(current.summary.revision, expected_revision)?;
        if current.summary.title == title && current.markdown == markdown {
            return Ok(current);
        }
        append_revision(
            transaction,
            &current.summary,
            title,
            markdown,
            RevisionKind::Edit,
        )
        .await
    })
    .await
}

/// Moves an active note and preserves references to and from it.
///
/// # Errors
///
/// Returns an error if the note or destination is unavailable or storage fails.
pub async fn move_to(
    database: &Database,
    workspace_id: &str,
    document_id: &str,
    folder_id: Option<&str>,
) -> Result<()> {
    write(database, async |transaction| {
        let before = links::Snapshot::load(transaction, workspace_id).await?;
        notium_documents::move_to(transaction, workspace_id, document_id, folder_id).await?;
        links::reconcile_locations(transaction, workspace_id, &before).await?;
        Ok(())
    })
    .await
}

/// Moves a note to the trash and updates active links.
///
/// # Errors
///
/// Returns an error if the note is unavailable or storage fails.
pub async fn delete(database: &Database, workspace_id: &str, document_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_documents::delete(transaction, workspace_id, document_id).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

/// Restores a note to its original location and rebuilds its active links.
///
/// # Errors
///
/// Returns an error if the note or its location is unavailable or storage fails.
pub async fn restore(database: &Database, workspace_id: &str, document_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_documents::restore(transaction, workspace_id, document_id).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

/// Permanently deletes a note in the trash with its revisions.
///
/// Links to it from other notes stay unresolved and their Markdown is unchanged.
///
/// # Errors
///
/// Returns an error if the note is missing or not in the trash, or storage fails.
pub async fn purge(database: &Database, workspace_id: &str, document_id: &str) -> Result<()> {
    write(database, async |transaction| {
        notium_documents::require_trashed(transaction, workspace_id, document_id).await?;
        links::clear(transaction, workspace_id).await?;
        notium_documents::purge(transaction, workspace_id, &[document_id.to_owned()]).await?;
        links::rebuild(transaction, workspace_id).await?;
        Ok(())
    })
    .await
}

enum RevisionKind {
    Edit,
    Restore,
}

async fn append_revision(
    transaction: &Transaction<'_>,
    current: &DocumentSummary,
    title: &str,
    markdown: &str,
    kind: RevisionKind,
) -> Result<Document> {
    let title_changed = current.title != title;
    let rewritten = if title_changed {
        let renamed =
            links::rewrite_title(transaction, &current.workspace_id, &current.id, title).await?;
        match kind {
            RevisionKind::Edit => renamed.rewrite_markdown(&current.id, markdown),
            RevisionKind::Restore => None,
        }
    } else {
        None
    };
    let markdown = rewritten.as_deref().unwrap_or(markdown);
    write_revision(transaction, &current.id, current.revision, title, markdown).await?;
    if title_changed {
        links::rebuild(transaction, &current.workspace_id).await?;
    } else {
        links::refresh_source(transaction, &current.workspace_id, &current.id, markdown).await?;
    }
    read_active(transaction, &current.workspace_id, &current.id).await
}
