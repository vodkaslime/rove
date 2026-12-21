# Module views, configuration and package entry

Date: 2026-12-09. Source implementation following
[the module library](190-module-library-implementation.md).

## Product behavior

Module details offer Open for the module's current Client views and Configure
for its registered Settings sections. Multiple views keep their individual
labels. Opening focuses the existing workspace instance, preserving its local
state. Configuration opens the original Settings shell on the corresponding
page; closing returns focus to the invoking control. Contributions to General
settings, including `rove.settings`, open General through the same shell.

Actions follow live registrations. A shadowed view or settings section belongs
to the current winner. Removing that winner restores the previous contributor's
entry. Disable, source replacement and dependency withdrawal retract the
affected actions; restoration makes them available again. A module without a
view does not receive an unrelated Workspace views action.

Install packages in the library opens the existing native package manager for
the invoking workspace's target. Local managed desktops use their desktop
profile; supported SSH workspaces use their existing remote manager. Source
desktops explain how to start the managed desktop. The application bridge can
only request this window, not add, remove or update packages. The original
management renderer, transactions and native confirmations retain those actions.

Module details avoid repeating the library description and label the secondary
management menu. The global Available views directory remains useful for
ordinary static Client packages and contributions without a project-module row.

Open, Configure and Customize share the module's existing action row with its
lifecycle and management controls. Saved tools display their startup choice once;
live data stays in the workspace view. Temporary tools use the library's name,
purpose and status instead of repeating them inside a second card header.

Host-published cards use their actual publishing Fiber for navigation. The
existing ModuleViews owner map and original Harness run snapshots identify a
live plugin's view keys, including child Fibers in the same workspace. These
keys are ephemeral presentation metadata on the existing inventory. Arbitrary
view names and several cards per plugin work without matching package labels.
Competing publishers and stopped runs retain the original view service's
ownership and disposal behavior. Client views still use the original Slot
contribution owner described below.

New, removed or reassigned Host view keys invalidate the existing native module
inventory. Updates from the same publisher retain the lightweight view stream;
live metrics do not reload the inventory on every tick. No second ownership
registry or polling loop is added.

## Original ownership and lifecycle

The original Client runner already records registered component identity in a
WeakMap for render-failure attribution. `contributionOwner(component)` returns
a copy of that record only while the exact activation remains live. It does
not add another registry, mutate the record or authorize execution. Consumers
intersect that identity with the original Slot registry's current winning
entries and the module's original Agent identity. Display names and the
overridable diagnostic `registrant` are never ownership evidence.

The library subscribes independently to the original runner and relevant slot
versions. Nested slot injections and provider reactivation therefore update
navigation even when a plugin's run ID has not changed. Historical registration
ledgers do not determine action availability.

`sidebar.settings` has an optional owner callback for the original Settings
shell's existing section-navigation action. The callback withdraws with the
shell, and retained actions reject after withdrawal. The original shell still
owns modal state, section rendering, focus and close behavior. Navigation rows
now use current winners, eliminating duplicate navigation IDs when one plugin
shadows another section. Settings values, editors and persistence are unchanged.

The checked `scripts/import-harness-module-navigation.mjs` adapter applies these
small integrations to original source, emitted ESM, declarations and Client
bundles. `UPSTREAM.md` and `vendor/harness-import.json` record provenance. The
upstream checkout and pinned revision remain unchanged.

## Verification

Build, desktop typecheck, Harness/API/Slot/shell checks and Slot catalog tests
pass. Focused native scenarios exercise direct Open without duplicate panes,
retained view state, exact Settings navigation and focus return, spoofed
diagnostic registrants, shadowing and restoration, source replacement,
disable/enable, provider withdrawal and General settings rows. Deterministic
fixtures require no model inference; the navigation scenario sends zero model
requests. Captures are in `.artifacts/module-library/03-module-actions.png` and
`04-module-settings.png`.

Five focused source desktop scenarios and the managed module-export scenario
pass. The managed journey follows the visible library entry and contextual
controls through export, installation in an independent project, direct Open,
enable/disable, persistence across restart, separate project choices, version
update and removal. It also checks that the application exposes only the window
request and that the management window has no workspace bridge. Seventeen
Host/runtime cases, three catalog tests and the focused scenario typecheck pass.

```sh
pnpm desktop:build
pnpm --filter @rove/desktop typecheck
pnpm exec tsc -p tests/tsconfig.module-library.json
pnpm verify:harness
pnpm verify:api
pnpm verify:slots
pnpm verify:shell
pnpm test:slots
pnpm exec playwright test --config tests/desktop.config.ts \
  tests/module-library-desktop.spec.ts tests/module-navigation-desktop.spec.ts \
  tests/module-manager-desktop.spec.ts tests/module-export-desktop.spec.ts \
  tests/workbench-desktop.spec.ts
ROVE_TEST_RUNTIME="$PWD/.artifacts/module-navigation-runtime" \
  pnpm exec playwright test --config tests/managed.config.ts \
  tests/module-export-managed.spec.ts
```

These are development checks, not a new packaged-release qualification. A
separate managed test runtime is prepared under `.artifacts/` without replacing
the retained prepared default or any frozen release.

## Limits

This association covers dynamic Client contributions, including saved and
installed Rove modules running through the original runner. Static Client
packages remain in the original package manager and Available views directory.
Host card associations keep their existing declared module identity. A settings
row under General opens that page, not a new duplicate editor. Other nested
settings tabs retain their original navigation until their owner exposes it.

Cross-project configuration portability, prerequisite binding, generic multiple
instances and a personal library remain separate design stages. No marketplace,
replacement sandbox or additional runtime is introduced here.

[Module source reuse](192-module-source-reuse.md) subsequently adds direct source
import, editable project copies and saving reviewed drafts without activation.
It does not transfer configuration or running state.

## Keyed configuration cards

Module navigation also recognizes the original `settings.plugin.item` slot.
Its identity is the namespace key rather than a list-entry ID. Configure opens
the original Plugins settings page, where the module's card keeps ownership of
its editor and persistence. It does not introduce a duplicate editor or navigate
inside arbitrary authored card content.

Availability intersects the live winning Client contribution, its original
runner ownership and namespaces served by the original shared Settings mirror.
Unknown or withdrawn namespaces have no Configure entry. A shadowed namespace
belongs to its current winner. The original configurable tab now enumerates
winning entries too, preventing duplicate dispatch of the same namespace.

Namespace registration and disposal now invalidate the original Settings mirror
through its existing Remote event path. This corrects a missing lifecycle signal:
previously an already-loaded mirror learned of new namespaces only after a
document write or reconnect. The distinct `settings/namespaces-updated` event
uses the original contained fan-out and shared reload queue. It does not change
document revisions, schema validation, persistence or approval behavior.
`scripts/import-harness-settings-lifecycle.mjs` records the adaptation across
source and consumed artifacts; the pinned upstream checkout is unchanged.

Customize with Agent now asks it to check existing settings first. Installed
packages need an editable copy only if the requested change requires source
modification. The original draft remains editable and is never sent by this
action. In narrow Settings windows, the original shell keeps its selected
navigation item inside the scrolling rail, including after window resize.
