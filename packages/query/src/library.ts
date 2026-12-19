import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type {
  Attachment_Serialize,
  AttachmentFile_Serialize,
  Document_Serialize,
  ItemLinks_Serialize,
  SearchResult_Serialize,
  RevisionComparison,
  RevisionSummary,
  Folder_Serialize,
  CanvasContent_Deserialize,
  CanvasSummary_Serialize,
  CardConversion_Serialize,
  CanvasRevisionSummary,
  ExportSummary,
  ImportSummary,
  WorkspaceGraph_Serialize,
  CanvasRevision_Serialize,
  Canvas_Serialize,
  Viewport,
  DocumentSummary_Serialize,
  Workspace_Serialize,
} from "@notium/ipc";

/** Library operations supplied by the app platform. */
/** What to import, and into which folder. */
export interface ImportRequest {
  kind: "notes" | "canvas" | "folder";
  folderId: string | null;
}

export type ExportRequest =
  | { kind: "workspace" }
  | { kind: "note" | "canvas"; id: string };

export type TrashKind = "workspace" | "folder" | "note" | "canvas" | "attachment";

export interface TrashEntry {
  kind: TrashKind;
  id: string;
  title: string;
}

export interface LibraryTransport {
  listAttachments(workspaceId: string): Promise<Attachment_Serialize[]>;
  /** Opens a copy of a file in the system's app for it, or shows it. */
  openExternally(workspaceId: string, attachmentId: string): Promise<null>;
  deleteAttachment(workspaceId: string, attachmentId: string): Promise<null>;
  /** Asks what to import. Resolves `null` if nothing is chosen. */
  importItems(workspaceId: string, request: ImportRequest): Promise<ImportSummary | null>;
  /** Asks where to export. Resolves `null` if nothing is chosen. */
  exportItems(workspaceId: string, request: ExportRequest): Promise<ExportSummary | null>;
  listWorkspaces(): Promise<Workspace_Serialize[]>;
  listDocuments(workspaceId: string): Promise<DocumentSummary_Serialize[]>;
  createWorkspace(name: string): Promise<Workspace_Serialize>;
  renameWorkspace(workspaceId: string, name: string): Promise<null>;
  createDocument(
    workspaceId: string,
    title: string,
    folderId: string | null,
  ): Promise<Document_Serialize>;
  listFolders(workspaceId: string): Promise<Folder_Serialize[]>;
  /** Saves the canvas and then turns one of its text cards into a note. */
  convertCard(
    workspaceId: string,
    canvasId: string,
    nodeId: string,
    content: CanvasContent_Deserialize,
    title: string,
  ): Promise<CardConversion_Serialize>;
  getWorkspaceGraph(workspaceId: string): Promise<WorkspaceGraph_Serialize>;
  listCanvasRevisions(
    workspaceId: string,
    canvasId: string,
  ): Promise<CanvasRevisionSummary[]>;
  getCanvasRevision(
    workspaceId: string,
    canvasId: string,
    revision: number,
  ): Promise<CanvasRevision_Serialize>;
  restoreCanvasRevision(
    workspaceId: string,
    canvasId: string,
    revision: number,
  ): Promise<Canvas_Serialize>;
  getCanvasLinks(workspaceId: string, canvasId: string): Promise<ItemLinks_Serialize>;
  /** The canvases that show a note or canvas as a card. */
  listReferencingCanvases(
    workspaceId: string,
    targetId: string,
    kind: "note" | "canvas",
  ): Promise<CanvasSummary_Serialize[]>;
  listCanvases(workspaceId: string): Promise<CanvasSummary_Serialize[]>;
  getCanvas(workspaceId: string, canvasId: string): Promise<Canvas_Serialize>;
  createCanvas(
    workspaceId: string,
    title: string,
    folderId: string | null,
  ): Promise<Canvas_Serialize>;
  renameCanvas(
    workspaceId: string,
    canvasId: string,
    title: string,
  ): Promise<Canvas_Serialize>;
  saveCanvas(
    workspaceId: string,
    canvasId: string,
    content: CanvasContent_Deserialize,
  ): Promise<Canvas_Serialize>;
  setCanvasViewport(
    workspaceId: string,
    canvasId: string,
    viewport: Viewport,
  ): Promise<null>;
  moveCanvas(
    workspaceId: string,
    canvasId: string,
    folderId: string | null,
  ): Promise<null>;
  deleteCanvas(workspaceId: string, canvasId: string): Promise<null>;
  createFolder(
    workspaceId: string,
    parentId: string | null,
    name: string,
  ): Promise<Folder_Serialize>;
  renameFolder(workspaceId: string, folderId: string, name: string): Promise<null>;
  moveFolder(
    workspaceId: string,
    folderId: string,
    parentId: string | null,
  ): Promise<null>;
  moveDocument(
    workspaceId: string,
    documentId: string,
    folderId: string | null,
  ): Promise<null>;
  /** Moves a folder and everything inside it to the trash. */
  deleteFolder(workspaceId: string, folderId: string): Promise<null>;
  renameDocument(
    workspaceId: string,
    documentId: string,
    title: string,
  ): Promise<Document_Serialize>;
  deleteDocument(workspaceId: string, documentId: string): Promise<null>;
  getDocument(workspaceId: string, documentId: string): Promise<Document_Serialize>;
  listRevisions(workspaceId: string, documentId: string): Promise<RevisionSummary[]>;
  compareRevisions(
    workspaceId: string,
    documentId: string,
    from: number,
    to: number,
  ): Promise<RevisionComparison>;
  restoreRevision(
    workspaceId: string,
    documentId: string,
    revision: number,
  ): Promise<Document_Serialize>;
  /** The folders, notes, canvases, and files of a workspace that are in the trash. */
  listTrash(workspaceId: string): Promise<TrashEntry[]>;
  listTrashedWorkspaces(): Promise<Workspace_Serialize[]>;
  restoreItem(kind: TrashKind, workspaceId: string, id: string): Promise<null>;
  /** Permanently removes something that is in the trash. */
  purgeItem(kind: TrashKind, workspaceId: string, id: string): Promise<null>;
  deleteWorkspace(workspaceId: string): Promise<null>;
  /** Returns the space of permanently deleted items to the system. */
  compactDatabase(): Promise<null>;
  search(workspaceId: string, query: string): Promise<SearchResult_Serialize[]>;
  getDocumentLinks(workspaceId: string, documentId: string): Promise<ItemLinks_Serialize>;
  openAttachment(
    workspaceId: string,
    attachmentId: string,
  ): Promise<AttachmentFile_Serialize>;
  /** Asks for a file and stores it. Resolves `null` if none is chosen. */
  attachFile(workspaceId: string): Promise<Attachment_Serialize | null>;
  /** Stores a dropped or pasted file. */
  attachContent(workspaceId: string, file: File): Promise<Attachment_Serialize>;
  saveDocument(
    workspaceId: string,
    documentId: string,
    markdown: string,
  ): Promise<Document_Serialize>;
}

