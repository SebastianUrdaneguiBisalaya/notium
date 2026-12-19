import { commands } from "@notium/ipc";
import type {
  CanvasContent_Deserialize,
  Canvas_Serialize,
  Document_Serialize,
  ExportSummary,
  ImportSummary,
} from "@notium/ipc";
import {
  appVersion,
  installUpdate,
  pickDirectory,
  pickFile,
  pickFiles,
} from "@notium/ipc/platform";
import type {
  ExportRequest,
  ImportRequest,
  LibraryTransport,
  TrashEntry,
  OnboardingTransport,
  PreferencesTransport,
  UpdateTransport,
} from "@notium/query";

/** Connects shared query operations to the desktop SDK without leaking Tauri into them. */
export const preferencesTransport: PreferencesTransport = {
  getPreferences: () => commands.getPreferences(),
  updatePreferences: (input) => commands.updatePreferences(input),
};

export const onboardingTransport: OnboardingTransport = {
  completeOnboarding: (input) => commands.completeOnboarding(input),
};

export const updateTransport: UpdateTransport = {
  currentVersion: appVersion,
  checkForUpdate: () => commands.checkForUpdate(),
  installUpdate,
};

const sessionId = crypto.randomUUID();
const writes = new Map<string, Promise<unknown>>();

/** Runs writes to one note or canvas in order, each after the previous one ends. */
function enqueue<T>(documentId: string, write: () => Promise<T>): Promise<T> {
  const result = (writes.get(documentId) ?? Promise.resolve()).then(write, write);
  writes.set(documentId, result);
  return result;
}

/**
 * Writes to one document run in order, each on the latest revision, so renaming and
 * typing cannot conflict with each other.
 */
function updateDocument(
  workspaceId: string,
  documentId: string,
  change: { title?: string; markdown?: string },
): Promise<Document_Serialize> {
  async function write(): Promise<Document_Serialize> {
    const { summary, markdown } = await commands.getDocument(workspaceId, documentId);
    const outcome = await commands.submitDocumentSave(
      { workspaceId, documentId, sessionId },
      {
        expectedRevision: summary.revision,
        title: change.title ?? summary.title,
        markdown: change.markdown ?? markdown,
        // Typing is already debounced by the editor.
        groupingWindowMs: 0,
      },
    );
    if (outcome.status === "saved") return outcome.document;
    return commands.getDocument(workspaceId, documentId);
  }

  return enqueue(documentId, write);
}

/** Writes the given parts of a canvas on top of its latest revision. */
async function writeCanvas(
  workspaceId: string,
  canvasId: string,
  change: { title?: string; content?: CanvasContent_Deserialize },
): Promise<Canvas_Serialize> {
  const { summary, content } = await commands.getCanvas(workspaceId, canvasId);
  const outcome = await commands.submitCanvasSave(
    { workspaceId, canvasId, sessionId },
    {
      expectedRevision: summary.revision,
      title: change.title ?? summary.title,
      content: change.content ?? content,
      // Changes are already debounced by the board.
      groupingWindowMs: 0,
    },
  );
  if (outcome.status === "saved") return outcome.canvas;
  return commands.getCanvas(workspaceId, canvasId);
}

function updateCanvas(
  workspaceId: string,
  canvasId: string,
  change: { title?: string; content?: CanvasContent_Deserialize },
): Promise<Canvas_Serialize> {
  return enqueue(canvasId, () => writeCanvas(workspaceId, canvasId, change));
}

async function importItems(
  workspaceId: string,
  { kind, folderId }: ImportRequest,
): Promise<ImportSummary | null> {
  const summary = { folders: 0, notes: 0, canvases: 0, attachments: 0 };
  if (kind === "folder") {
    const directory = await pickDirectory();
    return directory === null
      ? null
      : commands.importFolder(workspaceId, folderId, directory);
  }
  const canvas = kind === "canvas";
  const paths = await pickFiles(
    canvas ? "JSON Canvas" : "Markdown",
    canvas ? ["canvas"] : ["md", "markdown"],
  );
  if (paths.length === 0) return null;
  // One at a time, so a failure says which files were not reached.
  const importOne = (path: string): Promise<unknown> =>
    canvas
      ? commands.importCanvas(workspaceId, folderId, path)
      : commands.importMarkdown(workspaceId, folderId, path);
  await paths.reduce<Promise<unknown>>(
    (previous, path) => previous.then(() => importOne(path)),
    Promise.resolve(),
  );
  summary[canvas ? "canvases" : "notes"] = paths.length;
  return summary;
}

