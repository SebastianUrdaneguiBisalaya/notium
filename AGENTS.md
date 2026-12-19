# Notium

- Notium is a local-first notes app inspired by Obsidian. Local Turso is the source of truth for Markdown documents and their revision history. Markdown exports provide portable copies.
- Keep the Tauri desktop app in `apps/desktop`, the landing page in `apps/www`, shared TypeScript in `packages/`, and Rust domain code in `crates/`.
- Write source code, identifiers, comments, and documentation in English. Keep user-facing copy in the typed English and Spanish dictionaries in `packages/i18n`.

## TypeScript

- Use strict TypeScript and extend `tsconfig.base.json` in every workspace.
- Never use `any`. Accept untrusted values as `unknown` and narrow them before use.
- Type public APIs, props, and IPC boundaries explicitly. Let TypeScript infer clear local types.
- Use `import type` for type-only imports. Avoid non-null assertions and unchecked casts.
- Define IPC contracts in Rust and regenerate `packages/ipc` with `bun run sdk:generate`. Never edit generated bindings by hand.

## React

- Keep Tauri calls in `packages/ipc` and domain logic in shared packages or crates. Keep components pure and state close to the components that own it.
- Organize frontend code by feature. Put feature-specific components, hooks, and query composition in `src/features/<feature>/`. Use `src/pages/` for route pages, `src/layouts/` for shared page shells, `src/components/` for components shared by unrelated features, and `src/lib/` for app configuration and platform adapters. Keep routing in `src/router.tsx` and avoid creating empty directories ahead of use.
- Keep typed translation dictionaries, locale resolution, and translation helpers in `packages/i18n`. Use typed message keys in application code instead of inline translated copy or dictionaries in components.
- Keep shared React Query configuration, query keys, and query/mutation options in `packages/query`. Inject data transports and notification handlers; shared query code must not call Tauri, access browser globals, or import app-specific UI. Desktop supplies the IPC transport and the shadcn toast adapter so a future web app can reuse the same packages.
- Use the shared query client for IPC reads and writes. Report failures through the global error handler once per operation; configure success messages per mutation. Update returned records in the cache and invalidate only affected queries.
- Compute derived values during render. Use effects to synchronize with external systems and clean up subscriptions.
- Use `useMemo` for expensive calculations and `useCallback` when a stable callback prevents an avoidable render or effect. Keep dependency lists complete.
- Use stable keys for lists and keep transient state out of shared context when it only affects one part of the tree.
- Search for existing code before adding new logic or UI. When a function or composition has multiple consumers, extract it into a reusable function or feature component at the narrowest shared level.

## UI components

- Check the existing shadcn components in `packages/ui/src/components` before building a screen. Installed components are `Accordion`, `Alert`, `Alert Dialog`, `Attachment`, `Badge`, `Breadcrumb`, `Button`, `Button Group`, `Card`, `Checkbox`, `Combobox`, `Command`, `Context Menu`, `Dialog`, `Drawer`, `Dropdown Menu`, `Empty`, `Hover Card`, `Input`, `Input Group`, `Item`, `Kbd`, `Menubar`, `Popover`, `Progress`, `Questionnaire`, `Radio Group`, `Resizable`, `Scroll Area`, `Select`, `Separator`, `Sheet`, `Sidebar`, `Skeleton`, `Spinner`, `Switch`, `Tabs`, `Textarea`, `Toast`, `Toggle`, `Toggle Group`, and `Tooltip`. Keep this inventory current as components are added or removed.
- If a required UI component is missing, tell the user which official shadcn component is needed and why before adding it.
- Use official shadcn components directly for UI controls and primitives. Do not create replacement controls, wrap a shadcn primitive with a duplicate API, substitute native controls, or edit installed implementations by hand. Reusable feature components may compose existing shadcn components through their public APIs.

## Frontend verification

- Never create, modify, or run automated frontend tests unless the user explicitly requests those tests. This includes React and shared frontend TypeScript packages. The user performs frontend interaction and visual testing.
- Run the required lint, formatting, type checks, and builds for frontend changes. These checks are not frontend tests.

## Rust

- Keep Turso connection and migration infrastructure in `crates/db`, workspace and folder logic in `crates/workspaces`, document and revision logic in `crates/documents`, and link resolution and indexing in `crates/links`. Coordinate transactions that span these domains in `crates/core`. Tauri calls the core API. Domain crates may use lower-level crates and must never depend on `notium-core`.
- Plan ownership and lifetimes around the borrow checker. Borrow values when ownership can stay with the caller and avoid unnecessary clones.
- Keep code idiomatic and direct. Use crate APIs for I/O and keep Tauri commands thin.
- Keep capabilities scoped to the windows and commands that need them.
- Document each crate and public API. Add a `# Errors` section to public functions that return `Result`.
- Propagate recoverable errors with `Result` and `?`. Avoid `unwrap` in code that handles user input or I/O.
- Run `cargo fmt --all --check` and `cargo check --workspace --locked` for Rust changes.

## Workflow

- Before writing new logic, look for an npm package or Rust crate that solves the problem. Use a suitable existing package or crate if one exists. Implement the logic if none fits.
- Before installing a package or crate, tell the user its name and why it is needed.
- Install JavaScript dependencies from the repository root. Use the root `bun.lock` and let Bun manage the shared, hoisted `node_modules`.
- Declare dependencies in the workspace that uses them. Pin npm versions in the root Bun catalog and Rust versions in `[workspace.dependencies]`.
- Write issue and pull request titles and bodies, and commit messages, in English.
- Use the installed GitHub skill whenever the user asks for an issue, pull request, or commit.
- Run `bun run lint`, `bun run format:check`, and `bun run typecheck` from the repository root for frontend and TypeScript changes.