export const workspacesKey = ["workspaces", "active"] as const;
export const documentsKey = (workspaceId: string) =>
  ["documents", workspaceId, "active"] as const;
const trashKey = (workspaceId: string) => ["documents", workspaceId, "trash"] as const;

export const workspacesQueryOptions = (transport: LibraryTransport) =>
  queryOptions({ queryKey: workspacesKey, queryFn: () => transport.listWorkspaces() });

export const documentsQueryOptions = (transport: LibraryTransport, workspaceId: string) =>
  queryOptions({
    queryKey: documentsKey(workspaceId),
    queryFn: () => transport.listDocuments(workspaceId),
  });

export const createWorkspaceOptions = (
  transport: LibraryTransport,
  client: QueryClient,
) =>
  mutationOptions({
    mutationKey: ["workspaces", "create"],
    mutationFn: (name: string) => transport.createWorkspace(name),
    onSuccess: (workspace) => {
      client.setQueryData<Workspace_Serialize[]>(workspacesKey, (current) =>
        current ? [...current, workspace] : [workspace],
      );
    },
  });

export const renameWorkspaceOptions = (
  transport: LibraryTransport,
  client: QueryClient,
) =>
  mutationOptions({
    mutationKey: ["workspaces", "rename"],
    mutationFn: ({ workspaceId, name }: { workspaceId: string; name: string }) =>
      transport.renameWorkspace(workspaceId, name),
    onSuccess: (_, { workspaceId, name }) => {
      client.setQueryData<Workspace_Serialize[]>(workspacesKey, (current) =>
        current?.map((workspace) =>
          workspace.id === workspaceId ? { ...workspace, name } : workspace,
        ),
      );
    },
  });

export const documentKey = (documentId: string) => ["document", documentId] as const;

