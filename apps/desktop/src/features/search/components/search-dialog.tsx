import { useNavigate } from "@tanstack/react-router";
import { FileTextIcon, FrameIcon } from "lucide-react";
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
import { tabRoute } from "../../tabs/route";
import { useTabs } from "../../tabs/store";
import type { DocumentRef } from "../../tabs/store";

/** Searches the notes and canvases of every workspace. A `#tag` matches that tag only. */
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

  function show(tab: DocumentRef): void {
    openDocument(tab);
    setOpen(false);
    void navigate(tabRoute(tab));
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
            const results = searches[index]?.data ?? [];
            if (deferred === "" || results.length === 0) return null;
            return (
              <CommandGroup key={workspace.id} heading={workspace.name}>
                {results.map((result) => (
                  <CommandItem
                    key={result.id}
                    value={result.id}
                    onSelect={() =>
                      show({
                        kind: result.kind === "canvas" ? "canvas" : undefined,
                        workspaceId: workspace.id,
                        documentId: result.id,
                      })
                    }
                  >
                    {result.kind === "canvas" ? <FrameIcon /> : <FileTextIcon />}
                    <span className="truncate">{result.title}</span>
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
