# Saved plugin packages

## Product behavior

Developers can keep a temporary capability as editable project code, including its interactive interface. **Source and save** copies the exact selected Host and Client source into a reviewable draft. It leaves the current run unchanged. **Install and run** writes the reviewed files and activates the module through the original Harness runners.

Agents can use `module_save_plugin` to create the same reviewable source draft from a package they own. [Child-authored module delivery](68-child-module-delivery.md) preserves source and authorship after a subagent finishes. A reviewed child package creates a separate workspace run; ordinary-conversation live promotion retains its existing behavior.

Project modules and temporary plugins share the Harness definition registry, immutable packages, run identities, handlers, diagnostics, and Client orchestration. Rove's module service owns project files, review, disabled preferences, and project-to-plugin associations; it does not evaluate or run a second copy of the Host runtime. Application-owned static services now mount as actual Host Loader entries; see [Plugin settings and static inventory](24-plugin-settings-and-inventory.md).

## Files and compatibility

Version 1 manifests remain supported for Host-only `index.js` modules. Version 2 adds Client source:

```json
{
  "schemaVersion": 2,
  "name": "saved-counter",
  "version": "0.1.0",
  "description": "An interactive workspace counter",
  "entry": "index.js",
  "clientEntry": "client.js",
  "scope": "workspace",
  "source": "generated",
  "capabilities": []
}
```

A version 2 manifest requires `clientEntry: "client.js"`; `entry` is optional, so Client-only modules need no synthetic Host file. Templates remain version 1. Both halves use Harness's plain JavaScript async-function-body format. Each draft half is limited to 64 KiB. Imports, JSX, TypeScript, and arbitrary dependency bundles are not supported.

`module_propose` accepts optional `source` and `clientSource`, with at least one required. Inspection and source-review dialogs display both. The draft digest covers the manifest, both source halves, explanation, base digest, and optional origin. The installed-file digest includes both declared entries. Host-only digests retain their existing encoding.

Updates stage the complete directory, preserve auxiliary files without following symlinks, move the previous directory into `.rove/module-history`, and install the staged directory. Retiring a declared half removes its old entry from the replacement directory; the backup retains it. An undeclared auxiliary file with a new entry's reserved name is not overwritten. File changes and draft tampering invalidate an earlier review.

## Promote a live plugin

Saving records the originating session, plugin, and package identities. During installation, Rove can associate that definition with the project when the original session is still open, the immutable package still exists with exactly matching source, and the definition is unclaimed by another module or already belongs to this module.

The association preserves the Plugin ID. An already active version is attached without restarting Host handlers or loading a second Client instance. Source is never rewritten to match the chosen project name. Unclaimed Host views remain visible in **Live views** when their keys differ from the project name.

After a process restart, the old session identity cannot identify a new plugin even if a generated Plugin ID repeats. Files remain available, and manual activation or the retained workspace startup choice creates a fresh definition. Saving a definition owned by another module creates a separate copy; running both may conflict when their tools or services use the same names.

## Activation, updates, and repair

Desktop installation and Enable prepare the selected package, then use Harness's `startUserRun` Client API. The user's gesture authorizes the run. Agent-driven `module_run` uses the ordinary run path, including Client approval. The CLI can install both halves and request activation but cannot render a Client interface itself.

The project card shows saved-file controls alongside runtime version, source, and approval controls. The temporary list excludes associated definitions. Disable stops the Harness run, retracts its Client interface, and persists the disabled project name. Stop-all handles each definition once.

Loading unchanged files reuses their package. When an agent repairs a project plugin in memory, the card reports that its runtime version differs from the files. Saving and installing the repair reuses the existing package when its source and purpose match. Runtime repair does not silently modify project files.

Draft installation and Client activation have distinct outcomes. An applied draft means its files were installed; subsequent Client load/render failures appear in runtime diagnostics. The files remain available for correction. Failed Host startup records a failed draft and retains its files and backup.

Startup restores unchanged, enabled application templates and exact saved versions explicitly selected through **Review source → Run and start with workspace**. Other modules remain available for manual activation. Changed source pauses automatic startup for a fresh review; disabled modules stay disabled. Page refresh retains Host state. The native contribution reloads selected saved Client interfaces through the original user-run path; other temporary interfaces use the original global panel's **Run** action. See [Saved module startup](99-saved-module-startup.md) for choice ownership, CLI controls and qualification. Panel Stop/Remove persist project disablement, and panel Run restores enablement after activation; see [Global plugin panel](23-global-plugin-panel.md).

## Verification and limits

`project-packages.test.ts` checks promotion without resetting a handler, disabled-state restart, dual-source draft restart, Client activation requests, Client-only persistence, review tampering, external-edit conflicts, backups, auxiliary files, and removal of retired entries. `dynamic-plugins.test.ts` verifies actual AgentLoop recovery after a project handler fails, followed by explicit saving without duplicating its package identity.

`project-client-desktop.spec.ts` uses real Electron and a streamed model fixture. It creates an interactive plugin, promotes its live instance, verifies continuing Host state, updates it through the agent, reviews and saves both halves, restarts, enables the saved interface, calls its Host handler, disables it, and checks disabled state after another restart. It also installs a failing Client-only module, verifies that the applied draft and failed activation are distinct, and repairs the saved interface through another reviewed draft. `.artifacts/rove-saved-client-module.png` records the reopened interface.

File installation now uses Harness's original directory transaction and PID lock. [Saved module installation recovery](64-module-installation-recovery.md) documents reconciliation after interruption, disabled recovered replacements, draft outcomes, retained records and durability limits. Runtime package versions remain process-local; files and backups retain selected source versions, not the entire registry. Saved-source npm export and installed module controls are described in [Module package export](37-module-package-export.md). Dynamic dependency bundles and publication remain in the [completion ledger](09-product-completion.md). Mixed terminal/plugin layouts are described in [Workspace layouts](31-workspace-layouts.md).