export const documentQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  documentId: string,
) =>
  queryOptions({
    queryKey: documentKey(documentId),
    queryFn: () => transport.getDocument(workspaceId, documentId),
  });

const linksKey = ["links"] as const;

/** The links of a note or canvas. */
export const itemLinksQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  itemId: string,
  kind: "note" | "canvas",
) =>
  queryOptions({
    queryKey: [...linksKey, itemId],
    queryFn: () =>
      kind === "canvas"
        ? transport.getCanvasLinks(workspaceId, itemId)
        : transport.getDocumentLinks(workspaceId, itemId),
  });

export const referencingCanvasesQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  targetId: string,
  kind: "note" | "canvas",
) =>
  queryOptions({
    queryKey: [...linksKey, "canvases", targetId],
    queryFn: () => transport.listReferencingCanvases(workspaceId, targetId, kind),
  });

/** Any change to a note can add, remove, or resolve links elsewhere. */
function refreshLinks(client: QueryClient, deletedIds: string[] = []): void {
  // A deleted item can still be on screen, and reading its links would fail.
  void client.invalidateQueries({
    queryKey: linksKey,
    predicate: (query) => !deletedIds.some((id) => query.queryKey.includes(id)),
  });
  void client.invalidateQueries({ queryKey: ["graph"] });
}

/** Records new metadata without replacing text that may have newer edits. */
function cacheSummary(client: QueryClient, summary: DocumentSummary_Serialize): void {
  refreshLinks(client);
  client.setQueryData<DocumentSummary_Serialize[]>(
    documentsKey(summary.workspaceId),
    (current) =>
      current?.map((document) => (document.id === summary.id ? summary : document)),
  );
  client.setQueryData<Document_Serialize>(
    documentKey(summary.id),
    (current) => current && { ...current, summary },
  );
}

/**
 * Renaming rewrites the links in other notes. Reloads the loaded notes whose text
 * changed, so an editor cannot save the old links back.
 */
async function reloadRewritten(
  transport: LibraryTransport,
  client: QueryClient,
): Promise<void> {
  const loaded = client.getQueriesData<Document_Serialize>({ queryKey: ["document"] });
  await Promise.all(
    loaded.map(async ([queryKey, cached]) => {
      if (!cached) return;
      const { workspaceId, id } = cached.summary;
      const fresh = await transport.getDocument(workspaceId, id).catch(() => null);
      // Reading a deleted item again would fail, so it is only forgotten.
      if (!fresh) client.removeQueries({ queryKey, exact: true });
      else if (fresh.markdown !== cached.markdown) {
        await client.resetQueries({ queryKey, exact: true });
      }
    }),
  );
  const canvases = client.getQueriesData<Canvas_Serialize>({ queryKey: ["canvas"] });
  await Promise.all(
    canvases.map(async ([queryKey, cached]) => {
      if (!cached) return;
      const { workspaceId, id } = cached.summary;
      const fresh = await transport.getCanvas(workspaceId, id).catch(() => null);
      if (!fresh) client.removeQueries({ queryKey, exact: true });
      else if (JSON.stringify(fresh.content) !== JSON.stringify(cached.content)) {
        await client.resetQueries({ queryKey, exact: true });
      }
    }),
  );
}

export const saveDocumentOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["documents", "save"],
    mutationFn: ({
      workspaceId,
      documentId,
      markdown,
    }: {
      workspaceId: string;
      documentId: string;
      markdown: string;
    }) => transport.saveDocument(workspaceId, documentId, markdown),
    onSuccess: ({ summary }) => cacheSummary(client, summary),
  });

/** Appends a counter to a title already used by another document. */
async function availableTitle(
  transport: LibraryTransport,
  client: QueryClient,
  workspaceId: string,
  title: string,
  documentId?: string,
): Promise<string> {
  const documents = await client.ensureQueryData(
    documentsQueryOptions(transport, workspaceId),
  );
  return unusedTitle(documents, title, documentId);
}

/** The title itself, or with the first counter that no other item uses. */
function unusedTitle(
  items: { id: string; title: string }[],
  title: string,
  ownId?: string,
): string {
  const taken = new Set(
    items.filter((item) => item.id !== ownId).map((item) => item.title.toLowerCase()),
  );
  const base = title.trim();
  let candidate = base;
  for (let count = 2; taken.has(candidate.toLowerCase()); count += 1) {
    candidate = `${base} ${count}`;
  }
  return candidate;
}

