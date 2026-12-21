# Saved module installation recovery

## Product behavior

Installing a reviewed module replaces its manifest, Host source and Client source as one directory. Auxiliary files remain in the replacement and the previous complete directory remains in `.rove/module-history`. Creating an application template uses the same file transaction. Runtime activation starts after the file transaction releases its lock.

After an interrupted installation, the next module file operation reconciles the actual directory with the reviewed source:

| Recovered files | Draft | Module |
| --- | --- | --- |
| Original files, or no files for a new module | Pending, ready for another review | Previous saved enablement remains |
| Complete replacement | Applied | Disabled until explicitly enabled |
| Files that match neither version, or unreadable installed source | Failed when the original draft still matches | Disabled; user edits and backups remain |

Recovery never evaluates generated source. Original startup behavior remains: unchanged enabled application templates can reopen, while custom modules require explicit activation. A recovered replacement template is disabled too. The module card explains recovery, **Review source** shows the saved files, and **Enable** uses the original Harness runner and Client activation flow. Draft review and history retain the recovery outcome and available backup path. Module notices survive another restart and clear after an explicit successful preparation/activation; historical draft notices remain part of the installation record.

Recovery does not overwrite an edited or dismissed draft. It reports that mismatch through Host diagnostics and preserves the current draft bytes. A source conflict retains the installed files and history so the agent or user can inspect them and propose an update against the current digest.

## Original transaction ownership

`scripts/import-harness-desktop.mjs` extracts `DesktopProjectManager.recover`, `activate`, its PID-owned `withLock` and their original helpers from the pinned Harness source using the TypeScript AST. The generated `@rove/harness-desktop/directory-transaction` subpath adapts visibility, path/hook types and diagnostic prefixes. Directory renames, journal transitions, rollback, owner recording and stale-process checks remain the original implementations. The imported source and JavaScript/declarations participate in the existing hash verifier.

Rove's `ModuleFileTransactions` supplies module paths and a small operation receipt. Each operation owns `.rove/module-transactions/<uuid>/operation.json`, its original `pending.json` journal and staging directory. The receipt records the module, base and replacement digests, and optional reviewed draft identity/digest before staging begins. The original lock is shared by module file writers in one workspace. A local promise queue keeps app state polling from contending with its own short disk operations.

The original transaction moves the old module to a uniquely named history directory and activates the staged directory. Its completion hook atomically records the applied draft through Harness's `writeFileAtomic`. Recovery first uses the original journal, then compares actual source digests and settles the application draft and disabled preference. Cleanup removes staging first, then the receipt, and finally the empty transaction directory, so interruption cannot discard the receipt while staging remains. A recovery report is retained in `.rove/module-history/<name>-<uuid>.recovery.json` before the completed operation directory is removed. An interrupted receipt creation can be discarded only when its directory contains no files except the original atomic writer's recognizable temporary files.

Plugin execution and disposal stay outside the disk lock. A recovered live module stops through Harness after reconciliation; its cooperative disposer can read module files without waiting for the lock held by its own caller. Shutdown drains accepted file work and closes the file queue. A failed Host activation still leaves the installed source available for repair; it does not reinterpret runtime failure as a failed directory replacement.

## Failure boundaries

A living or ambiguous lock owner is refused. Recovery reclaims a lock only through Harness's original dead-owner check. Corrupt receipts or journals report their retained paths and stop recovery without deleting source. Repair requires inspecting those records and files; Rove does not guess a transaction from an unreadable journal or remove an ambiguous lock.

This is process-interruption recovery using the original filesystem transaction. Harness's journal uses synchronous JSON writes and its atomic file writer explicitly excludes fsync durability. Sudden power loss, a truncated journal and storage failure are not covered by a stronger durability promise. Cross-process filesystem locking does not establish support for multiple concurrent workspace Hosts. Temporary runtime versions and plugin memory remain process-local.

## Verification

`module-recovery.test.ts` starts a real runtime child, pauses inside actual filesystem operations and sends SIGKILL. Checkpoints cover receipt creation, partial staging, the prepared journal, both directory moves, draft status replacement journal removal and final receipt cleanup. Tests inspect both source halves, auxiliary files, backups, draft outcome, stopped runtime, idempotent restart and retry. Additional scenarios cover completion-hook write failure and rollback, live/stale/ambiguous locks, malformed records, unknown files, external source/draft edits, template creation, cooperative disposal and closed file queues.

`module-recovery-scenarios.ts` shares source and independently installed Electron coverage. It opens a crashed workspace, reviews both source halves and backups, restarts with the recovery notice retained, explicitly enables and interacts with the Client, then retries a rolled-back draft through **Install and run**. Existing project-module promotion, repair, restart and package-manager transactions remain required regressions.

Linux qualification passed all 265 repository tests, typechecking, production builds and the generated API gate. The 24 new recovery scenarios passed; source Electron recovery and existing saved Client workflows passed. A fresh 200-package installed runtime passed recovery, module export/install and registry transaction regressions. The prepared runtime artifacts match the current source build. Two independent upstream builds reproduce all 4,289 imported files with zero differences in `.artifacts/harness-rebuild-tBcszu/report.json`. Source and installed screenshots were reviewed; `.artifacts/module-recovery-checkpoint.json` records local evidence. Application installers, cross-platform qualification, arbitrary old-source migration, real-model authoring quality and the full [product completion plan](09-product-completion.md) remain open.
