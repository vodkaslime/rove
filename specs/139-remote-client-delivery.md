# Remote client delivery

**Status:** Retained `0.1.0-alpha.10-dev.5` candidate with failed complete qualification. Current-source delivery continues in [Crash recovery delivery](141-crash-recovery-delivery.md), incorporating the subsequent correction. The prepared alpha.9 default remains unchanged.

## User outcome

An independently installed desktop can use the remote Host management, conversation deletion and independent-client workflows already verified in source. Two desktop profiles share Host plugins and conversations while retaining separate terminal presentation and drafts. Existing application-data import preserves shared legacy records and each desktop's output and directory history.

This candidate brings together [management closure](136-remote-management-closure.md), [remote conversation deletion](137-remote-conversation-deletion.md), [independent clients](138-remote-clients.md) and the subsequent history-import correction. It uses Harness's original runners, authorization, service composition, installer, locks and directory transactions. No additional execution or isolation mechanism is introduced.

## Required delivery

1. Build the desktop, runtime and standalone SDK with matching version metadata. Retain predecessors and failure evidence.
2. Prepare the matching offline runtime and remote Host; package that Host with the portable application and AppImage. Verify exact archive contents and hashes.
3. Exercise the shared multi-client management scenario through source and independently relocated packaged applications, alongside the closure, deletion and existing workspace regressions.
4. Qualify actual desktop and SDK upgrades from the prepared alpha.9 release and remote Host upgrades from the retained dev.4 package. Include original candidate rejection, activation rollback and repaired upgrade.
5. Run the complete configured release qualifier, review its results and rendered artifacts, and record the manual-download variant separately. No passing source subset or package build promotes the default.

## Starting evidence

The preceding dev.4 complete qualifier passes exact contents, remote Host upgrade/rollback, independent SDK consumption and 90 desktop cases. Its final default-profile two-window case times out while installing a predecessor plugin. A focused retry passes the unchanged full two-window journey in 5.0 minutes with the original deadlines. Both runs remain recorded in [Remote management delivery](135-remote-management-delivery.md); the failed full qualifier has not been rewritten as a pass.

The additional managed SSH scenario passes in 5.5 minutes in `.artifacts/remote-client-management/native-fifth.log`. It uses the retained multi-client dev.4 source candidate and separately prepared Host, not the earlier dev.4 release package. It covers competing package/core transactions, stale revisions, failed replacement, shared conversation deletion, removal and retained independent work. Initial native-focus and absent-configuration test failures remain retained.

The history-import regression fails against the old importer and passes with desktop identity included in the existing history key. All nineteen migration and terminal-history cases pass, including original interruption and provider-replacement behavior. Application and separate Host/Client test types, release test types and 5,058 imported source/artifact hashes pass at that source checkpoint. The separately compiled corrected desktop differs from the preceding native candidate only in `application-data-migration.js`; that correction was not inserted into already prepared artifacts.

## Prepared candidate and ongoing qualification

The matching 234-package offline runtime, standalone SDK and configured-update Linux x64 portable/AppImage packages are prepared under `.desktop-build/runtime-remote-clients-alpha10-dev5`, `.artifacts/remote-client-delivery/sdk` and `.desktop-build/packaging-remote-clients-alpha10-dev5`. Desktop archives and the bundled remote Host pass direct version, size and SHA-256 checks. The Host archive is `379063756` bytes with SHA-256 `dfa73126312d1a89481f11fd8b305a3e544ff872d3f199c5c877d55ec278aae6`. The update origin is a local qualification fixture, not a public update service.

The new [concurrent Agent scenario](138-remote-clients.md#concurrent-agents-and-generated-client-plugins) and two existing Client/panel regressions pass in source. These checks do not qualify the packaged applications. The first complete configured release command finishes with failure in `.artifacts/remote-client-delivery/qualification-first`. Exact contents, dev.4-to-dev.5 remote Host upgrade/rollback and alpha.9-to-dev.5 SDK consumption/upgrades pass. The source stage passes 26 desktop cases and fails the Wayland normal-window size assertion after a maximized restart; later stages do not run. Diagnostic native geometry shows that the compositor initially maximizes the test windows and completes its unmaximize resize asynchronously; `setBounds` alone does not establish the requested normal rectangle. The maintained scenario now waits for that transition, establishes the exact requested bounds and also waits for actual visible bounds after the final unmaximize. Both X11 and Wayland focused journeys and the test typecheck pass against unchanged application bytes and deadlines. Diagnostic copies and failed runs are retained outside maintained test discovery. The next complete configured run in `qualification-restoration-corrected` uses the original predecessors and 1440×900 compositor, but fails source/archive comparison on the subsequent desktop-integration README. Its report records that single packed-file difference. Both full runs remain failed; current implementation and documentation move together into dev.6. The separate manual-download package is prepared in `.desktop-build/packaging-remote-clients-alpha10-dev5-manual`. Staging and integrity verification pass for all five application/SDK release assets in `.artifacts/remote-client-delivery/manual-staged`; its complete desktop and SDK qualification remains required. The checkpoint records process handles, artifact metadata and retained failed runs. No default promotion or public release has occurred.

## Remaining product scope

This delivery does not complete broader concurrent Agent/generated-Client-plugin behavior, larger and slow client populations, cross-target Host acquisition, third-party compatibility, real-model creation/repair quality, public distribution, native macOS/Windows execution or every remaining requirement in [Product completion](09-product-completion.md). Those requirements remain active independently of this candidate's qualification.

Subsequent [desktop crash recovery](140-desktop-crash-recovery.md) source changes are being qualified independently. They are absent from these retained dev.5 application/SDK/Host artifacts and require fresh matching delivery.
