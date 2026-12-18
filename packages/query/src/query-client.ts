import {
  CancelledError,
  MutationCache,
  QueryCache,
  QueryClient,
} from "@tanstack/react-query";
import { translate } from "@notium/i18n";
import type { Locale, MessageKey } from "@notium/i18n";
import { ipcErrorMessage } from "./ipc-errors";

interface MutationMetadata extends Record<string, unknown> {
  /** Set by the operation that owns the success message. Errors are global. */
  successMessage?: MessageKey;
}

declare module "@tanstack/react-query" {
  interface Register {
    defaultError: unknown;
    mutationMeta: MutationMetadata;
  }
}

export interface QueryNotification {
  id: string;
  type: "error" | "success";
  title: string;
}

interface QueryClientOptions {
  notify: (notification: QueryNotification) => void;
  language: () => Locale;
}

/** Creates the shared IPC cache. Cache callbacks run once per operation, not per observer. */
export function createAppQueryClient({
  notify,
  language,
}: QueryClientOptions): QueryClient {
  function notifyError(error: unknown, id: string): void {
    if (!(error instanceof CancelledError)) {
      notify({ id, type: "error", title: ipcErrorMessage(error, language()) });
    }
  }

  return new QueryClient({
    queryCache: new QueryCache({
      onError: (error, query) => {
        // The update count distinguishes later failures of the same query.
        notifyError(error, `query:${query.queryHash}:${query.state.errorUpdateCount}`);
      },
    }),
    mutationCache: new MutationCache({
      onError: (error, _variables, _result, mutation) => {
        notifyError(error, `mutation:${mutation.mutationId}`);
      },
      onSettled: (_data, error, _variables, _result, mutation) => {
        const message = mutation.meta?.successMessage;
        if (error === null && message) {
          notify({
            id: `mutation:${mutation.mutationId}:success`,
            type: "success",
            title: translate(language(), message),
          });
        }
      },
    }),
    defaultOptions: {
      queries: {
        networkMode: "always",
        // Local reads remain fresh until a write explicitly updates or invalidates them.
        staleTime: Infinity,
        retry: false,
        refetchOnWindowFocus: false,
        refetchOnReconnect: false,
      },
      mutations: {
        networkMode: "always",
        // Automatically retrying a write can repeat an operation that already committed.
        retry: false,
      },
    },
  });
}
