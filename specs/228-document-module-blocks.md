# Module-defined document blocks

Date: 2026-12-11. Status: scoped native implementation and affected Linux regressions verified.

This increment addresses A03 and A05 in the unchanged three-layer program.
It does not complete the program or establish Notion/Obsidian parity.

## Experience and ownership

An independent saved Client module can contribute a namespaced content block to
the structured document slash menu. A provider supplies a synchronous factory
and a React component. Controls edit normal document data and enter the existing
autosave, undo and same-note pane synchronization pipeline. No extra toolbar row
or new runtime is introduced. Ordinary Markdown is not a custom-block surface.

The built-in editor owns a workspace-scoped capability registry. Modules inject
`roveEditor` through original Cordis and register through `ctx.effect`, retaining
the returned disposer. Registration is independent of any particular note or
editing canvas. Disabling a provider replaces its interactive content with saved
readable text and expandable original data. Re-enabling restores rendering with
the same stored props, IDs and children. A renderer failure is isolated by a
local React boundary and offers retry. Module code remains trusted code under
the existing Harness lifecycle, not a security sandbox.

The stable `rovePreserved` BlockNote schema node holds custom payloads. Provider
registration/removal does not rebuild the schema, editor, selection or history.
Canonical files retain the actual custom type. Native BlockNote nodes may gain
explicit default properties on their first editing round trip; unknown module
data is retained. No provider function runs during export: Markdown/HTML contain
readable fallback text, and the accompanying canonical document preserves data.

## Client contract

Original read-only **RoveEditor** Inspect contract v5 adds
`listDocumentBlocks({workspaceId})` discovery and a `structured.blocks` reference.
Discovery lists metadata only; it does not invoke factories or mutate documents.

```js
ctx.effect(() => ctx.roveEditor.registerDocumentBlock({
  workspaceId,
  type: 'example.counter',
  label: 'Counter',
  create: () => ({ props: { count: 0 }, text: 'Count: 0' }),
  render: function Counter({ block, editable, update }) {
    return React.createElement('button', {
      disabled: !editable,
      onClick() {
        const count = block.props.count + 1;
        update({ props: { count }, text: 'Count: ' + count });
      },
    }, 'Count: ' + block.props.count);
  },
}));
```

Factories also receive workspace/editor/document identity, language and theme.
Renderers receive those fields, a cloned block, `mode: edit|read|review`, an
`editable` flag and `update(change): boolean`. Every create/update requires a
nonempty text fallback, up to 65,536 characters. Props merge; `removeProps`
explicitly removes keys. IDs, types, children and other opaque fields cannot be
replaced by this callback. Data must be lossless JSON; canonical document limits
continue to apply. Factories are synchronous. Registry capacity is 128 providers
per workspace and 512 per editor service; duplicate workspace/type registration
is refused. Types use lowercase namespaces such as `example.counter`.

Callbacks belong to a committed renderer, payload and exact provider registration.
They refuse updates after unmount, payload change, provider replacement/disposal,
document epoch change, pane navigation, read/review mode, source drafts, conflicts
or pending file organization. Ordinary autosave in progress does not disable
controls. Updates validate a complete candidate before applying an undoable
editor transaction. A false return means no edit was applied; providers must
handle it and reacquire the callback from their latest render. Renderer effects
must use normal React cleanup. External live data is not automatically a durable
document update; explicit snapshot/live semantics remain A04 work.

Opaque payloads have no generic semantic merge. A small ProseMirror attribute
step compares the payload when undo/redo applies. If a newer pane has replaced
that payload, the older history event is consumed without overwriting the newer
value or undoing a different earlier action. Ordinary position mapping, history
and peer step transport remain authoritative. This is local pane history, not a
distributed collaboration algorithm. Provider settings forms must also retain
their initial baseline; the example refuses a stale settings draft explicitly.

## Reviewable example

`examples/modules/document-chart/` is a complete original Host/Client module.
Its Host resolves workspace identity through original services/private RPC. Its
Client registers a local bar chart with inline title/value settings, EN/ZH copy,
theme tokens and a persisted text summary. It uses no model, network data or
separate settings store. Copy the directory into `.rove/modules/`, enable it in
Modules, and type `/local chart` in a structured document. Module-provided slash
labels are captured at registration; the chart's controls follow live language
changes. Read-only views omit the edit controls.

## Verification ledger

- `.artifacts/document-blocks-domain-01.log`: 189 editor tests pass, including
  registry identity/disposal, workspace separation, immutable metadata, factory
  validation, opaque-data preservation and actual document editing permissions.
- Initial desktop failures are retained:
  `document-blocks-desktop-01.log` assumed absent native default props would stay
  absent; `-02.log` caught an undefined template-only variable in the standalone
  chart example. The example now derives its locale namespace from its real
  workspace identity.
