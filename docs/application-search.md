# Application search

Press **Ctrl/Cmd+F** in a view to search its content. Press
**Ctrl/Cmd+Shift+F**, or use the header magnifier, to search across modules in
the current workspace and connection. The same overlay switches scopes, filters
sources, and opens exact matches. Arrow keys select results; Enter opens one;
Escape closes search and restores focus. Advanced find opens the focused module's
existing regex, case-sensitive, whole-word or replacement controls.

Terminal users can enable **Settings → Terminal → Terminal native shortcuts** to
keep Ctrl+F in the shell. The default is unified search; global search is always
available. This setting does not change shell bindings or shell configuration.

## Coverage

- Terminals: retained normal or alternate buffer, including wrapped lines and
  Unicode cells. Cleared and discarded output cannot be searched. Results are
  validated before selection; resizing or rewriting output may require Refresh.
- Editors: live native/source content and saved native/Markdown library documents.
  Current-view search follows the focused pane. Open buffers replace their saved
  counterparts. Original bytes, undo and autosave remain owned by the editor.
- Files: file names and recognized UTF-8 text files up to 1 MiB. Full text is read
  through the original workspace-files Remote. `.git`, `.rove`, `node_modules`,
  `.venv` and `.artifacts` are excluded, as are raw native-document JSON files
  (the editor owns their meaningful content). Traversal is bounded at depth 16
  and 10,000 entries. Load more continues the scan; warnings identify failures.
- Conversations: user and assistant text, including older conversations and
  subagents in this workspace. Opening a result loads its original event through
  the original session controller. It does not send a prompt. Tool payloads and
  other event fields remain available through Complete event search.
- Modules/views and registered settings sections are discoverable. Terminal
  settings also expose individual controls.

Each source reports coverage, errors and continuations. A query returns at most
40 results per page. Terminal/editor snapshots retain at most 2,000 results;
files retain at most 2,000 matches per file. Bounds are disclosed instead of
presenting partial searches as exhaustive. Refresh includes later changes.

## Contributing a module source

The browser-safe TypeScript contract is exported as `@rove/runtime/search`.
Trusted Client modules inject `roveSearch`. The Agent can discover the same
contract and registered sources through the original Cordis Inspect provider
`RoveSearch` (`contract`, `sources`). No replacement runtime or module authority
is involved.

```ts
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@rove/runtime/search'

export const inject = ['roveSearch']
export function apply(ctx: Context) {
  ctx.roveSearch.register({
    id: 'example.status',
    moduleId: 'example',
    workspaceRoot: '/the/original/workspace/root',
    viewIds: ['example.status-view'],
    label: () => 'Status', // Resolve through the module's locale dictionary.
    async search({ query, limit, cursor, signal }) {
      signal.throwIfAborted()
      return { items: [], coverage: 'Describe the actual corpus.' }
    },
  })
}
```

Return `{items, cursor?, total?, coverage?, warnings?}`. An item has a stable `id`,
`title`, optional `excerpt` and `location`, and `reveal(signal)` that opens and
focuses the match. Search must be read-only; defer navigation and selection to
`reveal`. Use original authorized data services. Treat IDs and cursors as opaque,
advance every cursor, and reject changed content instead of selecting the wrong
position. Honor AbortSignal before/after asynchronous work. A completed request's
signal remains alive until the search closes or its provider withdraws, so it can
own snapshots and terminal markers. Failed or timed-out sources do not stop others.

Bind a mounted content root with
`ctx.roveSearch.bindView({id, providerIds, workspaceRoot, element, label, advanced?})`.
Return its disposer from the React effect that owns the element. Bind nested
panes when they have separate sources; the deepest focused root wins. Provider
registration belongs to the calling Cordis Fiber, independently of its view's
mounting. Disposing a Fiber removes its results and cancels outstanding requests.
`global:false` marks a source that is useful only in the current view.

`navigate({kind:'view',id}, signal)` opens an existing contributed workspace view;
`kind:'tab'` selects an existing tab. Modules can also navigate to module details,
settings or the Agent sidebar. Navigation does not enable disabled modules.

See [searchable-status](../examples/modules/searchable-status) for a runnable local
module that binds a view, contributes results, and validates a destination.