export const createDocumentOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["documents", "create"],
    mutationFn: async ({
      workspaceId,
      title,
      folderId = null,
    }: {
      workspaceId: string;
      title: string;
      folderId?: string | null;
    }) =>
      transport.createDocument(
        workspaceId,
        await availableTitle(transport, client, workspaceId, title),
        folderId,
      ),
    onSuccess: (document) => {
      const summary = document.summary;
      refreshLinks(client);
      client.setQueryData<DocumentSummary_Serialize[]>(
        documentsKey(summary.workspaceId),
        (current) => (current ? [...current, summary] : [summary]),
      );
    },
  });

export const renameDocumentOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["documents", "rename"],
    mutationFn: async ({
      workspaceId,
      documentId,
      title,
    }: {
      workspaceId: string;
      documentId: string;
      title: string;
    }) =>
      transport.renameDocument(
        workspaceId,
        documentId,
        await availableTitle(transport, client, workspaceId, title, documentId),
      ),
    onSuccess: async ({ summary }) => {
      cacheSummary(client, summary);
      await reloadRewritten(transport, client);
    },
  });

export const deleteDocumentOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["documents", "delete"],
    mutationFn: ({
      workspaceId,
      documentId,
    }: {
      workspaceId: string;
      documentId: string;
    }) => transport.deleteDocument(workspaceId, documentId),
    onSuccess: (_, { workspaceId, documentId }) => {
      refreshLinks(client, [documentId]);
      void client.invalidateQueries({ queryKey: trashKey(workspaceId) });
      client.setQueryData<DocumentSummary_Serialize[]>(
        documentsKey(workspaceId),
        (current) => current?.filter((document) => document.id !== documentId),
      );
    },
  });

export const attachmentQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  attachmentId: string,
) =>
  queryOptions({
    queryKey: ["attachment", attachmentId],
    queryFn: () => transport.openAttachment(workspaceId, attachmentId),
  });

export const attachFileOptions = (transport: LibraryTransport) =>
  mutationOptions({
    mutationKey: ["attachments", "attach"],
    mutationFn: (workspaceId: string) => transport.attachFile(workspaceId),
  });

export const attachContentOptions = (transport: LibraryTransport) =>
  mutationOptions({
    mutationKey: ["attachments", "content"],
    mutationFn: ({ workspaceId, file }: { workspaceId: string; file: File }) =>
      transport.attachContent(workspaceId, file),
  });

export const searchQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  query: string,
) =>
  queryOptions({
    queryKey: ["search", workspaceId, query],
    queryFn: () => transport.search(workspaceId, query),
    enabled: query !== "",
    // Notes change while the dialog is closed, so results are not kept.
    gcTime: 0,
  });

export const trashQueryOptions = (transport: LibraryTransport, workspaceId: string) =>
  queryOptions({
    queryKey: trashKey(workspaceId),
    queryFn: () => transport.listTrash(workspaceId),
    // Things are deleted from many places, so it is read on every visit.
    gcTime: 0,
  });

export const trashedWorkspacesQueryOptions = (transport: LibraryTransport) =>
  queryOptions({
    queryKey: ["workspaces", "trash"],
    queryFn: () => transport.listTrashedWorkspaces(),
    gcTime: 0,
  });

/** Restoring and deleting can bring back or remove almost anything listed. */
async function refreshLibrary(
  client: QueryClient,
  deletedIds: string[] = [],
): Promise<void> {
  refreshLinks(client, deletedIds);
  await Promise.all(
    ["workspaces", "documents", "canvases", "folders", "attachments"].map((key) =>
      client.invalidateQueries({ queryKey: [key] }),
    ),
  );
}

interface TrashTarget {
  kind: TrashKind;
  workspaceId: string;
  id: string;
  title: string;
}

export const restoreItemOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["trash", "restore"],
    mutationFn: async ({ kind, workspaceId, id, title }: TrashTarget) => {
      // Its title may have been taken while it was in the trash.
      let free = title;
      if (kind === "note") {
        free = await availableTitle(transport, client, workspaceId, title, id);
      }
      if (kind === "canvas") {
        const canvases = await client.ensureQueryData(
          canvasesQueryOptions(transport, workspaceId),
        );
        free = unusedTitle(canvases, title, id);
      }
      await transport.restoreItem(kind, workspaceId, id);
      if (free === title) return;
      if (kind === "note") await transport.renameDocument(workspaceId, id, free);
      else await transport.renameCanvas(workspaceId, id, free);
    },
    // Settled, because a failed rename still leaves the item restored.
    onSettled: () => refreshLibrary(client),
  });

