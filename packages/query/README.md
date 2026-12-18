# Shared queries

This package owns the TanStack Query client factory, typed notification metadata,
error normalization, query keys and data query/mutation options. It has no runtime
dependency on the Tauri SDK, browser globals or an app's UI. Generated IPC types
define the data contracts without invoking desktop commands.

Each app creates one client using `createAppQueryClient({ notify, language })`.
The notification adapter displays the provided title/type/ID using the app's UI;
the language callback supplies a resolved `Locale` from `@notium/i18n`. Error
callbacks are global. Mutations may opt into a success toast through
`meta.successMessage`, a typed dictionary key.

Supply a `PreferencesTransport` to `preferencesQueryOptions` and
`preferencesMutationOptions`. Desktop implements it with `@notium/ipc`; a web
app can supply its own transport. Query options call the injected methods with
only their intended arguments, keeping TanStack's context separate from any
transport-specific options. Successful preference writes update the cache
directly without a redundant read.

The default client runs local operations while offline, disables automatic
retries, and keeps reads fresh until explicitly updated or invalidated. Apps
with remote transports can override these defaults using `client.setDefaultOptions`
or per-operation options. They still need to choose which related keys a write
invalidates. The cache is not durable storage.
