# Native Client contributions

`@rove/desktop-client` is an ordinary Host/Client package in the desktop profile. Its Host entry contributes the Client package to Harness's original module graph. The Client entry restores the native remembered conversation through the original Session controller, provides Rove's application service, and owns live package-failure reporting.

The original Loader's readiness condition supplies the initial diagnostic snapshot. Later Fiber status events keep missing-provider and activation-failure messages current. A pending package lists its missing services while the workspace stays usable; supplying its provider activates it and clears the message. Only entry-owner Fibers contribute package status, so optional child injections do not overwrite their owner's diagnostics.

The package mounts Harness's original locale plugin after installing the native conversation-selection observer. Its Host half registers the original durable `locale` settings section; its Client half owns language selection, dictionaries, the General settings row, document language and extension-language fallback. Native resource preparation preloads that original factory and the package materializes it through `ClientModuleSystem`. There is no second locale runtime or bypass of the Client bundle purity check.

At cold startup the native carrier supplies the remembered Session identity without opening a conversation. The package registers its selection observer before providing Locale to the original Workspace navigation. Selection is restored through the original Sessions service during the first ready list notification, preventing empty-selection navigation from creating an unwanted conversation. Provider reactivation reads the current native selection; a persisted child remains selected when it belongs to that parent. A terminal-only composition returns no Session identity and retains Locale independently of conversation providers.

Initial selection completes before the package provides Locale. Original Layout and Workspace plugins depend on Locale, so their default navigation follows the native restoration through Cordis service dependencies. The native remembered parent takes precedence over a different browser selection, including an explicit new-conversation recovery. A selected child of the same native parent is retained. No separate readiness scheduler or navigation coordinator is added.

Native Session and Locale contributions live in a dependency Fiber beneath this package. Its parent retains the native Host-provider restoration subscription. When the Host's original Session Controller becomes usable again, the package remounts the enabled original Client Session entry through its Loader, reopening its original history and control streams. A disabled or absent original entry stays disabled or absent, preserving configured alternative providers. The original stream failure and retry contracts are unchanged. See [Host provider lifetimes](../../specs/88-host-provider-lifetimes.md) for verification and remaining limits.

The browser entry uses Harness's complete `AppWebEntry` kernel to create the Context and Loader, load the Host-generated graph, and mount its `uiRenderer` provider. The desktop constructs the entry before its first native status request, keeping one original BootPage mounted through native preparation and Client loading; `run()` still waits for native bootstrap delivery. Only actual installation/update controls and failure recovery use native React surfaces. Native delivery only supplies bootstrap rows, script URLs and Connection transport hooks. The package does not enumerate startup packages or own the application Context's disposal. Native shutdown drains the original inspection publisher before the kernel disposes its Context and the Host transport closes.

When the native carrier reports another page's departure, a Cordis-owned subscription asks the original `cordisInspect` registry to `publish()` its manifest again. The subscription follows that service's availability and disposal. The Host still stores one complete Client manifest; differing concurrent compositions remain part of [workspace-window qualification](../../specs/119-workspace-windows.md).

See [Application composition](../../specs/84-application-composition.md) for qualification and remaining core-provider work.

Native shutdown first awaits the ordinary Cordis `rove/client-flush` event while
Remote providers remain live. The editor contributes its existing automatic save
queues; it retains manual drafts. Kernel teardown and Host release follow this
persistence step. Native window close and quit respect existing beforeunload
guards before teardown. Editor recovery also uses the original native browser
flush through an optional `roveEditor` injection in desktop integration, alongside
Conversation draft persistence. See [Document saves and crash recovery](../../specs/240-document-save-and-crash-recovery.md).
