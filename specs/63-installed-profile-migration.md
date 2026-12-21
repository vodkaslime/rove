# Installed profiles and user preset upgrades

## Release ownership

Rove `0.1.0-alpha.2` reconciles earlier desktop installations through Harness's original `DesktopProjectManager`. The application version, core package seed and installed CLI/Desktop packages remain one release. Plugin resolution, offline installation, locking, integrity verification, health checks, activation journal and rollback retain their original owners.

The importer supplies optional application hooks for recognizing a known predecessor, reading its verified plugin inventory and preparing application files in staging. Known earlier formats include the former `@rove/harness-*` core identities and the desktop-only built-in bundle prefix. The detector also handles these earlier development formats when their version happens to match the incoming seed. Ordinary current profiles retain the original same-version fast path.

## Desktop profile migration

Migration verifies the predecessor's original core-package descriptor and archive hashes, reserved profile manifest, core dependency mappings, bundle list and installed plugin records. The original inspector validates each installed plugin. A plugin declaring former runtime dependencies is refused with an instruction to rebuild its source using `rove-create-plugin migrate`; its compiled output is never renamed or treated as compatible by inference.

The new seed owns the generated workspace and build policy. Compatible installed plugins are reinstalled at their exact versions through the original offline transaction. Application preparation copies local profile sources and assets into staging, excludes generated metadata and dependency trees, and refuses linked or special files. Cordis entry names in the staged `cordis.patch.yml` use the same YAML migration as the standalone SDK. Comments and unevaluated `!!js` expressions remain intact.

Each migration retains the previous manifest, workspace policy, patch and prior migration report under a new `migration-backups/pre-canonical-*` directory. `rove-profile-migration.json` identifies that backup, both releases and changed files. Later plugin transactions preserve local files, reports and backups; a subsequent legacy configuration edit receives a separate backup.

The original health check boots the complete staged Host before activation. A missing dependency or failed local plugin rejects the candidate and leaves the active installation unchanged. Custom JavaScript source is copied verbatim: an import of a former package can require author repair before the new Host will boot. Package-management staging is not an automatic source-code migration command.

## User preset generations

Writable presets now live in `agent-presets-v2` beside the settings document. A standalone runtime uses `.rove/agent-presets-v2` unless given another settings path. Before opening its first session, Rove copies an existing `agent-presets` tree into a sibling temporary directory, migrates Cordis YAML entries, writes `rove-migration.json`, and atomically publishes the new generation. Native model configuration precedes this operation. Installer health probes do not start a session or migrate presets.

The old directory is retained unchanged because it is outside the installed profile's rollback transaction. An existing new generation is never overwritten from the old one: edits and deletions made after upgrade survive restart. Concurrent startup uses the published complete generation; failed copies remove their temporary directory and can be retried after the source is repaired.

Invalid YAML and unsupported dynamic configuration remain unchanged with warnings, allowing unrelated valid presets to migrate. Known legacy package references in custom source, instructions and configuration strings are retained and reported for review. Initial migration warnings also enter the existing Host diagnostics. Arbitrary JavaScript imports, computed references, custom registration code and binary plugins are not automatically converted. The source-workspace command remains available for rebuilding an independently authored plugin.

## Verification

Focused tests cover predecessor detection, original archive verification, incompatible plugin diagnostics, repeated backups, source retention, linked-file refusal, invalid presets, failed-copy repair, concurrent publication and protection of later user edits. The real cold Host test proves that native configuration precedes preset migration and that installer probes do not wake saved sessions or reminders.

`tests/profile-upgrade-managed.spec.ts` launches an actual managed installation built from the retained pre-canonical source. It creates a saved model, copied full Workspace preset, conversation, saved note module and compatible registry plugin with that old application. A local source that imports an old package makes the new candidate fail its real health check; the test verifies unchanged active metadata and reopens the old app. After source repair, it verifies the new release, original preset retention, migrated preset tool execution, model and conversation recovery, module source, plugin contributions, local assets, backups, later plugin removal and another restart.

With [stable saved model routes](66-saved-model-routing.md), earlier shared-route histories require an explicit model choice because they do not identify a saved endpoint. The upgrade scenario now verifies the original unavailable-model block and selects the saved connection through the original menu before continuing. This flow passed against the 201-package routing checkpoint; migration does not infer a historical endpoint or rewrite canonical model requests.

Run that qualification with a built predecessor and its prepared runtime:

```sh
ROVE_LEGACY_SOURCE=/absolute/path/to/pre-canonical-checkout pnpm exec playwright test --config tests/managed.config.ts tests/profile-upgrade-managed.spec.ts
```

The fixture requires both `apps/desktop` build outputs and `.desktop-build/runtime`. Its registry keeps one origin across both app versions so the original offline package restoration remains real. Without an explicit predecessor the test is reported as skipped. The locally qualified predecessor is reconstructed from retained source, not a publicly released installer; hosted previous-release artifact qualification remains outstanding.

## Remaining scope

This migration does not rewrite saved dynamic-module source or retain a process-local runtime registry across restart. The qualification proves that an existing saved note module survives this upgrade; arbitrary historical generated modules and installed module exports need separate coverage. Public installers and updates, signed predecessor artifacts, cross-platform qualification, binary-only legacy plugins, automatic migration of arbitrary preset source and the wider [product completion plan](09-product-completion.md) remain open.

The Linux checkpoint passed typechecking, production builds, all 241 repository tests (203 runtime, 18 CLI, 17 desktop Host and three SDK parser tests), standalone SDK creation/migration, and the real previous-installation scenario against the final 200-package seed. Source Electron regressions passed preset management, external subagents, LSP and MCP. Installed regressions passed presets, independent Client authoring/discovery, registry update/rejection/removal, and final MCP and previous-installation upgrade flows. Screenshots were reviewed. Two fresh offline Harness builds reproduce all 4,286 active import hashes with no differences. The `alpha.2` SDK archive is retained locally; no public release is implied.
