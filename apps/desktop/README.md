# Desktop frontend

The desktop app uses TanStack Router with hash history. Routes such as
`#/onboarding` work with Vite and Tauri's packaged assets without server rewrites.
The startup routes read local preferences before choosing Home or onboarding.
The first-run questionnaire uses the stored choices as its draft and previews
light and dark appearances with the same palette tokens as the desktop app.
The final save updates the preferences and completion flag in one transaction.

## Structure

- `src/features/<feature>/`: feature-specific components, hooks and query composition.
- `src/pages/`: route pages, including error and not-found pages.
- `src/layouts/`: page shells and app providers.
- `src/components/`: components shared by unrelated features.
- `src/lib/`: platform adapters and app configuration.
- `src/router.tsx`: typed route definitions.

The error and not-found pages use the supplied logo and a full-window black
background, independent of appearance preferences. They sit outside the normal
navigation layout. App providers and the toast host live outside the router so
they remain available when a route fails.

## Shared translations and data

`@notium/i18n` owns typed English/Spanish dictionaries, message keys, translation
helpers and system language resolution. Its `/react` entry exports the controlled
locale provider and hooks. Add UI copy to the dictionaries rather than inlining
translations in application components. The stored preference controls the locale;
before it loads, desktop uses the first supported system language or English.

`@notium/query` owns the query client factory, error mapping, keys and data query
options. It accepts notification handlers and typed data transports. It imports
IPC contracts only as types, so a web app can reuse it without executing Tauri.
Desktop injects the generated SDK through `src/lib/transport.ts` and connects
notifications to shadcn in `src/lib/client.ts`. Feature-specific composition lives
in `src/features/preferences/queries.ts`.

Local operations use `networkMode: "always"` and do not retry by default. Reads
stay fresh until explicitly updated or invalidated. Writes should use their
returned record with `setQueryData` where possible and invalidate affected lists
or related views when necessary. Include workspace/entity IDs in scoped query
keys. Turso remains authoritative; router loaders and UI state must not become
another domain cache.

For example, an owning feature can configure a preference save using the shared
options and the platform transport:

```tsx
import { preferencesMutationOptions, useMutation, useQueryClient } from "@notium/query";
import { preferencesTransport } from "../../lib/transport";

const client = useQueryClient();
const save = useMutation(
  preferencesMutationOptions(preferencesTransport, client, "preferences.saved"),
);
```

Success messages are typed dictionary keys resolved when the operation finishes.
Omit the key for a silent success. Reads do not show success toasts. The shared
cache reports failures globally once per operation after configured retries,
independently of observer count. Separate failures receive distinct toast IDs.
Components may show inline errors or recover, but must not repeat the error toast.
Awaited write rejections must remain failures in the component's control flow.

Add new Rust error variants to the typed mapping in `packages/query` and their
messages to both i18n dictionaries. Unknown rejections receive a generic fallback
instead of exposing raw database or filesystem details. Regenerate contract
changes with `bun run sdk:generate`; never edit generated bindings manually.

## Verification

Run these checks from the repository root:

```sh
bun run lint
bun run format:check
bun run typecheck
bun run --cwd apps/desktop build
```

The user performs frontend interaction and visual testing. Do not create, modify
or run automated frontend tests unless the user explicitly requests them.
