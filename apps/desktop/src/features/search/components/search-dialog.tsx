import { useNavigate } from "@tanstack/react-router";
import { FileTextIcon } from "lucide-react";
import { useDeferredValue } from "react";
import { useTranslation } from "@notium/i18n/react";
import {
  searchQueryOptions,
  useQueries,
  useQuery,
  workspacesQueryOptions,
} from "@notium/query";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@notium/ui/components/command";
import { libraryTransport } from "../../../lib/transport";
import { useLibraryUi } from "../../../stores/library-ui";
import { useTabs } from "../../tabs/store";

/** Searches the notes of every workspace. A `#tag` matches that tag only. */
export function SearchDialog() {
  const t = useTranslation();
  const navigate = useNavigate();
  const openDocument = useTabs((state) => state.openDocument);
  const open = useLibraryUi((state) => state.searchOpen);
  const setOpen = useLibraryUi((state) => state.setSearchOpen);
  const query = useLibraryUi((state) => state.searchQuery);
  const setQuery = useLibraryUi((state) => state.setSearchQuery);
  const deferred = useDeferredValue(query.trim());
  const workspaces = useQuery(workspacesQueryOptions(libraryTransport));
  const searches = useQueries({
    queries: (workspaces.data ?? []).map((workspace) =>
      searchQueryOptions(libraryTransport, workspace.id, open ? deferred : ""),
    ),
  });

  function show(workspaceId: string, documentId: string): void {
    openDocument({ workspaceId, documentId });
    setOpen(false);
    void navigate({ to: "/documents/$documentId", params: { documentId } });
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={setOpen}
      title={t("library.search")}
      description={t("library.searchPlaceholder")}
    >
      {/* The database already filters and ranks the results. */}
      <Command shouldFilter={false}>
        <CommandInput
          placeholder={t("library.searchPlaceholder")}
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          {deferred !== "" && !searches.some((search) => search.isPending) && (
            <CommandEmpty>{t("library.searchNoResults")}</CommandEmpty>
          )}
          {workspaces.data?.map((workspace, index) => {
            // Canvases have no screen to open yet.
            const notes =
              searches[index]?.data?.filter((result) => result.kind === "note") ?? [];
            if (deferred === "" || notes.length === 0) return null;
            return (
              <CommandGroup key={workspace.id} heading={workspace.name}>
                {notes.map((note) => (
                  <CommandItem
                    key={note.id}
                    value={note.id}
                    onSelect={() => show(workspace.id, note.id)}
                  >
                    <FileTextIcon />
                    <span className="truncate">{note.title}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            );
          })}
        </CommandList>
      </Command>
    </CommandDialog>
  );
}