export const purgeItemOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["trash", "purge"],
    mutationFn: ({ kind, workspaceId, id }: TrashTarget) =>
      transport.purgeItem(kind, workspaceId, id),
    onSuccess: async (_, { kind, id }) => {
      if (kind === "note") client.removeQueries({ queryKey: documentKey(id) });
      await refreshLibrary(client);
    },
  });

export const deleteWorkspaceOptions = (
  transport: LibraryTransport,
  client: QueryClient,
) =>
  mutationOptions({
    mutationKey: ["workspaces", "delete"],
    mutationFn: ({
      workspaceId,
    }: {
      workspaceId: string;
      /** Its notes and canvases that are open in a tab. */
      itemIds: string[];
    }) => transport.deleteWorkspace(workspaceId),
    onSuccess: (_, { itemIds }) => refreshLibrary(client, itemIds),
  });

export const compactDatabaseOptions = (transport: LibraryTransport) =>
  mutationOptions({
    mutationKey: ["maintenance", "compact"],
    mutationFn: () => transport.compactDatabase(),
    meta: { successMessage: "settings.compacted" },
  });

export const revisionsQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  documentId: string,
) =>
  queryOptions({
    queryKey: ["revisions", documentId],
    queryFn: () => transport.listRevisions(workspaceId, documentId),
    // Every save adds a revision, so the list is read again each time.
    gcTime: 0,
  });

export const revisionComparisonQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  documentId: string,
  from: number,
  to: number,
) =>
  queryOptions({
    queryKey: ["revisions", documentId, from, to],
    queryFn: () => transport.compareRevisions(workspaceId, documentId, from, to),
    gcTime: 0,
  });

export const restoreRevisionOptions = (
  transport: LibraryTransport,
  client: QueryClient,
) =>
  mutationOptions({
    mutationKey: ["documents", "restoreRevision"],
    mutationFn: async ({
      workspaceId,
      documentId,
      revision,
    }: {
      workspaceId: string;
      documentId: string;
      revision: number;
    }) => {
      const { summary } = await transport.restoreRevision(
        workspaceId,
        documentId,
        revision,
      );
      // The old title may belong to another note by now.
      const free = await availableTitle(
        transport,
        client,
        workspaceId,
        summary.title,
        documentId,
      );
      if (free !== summary.title) {
        await transport.renameDocument(workspaceId, documentId, free);
      }
    },
    onSettled: async (_data, _error, { workspaceId, documentId }) => {
      refreshLinks(client);
      await client.invalidateQueries({ queryKey: documentsKey(workspaceId) });
      // Reopens the editor on the restored text.
      await client.resetQueries({ queryKey: documentKey(documentId) });
      await reloadRewritten(transport, client);
    },
  });

const foldersKey = (workspaceId: string) => ["folders", workspaceId] as const;

export const foldersQueryOptions = (transport: LibraryTransport, workspaceId: string) =>
  queryOptions({
    queryKey: foldersKey(workspaceId),
    queryFn: () => transport.listFolders(workspaceId),
  });

/**
 * Folders decide what is listed and where links point, so a change to one reads
 * both lists again and reloads the notes whose links were rewritten.
 */
async function refreshTree(
  transport: LibraryTransport,
  client: QueryClient,
  workspaceId: string,
  deletedIds: string[] = [],
): Promise<void> {
  refreshLinks(client, deletedIds);
  await Promise.all([
    client.invalidateQueries({ queryKey: foldersKey(workspaceId) }),
    client.invalidateQueries({ queryKey: documentsKey(workspaceId) }),
    client.invalidateQueries({ queryKey: canvasesKey(workspaceId) }),
  ]);
  await reloadRewritten(transport, client);
}

export const createFolderOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["folders", "create"],
    mutationFn: ({
      workspaceId,
      parentId,
      name,
    }: {
      workspaceId: string;
      parentId: string | null;
      name: string;
    }) => transport.createFolder(workspaceId, parentId, name),
    onSuccess: (_, { workspaceId }) =>
      client.invalidateQueries({ queryKey: foldersKey(workspaceId) }),
  });

