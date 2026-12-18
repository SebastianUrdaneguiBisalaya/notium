import { commands } from "@notium/ipc";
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

export const libraryTransport: LibraryTransport = {
  listWorkspaces: () => commands.listWorkspaces("active"),
  listDocuments: (workspaceId) => commands.listDocuments(workspaceId, "active"),
  createWorkspace: (name) => commands.createWorkspace(name),
  renameWorkspace: (workspaceId, name) => commands.renameWorkspace(workspaceId, name),
  createDocument: (workspaceId, title) =>
    commands.createDocument(workspaceId, null, title, ""),
  renameDocument: async (workspaceId, documentId, title) => {
    const { summary, markdown } = await commands.getDocument(workspaceId, documentId);
    return commands.saveDocument(
      workspaceId,
      documentId,
      summary.revision,
      title,
      markdown,
    );
  },
  deleteDocument: (workspaceId, documentId) =>
    commands.deleteDocument(workspaceId, documentId),
};
