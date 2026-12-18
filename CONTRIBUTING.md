# Contributing to Notium

Thank you for your interest in Notium. This guide explains how to set up the project, which
commands to use, and the step-by-step workflow for contributing a change.

By participating, you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Report security
problems privately as described in [SECURITY.md](SECURITY.md), not in public issues.

## Table of contents

- [Prerequisites](#prerequisites)
- [Set up the project](#set-up-the-project)
- [Commands](#commands)
- [Contribution workflow](#contribution-workflow)
- [Conventions](#conventions)
- [Common tasks](#common-tasks)
- [License](#license)

## Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| [Git](https://git-scm.com) | Any recent version | |
| [Bun](https://bun.sh) | 1.4.2 | Pinned in `package.json` (`packageManager`). |
| [Rust](https://rustup.rs) | 1.100.1 or newer | Edition 2024. Release builds use 1.100.1. Install `rustfmt` with `rustup component add rustfmt`. |
| Tauri system dependencies | Tauri 2 | Follow the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your operating system. |
| [GitHub CLI](https://cli.github.com) | Optional | Convenient for issues and pull requests. |
| Make | Optional | Shortcuts for the commands below. |

## Set up the project

1. **Fork** the repository on GitHub (maintainers can skip this step).

2. **Clone** your fork and add the original repository as `upstream`:

   ```sh
   git clone https://github.com/<your-username>/notium.git
   cd notium
   git remote add upstream https://github.com/SebastianUrdaneguiBisalaya/notium.git
   ```

3. **Install** the JavaScript dependencies from the repository root. Bun uses the root
   `bun.lock` and a shared, hoisted `node_modules`:

   ```sh
   make install
   # or
   bun install --frozen-lockfile
   ```

4. **Build and test** the Rust workspace once to download and compile the crates:

   ```sh
   make test
   ```

5. **Run** the desktop app in development mode:

   ```sh
   make desktop
   ```

   This regenerates the IPC bindings, starts Vite on `http://127.0.0.1:1420`, and opens the Tauri
   window. Your development data is stored in the app data directory for
   `com.sebastianurdaneguibisalaya.notium`.

## Commands

Run every command from the repository root. `make help` lists the Make targets.

### Development

| Make | Direct command | What it does |
| --- | --- | --- |
| `make install` | `bun install --frozen-lockfile` | Install JavaScript dependencies from `bun.lock`. |
| `make desktop` | `bun run dev` | Start the desktop app in development mode. |
| `make www` | `bun run --cwd apps/www dev` | Start the landing page development server. |
| `make sdk-generate` | `bun run sdk:generate` | Regenerate `packages/ipc/src/bindings.ts` from the Rust commands. |

### Checks

| Make | Direct command | What it does |
| --- | --- | --- |
| `make format` | `bun run format` and `cargo fmt --all` | Format TypeScript and Rust code. |
| `make format-check` | `bun run format:check` and `cargo fmt --all --check` | Check formatting without changing files. |
| `make lint` | `bun run lint` | Lint the frontend and shared packages with oxlint. |
| `make typecheck` | `bun run typecheck` | Type-check every TypeScript workspace. |
| `make check-rust` | `cargo check --workspace --locked` | Check the Rust workspace against `Cargo.lock`. |
| `make test` | `cargo test --workspace --locked` | Run the Rust unit and integration tests. |
| `make check` | | Run `format-check`, `lint`, `typecheck`, and `check-rust`. |

To run part of the test suite:

```sh
cargo test -p notium-core --test documents    # one integration test file
cargo test -p notium-links                    # one crate
```

### Builds

| Make | Direct command | What it does |
| --- | --- | --- |
| `make build-desktop` | `bun run build` | Build and bundle the desktop app. |
| `make build-www` | `bun run --cwd apps/www build` | Build the landing page for production. |

## Contribution workflow

Every change goes through an issue, a branch, and a pull request.

```mermaid
flowchart LR
    A[Open or pick an issue] --> B[Sync main]
    B --> C["Create branch<br/>type/issue-short-title"]
    C --> D[Make the change]
    D --> E[Run the checks]
    E --> F[Commit]
    F --> G[Push the branch]
    G --> H[Open a pull request]
    H --> I[Review]
    I -->|changes requested| D
    I -->|approved| J[Maintainer merges]
```

### 1. Start from an issue

Look for an existing [issue](https://github.com/SebastianUrdaneguiBisalaya/notium/issues) or open
a new one that describes the problem or feature, its acceptance criteria, and the steps to
complete it. Comment on the issue to say you are working on it. Larger work is split into a
parent issue with sub-issues, one per pull request.

### 2. Sync `main`

```sh
git checkout main
git pull upstream main    # maintainers: git pull origin main
```

### 3. Create a branch for the issue

Use one branch per issue, named `type/<issue-number>-short-title`:

```sh
git checkout -b feat/42-tag-notes
```

### 4. Make the change

- Follow the [conventions](#conventions) below and the project rules in [AGENTS.md](AGENTS.md).
- Add or update tests for the behavior you change. Integration tests for application behavior
  live in `crates/core/tests`.
- If you change a Tauri command or a type it uses, regenerate the bindings with
  `bun run sdk:generate`. Never edit `packages/ipc/src/bindings.ts` by hand.
- Keep the change focused on the issue.

### 5. Run the checks

```sh
make format
make check
make test
```

All of them must pass before you commit.

### 6. Commit

Write commits in English using [Conventional Commits](https://www.conventionalcommits.org):

```text
type(scope): imperative summary in lowercase
```

- Types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`,
  `revert`.
- Keep the header at most 72 characters, with no trailing period.
- Use the body to explain what changed and why.
- Mark breaking changes with `!` after the type or scope and a `BREAKING CHANGE:` footer.

```sh
git add -A
git commit -m "feat(links): resolve links to tagged notes"
```

### 7. Push the branch

```sh
git push -u origin feat/42-tag-notes
```

Never push directly to `main` and never force-push a shared branch.

### 8. Open a pull request

Open a pull request against `main`. Its title follows the commit format, and its body uses this
template:

```markdown
## Summary
What changed and why.

## Checklist
- [x] Steps copied from the issue checklist

## Testing
How the change was verified.

Closes #42
```

With the GitHub CLI:

```sh
gh pr create --base main --title "feat(links): resolve links to tagged notes" --body-file pr.md
```

### 9. Review and merge

A maintainer reviews the pull request. Push new commits to the same branch to address feedback.
Only maintainers merge pull requests. After the merge, sync `main` and delete your branch:

```sh
git checkout main
git pull upstream main
git branch -d feat/42-tag-notes
```

## Conventions

### General

- Write code, identifiers, comments, UI text, and documentation in English.
- Before writing new logic, look for an existing npm package or Rust crate that solves the
  problem. Mention new dependencies and why they are needed in the issue or pull request.

### Rust

- Keep domain logic in its crate: connections and migrations in `crates/db`, workspaces and
  folders in `crates/workspaces`, notes and revisions in `crates/documents`, canvases and their
  revisions in `crates/canvases`, search in `crates/search`, links in `crates/links`,
  attachments in `crates/attachments`, exports in `crates/export`, and interface preferences in
  `crates/preferences`.
- Coordinate operations that span several domains in `crates/core`. Domain crates may use
  lower-level crates but never depend on `notium-core`.
- Keep Tauri commands thin: they call the core API and nothing else.
- Document every crate and public API, and add an `# Errors` section to public functions that
  return `Result`.
- Propagate recoverable errors with `Result` and `?`. Avoid `unwrap` in code that handles user
  input or I/O.
- Borrow instead of cloning when ownership can stay with the caller.

### TypeScript and React

- Use strict TypeScript. Never use `any`: accept untrusted values as `unknown` and narrow them.
- Use `import type` for type-only imports. Avoid non-null assertions and unchecked casts.
- Keep Tauri calls in `packages/ipc` and domain logic in shared packages or crates. Keep
  components pure and state close to the components that own it.
- Compute derived values during render, use effects only to synchronize with external systems,
  and keep dependency lists complete.

### Dependencies

- Install JavaScript dependencies from the repository root and declare them in the workspace that
  uses them. Pin versions in the root Bun catalog (`package.json`), and reference them with
  `"catalog:"`.
- Pin Rust crate versions in `[workspace.dependencies]` of the root `Cargo.toml` (for example
  `"=1.2.3"`) and reference them with `workspace = true`.

## Common tasks

### Add a database migration

1. Create the next numbered file in `crates/db/migrations`, for example
   `0006_tags.sql`.
2. Append it to the `MIGRATIONS` list in `crates/db/src/migrations.rs`.
3. If existing data needs to be filled in, do it in the callback passed to
   `notium_db::initialize` in `crates/core/src/lib.rs`, which runs inside the migration's
   transaction.

Never edit or reorder a migration that has already been released.

### Add a Tauri command

1. Implement the operation in its domain crate, and coordinate it in `crates/core` if it spans
   several domains.
2. Add a thin command in `apps/desktop/src-tauri/src/*_commands.rs` that calls the core API.
3. Register it in `ipc()` in `apps/desktop/src-tauri/src/lib.rs`.
4. Allow it in a permission file in `apps/desktop/src-tauri/permissions`, and enable that
   permission in `apps/desktop/src-tauri/capabilities/default.json` if it is new.
5. Run `bun run sdk:generate` and commit the updated `packages/ipc/src/bindings.ts`.
6. Add integration tests in `crates/core/tests`.

## License

Notium is licensed under the [PolyForm Noncommercial License 1.0.0](LICENSE). By contributing, you
agree that your contributions are licensed under the same terms.