export const renameFolderOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["folders", "rename"],
    mutationFn: ({
      workspaceId,
      folderId,
      name,
    }: {
      workspaceId: string;
      folderId: string;
      name: string;
    }) => transport.renameFolder(workspaceId, folderId, name),
    onSuccess: (_, { workspaceId }) => refreshTree(transport, client, workspaceId),
  });

export const moveItemOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["folders", "move"],
    mutationFn: ({
      workspaceId,
      kind,
      id,
      folderId,
    }: {
      workspaceId: string;
      kind: "folder" | "document" | "canvas";
      id: string;
      folderId: string | null;
    }) => {
      if (kind === "folder") return transport.moveFolder(workspaceId, id, folderId);
      return kind === "canvas"
        ? transport.moveCanvas(workspaceId, id, folderId)
        : transport.moveDocument(workspaceId, id, folderId);
    },
    onSuccess: (_, { workspaceId }) => refreshTree(transport, client, workspaceId),
  });

export const deleteFolderOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["folders", "delete"],
    mutationFn: ({
      workspaceId,
      folderId,
    }: {
      workspaceId: string;
      folderId: string;
      /** The notes and canvases inside the folder, which go with it. */
      itemIds: string[];
    }) => transport.deleteFolder(workspaceId, folderId),
    onSuccess: (_, { workspaceId, itemIds }) =>
      refreshTree(transport, client, workspaceId, itemIds),
  });

const canvasesKey = (workspaceId: string) => ["canvases", workspaceId] as const;
const canvasKey = (canvasId: string) => ["canvas", canvasId] as const;

export const canvasesQueryOptions = (transport: LibraryTransport, workspaceId: string) =>
  queryOptions({
    queryKey: canvasesKey(workspaceId),
    queryFn: () => transport.listCanvases(workspaceId),
  });

export const canvasQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  canvasId: string,
) =>
  queryOptions({
    queryKey: canvasKey(canvasId),
    queryFn: () => transport.getCanvas(workspaceId, canvasId),
    // The open board keeps its own state, so it is read again on the next visit.
    gcTime: 0,
  });

export const createCanvasOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["canvases", "create"],
    mutationFn: async ({
      workspaceId,
      title,
      folderId = null,
    }: {
      workspaceId: string;
      title: string;
      folderId?: string | null;
    }) => {
      const canvases = await client.ensureQueryData(
        canvasesQueryOptions(transport, workspaceId),
      );
      return transport.createCanvas(workspaceId, unusedTitle(canvases, title), folderId);
    },
    onSuccess: ({ summary }) => {
      refreshLinks(client);
      client.setQueryData<CanvasSummary_Serialize[]>(
        canvasesKey(summary.workspaceId),
        (current) => (current ? [...current, summary] : [summary]),
      );
    },
  });

export const renameCanvasOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["canvases", "rename"],
    mutationFn: async ({
      workspaceId,
      canvasId,
      title,
    }: {
      workspaceId: string;
      canvasId: string;
      title: string;
    }) => {
      const canvases = await client.ensureQueryData(
        canvasesQueryOptions(transport, workspaceId),
      );
      return transport.renameCanvas(
        workspaceId,
        canvasId,
        unusedTitle(canvases, title, canvasId),
      );
    },
    onSuccess: (_, { workspaceId }) => refreshTree(transport, client, workspaceId),
  });

export const saveCanvasOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["canvases", "save"],
    mutationFn: ({
      workspaceId,
      canvasId,
      content,
    }: {
      workspaceId: string;
      canvasId: string;
      content: CanvasContent_Deserialize;
    }) => transport.saveCanvas(workspaceId, canvasId, content),
    onSuccess: (canvas) => {
      refreshLinks(client);
      client.setQueryData<Canvas_Serialize>(
        canvasKey(canvas.summary.id),
        (current) => current && canvas,
      );
    },
  });

export const deleteCanvasOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["canvases", "delete"],
    mutationFn: ({ workspaceId, canvasId }: { workspaceId: string; canvasId: string }) =>
      transport.deleteCanvas(workspaceId, canvasId),
    onSuccess: (_, { workspaceId, canvasId }) => {
      refreshLinks(client, [canvasId]);
      client.setQueryData<CanvasSummary_Serialize[]>(
        canvasesKey(workspaceId),
        (current) => current?.filter((canvas) => canvas.id !== canvasId),
      );
    },
  });

