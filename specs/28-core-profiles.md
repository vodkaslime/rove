# Core profiles and application composition

## Composition

The Host defaults are an actual `@rove/runtime` bundle at `packages/runtime/config/base.cordis.patch.yml`. The desktop bundle at `apps/desktop/config/desktop.cordis.patch.yml` adds Gateway, Settings, Typert and Client services. Both declare the original `dsh.bundle.patch` manifest field. Core providers and extension packages participate in the same root Include and ordered patch list.

Rove uses Harness's original `loadProfileDirectory`, `loadOverlayPatches`, `boot`, Include, Loader and activation audit. The order is profile bundles, the profile's `cordis.patch.yml`, then explicitly selected overlay files. `config` replaces the target row's configuration according to the original patch semantics; `name` is an assertion, not a replacement field. To replace a provider, disable its original row and insert a new provider of the same service.

For example, an explicit overlay can replace the shell provider:

```yaml
- id: bash
  disabled: true
- insert:
    - id: custom-bash
      name: '@deepseek-ai/dsh-bash-sandbox'
      config:
        cwd: /path/to/project
        maxOutputBytes: 65536
```

Patch targets are local IDs such as `bash`. The original Loader inventory exposes full IDs such as `include:bash` and `include:extensions:counter`. Application code registers Rove's builtin implementations before boot; launch parameters are available to the bundle's `!!js` expressions through `ctx.roveLaunch`. Model credentials are not embedded in serialized patch rows.

Model-facing consumers now live in [Agent presets](42-agent-presets.md), while providers remain in this Host profile. To omit tools such as Web fetch, duplicate an Agent preset and remove its `web-tools` row. Older development patches targeting moved consumer IDs must move those edits into a custom preset; Host patches still configure providers such as `bash`, `web-fetch` and `sandbox-policy`.

## Selection and resolution

`ROVE_CONFIG_PATCH=/absolute/path/core.patch.yml` selects an explicit overlay in desktop or CLI launches. `ROVE_PLUGIN_PROFILE=/absolute/path/profile` selects an installed profile in source desktop or CLI launches. A profile uses the original `package.json` manifest with ordered `dsh.profile.bundles`. Its dependencies must be installed in its package tree. The managed desktop owns its selected profile and always uses that installation.

`ROVE_PLUGIN_CONFIG` retains its existing explicit entry-list workflow. It becomes a nested Include after the other layers. It resolves local modules and package dependencies beside that entry-list file. Relative plugin names inserted by a patch resolve beside that patch through the original overlay parser.

A default source launch creates a disposable profile with the shipped bundles. Harness's original installation fallback supplies its dependency closure and shared module identities. An explicitly installed profile uses its own package tree. Managed bundle paths must remain within that installed profile.

The generated `cordis.yml` belongs to the launcher and is reset on startup, as in Harness profiles. Persistent edits belong in `cordis.patch.yml`. Loader updates write the generated profile root, never the packaged bundle. Default temporary profiles and their fallback links are removed at shutdown or failed startup. Workspace files are not implicitly selected as executable configuration.

## Reload and failure behavior

Source and CLI profiles honor the original `dsh.profile.patchReload` values, `startup` and `live`. Live profiles use the original config-only HMR service and `watchUserPatches`. Every recomposition clones the original layers so removing a user override restores the bundle default. Malformed YAML and rejected entry updates use the original error event and transactional rollback. The default disposable profile is startup-only.

Save live patch files by atomically replacing the complete file. The original watcher can observe a truncate-and-write save between those operations, reject the temporarily empty or incomplete YAML, and coalesce the following write notification. It retains the previous working configuration; a subsequent complete save can apply the intended change. The runtime transaction test uses real native notifications and atomic editor saves, checks the specific parse and activation failures, and includes the last configuration and failure messages in timeout diagnostics. This does not qualify arbitrary non-atomic writers or add a new watcher policy.

Managed desktop changes activate through Host restart, matching Harness desktop. Installed bundle mutations retain its staged health check, journal and rollback. The Rove importer adds the user patch file to the original metadata copy list and preserves it during release reconciliation. This adaptation prevents a package transaction from silently losing the newly supported user layer; it does not replace the transaction algorithm. Local profile source files and assets are copied into staging by the application migration hook; linked and special files are refused. External source paths and dependency package contents retain their original ownership.

Loader mounts siblings concurrently. Nested Includes can arrive after the original metadata registries' first activation scan. Before exposing the desktop carrier, Rove reruns those registries' original Fiber activation checks after the tree settles. Invalid Typert declarations, missing Client files and cyclic Client dependencies still reject startup with package diagnostics. Runtime extension failures retain the upstream incremental behavior. A Host startup failure now reaches the existing desktop error screen. Retry starts the Host again after the user repairs the selected configuration, instead of closing Electron before a window appears.

Changing a provider retracts and restarts its dependent Fibers. Tool registrations use the original Tool service without an additional application-registration dependency on the conversation adapter. The ordinary CLI now uses the original saved-provider and Session Controller path described in [Saved CLI models](87-cli-saved-models.md). Terminal configuration changes and failed-update recovery retain the active conversation in the verified flow. [Stateful Host provider lifetimes](88-host-provider-lifetimes.md) records core-provider recovery, retained terminal ownership and cancellation checks, along with unfinished Client control-stream and installed qualification. Arbitrary live provider replacement is not fully qualified; startup-only profiles and relaunch remain the supported general path. The managed [core configuration editor](72-core-profile-editor.md) applies YAML edits through the original restart transaction, with retained drafts, stale-edit refusal and startup repair. Source live-reload failures appear through the original HMR logger in Settings → Diagnostics. Linux desktop checks verify parse and activation failures, retained shell configuration, session/terminal continuity and successful repair on a later atomic save. [Installed profile migration](63-installed-profile-migration.md) handles known previous profiles and core identities, preserving local profile sources and assets through the original installer. Its previous-installation test is separate from fresh-profile checks.

## Verification

Runtime composition tests exercise real shell commands through a replacement provider, bundle/profile/overlay precedence, optional-tool disabling, relative inserted modules, unevaluated configuration dumps, live updates, removal of overrides, parse failures, activation rollback and startup-only behavior. Desktop tests cover core replacement in Settings and inventory, startup errors and retry. Managed package tests also exercise core replacement, changed defaults, failed-upgrade recovery and user-patch retention through the real installer.

These are integration checks using local fixtures. They do not establish cross-platform release qualification, arbitrary upstream package compatibility, plugin authoring tooling or real-model generation quality. The full remaining requirements are tracked in [Product completion](09-product-completion.md).

Milestone verification passed on Linux: 93 runtime tests, four desktop model-profile tests, the generated API gate, and all 2,926 pinned upstream source/artifact/manifest hashes. Type checking and production builds passed. Ten distinct focused source-desktop scenarios passed; the five package/startup-recovery scenarios were rerun after the startup error-screen change. A fresh offline seed containing 123 core packages passed the real managed Electron installation/update/rejection/removal/restart scenario, including replacement Bash defaults, restoration of the base provider and retention of the user patch. The core inventory and managed installation screenshots were captured under `.artifacts/`. Release migration of older profile formats and cross-platform qualification are not established by these fresh-profile tests.
