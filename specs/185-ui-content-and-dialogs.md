# UI content and dialog refinement

Status: source implementation on 2026-12-08, with focused Linux Electron
verification. This continues the [foundation checkpoint](184-ui-overhaul-foundation.md)
within the [systematic overhaul](183-ui-overhaul-plan.md). It does not qualify a
new installed release or complete the full surface/state matrix.

## User-facing changes

Conversation history is a compact searchable list. Its header, search controls
and footer remain in place while results scroll. Rename and Delete belong to
each root conversation's contextual menu. Search help is available on demand;
the original message and complete-event search modes remain visible. Current
selection uses a neutral background and a small accent edge. Long names wrap,
snippets stay brief, and child results retain parent navigation without acquiring
root lifecycle actions.

Agent content uses smaller code/tool corners, compact code banners and readable
Markdown spacing. Long code preserves its lines and scrolls inside its block;
copy returns the original text. Tables stay inside the conversation column.
Preset cards, inputs and composition viewers use the same compact geometry and
neutral focus treatment. Viewers use primary text on the canvas surface.

Settings and the original Modal constrain Tab and Shift+Tab to the current
dialog. Closing restores the trigger, including after a mounted Modal reopens.
Escape closes the current menu before its dialog and the nested dialog before
Settings. Composing Escape is ignored. Original Menu portals attach to their
owning dialog so native modal inertness does not disable their actions.

## Implementation and ownership

| Owner | Change |
| --- | --- |
| `SessionsPane.tsx`, `workbench.css` | List hierarchy, fixed chrome, contextual actions and event-detail styling. Session search, cancellation, pagination, rename/delete and confirmation services remain original. |
| `import-harness-dialog-focus.ts`, `import-harness-dialogs.mjs` | Checked additions to original Modal, SettingsPanel and Menu; no new component API or dialog framework. Original close callbacks retain busy/cancellation guards. |
| `import-harness-appearance.mjs` | Rich-content CSS and preset appearance, source and consumed ESM/CSS/bundles. Preset bundle adaptation resolves actual scoped class names and handles minified declarations. |
| Harness import manifest and UPSTREAM notes | Updated imported hashes and narrow adaptation provenance; original source hashes retained. |
| Desktop scenarios and `workbench-actions.ts` | Exercise current contextual entry points; shared scenarios retain compatibility with older release carriers. Evidence uses each run's output directory. |

No provider, execution runtime, plugin isolation, permissions, approval transaction
or settings ownership was replaced. Frozen releases, `.desktop-build/runtime`
and previous evaluation evidence remain unchanged. Tests use deterministic HTTP
fixtures; no model inference or downloads are involved.

## Verification

Evidence root: `.artifacts/ui-overhaul-content/`. The source version remains
`0.1.0-alpha.10-dev.40`; older frozen carriers with that label do not contain this
UI. Harness remains pinned to `b2e3b2a0125854567a4a5fcba75782e42fe84901`.

| Check | Result and evidence |
| --- | --- |
| Desktop build and typecheck | Passed; `build-complete.log`, `typecheck-accepted.log`. The final styling-only changes do not change TypeScript contracts. |
| Harness / Slot / API / shell integrity | Passed; `integrity-complete-harness.log` and `integrity-reviewed-{slots,api,shell}.log`: 5,099 imported files, 71 Slot contracts and 8 shell integration source/license files. |
| Import reproduction | 62 adapted source/artifact paths, including foundation work, reproduced from the retained pinned upstream; `provenance-complete.log`, `provenance.json`, `verify-adaptations.mjs`. Chat/composer/preset stylesheet payloads are checked separately from independent behavior adaptations. This is not whole-release qualification. |
| History and event search | Both original search scenarios passed in `first.log`: message search and complete-event detail reads preserve working state. |
| Broader desktop workflows | 17 unique source scenarios completed across `first.log`, `completed.log`, `reviewed.log` and `accepted.log`; overlapping passes are counted once. Coverage includes deletion, durable/live sessions, presets, Plan/Goal, three attachment scenarios, two workflows, two subagent scenarios, child search and the two new UI scenarios. Earlier failures remain in these logs and `regression.log`. |
| Dialog behavior | New UI scenario checks Tab and Shift+Tab, menu/nested-modal dismissal, synthetic composing Escape, trigger return after reopening, 150% zoom and terminal identity after reload. This samples DOM IME handling, not a native input-method certification. |
| Content and list geometry | New UI scenario checks Dark/Light, long code, exact clipboard copy through a test stub, keyboard horizontal table scrolling, long history titles, root menus/rename, 980×620 sizing and retained PTY identity. The system clipboard is not modified. |
| Final focused rerun | `complete.log` covers the final code/table/preset focus styles and original preset operations; captures are under `complete/results/`. |

`source-receipt.json` identifies the final integration inputs and built outputs.
Evidence stays under this pass's directory; historical receipts are not reused
as proof of the new build. Initial failures exposed stale direct-button/heading
selectors and a list-loading race in the test helper. Those entry points now
follow the visible UI; assertions and timeouts were not weakened.

Two runs also failed while pausing a second Goal after restart. The subsequent
reviewed run, two isolated repetitions (`goal-repeat.log`) and the final
uninstrumented run (`accepted.log`) passed. No Goal runtime change or timeout
increase was made; the earlier intermittent failure's cause remains unconfirmed.
A preset run also retained the slash-trigger overlay after a scripted clear;
subsequent isolated runs passed. These observations remain open timing concerns,
not claimed fixes. The first preset failure overlapped a Host-only typecheck
build; later application tests ran without concurrent builds.

Screenshot review found and corrected a double history-search border, overly
strong current-row fill, preset CSS that failed to target the bundle's scoped
names, and default/colored focus outlines on code/table/preset controls. The
final captures sample Dark/Light history and rich content, preset management,
and the nested composition viewer at normal and 150% scale.

## Surface disposition and remaining acceptance

This updates the following entries in the earlier checkpoint; other S01–S30
assignments and open acceptance remain in force.

| Surface | Implementation advanced | Remaining acceptance |
| --- | --- | --- |
| S09 | Original composer continues with compact content and menus | Steering and full model-error matrix; narrow queue variants |
| S10 | Markdown, code, tables and original attachments | Math, very large images, streaming and rendered contrast combinations |
| S11 | Shared code/diff/read/search/terminal-block geometry | Every specialized result/error/trajectory presentation |
| S12 | Dialog keyboard scopes and original menu ownership | Full approval/question keyboard, refusal and cancellation matrix |
| S13 | Existing Plan, Goal and workflow surfaces inherit the foundation | Schedule states and complete feature/state review |
| S14 | Original child navigation and attachments use shared controls | Every nested ownership and provider variant |
| S15 | History list, both search modes, root actions and event-detail presentation | Full paging/error/remote-deletion visual matrix |
| S21–S22 | Settings focus scope and compact preset management/viewer | All invalid/reset/credential/migration and OS-change combinations |
| S29 | Tab containment, composing Escape, nested layer dismissal and focus return | Full control-state contrast, forced colors, screen-reader and native IME qualification |

Keyboard samples are not a full accessibility certification. Matching release
delivery, macOS/Windows, remaining recovery/remote/package-management states,
deep plugin settings and long module/file content still require their planned
passes. Shared CSS inheritance alone is not completion evidence.