export const convertCardOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["canvases", "convertCard"],
    mutationFn: async ({
      workspaceId,
      canvasId,
      nodeId,
      content,
      title,
    }: {
      workspaceId: string;
      canvasId: string;
      nodeId: string;
      content: CanvasContent_Deserialize;
      title: string;
    }) =>
      transport.convertCard(
        workspaceId,
        canvasId,
        nodeId,
        content,
        await availableTitle(transport, client, workspaceId, title),
      ),
    onSuccess: async (_, { workspaceId }) => {
      refreshLinks(client);
      await client.invalidateQueries({ queryKey: documentsKey(workspaceId) });
    },
  });

export const canvasRevisionsQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  canvasId: string,
) =>
  queryOptions({
    queryKey: ["revisions", canvasId],
    queryFn: () => transport.listCanvasRevisions(workspaceId, canvasId),
    gcTime: 0,
  });

export const canvasRevisionQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
  canvasId: string,
  revision: number,
) =>
  queryOptions({
    queryKey: ["revisions", canvasId, revision],
    queryFn: () => transport.getCanvasRevision(workspaceId, canvasId, revision),
    gcTime: 0,
  });

export const restoreCanvasRevisionOptions = (
  transport: LibraryTransport,
  client: QueryClient,
) =>
  mutationOptions({
    mutationKey: ["canvases", "restoreRevision"],
    mutationFn: async ({
      workspaceId,
      canvasId,
      revision,
    }: {
      workspaceId: string;
      canvasId: string;
      revision: number;
    }) => {
      const { summary } = await transport.restoreCanvasRevision(
        workspaceId,
        canvasId,
        revision,
      );
      // The old title may belong to another canvas by now.
      const canvases = await client.ensureQueryData(
        canvasesQueryOptions(transport, workspaceId),
      );
      const free = unusedTitle(canvases, summary.title, canvasId);
      if (free !== summary.title) {
        await transport.renameCanvas(workspaceId, canvasId, free);
      }
    },
    onSettled: async (_data, _error, { workspaceId, canvasId }) => {
      refreshLinks(client);
      await client.invalidateQueries({ queryKey: canvasesKey(workspaceId) });
      // Reopens the board on the restored content.
      await client.resetQueries({ queryKey: canvasKey(canvasId) });
      await reloadRewritten(transport, client);
    },
  });

export const graphQueryOptions = (transport: LibraryTransport, workspaceId: string) =>
  queryOptions({
    queryKey: ["graph", workspaceId],
    queryFn: () => transport.getWorkspaceGraph(workspaceId),
    // Any edit can change it, so it is read again on every visit.
    gcTime: 0,
  });

export const importOptions = (
  transport: LibraryTransport,
  client: QueryClient,
  workspaceId: string,
) =>
  mutationOptions({
    mutationKey: ["library", "import", workspaceId],
    mutationFn: (request: ImportRequest) => transport.importItems(workspaceId, request),
    // Settled, because a failed import can still leave what came before it.
    onSettled: () => refreshTree(transport, client, workspaceId),
  });

export const exportOptions = (transport: LibraryTransport, workspaceId: string) =>
  mutationOptions({
    mutationKey: ["library", "export", workspaceId],
    mutationFn: (request: ExportRequest) => transport.exportItems(workspaceId, request),
  });

export const attachmentsQueryOptions = (
  transport: LibraryTransport,
  workspaceId: string,
) =>
  queryOptions({
    queryKey: ["attachments", workspaceId],
    queryFn: () => transport.listAttachments(workspaceId),
    // Files are added from many places, so the list is read on every visit.
    gcTime: 0,
  });

export const openExternallyOptions = (transport: LibraryTransport) =>
  mutationOptions({
    mutationKey: ["attachments", "open"],
    mutationFn: ({
      workspaceId,
      attachmentId,
    }: {
      workspaceId: string;
      attachmentId: string;
    }) => transport.openExternally(workspaceId, attachmentId),
  });

export const deleteAttachmentOptions = (
  transport: LibraryTransport,
  client: QueryClient,
) =>
  mutationOptions({
    mutationKey: ["attachments", "delete"],
    mutationFn: ({
      workspaceId,
      attachmentId,
    }: {
      workspaceId: string;
      attachmentId: string;
    }) => transport.deleteAttachment(workspaceId, attachmentId),
    onSuccess: async (_, { workspaceId }) => {
      refreshLinks(client);
      await client.invalidateQueries({ queryKey: ["attachments", workspaceId] });
    },
  });