- Desktop attempts `-03` through `-05` reproduced missing DOM selection after
  chart settings removed a focused control. A scheduled focus restoration alone
  did not fix it and was removed. The canvas now repairs an absent selection at
  the actual pointer text position, preserving normal native selections/drags.
- Attempt `-06` reached the invalid-factory check; its fixture needed a specific
  alert locator because the prior invalid-update alert was also visible.
- Attempt `-07` exposed cross-pane undo overwriting newer provider payloads. The
  conditional ProseMirror step fixes that defect. The ten focused domain tests
  in `document-blocks-focused-03.log` cover competing same-block changes,
  independent text history, mapping, deletion and step serialization.
- Attempts `-08`/`-09` used the wrong saved-module management selector. Attempt
  `-10` invoked a retained callback before asynchronous editor disable completed;
  the final fixture waits for the actual disabled/Enable state. These failures
  are retained rather than counted as passing lifecycle evidence.
- `document-blocks-desktop-11.log` passes the full independent-module journey on
  build 05. The build-06 regression repeats it with a stable slash-menu callback
  and responsive chart labels/buttons. Final dark and actual 520px Chinese/light
  screenshots were inspected; the earlier scaled SVG made narrow labels tiny
  and wrapped the Chinese edit button, so the example uses readable HTML bars.
- `document-blocks-regressions-01.log`: all 14 serial build-06 desktop journeys
  pass: independent blocks, proposals/Inspect, selection Agent, media, portable
  exports, reusable content, same-note panes, source, four writing/clipboard/table/
  search journeys, built-in settings and companion modules. Original Inspect
  returns contract v5 and actual provider metadata without invoking the provider's
  deliberately throwing factory/renderer; the complete contract is 6,843 characters.
- `document-blocks-desktop-final.log`: the strengthened build-06 journey also
  verifies the language-independent type alias, callback invalidation after undo
  and re-registration, and actual single-line Chinese button geometry.
- `document-blocks-build07-desktop.log`: all three build-07 journeys pass:
  module blocks, native selection Agent and technical writing. Build 07 limits the
  missing-selection repair to actual prose clicks, excluding form controls,
  links and noneditable nodes. The technical journey clears the DOM selection,
  clicks the real inline-formula input and types through the keyboard, then
  verifies formulas, diagrams, undo, interchange and restart. The final module
  journey retains every strengthened assertion and an explicit disabled-provider
  screenshot. Final dark, disabled-provider and actual narrow/light screenshots
  were inspected. This pointer guard remains in the final source build.
- The disabled-provider screenshot exposed duplicate titles: the old text
  extractor combined an explicit summary with its title metadata. Build 08 uses
  the explicit summary for reading and converted exports, falling back to
  metadata for legacy blocks without summary text. Canonical data stays intact.
  `document-blocks-fallback-tests.log` passes ten focused tests; the final
  `document-blocks-build08-desktop.log` passes all three affected journeys:
  independent module blocks, portable export/import and exact document source.
  The module journey checks the complete fallback paragraph and a single title
  in exported HTML. The final disabled-provider screenshot was inspected.
  `document-blocks-build-08.log` is the final source build; existing bundle-size
  warnings remain.
- `document-blocks-domain-build08.log`: all 191 editor tests pass on final source.
  The final renderer and scenario/domain types pass in
  `document-blocks-types-build08.log` and `document-blocks-test-types-build08.log`;
  Host types pass in
  `document-blocks-host-types-final.log`. EN/ZH verification reports 1,945
  messages across 203 owned sources in `document-blocks-locale-build06.log`.
- `document-blocks-guide-03.log`: both original authoring-guide tests pass. The
  full tool result is 8,057 characters under the unchanged 8,192-character limit.
  Earlier guide failures are retained in `document-blocks-focused-02.log` and
  `document-blocks-guide-final.log`; duplicated API prose was reduced and detailed
  block instructions remain discoverable through original Inspect.
- Original Harness integrity, API, 73 Slots and three Slot tests pass in
  `document-blocks-integrity-final.log`, `document-blocks-api-final.log`,
  `document-blocks-slots-final.log` and `document-blocks-slot-tests-final.log`.
  No frozen release, prepared runtime, daily profile or original lifecycle owner
  was modified. This increment uses independent modules and deterministic
  Agent/Inspect fixtures; it does not claim a new actual-model qualification.

Remaining full-program work includes broader accessibility/input/performance
qualification, Markdown parity, reference transclusion, independently contributed
selection/actions/exporters, explicit terminal/live blocks, synchronization,
publication and distributed collaboration. Custom renderer application quality
and asynchronous effect behavior also remain each provider's responsibility.
