import { commands } from "@notium/ipc";
import type { Document_Serialize } from "@notium/ipc";
import { pickFile } from "@notium/ipc/platform";
import type {
  LibraryTransport,
  OnboardingTransport,
  PreferencesTransport,
} from "@notium/query";

/** Connects shared query operations to the desktop SDK without leaking Tauri into them. */
export const preferencesTransport: PreferencesTransport = {
  getPreferences: () => commands.getPreferences(),
  updatePreferences: (input) => commands.updatePreferences(input),
};

export const onboardingTransport: OnboardingTransport = {
  completeOnboarding: (input) => commands.completeOnboarding(input),
};

const sessionId = crypto.randomUUID();
const writes = new Map<string, Promise<unknown>>();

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

  const result = (writes.get(documentId) ?? Promise.resolve()).then(write, write);
  writes.set(documentId, result);
  return result;
}

export const libraryTransport: LibraryTransport = {
  listWorkspaces: () => commands.listWorkspaces("active"),
  listDocuments: (workspaceId) => commands.listDocuments(workspaceId, "active"),
  createWorkspace: (name) => commands.createWorkspace(name),
  renameWorkspace: (workspaceId, name) => commands.renameWorkspace(workspaceId, name),
  createDocument: (workspaceId, title) =>
    commands.createDocument(workspaceId, null, title, ""),
  renameDocument: (workspaceId, documentId, title) =>
    updateDocument(workspaceId, documentId, { title }),
  saveDocument: (workspaceId, documentId, markdown) =>
    updateDocument(workspaceId, documentId, { markdown }),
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
  listTrash: (workspaceId) => commands.listDocuments(workspaceId, "trash"),
  restoreDocument: (workspaceId, documentId) =>
    commands.restoreDocument(workspaceId, documentId),
  purgeDocument: (workspaceId, documentId) =>
    commands.permanentlyDeleteDocument(workspaceId, documentId),
  getDocument: (workspaceId, documentId) => commands.getDocument(workspaceId, documentId),
  deleteDocument: (workspaceId, documentId) =>
    commands.deleteDocument(workspaceId, documentId),
};
