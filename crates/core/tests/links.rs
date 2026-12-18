use std::error::Error;

use notium_core::{
    attachments::{self, AttachmentStore},
    documents::{self, DocumentError, history},
    initialize,
    links::{self, GraphNodeKind, LinkStatus},
    workspaces::{self, folders},
};

fn runtime() -> std::io::Result<tokio::runtime::Runtime> {
    tokio::runtime::Builder::new_current_thread().build()
}

#[test]
fn resolves_both_syntaxes_and_exposes_directed_edges_and_isolated_notes()
-> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    runtime()?.block_on(async {
        let database = initialize(directory.path()).await?;
        let workspace = workspaces::create(&database, "Research").await?;
        let other = workspaces::create(&database, "Other").await?;
        let folder = folders::create(&database, &workspace.id, None, "Area").await?;
        let topic = documents::create(&database, &workspace.id, Some(&folder.id), "Topic", "").await?;
        let isolated = documents::create(&database, &workspace.id, None, "Remote", "").await?;
        documents::create(&database, &other.id, None, "Missing", "").await?;
        let source = documents::create(
            &database,
            &workspace.id,
            None,
            "Source",
            "[[Topic]] [read](Area/Topic.md#intro) [short](Area/Topic) [[Missing]] [external](https://host/Remote.md) [PDF](guides.pdf)\n\n`[[Remote]]`\n\n```md\n[code](Remote.md)\n```",
        ).await?;
        let found = links::document_links(&database, &workspace.id, &source.summary.id).await?;
        assert_eq!(found.outgoing.len(), 4);
        assert_eq!(found.outgoing[0].target_id.as_deref(), Some(topic.summary.id.as_str()));
        assert_eq!(found.outgoing[1].target_id.as_deref(), Some(topic.summary.id.as_str()));
        assert_eq!(found.outgoing[2].status, LinkStatus::Resolved);
        assert_eq!(found.outgoing[3].status, LinkStatus::Unresolved);

        let graph = links::workspace_graph(&database, &workspace.id).await?;
        assert_eq!(graph.nodes.len(), 3);
        assert!(graph.nodes.iter().any(|node| node.id == isolated.summary.id));
        assert_eq!(graph.edges.len(), 1);
        assert_eq!(graph.edges[0].source_id, source.summary.id);
        assert_eq!(graph.edges[0].target_id, topic.summary.id);
        assert!(matches!(
            links::document_links(&database, &other.id, &source.summary.id).await,
            Err(DocumentError::DocumentNotFound)
        ));

        let duplicate = documents::create(&database, &workspace.id, None, "Topic", "").await?;
        let found = links::document_links(&database, &workspace.id, &source.summary.id).await?;
        assert_eq!(found.outgoing[0].status, LinkStatus::Ambiguous);
        assert_eq!(found.outgoing[1].status, LinkStatus::Resolved);
        documents::delete(&database, &workspace.id, &duplicate.summary.id).await?;
        let backlinks = links::document_links(&database, &workspace.id, &topic.summary.id).await?;
        assert_eq!(backlinks.incoming.len(), 3);
        Ok(())
    })
}

#[test]
fn rewrites_destinations_and_preserves_aliases_fragments_and_revision_history()
-> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    runtime()?.block_on(async {
        let database = initialize(directory.path()).await?;
        let workspace = workspaces::create(&database, "Research").await?;
        let folder = folders::create(&database, &workspace.id, None, "Folder").await?;
        let topic = documents::create(&database, &workspace.id, None, "Old", "[[New Title]]").await?;
        let original = "[[Old#intro|Alias]] and [**label**](<Old.md#intro> \"caption\") and [ref][key].\n\n[key]: Old.md \"description\"";
        let source = documents::create(&database, &workspace.id, None, "Source", original).await?;
        let source_id = &source.summary.id;
        let target_id = &topic.summary.id;

        documents::save(&database, &workspace.id, target_id, 1, "New Title", "").await?;
        let changed = documents::get(&database, &workspace.id, source_id).await?;
        assert_eq!(changed.summary.revision, 2);
        assert!(changed.markdown.contains("[[/New Title#intro|Alias]]"), "{}", changed.markdown);
        assert!(changed.markdown.contains("[**label**](<New%20Title.md#intro> \"caption\")"), "{}", changed.markdown);
        assert!(changed.markdown.contains("[key]: New%20Title.md \"description\""), "{}", changed.markdown);
        assert_eq!(history::get(&database, &workspace.id, source_id, 1).await?.markdown, original);

        documents::move_to(&database, &workspace.id, target_id, Some(&folder.id)).await?;
        let changed = documents::get(&database, &workspace.id, source_id).await?;
        assert_eq!(changed.summary.revision, 3);
        assert!(changed.markdown.contains("[[/Folder/New Title#intro|Alias]]"));
        assert!(changed.markdown.contains("Folder/New%20Title.md#intro"));

        folders::rename(&database, &workspace.id, &folder.id, "Area").await?;
        let changed = documents::get(&database, &workspace.id, source_id).await?;
        assert_eq!(changed.summary.revision, 4);
        assert!(changed.markdown.contains("Area/New%20Title.md#intro"));

        documents::move_to(&database, &workspace.id, source_id, Some(&folder.id)).await?;
        let changed = documents::get(&database, &workspace.id, source_id).await?;
        assert_eq!(changed.summary.revision, 5);
        assert!(changed.markdown.contains("(<New%20Title.md#intro>"));
        assert!(changed.markdown.contains("[[/Area/New Title#intro|Alias]]"));
        let restored = history::restore(&database, &workspace.id, target_id, 1, 2).await?;
        assert_eq!(restored.markdown, "[[New Title]]");
        let changed = documents::get(&database, &workspace.id, source_id).await?;
        assert_eq!(changed.summary.revision, 6);
        assert!(changed.markdown.contains("(<Old.md#intro>"));
        let backlinks = links::document_links(&database, &workspace.id, target_id).await?;
        assert_eq!(backlinks.incoming.len(), 3);
        Ok(())
    })
}

