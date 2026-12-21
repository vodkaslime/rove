# Plugin references and Client conversation scopes

## User workflow

Type `@` in the agent composer to choose a plugin defined by the current conversation. Candidates show the stable Plugin ID and the selected package's purpose. Filtering uses the ID, matching Harness. Defined but not yet run plugins are available, and removing a plugin updates an open menu. Plugins owned by another conversation remain available through global plugin controls but do not appear in this conversation's completion menu.

Arrow keys select a candidate. Enter or Tab inserts `@pluginId ` without submitting the message. Pointer selection keeps focus in the composer. Escape dismisses the menu; moving the caret or editing the draft can open it again. Inline replacement preserves text before and after the trigger. Ordinary email-like text does not trigger completion. IME composition does not submit a message or pick a candidate. Each conversation retains its existing independent composer draft when switching.

## Upstream implementation

The input uses the original Harness `InputTriggerController`, `MenuView`, detection grammar, asynchronous candidate handling, menu reducer, and dictionaries from the pinned revision. The source wiring follows `ui-cordis/apply`: inventory is filtered by the defining Agent, and picking inserts the stable ID as plain text. This does not create a new reference format or a second plugin registry.

The shared original `createCordisInventory` reads the Host runner's global inventory and reconciles Client approvals. Runner announcements invalidate it. Rove additionally invalidates it after canonical Cordis tool outcomes, task status changes, and project-module operations: defining an unstarted plugin or removing an unstarted definition does not emit a runner activation/retraction announcement.

Harness's original SessionController and ClientSessions now own the actual bindings, projections and retained conversation scopes. The original InputTriggerService owns each session's controller. The original SessionInputShell and Lexical editor retain the draft, command claim and references with that scope; switching conversations remounts their view without reconstructing the state. The original InputHub owns scoped insertion listeners, queue controls and disposal. See [Queued messages](35-queued-input.md). See [Skills and extensible input](34-skills-and-composer.md).

The original editor and input state machine validate the draft revision and insertion span. The original keymap owns composition guards, keyboard arbitration, paste and submission. The app contributes its native admission callback and terminal captures. Plugin references, Skill references, command popups and third-party input sources share the original trigger registry.

Keyboard arbitration reconciles native caret movement that has not yet reached the editor's selection-change listener. A refining query consumes an early Tab or Enter through the original pending-query guard instead of replacing a stale span. The recorded upstream correction and deterministic browser regression are described in [Skills and extensible input](34-skills-and-composer.md).

## Artifact integration

The importer exposes the original emitted ESM components under `./ui/*`. Their original CSS files are copied next to the emitted modules so relative stylesheet imports work. CSS and JavaScript retain recorded source/imported hashes. The selected workspace declaration dependencies are linked in vendored manifests; runtime imports of React, clsx and the editor's Lexical packages are explicit, and React remains shared with the app. The recorded trigger-hit identity correction in [Skills and extensible input](34-skills-and-composer.md) preserves open-menu invalidation across editor decoration passes. The desktop CSP permits the original bundled data-URL fonts without enabling network font loads.

## Verification and boundaries

The real Electron completion scenario creates two definitions through the actual AgentLoop, then exercises keyboard and pointer insertion, inline replacement, Escape, email text, IME handling, session ownership, retained drafts, live removal, and absence of unintended model requests. The rendered menu is recorded in `.artifacts/rove-plugin-completion.png` and was visually reviewed.

Milestone verification passed: `pnpm typecheck`, `pnpm build`, `pnpm test` (78 runtime tests, 4 desktop configuration tests, 2,507 pinned source/artifact hashes, and the generated API gate), and all 17 real Electron scenarios on Linux. After binding store cleanup to the original session Fibers, desktop typechecking/build and the three completion/session Electron scenarios passed again.

Original Cordis conversation cards and business-view seats are integrated in [Plugin cards and business views](22-plugin-cards-and-business-views.md). The original global panel is integrated in [Global plugin panel](23-global-plugin-panel.md). Static plugin configuration, Client package delivery and managed registry installation are integrated; see [Plugin settings](24-plugin-settings-and-inventory.md), [Client package delivery](25-client-package-delivery.md) and [Managed packages](26-managed-plugin-packages.md). Plugin references remain process-local when their underlying temporary definitions are process-local; completion does not restore deleted definitions or restart plugins.