async function exportItems(
  workspaceId: string,
  request: ExportRequest,
): Promise<ExportSummary | null> {
  const directory = await pickDirectory();
  if (directory === null) return null;
  if (request.kind === "workspace") {
    return commands.exportWorkspace(workspaceId, directory);
  }
  return request.kind === "canvas"
    ? commands.exportCanvas(workspaceId, request.id, directory)
    : commands.exportDocument(workspaceId, request.id, directory);
}

async function listTrash(workspaceId: string): Promise<TrashEntry[]> {
  const [folders, notes, canvases, attachments] = await Promise.all([
    commands.listFolders(workspaceId, "trash"),
    commands.listDocuments(workspaceId, "trash"),
    commands.listCanvases(workspaceId, "trash"),
    commands.listAttachments(workspaceId, "trash"),
  ]);
  return [
    ...folders.map(({ id, name }) => ({ kind: "folder" as const, id, title: name })),
    ...notes.map(({ id, title }) => ({ kind: "note" as const, id, title })),
    ...canvases.map(({ id, title }) => ({ kind: "canvas" as const, id, title })),
    ...attachments.map(({ id, fileName }) => ({
      kind: "attachment" as const,
      id,
      title: fileName,
    })),
  ];
}

export const libraryTransport: LibraryTransport = {
  importItems,
  exportItems,
  convertCard: (workspaceId, canvasId, nodeId, content, title) =>
    enqueue(canvasId, async () => {
      const { summary } = await writeCanvas(workspaceId, canvasId, { content });
      return commands.convertCanvasCard(
        workspaceId,
        canvasId,
        nodeId,
        summary.revision,
        title,
      );
    }),
  getWorkspaceGraph: (workspaceId) => commands.getWorkspaceGraph(workspaceId),
  listCanvasRevisions: (workspaceId, canvasId) =>
    commands.listCanvasRevisions(workspaceId, canvasId),
  getCanvasRevision: (workspaceId, canvasId, revision) =>
    commands.getCanvasRevision(workspaceId, canvasId, revision),
  restoreCanvasRevision: (workspaceId, canvasId, revision) =>
    enqueue(canvasId, async () => {
      const { summary } = await commands.getCanvas(workspaceId, canvasId);
      return commands.restoreCanvasRevision(
        workspaceId,
        canvasId,
        revision,
        summary.revision,
      );
    }),
  getCanvasLinks: (workspaceId, canvasId) =>
    commands.getCanvasLinks(workspaceId, canvasId),
  listReferencingCanvases: (workspaceId, id, kind) =>
    commands.listReferencingCanvases(workspaceId, { kind, id }),
  listCanvases: (workspaceId) => commands.listCanvases(workspaceId, "active"),
  // Waits for pending saves, so reopening a canvas never shows an older one.
  getCanvas: (workspaceId, canvasId) => {
    const read = () => commands.getCanvas(workspaceId, canvasId);
    return (writes.get(canvasId) ?? Promise.resolve()).then(read, read);
  },
  createCanvas: (workspaceId, title, folderId) =>
    commands.createCanvas(workspaceId, folderId, title, { nodes: [], edges: [] }),
  renameCanvas: (workspaceId, canvasId, title) =>
    updateCanvas(workspaceId, canvasId, { title }),
  saveCanvas: (workspaceId, canvasId, content) =>
    updateCanvas(workspaceId, canvasId, { content }),
  setCanvasViewport: (workspaceId, canvasId, viewport) =>
    commands.setCanvasViewport(workspaceId, canvasId, viewport),
  moveCanvas: (workspaceId, canvasId, folderId) =>
    commands.moveCanvas(workspaceId, canvasId, folderId),
  deleteCanvas: (workspaceId, canvasId) => commands.deleteCanvas(workspaceId, canvasId),
  listWorkspaces: () => commands.listWorkspaces("active"),
  listDocuments: (workspaceId) => commands.listDocuments(workspaceId, "active"),
  createWorkspace: (name) => commands.createWorkspace(name),
  renameWorkspace: (workspaceId, name) => commands.renameWorkspace(workspaceId, name),
  createDocument: (workspaceId, title, folderId) =>
    commands.createDocument(workspaceId, folderId, title, ""),
  listFolders: (workspaceId) => commands.listFolders(workspaceId, "active"),
  createFolder: (workspaceId, parentId, name) =>
    commands.createFolder(workspaceId, parentId, name),
  renameFolder: (workspaceId, folderId, name) =>
    commands.renameFolder(workspaceId, folderId, name),
  moveFolder: (workspaceId, folderId, parentId) =>
    commands.moveFolder(workspaceId, folderId, parentId),
  moveDocument: (workspaceId, documentId, folderId) =>
    commands.moveDocument(workspaceId, documentId, folderId),
  deleteFolder: (workspaceId, folderId) => commands.deleteFolder(workspaceId, folderId),
  renameDocument: (workspaceId, documentId, title) =>
    updateDocument(workspaceId, documentId, { title }),
  saveDocument: (workspaceId, documentId, markdown) =>
    updateDocument(workspaceId, documentId, { markdown }),
  listAttachments: (workspaceId) => commands.listAttachments(workspaceId, "active"),
  openExternally: (workspaceId, attachmentId) =>
    commands.openAttachmentExternally(workspaceId, attachmentId),
  deleteAttachment: (workspaceId, attachmentId) =>
    commands.deleteAttachment(workspaceId, attachmentId),
  openAttachment: (workspaceId, attachmentId) =>
    commands.openAttachment(workspaceId, attachmentId),
  attachFile: async (workspaceId) => {
    const path = await pickFile();
    return path === null ? null : commands.attachFile(workspaceId, path);
  },
  attachContent: async (workspaceId, file) => {
    const bytes = Array.from(new Uint8Array(await file.arrayBuffer()));
    return commands.attachBytes(workspaceId, file.name, bytes);
  },
  getDocumentLinks: (workspaceId, documentId) =>
    commands.getDocumentLinks(workspaceId, documentId),
  search: (workspaceId, query) => commands.searchWorkspace(workspaceId, query, null),
  listTrash,
  listTrashedWorkspaces: () => commands.listWorkspaces("trash"),
  restoreItem: (kind, workspaceId, id) => {
    if (kind === "workspace") return commands.restoreWorkspace(workspaceId);
    const restore = {
      folder: commands.restoreFolder,
      note: commands.restoreDocument,
      canvas: commands.restoreCanvas,
      attachment: commands.restoreAttachment,
    }[kind];
    return restore(workspaceId, id);
  },
  purgeItem: (kind, workspaceId, id) => {
    if (kind === "workspace") return commands.permanentlyDeleteWorkspace(workspaceId);
    const purge = {
      folder: commands.permanentlyDeleteFolder,
      note: commands.permanentlyDeleteDocument,
      canvas: commands.permanentlyDeleteCanvas,
      attachment: commands.permanentlyDeleteAttachment,
    }[kind];
    return purge(workspaceId, id);
  },
  deleteWorkspace: (workspaceId) => commands.deleteWorkspace(workspaceId),
  compactDatabase: () => commands.compactDatabase(),
  listRevisions: (workspaceId, documentId) =>
    commands.listDocumentRevisions(workspaceId, documentId),
  compareRevisions: (workspaceId, documentId, from, to) =>
    commands.compareDocumentRevisions(workspaceId, documentId, from, to),
  restoreRevision: (workspaceId, documentId, revision) =>
    enqueue(documentId, async () => {
      const { summary } = await commands.getDocument(workspaceId, documentId);
      return commands.restoreDocumentRevision(
        workspaceId,
        documentId,
        revision,
        summary.revision,
      );
    }),
  getDocument: (workspaceId, documentId) => commands.getDocument(workspaceId, documentId),
  deleteDocument: (workspaceId, documentId) =>
    commands.deleteDocument(workspaceId, documentId),
};
