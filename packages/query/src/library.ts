import { mutationOptions, queryOptions } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import type {
  Document_Serialize,
  DocumentSummary_Serialize,
  Workspace_Serialize,
} from "@notium/ipc";

/** Library operations supplied by the app platform. */
export interface LibraryTransport {
  listWorkspaces(): Promise<Workspace_Serialize[]>;
  listDocuments(workspaceId: string): Promise<DocumentSummary_Serialize[]>;
  createWorkspace(name: string): Promise<Workspace_Serialize>;
  renameWorkspace(workspaceId: string, name: string): Promise<null>;
  createDocument(workspaceId: string, title: string): Promise<Document_Serialize>;
}

export const workspacesKey = ["workspaces", "active"] as const;
export const documentsKey = (workspaceId: string) =>
  ["documents", workspaceId, "active"] as const;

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

export const createDocumentOptions = (transport: LibraryTransport, client: QueryClient) =>
  mutationOptions({
    mutationKey: ["documents", "create"],
    mutationFn: ({ workspaceId, title }: { workspaceId: string; title: string }) =>
      transport.createDocument(workspaceId, title),
    onSuccess: (document) => {
      const summary = document.summary;
      client.setQueryData<DocumentSummary_Serialize[]>(
        documentsKey(summary.workspaceId),
        (current) => (current ? [...current, summary] : [summary]),
      );
    },
  });
