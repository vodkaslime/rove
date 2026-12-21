# Terminal output in documents

Date: 2026-12-11. Updated: 2026-12-12. Status: scoped Linux acceptance complete.
The full three-layer editor program remains active and incomplete.

## User workflow

Extend the existing Terminal to editor module and its original terminal reads.
Its reviewed insertion supports both the existing source selection and a native
document. Native snapshots become ordinary editable code with capture provenance.
Connected blocks follow one explicitly selected terminal command; they never run
commands, choose a replacement shell or switch silently to another output filter.

The module contributes a slash-menu block through the existing document-block
provider contract. A connected block exposes source selection, pause/resume,
explicitly keeping the latest captured copy and conversion to editable text.
Only visible live rendering observes current output. Saved fallback content,
history, previews and exports use the last deliberately retained capture.
The UI distinguishes those states. Closing a view or stopping its module releases
observations; late responses cannot mutate documents. Reading views do not write.

Snapshots and retained captures use ordinary document autosave, history, undo,
peer synchronization and local files. Disabling the provider leaves readable
saved content. Reopening the app cannot reconnect to a new shell automatically;
the user can select a new source while retaining the previous saved copy.

## Existing owners

Reuse original terminal command identities, bounded captures, workspace checks,
Host RPC, Cordis providers and disposal. The original editor's guarded proposal
and block-update paths own all document changes. No command execution endpoint,
replacement runtime, additional document database or model inference is needed.
Polling is bounded, shared between views of the same connection and disposed with
the last subscriber. Output and shell-reported paths remain literal content.

## Required evidence

- Real shell output inserted into actual native and Markdown files, with ordinary
  saving preferences, exact undo and retained provenance.
- Running-command updates, explicit saved-copy semantics, pause/resume, final
  status, truncation and independent editable conversion.
- Source loss, filter replacement, provider/editor stop/start and app restart.
- Read/history/export behavior, shared panes, stale insertion and callback guards.
- Final dark and narrow Chinese/light screenshots, inspected actual output.
- Editor/Host tests, types, shared locales, original integrity/API/Slot checks and
  affected source, document and terminal/module desktop regressions.

This does not close cross-format block movement, synchronization, collaboration
or the broader quality and delivery requirements in specs 199 and 200.

## Implementation details and evidence boundaries

The existing Terminal to editor Client registers an ordinary independent block
provider. Native capture goes through the original revision-checked proposals;
source capture keeps its existing selection and save-preference owner. The
saved payload binds workspace/root, terminal, command and optional filter instance.
Host reads recheck filter identity after the asynchronous capture. Replacing or
disabling a filter cannot silently redirect an established connection.

Pausing retains the last observed output in each mounted view without silently
replacing the saved capture. That visible frozen output can still be explicitly
saved. A subsequent saved-payload change supersedes the transient frozen copy;
history and restart retain only the deliberately saved content. This interaction
was added after build-06 acceptance and is covered by the strengthened final journey.
The strengthened desktop-09 journey reproduces the old build-06 behavior: both
panes observed `phase-two`, but pausing reverted the output to saved `phase-one`.
The new implementation retains each mounted view's observed capture while the
same saved payload remains authoritative; explicit saving still uses the original
block update and local file owner.

Visible blocks share one read stream per exact source. Intersection and document
visibility release hidden observations; review surfaces never subscribe. The
last subscriber releases its timer, detached responses cannot publish, and
disposal retains the last readable value while rejecting new reads. Speculative
renders reserve no capacity; only subscribed streams count toward the limit.

The block presents output, status and primary actions compactly. Original capture
details are disclosed on demand; reconnect and editable conversion share its
action menu. Read mode can observe but cannot save, reconnect or convert. Static
HTML uses the existing readable independent-block fallback, including literal
output and capture metadata. A specialized styled exporter is not claimed.

The build-06 desktop-08 journey passes actual Bash execution, guarded snapshot
insertion and exact undo, stale-destination refusal, live versus saved output,
read/history protection, independent HTML reading before/after explicit capture,
pause/resume, conversion undo, two panes, provider withdrawal/re-enable, source
loss after restart, cancelled/actual reconnect, ordinary slash insertion and a
real 520px Chinese/light connection dialog. Screenshots of dark live/reconnected
blocks, the narrow dialog and both independent HTML exports were inspected.
Renderer and scenario types, locales and original integrity/API/Slot checks pass.
The four original Host composition tests pass, including the exact shipped capture
body and a filter replacement during an actual held terminal read. Direct Node
execution of the complete editor suite passes all 284 tests with exit 0. The
subsequent final-build qualification is recorded below.

The final build-09 desktop-12 journey passes every interaction, exact-file
assertion and both page/renderer-console error checks. In addition to the earlier
workflow, it verifies unsaved pause in both editing panes, explicit saving of the
frozen output, safe empty-connection slash insertion and native module-name form
validation. The final live/paused dark and Chinese/light screenshots were inspected.
All 284 editor tests pass in the final domain run with exit 0; the standard
`pnpm --filter @rove/editor test` entry also passes all 284 with exit 0 in run 08.
Final renderer, Host and scenario type checks and shared locales pass. All 14 affected final-build
desktop regressions pass in one serial run, including the original terminal
command/Agent/monitor/history workflow and independent editor configuration.

