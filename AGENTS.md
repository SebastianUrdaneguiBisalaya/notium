# Notium

- Notium is a local-first notes app inspired by Obsidian. Local Turso is the source of truth for Markdown documents and their revision history. Markdown exports provide portable copies.
- Keep the Tauri desktop app in `apps/desktop`, the landing page in `apps/www`, shared TypeScript in `packages/`, and Rust domain code in `crates/`.
- Write source code, identifiers, comments, UI copy, and documentation in English.

## TypeScript

- Use strict TypeScript and extend `tsconfig.base.json` in every workspace.
- Never use `any`. Accept untrusted values as `unknown` and narrow them before use.
- Type public APIs, props, and IPC boundaries explicitly. Let TypeScript infer clear local types.
- Use `import type` for type-only imports. Avoid non-null assertions and unchecked casts.
- Define IPC contracts in Rust and regenerate `packages/ipc` with `bun run sdk:generate`. Never edit generated bindings by hand.

## React

- Keep Tauri calls in `packages/ipc` and domain logic in shared packages or crates. Keep components pure and state close to the components that own it.
- Compute derived values during render. Use effects to synchronize with external systems and clean up subscriptions.
- Use `useMemo` for expensive calculations and `useCallback` when a stable callback prevents an avoidable render or effect. Keep dependency lists complete.
- Use stable keys for lists and keep transient state out of shared context when it only affects one part of the tree.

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
