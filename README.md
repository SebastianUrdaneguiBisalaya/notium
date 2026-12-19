# Notium

**A local-first Markdown notes app with full revision history, internal links, and portable exports.**

Notium is a desktop notes app inspired by Obsidian. Your notes live on your machine in a local
[Turso](https://turso.tech) database that is the single source of truth for every Markdown
document and its complete revision history. Notes link to each other with wikilinks or regular
Markdown links, Notium keeps those links working when notes are renamed or moved, and any note,
canvas, or workspace can be exported as plain `.md` and JSON Canvas files that work in any other
editor.

> **Status:** available for macOS (Apple Silicon and Intel) and Windows (x64). Download it from
> the [latest release](https://github.com/SebastianUrdaneguiBisalaya/notium/releases/latest) or
> visit [notium.sebastianurdanegui.com](https://notium.sebastianurdanegui.com).

## Table of contents

- [Principles](#principles)
- [Features](#features)
- [Architecture](#architecture)
- [Domain model](#domain-model)
- [Business logic](#business-logic)
  - [Workspaces and folders](#workspaces-and-folders)
  - [Notes and revisions](#notes-and-revisions)
  - [Save grouping](#save-grouping)
  - [History, comparison, and restoration](#history-comparison-and-restoration)
  - [Internal links, backlinks, and the graph](#internal-links-backlinks-and-the-graph)
  - [Canvases](#canvases)
  - [Search](#search)
  - [Attachments](#attachments)
  - [Markdown import](#markdown-import)
  - [Export](#export)
  - [Folder import](#folder-import)
  - [Trash, permanent deletion, and compaction](#trash-permanent-deletion-and-compaction)
- [IPC API](#ipc-api)
- [Local data](#local-data)
- [Technology stack](#technology-stack)
- [Repository layout](#repository-layout)
- [Getting started](#getting-started)
- [Releases](#releases)
- [Contributing](#contributing)
- [Security](#security)
- [License](#license)

## Principles

- **Local first.** Everything is stored on your device. Notium needs no account and no server to
  work.
- **One source of truth.** The local Turso database holds every workspace, folder, note,
  revision, and attachment record. Exports are portable copies, not the primary storage.
- **History is never rewritten.** Every saved change appends an immutable revision. Restoring an
  old version creates a new revision instead of discarding newer ones.
- **Links are first-class.** Internal links are indexed, resolved, and kept valid as notes change.
- **Nothing is lost by accident.** Deleting moves items to the trash. Permanent deletion is a
  separate, explicit action that only applies to items already in the trash.
- **Portable by design.** Exports are plain Markdown with relative links and copied attachments.

## Features

| Area | What Notium does |
| --- | --- |
| Organization | Multiple workspaces, each with nested folders, notes, and canvases. |
| Editing | Saves the full title and Markdown of a note as a new revision, with optimistic concurrency checks. |
| Save policy | Groups rapid edits per editor session within a configurable window before saving. |
| History | Lists revisions, reads any snapshot, compares two revisions line by line, and restores old versions. |
| Links | Supports wikilinks and Markdown links in notes and canvas text cards, resolves them to notes or canvases by title or path, and exposes backlinks and a workspace graph. |
| Link maintenance | Rewrites links in notes and text cards when a note, canvas, or folder is renamed or moved, so they keep resolving. |
| Canvases | Boards of text cards, notes, attachments, other canvases, links, and groups connected by edges, saved as full revisions like notes. |
| Search | Finds notes and canvases by title and content in one ranked search that ignores case and accents. |
| Attachments | Copies files into app storage, references them by ID from Markdown, and keeps them available to the revisions that use them. |
| Import | Imports a `.md` file as a note, a `.canvas` file as a canvas, or a whole folder, such as an Obsidian vault or a Notium export, with its notes, canvases, and attachments. |
| Export | Exports a note, a canvas, or a whole workspace as `.md` and `.canvas` files with relative links and copied attachments. |
| Trash | Recoverable deletion for workspaces, folders, notes, canvases, and attachments, plus permanent deletion and database compaction. |

## Architecture

Notium is a [Tauri v2](https://tauri.app) desktop app. The React frontend never touches storage
directly: it calls typed functions from the generated `@notium/ipc` package, which invoke thin
Tauri commands. Those commands call `notium-core`, which coordinates the domain crates inside
database transactions.

```mermaid
flowchart TD
    UI["React UI<br/>apps/desktop/src"] --> SDK["@notium/ipc<br/>generated TypeScript SDK"]
    SDK -->|"Tauri IPC (invoke)"| CMD["Tauri commands<br/>apps/desktop/src-tauri"]
    CMD --> CORE["notium-core<br/>cross-domain transactions"]
    CORE --> WS["notium-workspaces"]
    CORE --> DOC["notium-documents"]
    CORE --> CNV["notium-canvases"]
    CORE --> SRC["notium-search"]
    CORE --> LNK["notium-links"]
    CORE --> ATT["notium-attachments"]
    CORE --> EXP["notium-export"]
    CORE --> PRF["notium-preferences"]
    WS & DOC & CNV & SRC & LNK & ATT & EXP & PRF --> DB["notium-db<br/>connections and migrations"]
    DB --> TURSO[("notium.db<br/>local Turso database")]
    ATT --> FILES[("attachments/<br/>app data directory")]
    EXP --> OUT[("Exported .md files<br/>chosen directory")]
```

IPC contracts are defined once, in Rust. [tauri-specta](https://github.com/specta-rs/tauri-specta)
generates `packages/ipc/src/bindings.ts` from the registered commands and their types, so the
frontend and backend cannot drift apart.

### Crate responsibilities

| Crate | Responsibility |
| --- | --- |
| `notium-db` | Opens the local Turso database, configures connections, applies versioned migrations, and compacts the file. |
| `notium-workspaces` | Workspaces and nested folders, including trash visibility and permanent deletion. |
| `notium-documents` | Notes and their immutable revisions, history queries, and line-based comparison. |
| `notium-canvases` | Canvases of connected nodes, content validation, immutable revisions, history queries, the saved viewport, and JSON Canvas mapping. |
| `notium-search` | Normalizes and indexes the current text of notes and canvases, and ranks search results. |
| `notium-links` | Parses and resolves internal links in notes and canvas text cards, maintains the link index, preserves links on renames and moves, and rewrites links for export and import. |
| `notium-attachments` | Stores attachment files safely, records their metadata, controls access, and recovers from interrupted copies. |
| `notium-export` | Builds portable Markdown and JSON Canvas exports of a note, a canvas, or a workspace, and finds items by the paths exports give them. |
| `notium-preferences` | Stores the interface preferences: theme mode, language, IANA time zone, and color palette. |
| `notium-core` | The application API. Coordinates operations that span several domains in a single transaction. |
| `notium-desktop` | Tauri app wiring, commands, permissions, and the TypeScript binding exporter. |

```mermaid
flowchart LR
    desktop[notium-desktop] --> core[notium-core]
    core --> export[notium-export]
    core --> links[notium-links]
    core --> documents[notium-documents]
    core --> canvases[notium-canvases]
    core --> search[notium-search]
    core --> attachments[notium-attachments]
    core --> workspaces[notium-workspaces]
    core --> preferences[notium-preferences]
    core --> db[notium-db]
    export --> links
    export --> canvases
    export --> attachments
    export --> workspaces
    links --> documents
    links --> canvases
    links --> attachments
    links --> workspaces
    documents --> workspaces
    canvases --> workspaces
    documents --> search
    canvases --> search
    search --> db
    attachments --> workspaces
    workspaces --> db
    documents --> db
    canvases --> db
    links --> db
    attachments --> db
    export --> db
```

Domain crates may depend on lower-level crates, but never on `notium-core`.

## Domain model

```mermaid
erDiagram
    WORKSPACES ||--o{ FOLDERS : contains
    FOLDERS |o--o{ FOLDERS : "is parent of"
    WORKSPACES ||--o{ DOCUMENTS : owns
    FOLDERS |o--o{ DOCUMENTS : holds
    DOCUMENTS ||--|{ DOCUMENT_REVISIONS : "has history"
    DOCUMENTS ||--o{ DOCUMENT_LINKS : "is source of"
    DOCUMENTS |o--o{ DOCUMENT_LINKS : "is target of"
    WORKSPACES ||--o{ ATTACHMENTS : stores
    WORKSPACES ||--o{ CANVASES : owns
    FOLDERS |o--o{ CANVASES : holds
    CANVASES ||--|{ CANVAS_REVISIONS : "has history"

    WORKSPACES {
        text id PK
        text name
        text deleted_at
    }
    FOLDERS {
        text id PK
        text workspace_id FK
        text parent_id FK
        text name
        text deleted_at
    }
    DOCUMENTS {
        text id PK
        text workspace_id FK
        text folder_id FK
        int current_revision
        text deleted_at
    }
    DOCUMENT_REVISIONS {
        text document_id PK
        int revision PK
        text title
        text markdown
        text saved_at
    }
    DOCUMENT_LINKS {
        text source_id PK
        int position PK
        text workspace_id FK
        text destination
        int is_wikilink
        text target_id FK
        int ambiguous
    }
    CANVASES {
        text id PK
        text workspace_id FK
        text folder_id FK
        int current_revision
        int viewport_x
        int viewport_y
        int viewport_zoom_percent
        text deleted_at
    }
    CANVAS_REVISIONS {
        text canvas_id PK
        int revision PK
        text title
        text content
        text saved_at
    }
    ATTACHMENTS {
        text id PK
        text workspace_id FK
        text file_name
        int size_bytes
        text created_at
        text deleted_at
    }
```

- A **workspace** is an independent library. Folders, notes, canvases, links, and attachments
  never cross workspace boundaries.
- A **note** (`documents`) stores only its location, its current revision number, and its deletion
  state. Its title and Markdown live in **revisions**.
- A **canvas** works the same way: `canvases` stores its location, revision pointer, deletion
  state, and last viewport, and each **canvas revision** stores the title and the nodes and edges
  as JSON.
- The **canvas reference index** (`canvas_references`) records which note, attachment, or canvas
  each node of a canvas's current revision shows. It is derived data as well.
- The **search index** (`search_entries`) holds normalized copies of the current title and text
  of every note and canvas. Like the link index, it is derived data.
- The **link index** (`document_links`) is derived data: it can always be rebuilt from the current
  Markdown of the active notes.

## Business logic

### Workspaces and folders

- Workspace and folder names are trimmed and must not be empty.
- Folders nest without limit. A folder cannot be moved inside itself or one of its descendants.
- New folders and moved folders need an active parent (or the workspace root of an active
  workspace).

**Trash visibility.** Deleting a workspace or a folder only marks that item. Its descendants keep
their own state but become hidden, because an item is visible only when it and all of its
ancestors are active. Restoring the item makes them visible again, exactly as they were. The trash
lists only the items that were deleted explicitly.

### Notes and revisions

```mermaid
stateDiagram-v2
    [*] --> Active: create or import
    Active --> Active: save (appends a revision)
    Active --> Trashed: delete
    Trashed --> Active: restore
    Active --> Hidden: a parent folder or the workspace is trashed
    Hidden --> Active: the parent is restored
    Trashed --> [*]: permanently delete
    Hidden --> [*]: parent folder or workspace permanently deleted
```

- Creating a note records **revision 1** with its title and Markdown. Titles are trimmed and must
  not be empty. The Markdown is stored exactly as written.
- Every save sends the full title and Markdown together with the **expected revision**, the
  revision the editor loaded. If the note changed in the meantime, the save fails with a
  `revisionConflict` error that includes the current revision, so no edit is overwritten silently.
- Saving content identical to the current revision does not create a new revision.
- Each save runs in one database transaction that validates the revision, appends the snapshot,
  advances the note's revision pointer, and updates the link index.
- Notes can be moved between folders. Moving and restoring require an active destination.

### Save grouping

Editors can submit drafts to a **save queue** instead of saving on every keystroke. Each editor
session is identified by its workspace, note, and a session ID chosen by the caller.

```mermaid
sequenceDiagram
    participant Editor
    participant Queue as Save queue
    participant Core as notium-core
    participant DB as Turso
    Editor->>Queue: submit(draft A, window 1500 ms)
    Note over Queue: draft A waits
    Editor->>Queue: submit(draft B, window 1500 ms)
    Queue-->>Editor: draft A: superseded
    Note over Queue: the timer restarts for draft B
    Queue->>Core: save(expected revision, title, Markdown)
    Core->>DB: one transaction: check revision, append revision, update links
    DB-->>Core: committed
    Core-->>Queue: saved note
    Queue-->>Editor: draft B: saved(note)
```

- The caller chooses the grouping window for each draft. A window of `0` saves immediately.
- A newer draft in the same session replaces the pending one, which resolves as `superseded`.
- `flush` saves the pending draft immediately, for example when the editor closes or the user
  switches notes.

### History, comparison, and restoration

- The history lists a note's revisions from newest to oldest, with their title and timestamp.
- Any revision can be read as an exact snapshot.
- Two revisions can be compared line by line. Each line is reported as unchanged, removed, or
  added, with its original line ending.
- **Restoring** a revision appends a new revision with the old title and Markdown. Newer revisions
  stay in the history, and the restore uses the same revision check as a save.

### Internal links, backlinks, and the graph

Notium understands several link syntaxes, in notes and in the text cards of canvases. Links with
another scheme, such as `https:`, are ignored. A note is named by its title and a canvas by its
title with the `.canvas` extension, as in Obsidian, so `[[Board]]` names a note and
`[[Board.canvas]]` a canvas.

| Syntax | Example | Resolves to |
| --- | --- | --- |
| Wikilink by title | `[[Meeting notes]]`, `[[Board.canvas]]` | The active note or canvas with that exact name. |
| Wikilink with heading or alias | `[[Plan#Goals\|the plan]]` | The note titled `Plan`. The fragment and label are kept. |
| Wikilink by path | `[[Projects/Plan]]`, `[[/Projects/Board.canvas]]` | The note or canvas at that path from the workspace root. |
| Relative wikilink | `[[../Plan]]` | The note at that path from the linking item's folder. |
| Markdown link | `[Plan](../Projects/Plan.md)`, `[Board](Board.canvas)` | The note or canvas at that path from the linking item's folder. A leading `/` starts at the workspace root. |
| Stable reference | `[Plan](notium:document/<id>)`, `[Board](notium:canvas/<id>)` | The note or canvas with that ID, wherever it is. |

Links in a text card resolve from the canvas's folder. Each link resolves to one of three states:

- **Resolved:** it matches exactly one active note or canvas.
- **Unresolved:** it matches none.
- **Ambiguous:** it matches more than one, for example two notes with the same title.

From the index, Notium provides the **outgoing links** of each note and canvas (including
unresolved ones, and the text card of each canvas link), its **backlinks** (resolved links in notes
and text cards pointing to it), and the **workspace graph**: every active note and canvas as a
node, and one directed edge per pair connected by at least one resolved link. Links in trashed
notes and canvases are not indexed.

**Links survive renames and moves.** When a note or canvas is renamed, or a note, canvas, or folder
is moved or renamed, Notium finds every link that resolved to an affected item before the change
and would stop resolving after it. It rewrites those links in notes and text cards, as new
revisions, to the new title or path. When no unambiguous path exists, it uses a stable
`notium:document/<id>` or `notium:canvas/<id>` reference.

```mermaid
flowchart LR
    A["Rename 'Plan' to 'Roadmap'"] --> B["Find links that resolved to 'Plan'"]
    B --> C{"Still resolves<br/>after the rename?"}
    C -->|yes| D["Leave the link unchanged"]
    C -->|no| E["Rewrite it to the new title or path<br/>(or notium:document/id)"]
    E --> F["Append a revision to the linking note"]
    D & F --> G["Rebuild the link index"]
```

### Canvases

A canvas is a board of nodes connected by edges, like Obsidian Canvas. Its model follows
[JSON Canvas 1.0](https://jsoncanvas.org), with Notium IDs in place of file paths.

| Node | Shows |
| --- | --- |
| `text` | A card with its own Markdown. |
| `note` | A note, or only part of it with a subpath such as `#Goals`. |
| `attachment` | An attachment, such as an image or a PDF. |
| `canvas` | Another canvas. A canvas cannot show itself. |
| `link` | An external web page. |
| `group` | A labeled frame, optionally with an attachment as its background (`cover`, `ratio`, or `repeat`). |

- Every node has an ID, a position, a size in whole pixels, and an optional color: a preset from
  `1` to `6` or a hex color. Nodes are stored from back to front.
- An edge connects two nodes. It can name the side of each node, show an arrow or nothing at each
  end, and have a label and a color.
- Canvases live in folders and follow the same location, trash, and permanent deletion rules as
  notes. Trashing or deleting a folder or workspace applies to its canvases.
- Every save sends the full title and content with the expected revision and appends a revision,
  so conflicts, unchanged saves, history, and restoration work as they do for notes. Saving a new
  title renames the canvas. The save queue groups canvas drafts per editor session, so the editor
  can submit a draft whenever a change ends, such as when a node is dropped.
- Content is validated before anything is stored: IDs must be unique among nodes and edges, edges
  must connect existing nodes, sizes must be positive, colors and subpaths must be well formed,
  and a canvas can hold at most 10,000 nodes, 20,000 edges, and 8 MiB of content.
- The viewport (pan and zoom from 1% to 10,000%) is saved separately and does not create
  revisions.
- A text card can be converted into a note in one step: the note is created in the canvas's
  folder with the title you choose and the card's text, and the card becomes a node that shows the
  note, with the same ID, position, size, color, and edges, in a new canvas revision.

**References.** Notium indexes the note, attachment, or canvas that each node of the current
revision shows, including group backgrounds.

- For any note, attachment, or canvas, Notium lists the active canvases that show it.
- Reading a canvas also returns the IDs of nodes whose target is unavailable: a note or canvas
  that is missing, in the trash, hidden, or in another workspace, or an attachment that no longer
  exists. The canvas itself still opens.
- Nodes refer to notes and canvases by ID, so renaming or moving them never changes a canvas.
- Attachments shown by any revision of a canvas, including group backgrounds, stay available and
  cannot be permanently deleted, exactly as with notes.

**JSON Canvas files.** Canvases are exported as JSON Canvas 1.0 `.canvas` files (see
[Export](#export)) and `.canvas` files can be imported into a chosen folder.

- Note, attachment, and canvas nodes become `file` nodes whose path is relative to the export
  directory, such as `Projects/Plan.md`, `attachments/diagram.png`, or `Ideas.canvas`. A note
  subpath becomes the `subpath` of the file node, and a group background becomes the relative
  path of the attachment. Text, link, and group nodes and every edge keep their content.
- A node whose target is not exported becomes a text node that says it is unavailable, and a
  group background that is not exported is left out.
- An import is titled after the file name. A `file` node or group background keeps the note,
  canvas, or attachment that its path names as a workspace export writes it, such as
  `Projects/Plan.md`, `Ideas.canvas`, or `attachments/diagram.png`. Paths match exactly, by the
  portable names an export gives (so `Q1- Plans/Goals- 2027.md` finds the note `Goals: 2027` in the
  folder `Q1: Plans`) with case ignored, or else by a file name that only one item has, which is how
  the files of a canvas export are found. A note node keeps its subpath.
- A `file` node whose path finds nothing becomes a text node that shows the path, and such a group
  background is left out. Notes with the same title in the same folder cannot be told apart.
- A file that is not valid JSON Canvas, or whose content fails canvas validation, is rejected and
  nothing is created.

### Search

One search finds the active notes and canvases of a workspace.

- **Notes** match on their title and Markdown. **Canvases** match on their title, the Markdown of
  text cards, group labels, and edge labels.
- Matching ignores letter case and accents, so `cafe` finds `Café`. A result must contain every
  word of the query, and words also match inside longer words, so `plan` finds `Airplanes`.
- Results are ranked by relevance: a title equal to the query first, then titles that contain the
  whole query, then matches in titles before matches in content, with matches at the start of a
  word ranked higher. Ties are ordered by title.
- Each result says whether it is a note or a canvas and where it matched: the title, the note
  content, or the IDs of the canvas nodes and edges that matched.
- Trashed and hidden items are never returned. A query without words returns no results, and a
  search returns 50 results unless the caller asks for up to 200.

```mermaid
flowchart LR
    A["Revision written<br/>(save, restore, link rewrite)"] --> B["Normalize title and text<br/>lowercase, no accents"]
    B --> C["Replace the item's rows<br/>in search_entries"]
    D["search_workspace(query)"] --> E["Split the query into words"]
    E --> F["Rows containing a word"]
    C -.-> F
    F --> G["Keep active items that<br/>contain every word"]
    G --> H["Rank and return"]
```

The index is updated in the same transaction that writes each revision, including the revisions
that link rewriting creates, and rows are removed with permanently deleted items. Trash changes
need no index updates, because searches only consider active items. Existing notes are indexed
when the search migration runs.

### Attachments

Attachments are files that notes reference by ID with `notium:attachment/<id>`, for example
`![Diagram](notium:attachment/7c9e...)`.

```mermaid
flowchart TD
    A["attach_file(source path)"] --> B["Copy bytes into a staging file<br/>and sync it to disk"]
    B -->|copy fails| X["Staging file removed<br/>nothing visible"]
    B --> C["Transaction: check workspace<br/>and insert metadata"]
    C --> D["Move the file to attachments/&lt;id&gt;"]
    D --> E{"Commit succeeds?"}
    E -->|no| Y["Remove the moved file<br/>nothing visible"]
    E -->|yes| F["Attachment visible by ID"]
```

- An attachment becomes visible only once its bytes are complete and its metadata is committed.
- At startup, Notium removes leftover staging files and any stored file that has no metadata.
- Attachments can be deleted to the trash and restored. Deleting never removes the file.
- An active attachment can always be opened. A deleted attachment can still be opened while a
  revision of a note or canvas in its workspace references it, so old versions keep working.

### Markdown import

A `.md` file can be **imported** into a chosen folder as an editable note with an initial
revision. The note is titled after the file name without its extension, and a leading byte order
mark is removed. Only UTF-8 files with a `.md` extension are accepted. A `.md` file can also be
attached as a regular file instead.

### Export

A single note, a single canvas, or an entire workspace can be exported. Notium creates a new
directory inside the directory you choose, named after the note, canvas, or workspace (`Research`,
then `Research 2`, and so on).

```text
Research/
├── Index.md
├── Meeting notes.md
├── Ideas.canvas
├── Projects/
│   ├── Plan.md
│   ├── Board.canvas
│   └── Alpha/
│       └── Spec.md
├── Empty folder/
└── attachments/
    ├── diagram.png
    └── report.pdf
```

- A workspace export mirrors the active folder tree, including empty folders, with every active
  note and canvas.
- A canvas export contains the canvas and the notes, attachments, and canvases it shows,
  including those shown by the exported canvases in turn, all at the top of the export directory.
- Links between exported notes and canvases become relative Markdown paths, such as
  `../Index.md#goals` or `Projects/Board.canvas`. Links in canvas text cards become relative to the
  exported `.canvas` file.
  Wikilinks become Markdown links that keep their label, so `[[Plan|the plan]]` becomes
  `[the plan](Projects/Plan.md)`.
- Referenced attachments are copied into `attachments/`, and their references become relative
  paths. Deleted attachments that a note still references are included.
- Links that only work inside Notium (`notium:` references that cannot point to an exported file)
  become plain text with their label. Other links, such as `[[Other note]]`, are kept as written.
- File and folder names are made valid on Windows, macOS, and Linux and unique per directory
  without regard to case.
- The export is written to a staging directory and moved into place only when it is complete, so
  a failed export leaves nothing behind and existing files are never replaced.

### Folder import

A folder, such as an Obsidian vault or a Notium export, can be imported into a workspace folder or
the workspace root in one step.

- Subfolders become folders, including empty ones. `.md` files become notes and `.canvas` files
  become canvases, titled after their file names, each with an initial revision. Every other file
  becomes an attachment.
- Names that start with `.`, such as `.obsidian`, and symbolic links are skipped.
- Links and images in notes that name an imported file, such as `![](../assets/diagram.png)`,
  `![Report](files/my%20report.pdf#page=2)`, or `![[diagram.png]]`, become attachment references
  that keep their suffix. Paths are tried from the note's folder, then from the imported folder,
  then by a file name that only one imported file has. Other links are kept as written.
- Canvas file nodes and group backgrounds find imported notes, canvases, and attachments by their
  path from the imported folder, in the same way as a `.canvas` import.
- The import happens in one transaction: a file that cannot be read, a `.md` file that is not
  UTF-8, or an invalid `.canvas` file stops it, and nothing is imported.

### Trash, permanent deletion, and compaction

```mermaid
flowchart LR
    Active -->|delete| Trash
    Trash -->|restore| Active
    Trash -->|permanently delete| Gone["Permanently deleted"]
    Gone -.->|compact_database| Smaller["Smaller database file"]
```

Only items already in the trash can be permanently deleted. Active items are rejected.

| Item | Permanent deletion removes |
| --- | --- |
| Note | The note and all of its revisions. Links to it from other notes become unresolved, and their Markdown is not changed. |
| Canvas | The canvas and all of its revisions. |
| Folder | The folder, its subfolders, and all of their notes and canvases. |
| Workspace | Every folder, note, canvas, revision, link, and attachment in the workspace, including attachment files. |
| Attachment | Its metadata and its file. It is refused while a revision of a remaining note or canvas references it. |

Each permanent deletion runs in a single transaction, and attachment files are removed only after
it commits. Deleted rows leave free space that the database reuses, but the file only shrinks
after **compaction** (`compact_database`), which runs `VACUUM`. Compaction rewrites the whole file,
so it is meant to run on demand, such as after emptying the trash.

## IPC API

All commands are available as typed functions in `@notium/ipc` (for example
`commands.createDocument(...)`). Failures are returned as tagged errors shaped like
`{ code: "revisionConflict", detail: 4 }`.

| Area | Commands |
| --- | --- |
| Workspaces | `create_workspace`, `list_workspaces`, `rename_workspace`, `delete_workspace`, `restore_workspace` |
| Folders | `create_folder`, `list_folders`, `rename_folder`, `move_folder`, `delete_folder`, `restore_folder` |
| Notes | `create_document`, `list_documents`, `get_document`, `save_document`, `move_document`, `delete_document`, `restore_document` |
| Save queue | `submit_document_save`, `flush_document_save` |
| History | `list_document_revisions`, `get_document_revision`, `compare_document_revisions`, `restore_document_revision` |
| Links | `get_document_links`, `get_canvas_links`, `get_workspace_graph` |
| Search | `search_workspace` |
| Canvases | `create_canvas`, `import_canvas`, `list_canvases`, `get_canvas`, `list_referencing_canvases`, `save_canvas`, `convert_canvas_card`, `move_canvas`, `delete_canvas`, `restore_canvas`, `set_canvas_viewport`, `submit_canvas_save`, `flush_canvas_save`, `list_canvas_revisions`, `get_canvas_revision`, `restore_canvas_revision` |
| Attachments | `attach_file`, `list_attachments`, `open_attachment`, `delete_attachment`, `restore_attachment` |
| Import and export | `import_markdown`, `import_folder`, `export_document`, `export_canvas`, `export_workspace` |
| Trash and maintenance | `permanently_delete_document`, `permanently_delete_canvas`, `permanently_delete_folder`, `permanently_delete_workspace`, `permanently_delete_attachment`, `compact_database` |
| Preferences | `get_preferences`, `update_preferences` |

Each group is granted to the main window through its own Tauri permission in
`apps/desktop/src-tauri/permissions`.

## Local data

Notium keeps its data in the operating system's application data directory for
`com.sebastianurdaneguibisalaya.notium`:

| Path | Contents |
| --- | --- |
| `notium.db` | The Turso database (and its write-ahead log) with all workspaces, folders, notes, canvases, revisions, link and search index entries, attachment metadata, and interface preferences. |
| `attachments/<id>` | The bytes of each attachment, named by attachment ID. |
| `attachments/.staging/` | Temporary files for copies in progress, cleaned at startup. |

The schema is upgraded with numbered SQL migrations in `crates/db/migrations`. Each migration runs
in its own transaction together with any data backfill it needs, and a database created by a newer
version of Notium is refused instead of being opened.

## Technology stack

| Layer | Technology |
| --- | --- |
| Desktop shell | [Tauri 2](https://tauri.app) with the updater plugin |
| Backend language | [Rust](https://www.rust-lang.org) (edition 2024) on [Tokio](https://tokio.rs) |
| Database | [Turso](https://turso.tech) 0.8, a SQLite-compatible engine, used as a local file |
| IPC contracts | [tauri-specta](https://github.com/specta-rs/tauri-specta) and [Specta](https://specta.dev) for generated TypeScript bindings |
| Markdown parsing | [pulldown-cmark](https://github.com/pulldown-cmark/pulldown-cmark) with wikilink support |
| Revision comparison | [similar](https://github.com/mitsuhiko/similar) |
| Files and paths | `tempfile`, `sanitize-filename`, `percent-encoding`, `uuid` |
| Frontend | [React 19](https://react.dev), [Vite 8](https://vite.dev), [Tailwind CSS 4](https://tailwindcss.com), [TypeScript 7](https://www.typescriptlang.org) |
| Landing page | [Next.js 16](https://nextjs.org) |
| Tooling | [Bun](https://bun.sh) workspaces and catalog, [oxlint](https://oxc.rs), oxfmt, `cargo fmt`, Make |
| Releases | GitHub Actions with [tauri-action](https://github.com/tauri-apps/tauri-action) and signed updater artifacts |

## Repository layout

```text
notium/
├── apps/
│   ├── desktop/            # Tauri desktop app
│   │   ├── src/            # React frontend
│   │   └── src-tauri/      # Tauri commands, permissions, capabilities, binding exporter
│   └── www/                # Next.js landing page
├── crates/
│   ├── attachments/        # notium-attachments
│   ├── canvases/           # notium-canvases
│   ├── core/               # notium-core and its integration tests
│   ├── db/                 # notium-db and SQL migrations
│   ├── documents/          # notium-documents
│   ├── export/             # notium-export
│   ├── links/              # notium-links
│   ├── preferences/        # notium-preferences
│   ├── search/             # notium-search
│   └── workspaces/         # notium-workspaces
├── packages/
│   └── ipc/                # @notium/ipc, generated TypeScript bindings
├── Cargo.toml              # Rust workspace and pinned crate versions
├── package.json            # Bun workspaces, catalog, and scripts
└── Makefile                # Development commands
```

## Getting started

You need [Bun](https://bun.sh) 1.4, [Rust](https://rustup.rs) 1.100 or newer, and the
[Tauri prerequisites](https://tauri.app/start/prerequisites/) for your operating system.

```sh
git clone https://github.com/SebastianUrdaneguiBisalaya/notium.git
cd notium
make install    # bun install --frozen-lockfile
make desktop    # start the desktop app in development mode
make test       # run the Rust test suite
make help       # list every development command
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full development workflow.

## Releases

Pushing a `v*` tag that matches the version in `apps/desktop/src-tauri/tauri.conf.json` starts
the release workflow. It creates a draft GitHub release and builds signed updater artifacts for
macOS (Apple Silicon and Intel) and Windows (x64). Release builds include the Tauri updater,
which verifies every update against the release signing key before installing it.
The updater is enabled when `plugins.updater` is configured; local development builds omit
this configuration and start without the updater.

## Contributing

Contributions are welcome. Read [CONTRIBUTING.md](CONTRIBUTING.md) for the setup, commands, and
the step-by-step workflow, and follow the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Please do not report vulnerabilities in public issues. See [SECURITY.md](SECURITY.md) for how to
report them privately and for Notium's security model.

## License

Notium is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). You may use,
modify, and share it for noncommercial purposes.
