use std::{error::Error, fs, path::Path};

use notium_core::{
    attachments::{self, AttachmentStore},
    documents,
    export::{self, ExportError},
    initialize,
    workspaces::{self, folders},
};

fn entries(directory: &Path) -> Result<Vec<String>, Box<dyn Error>> {
    let mut names = Vec::new();
    for entry in fs::read_dir(directory)? {
        names.push(entry?.file_name().to_string_lossy().into_owned());
    }
    names.sort();
    Ok(names)
}

#[test]
fn exports_workspaces_and_notes_with_relative_links_and_attachments() -> Result<(), Box<dyn Error>>
{
    let directory = tempfile::tempdir()?;
    let app_data = directory.path().join("app-data");
    let exports = directory.path().join("exports");
    fs::create_dir(&exports)?;
    let diagram = directory.path().join("diagram.png");
    fs::write(&diagram, [0x89, b'P', b'N', b'G'])?;
    let report = directory.path().join("report.pdf");
    fs::write(&report, b"%PDF-1.7")?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let database = initialize(&app_data).await?;
            let store = AttachmentStore::new(&app_data)?;
            let workspace = workspaces::create(&database, "Research").await?;
            let id = workspace.id.as_str();
            let projects = folders::create(&database, id, None, "Projects").await?;
            let alpha = folders::create(&database, id, Some(&projects.id), "Alpha").await?;
            folders::create(&database, id, None, "Empty").await?;
            folders::create(&database, id, None, "attachments").await?;
            let image = attachments::attach(&database, &store, id, &diagram).await?;
            let file = attachments::attach(&database, &store, id, &report).await?;
            let image_ref = attachments::reference(&image.id);
            let file_ref = attachments::reference(&file.id);

            let index = documents::create(
                &database,
                id,
                None,
                "Index",
                &format!(
                    "[[Plan]] [[Plan|the plan]] [Spec](Projects/Alpha/Spec.md#goals) \
                     [web](https://example.com) ![Diagram]({image_ref}) [[Missing]] [doc]({file_ref})\n"
                ),
            )
            .await?;
            documents::create(
                &database,
                id,
                Some(&projects.id),
                "Plan",
                "[[Index]] [[/Projects/Alpha/Spec]] [[Meeting notes#Next steps]]\n",
            )
            .await?;
            let spec = documents::create(
                &database,
                id,
                Some(&alpha.id),
                "Spec",
                &format!(
                    "![Diagram]({image_ref}) [Back](../../Index.md) \
                     [Index ref](notium:document/{index_id}) [[notium:document/{index_id}]] \
                     ![[{image_ref}]] ![Lost](notium:attachment/missing) \
                     [[notium:document/missing|Gone]]\n",
                    index_id = index.summary.id
                ),
            )
            .await?;
            documents::create(&database, id, None, "Meeting notes", "").await?;
            let trashed = documents::create(&database, id, None, "Trashed", "").await?;
            documents::delete(&database, id, &trashed.summary.id).await?;
            attachments::delete(&database, id, &file.id).await?;

            let summary = export::export_workspace(&database, &store, id, &exports).await?;
            let destination = exports.join("Research");
            assert_eq!(Path::new(&summary.directory), destination);
            assert_eq!((summary.notes, summary.attachments), (4, 2));
            assert_eq!(entries(&exports)?, ["Research"]);
            assert_eq!(
                entries(&destination)?,
                [
                    "Empty",
                    "Index.md",
                    "Meeting notes.md",
                    "Projects",
                    "attachments",
                    "attachments 2"
                ]
            );
            assert_eq!(
                fs::read_to_string(destination.join("Index.md"))?,
                "[Plan](Projects/Plan.md) [the plan](Projects/Plan.md) \
                 [Spec](Projects/Alpha/Spec.md#goals) [web](https://example.com) \
                 ![Diagram](attachments/diagram.png) [[Missing]] [doc](attachments/report.pdf)\n"
            );
            assert_eq!(
                fs::read_to_string(destination.join("Projects/Plan.md"))?,
                "[Index](../Index.md) [/Projects/Alpha/Spec](Alpha/Spec.md) \
                 [Meeting notes#Next steps](../Meeting%20notes.md#Next%20steps)\n"
            );
            assert_eq!(
                fs::read_to_string(destination.join("Projects/Alpha/Spec.md"))?,
                "![Diagram](../../attachments/diagram.png) [Back](../../Index.md) \
                 [Index ref](../../Index.md) [Index](../../Index.md) \
                 ![diagram.png](../../attachments/diagram.png) Lost Gone\n"
            );
            assert_eq!(
                fs::read(destination.join("attachments/diagram.png"))?,
                fs::read(&diagram)?
            );
            assert_eq!(
                fs::read(destination.join("attachments/report.pdf"))?,
                fs::read(&report)?
            );

            let summary =
                export::export_document(&database, &store, id, &spec.summary.id, &exports).await?;
            let note_destination = exports.join("Spec");
            assert_eq!(Path::new(&summary.directory), note_destination);
            assert_eq!((summary.notes, summary.attachments), (1, 1));
            assert_eq!(entries(&note_destination)?, ["Spec.md", "attachments"]);
            assert_eq!(
                fs::read_to_string(note_destination.join("Spec.md"))?,
                "![Diagram](attachments/diagram.png) [Back](../../Index.md) Index ref Index \
                 ![diagram.png](attachments/diagram.png) Lost Gone\n"
            );
            assert_eq!(entries(&note_destination.join("attachments"))?, ["diagram.png"]);

            let summary = export::export_workspace(&database, &store, id, &exports).await?;
            assert_eq!(Path::new(&summary.directory), exports.join("Research 2"));
            assert!(matches!(
                export::export_workspace(&database, &store, id, &exports.join("missing")).await,
                Err(ExportError::DestinationUnavailable(_))
            ));
            assert!(matches!(
                export::export_document(&database, &store, id, &trashed.summary.id, &exports)
                    .await,
                Err(ExportError::DocumentNotFound)
            ));
            workspaces::delete(&database, id).await?;
            assert!(matches!(
                export::export_workspace(&database, &store, id, &exports).await,
                Err(ExportError::WorkspaceNotFound)
            ));
            assert_eq!(entries(&exports)?, ["Research", "Research 2", "Spec"]);
            Ok(())
        })
}