| Evidence | Result |
| --- | --- |
| `.artifacts/document-terminal-build-09.log` | Final desktop build passes; existing bundle-size/directive warnings remain |
| `.artifacts/document-terminal-domain-07.log`, `.artifacts/document-terminal-domain-08.log` | Complete editor corpus: 284 passed with exit 0 through direct Node and the standard pnpm entry respectively |
| `.artifacts/document-terminal-focused-04.log` | Seven capture, exact-source, shared-read, delayed-response and capacity tests pass |
| `.artifacts/document-terminal-host-tests-03.log` | Four original Host composition cases pass, including real shell capture and replacement of a filter during a held read |
| `.artifacts/document-terminal-desktop-12.log` | Complete final-build native workflow passes, including actual files, original shell, independent HTML, restart, pause and 520px Chinese/light UI |
| `.artifacts/document-terminal-regressions-02.log` | All 14 affected final-build desktop cases pass in one serial run |
| `.artifacts/document-terminal-renderer-types-07.log`, `.artifacts/document-terminal-host-types-03.log`, `.artifacts/document-terminal-scenario-types-11.log` | Explicit renderer, Host and affected scenario types pass |
| `.artifacts/document-terminal-locales-05.log` | Shared locale/copy checks pass |
| `.artifacts/document-terminal-gates-03.log` | Final original Harness/shell integrity, API freshness, 73 Client Slot contracts and three Slot scanner tests pass |

After direct Node run 07, the only product changes are the equivalent module-name
input patterns in the desktop creation/save/import UI. Standard pnpm run 08
includes the final source; the desktop journey checks actual browser validity
and catches console errors.
This Linux evidence does not qualify other desktop platforms, arbitrary filter
providers, complete accessibility/IME/performance, cross-device continuity or
the full editor program. Static independent-block exports are readable text;
specialized styled exporters remain part of the broader extension work.

## Failed attempts retained

- Desktop 01 exposed missing explicit accessible select names; these were fixed.
  Desktop 02 and 03 read disk state before the relevant autosave completed;
  assertions now wait for the exact expected block/props rather than a shared
  command-status substring.
- Desktop 04 tried to operate an editor hidden behind the capture module after
  restart. Desktop 08 uses the visible Modules entry to open the editor before
  the narrow-window check; no forced click or relaxed geometry was introduced.
- Desktop 05 used a whitespace-normalized negative substring against a shell
  command containing the same words. History now compares the exact saved
  capture. Desktop 06 expected raw newlines in HTML encoded with line breaks.
  Desktop 07 attempted an unavailable Playwright Chromium binary. The final
  scenario uses the existing standalone Electron Chromium consumer without a
  Rove preload, reads rendered lines and captures its actual presentation.
- Host tests 01 included the echoed command in a literal line filter; the fixture
  now explicitly excludes that line. Host tests 02 completed assertions but its
  cleanup accessed an already-disposed Cordis service; it now retains the exact
  original service reference. Host tests 03 pass all four cases. Explicit Host
  typing also corrected pre-existing generic Settings calls and missing type-only
  service imports in the affected composition test.
- Domain run 03 printed 283 passed but returned exit 143. Run 04 stopped after
  partial output with the same exit status. Neither is accepted as a completed
  full-suite result; the terminating source is not yet established.
  Direct Node run 05 subsequently passes all 284 tests with exit 0. It proves the
  complete test corpus on this source, not why the earlier pnpm launches ended.
  Final standard pnpm run 08 also passes all 284 with exit 0. Earlier termination
  remains recorded without assigning an unproven cause.
- The first affected build-06 desktop regression run passes 13 of 14 cases. Its
  older terminal-command fixture fails at the initial composer before interacting
  with a shell. The fixture now supplies its own explicit English settings file,
  waits for native initialization and retains failure screenshots/DOM. Final
  build-07 desktop-10 passes that real terminal/Agent/monitor/history journey.
- Desktop 09 on build 06 reproduces the unsaved-pause regression. Desktop 10 on
  build 07 passes the strengthened two-pane pause/save assertions but exposes a
  new empty-connection rendering error in slash insertion: serializing an absent
  binding yielded `undefined`, matching an absent frozen-copy key. Both the key
  and frozen-copy presence are now explicit. The full journey retains unbound
  slash insertion and also records renderer console errors, since a component
  error boundary can keep the page alive without emitting `pageerror`.
- Desktop 11 on build 08 completes every interaction and fails the strengthened
  console assertion on a pre-existing module-name HTML pattern. Chromium's `v`
  pattern flag rejects its unescaped literal hyphen. Creation, saving and import
  now use an equivalent valid pattern; the journey checks native invalid/valid
  name results before creating the companion module.
