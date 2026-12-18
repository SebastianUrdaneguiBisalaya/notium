//! Local attachment storage, access, recovery, and permanent deletion.

pub use notium_attachments::{
    Attachment, AttachmentError, AttachmentFile, AttachmentStore, REFERENCE_PREFIX, attach,
    attach_reader, delete, list, open, recover, reference, restore,
};

use crate::{Database, write};

/// Permanently deletes an attachment in the trash and then its local file.
///
/// # Errors
///
/// Returns an error if the attachment is missing, not in the trash, or
/// referenced by a revision of a remaining note, or storage fails.
pub async fn purge(
    database: &Database,
    store: &AttachmentStore,
    workspace_id: &str,
    attachment_id: &str,
) -> Result<(), AttachmentError> {
    write(database, async |transaction| {
        notium_attachments::purge(transaction, workspace_id, attachment_id).await
    })
    .await?;
    notium_attachments::remove_files(store, &[attachment_id.to_owned()]);
    Ok(())
}