#[test]
fn preserves_target_identity_on_collision_and_rebuilds_links_after_recovery()
-> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    runtime()?.block_on(async {
        let database = initialize(directory.path()).await?;
        let workspace = workspaces::create(&database, "Research").await?;
        let target_folder = folders::create(&database, &workspace.id, None, "Target").await?;
        let target =
            documents::create(&database, &workspace.id, Some(&target_folder.id), "Old", "").await?;
        let other = documents::create(
            &database,
            &workspace.id,
            Some(&target_folder.id),
            "Collision",
            "",
        )
        .await?;
        let source =
            documents::create(&database, &workspace.id, None, "Source", "[[Target/Old]]").await?;
        let source_id = &source.summary.id;
        let target_id = &target.summary.id;

        documents::delete(&database, &workspace.id, source_id).await?;
        documents::save(&database, &workspace.id, target_id, 1, "Collision", "").await?;
        documents::restore(&database, &workspace.id, source_id).await?;
        let saved = documents::get(&database, &workspace.id, source_id).await?;
        assert_eq!(saved.summary.revision, 2);
        assert!(saved.markdown.contains(target_id));
        let graph = links::workspace_graph(&database, &workspace.id).await?;
        assert_eq!(graph.edges[0].target_id, *target_id);
        assert_ne!(graph.edges[0].target_id, other.summary.id);

        folders::delete(&database, &workspace.id, &target_folder.id).await?;
        let graph = links::workspace_graph(&database, &workspace.id).await?;
        assert_eq!(graph.nodes.len(), 1);
        assert!(graph.edges.is_empty());
        folders::restore(&database, &workspace.id, &target_folder.id).await?;
        let graph = links::workspace_graph(&database, &workspace.id).await?;
        assert_eq!(graph.edges.len(), 1);
        assert_eq!(graph.edges[0].target_id, *target_id);

        documents::delete(&database, &workspace.id, target_id).await?;
        assert!(
            links::workspace_graph(&database, &workspace.id)
                .await?
                .edges
                .is_empty()
        );
        documents::restore(&database, &workspace.id, target_id).await?;
        assert_eq!(
            links::workspace_graph(&database, &workspace.id)
                .await?
                .edges
                .len(),
            1
        );
        documents::save(
            &database,
            &workspace.id,
            source_id,
            2,
            "Source",
            "Removed link",
        )
        .await?;
        assert!(
            links::workspace_graph(&database, &workspace.id)
                .await?
                .edges
                .is_empty()
        );
        Ok(())
    })
}

#[test]
fn graph_includes_used_tags_and_attachments() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    runtime()?.block_on(async {
        let database = initialize(directory.path()).await?;
        let workspace = workspaces::create(&database, "Research").await?;
        let store = AttachmentStore::new(directory.path())?;
        let source = directory.path().join("plan.pdf");
        std::fs::write(&source, b"pdf")?;
        let file = attachments::attach(&database, &store, &workspace.id, &source).await?;
        let markdown = format!("#Idea [plan](notium:attachment/{})", file.id);
        let first = documents::create(&database, &workspace.id, None, "First", &markdown).await?;
        documents::create(&database, &workspace.id, None, "Second", "#idea").await?;

        let graph = links::workspace_graph(&database, &workspace.id).await?;
        let tags: Vec<_> = graph
            .nodes
            .iter()
            .filter(|node| node.kind == GraphNodeKind::Tag)
            .collect();
        assert_eq!(tags.len(), 1);
        assert_eq!(
            graph
                .edges
                .iter()
                .filter(|edge| edge.target_id == tags[0].id)
                .count(),
            2
        );
        assert!(
            graph
                .edges
                .iter()
                .any(|edge| { edge.source_id == first.summary.id && edge.target_id == file.id })
        );

        attachments::delete(&database, &workspace.id, &file.id).await?;
        let graph = links::workspace_graph(&database, &workspace.id).await?;
        assert!(graph.nodes.iter().all(|node| node.id != file.id));
        Ok(())
    })
}
