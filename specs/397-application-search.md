# Application search

Rove owns one search entry point across independently owned modules. Ctrl/Command+F
searches the focused view; Ctrl/Command+Shift+F searches across providers in the
current workspace/connection. A compact overlay switches between these scopes.
Search does not call a model, execute shell input, enable modules, or save drafts.

An ordinary Cordis Client service, `ctx.roveSearch`, owns registration and dispatch.
Providers retain data, indexing, match semantics and destination navigation. The
public browser-safe contract lives at `@rove/runtime/search`. Registrations belong
to the calling Fiber and are withdrawn with it. Mounted views bind their focus
roots separately from providers, allowing enabled modules to search saved data
before their views are opened.

Results carry source, title, excerpt and destination. Providers report coverage,
partial discovery, errors and pagination explicitly. Superseded queries cancel;
late results and unloaded providers cannot repopulate the list. Individual sources
time out without hiding successful sources. Result activation validates ownership
and delegates positioning to the original module.

Initial providers cover terminal retained output, live editor text and blocks,
saved documents, workspace files, conversations, module/view discovery and settings.
Terminal search covers retained buffers, not arbitrary historical logs. Source
files and native notes retain their formats and saving behavior. Terminal users
can opt into native Ctrl+F delivery; global search remains application-owned.

The overlay supports keyboard results, source filters, pagination, cancellation,
focus return, English/Chinese copy, narrow windows and both themes. Modules without
a provider are identified as unsearched; an empty result is not a coverage claim.
Validation must exercise real navigation and local writes only in isolated test
profiles, provider withdrawal, stale responses, partial failures, both scopes,
terminal input preservation and dynamic module registration.

## Implementation and verification — 2026-12-17

Implemented through the original Cordis Client service, module lifetimes,
workspace layout, settings mirrors, editor controllers, workspace-file Remote
and Session query/controller. No model is called for search. The public contract,
coverage bounds and extension instructions are documented in
[`docs/application-search.md`](../docs/application-search.md). The independently
loaded [`searchable-status`](../examples/modules/searchable-status) example
provides both current-view search and global results.

Completed local validation:

- `pnpm desktop:build`, renderer TypeScript checking and `pnpm verify:i18n` pass.
  The build retains the existing large-chunk advisory; it is not a build failure.
- 35 focused tests pass for registry lifetimes, pagination, independent failures,
  timeouts, literal Unicode matching, wrapped terminal cells, file continuations,
  saved document discovery and original conversation search. Seven registry tests
  were then rerun with an added cancellation case (36 distinct tests in total).
- The final isolated Linux Electron search workflow passes: terminal selection,
  file preview at line 601, individual settings focus, current native matches,
  unsaved/live native content, Markdown selection without changing BOM/CRLF,
  exact conversation-message navigation, 85 dynamic results across three pages,
  provider withdrawal, shell-native Ctrl+F, global shortcut, English/Chinese,
  dark/light and a 500 px window. The separate example module also searches its
  own view and focuses the selected row. No renderer page errors were observed.
- Both existing Electron regression workflows pass: native multiline find/replace
  with saving, undo and restart; terminal advanced search and live preferences
  with retained shells and restart.

Evidence is separate from previous frozen editor evidence:
`.artifacts/app-search-build.log`, `app-search-types.log`, `app-search-i18n.log`,
`app-search-unit-final.log`, `app-search-cancellation-final.log`,
`app-search-desktop-20261217-final/`, and `app-search-regression-20261217/`.
No daily desktop settings were changed. Desktop validation here covers Linux;
other operating systems and actual remote Hosts were not qualified by this run.
