use std::error::Error;

use notium_core::{initialize, links};
use notium_db::open_local;

#[test]
fn upgrading_to_the_link_schema_indexes_existing_markdown() -> Result<(), Box<dyn Error>> {
    let directory = tempfile::tempdir()?;
    tokio::runtime::Builder::new_current_thread()
        .build()?
        .block_on(async {
            let path = directory.path().join("notium.db");
            let database = open_local(path.to_str().ok_or("non-UTF-8 test path")?).await?;
            let connection = database.connect()?;
            for sql in [
                include_str!("../../db/migrations/0001_initialize.sql"),
                include_str!("../../db/migrations/0002_workspaces_and_folders.sql"),
                include_str!("../../db/migrations/0003_documents_and_revisions.sql"),
            ] {
                connection.execute_batch(sql).await?;
            }
            connection
                .execute(
                    "INSERT INTO schema_migrations (version) VALUES (1), (2), (3)",
                    (),
                )
                .await?;
            connection
                .execute_batch(
                    "INSERT INTO workspaces (id, name) VALUES ('w', 'Workspace');
                     INSERT INTO documents (id, workspace_id, current_revision)
                        VALUES ('source', 'w', 1), ('target', 'w', 1);
                     INSERT INTO document_revisions (document_id, revision, title, markdown)
                        VALUES ('source', 1, 'Source', '[[Target]]'),
                               ('target', 1, 'Target', '');",
                )
                .await?;
            drop(connection);
            drop(database);

            let database = initialize(directory.path()).await?;
            let graph = links::workspace_graph(&database, "w").await?;
            assert_eq!(graph.nodes.len(), 2);
            assert_eq!(graph.edges.len(), 1);
            assert_eq!(graph.edges[0].source_id, "source");
            assert_eq!(graph.edges[0].target_id, "target");
            Ok(())
        })
}
