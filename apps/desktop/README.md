# Desktop frontend

The desktop app uses TanStack Router with hash history. Routes such as
`#/onboarding` work with both Vite and Tauri's packaged assets without server
rewrites. Define routes in `src/router.tsx`, page content in `src/pages`, and
shared layouts in `src/layouts`. The onboarding page is a placeholder for #49.

## IPC data and notifications

Use the single QueryClient from `src/lib/client.ts` for IPC reads and writes.
Define query/mutation options in `src/lib`, calling the generated
`@notium/ipc` SDK. Wrap SDK commands in functions that accept only the intended
arguments: Query passes its own context argument, which is not Tauri's optional
invoke options. Actual Tauri calls stay in `packages/ipc`.

Local queries and mutations use `networkMode: "always"` and do not retry by
default. Queries stay fresh until explicitly updated or invalidated; window
focus and network reconnect do not trigger extra reads. Include the workspace
and relevant entity IDs in keys for scoped data. A write should use its returned
record with `setQueryData` when possible and invalidate affected lists or related
views when necessary. Do not mirror these records in another shared store or
rely on the router's loader cache as a second domain cache. Turso remains the
source of truth.

`src/lib/preferences.ts` provides the first read and write options. For example,
an owning component can opt into a success notification:

```tsx
const client = useQueryClient();
const save = useMutation(
  preferencesMutationOptions(client, {
    en: "Preferences saved.",
    es: "Preferencias guardadas.",
  }),
);
```

Omit `successMessage` for silent successful mutations. Reads never show success
toasts. The shared cache callbacks report IPC errors globally through the one
shadcn Toaster in the root layout. Do not call an error toast from a component,
an SDK interceptor, or a local `onError` callback. Inline validation or recovery
can still use Query's error state. When awaiting `mutateAsync`, handle its
rejection for control flow without notifying again or treating it as success.

The error callback runs after retries are exhausted, once per query fetch or
mutation rather than per observer. Toast IDs distinguish later failures of the
same query and separate mutations. Successful mutation notifications run after
the operation's `onSuccess` cache updates. Unknown IPC rejection values are
narrowed to known Rust error codes and mapped to English/Spanish messages, with
a generic fallback. They are not rendered as raw database or filesystem details.
The stored preference determines notification language; before it loads, the
first supported system language is used, falling back to English.

New error variants must be added to `src/lib/ipc-errors.ts`; its message map is
checked against the generated Rust error unions. Generate IPC contract changes
with `bun run sdk:generate`, never by editing bindings manually. React render
errors are handled by the route error boundary, not the IPC toast callbacks.

## Checks

From the repository root:

```sh
bun run --cwd apps/desktop test
bun run lint
bun run format:check
bun run typecheck
bun run --cwd apps/desktop build
```

The tests exercise the real Query cache callbacks with shared observers,
retries, offline operations, localized errors, cache updates and success
notifications. Route tests use memory history for direct entry, transitions,
back and forward without starting the desktop app.
