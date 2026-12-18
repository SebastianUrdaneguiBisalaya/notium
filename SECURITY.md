# Security Policy

Thank you for helping keep Notium and its users safe.

## Supported versions

Notium is in early development (`0.x`). Security fixes are made on the `main` branch and shipped
in the next release. Only the latest release receives security updates.

| Version | Supported |
| --- | --- |
| Latest release | Yes |
| Older releases | No |

## Reporting a vulnerability

**Please do not open a public issue, discussion, or pull request for a security problem.**

Report it privately through GitHub:

1. Go to the repository's [Security tab](https://github.com/SebastianUrdaneguiBisalaya/notium/security).
2. Select **Report a vulnerability**.
3. Fill in the advisory form.

If private reporting is unavailable, contact the maintainer,
[@SebastianUrdaneguiBisalaya](https://github.com/SebastianUrdaneguiBisalaya), through GitHub and
ask for a private channel without including the details of the vulnerability.

Please include:

- The affected version or commit, and your operating system.
- A description of the problem and its impact.
- Steps to reproduce it, or a proof of concept.
- Any suggested fix or mitigation.

### What to expect

1. The maintainer acknowledges your report and may ask for more details.
2. The report is investigated privately, and you are kept informed of its status.
3. Once a fix is ready, it is released and a GitHub security advisory is published. You are
   credited in the advisory unless you prefer to remain anonymous.

Please give the maintainer a reasonable amount of time to release a fix before disclosing the
problem publicly.

## Security model

Understanding how Notium is built helps you judge what counts as a vulnerability.

### Local-first data

- All workspaces, folders, notes, revisions, link data, and attachment metadata are stored in a
  local Turso database (`notium.db`) in the operating system's application data directory.
  Attachment files are stored in the `attachments/` directory next to it.
- Notium does not send your notes anywhere. The webview's Content Security Policy only allows
  Tauri IPC connections, and the only backend network access is the Tauri updater contacting the
  release endpoint configured in release builds.
- **Data is not encrypted at rest.** The database and attachments are protected by your operating
  system account and file permissions. Use full-disk encryption to protect them on a lost or shared
  device.
- Deleting an item moves it to the trash and keeps its data. Permanent deletion removes the rows
  and attachment files. Freed database space can still contain old data until the database is
  compacted with `compact_database`.

### Desktop app boundaries

- The frontend runs in the Tauri webview with a restrictive Content Security Policy: it loads
  only bundled resources and talks to the backend only through Tauri IPC.
- Every backend command is granted explicitly through a Tauri permission
  (`apps/desktop/src-tauri/permissions`), and the permissions are scoped to the main window in
  `apps/desktop/src-tauri/capabilities/default.json`.
- Commands are thin adapters over the Rust core. Inputs are typed, identifiers are checked against
  the database before use, and all SQL uses bound parameters.
- Attachment file names on disk are generated IDs, never user-supplied names. Export file names
  are sanitized to be valid and unique.
- Commands that read or write files (`attach_file`, `import_markdown`, `export_document`,
  `export_workspace`) receive paths from the app's own frontend, which is trusted.

### Updates and releases

- Releases are built by GitHub Actions from version tags. Third-party actions are pinned to
  commit SHAs.
- Update artifacts are signed, and the Tauri updater verifies each update against the release
  public key before installing it.
- macOS builds are signed ad hoc and are not notarized, so macOS shows a warning the first time
  the app is opened.

## Scope

In scope:

- The Notium desktop app, its Rust crates, Tauri commands and permissions, and the generated IPC
  package in this repository.
- The release and update pipeline defined in this repository.

Out of scope:

- Attacks that require an attacker who already controls your operating system account or has
  unrestricted access to your unlocked device.
- Vulnerabilities in third-party dependencies that are not exploitable through Notium. Please
  report those to the upstream project.
- The landing page in `apps/www`, unless the issue affects the desktop app or its users.
