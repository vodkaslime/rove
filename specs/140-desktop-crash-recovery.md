# Desktop crash recovery

**Status:** Focused Linux source verification and independently installed local and remote crash journeys pass. The prepared alpha.9 default and the alpha.10-dev.5 release candidates are retained unchanged. Matching versioned and packaged delivery remains required.

## User outcome

After a desktop process is killed, reopening its saved remote project releases that desktop's abandoned terminal owners, restores its saved output and working directory in new shells, and restores its browser draft. Another connected desktop keeps its existing shells, draft and shared plugin interactions.

The remote Host and its plugins keep their original Harness lifetimes. Restarting the desktop does not restart that Host. Explicit Host restart still ends its processes and temporary execution state.

## Ownership and storage

The native window records its existing authenticated Host identity and window ID before the renderer can create remote resources. The existing pending-close journal stores no credentials. Live native owners are excluded from pending-cleanup presentation and execution. Following process loss, authenticated reconnection retires the abandoned owner through the original close operation. An acknowledgement lost in transit retains the record for retry. The operation cannot target a different Host process or another desktop's window.

The original Conversation input, snapshot store, localStorage keys and Session selection remain authoritative for text drafts. The native integration subscribes to the selected input's published draft. After its synchronous persistence mirror completes, a microtask requests Electron's existing `Session.flushStorageData()` for the requesting page's browser partition. Navigation changes the subscription; provider withdrawal removes it and drains the final flush. Native IPC retains the existing main-frame and window-ownership checks. No draft text crosses this IPC, and remote draft bytes remain on the desktop.

This requests prompt browser persistence instead of relying on Chromium's deferred storage commit. It does not claim that a keystroke still in flight during process termination, a failed browser write, or data lost by the operating system has been committed. Attachment drafts retain their existing IndexedDB transaction and recovery behavior.

## Reproduction and verification

The initial crash journey exposed an abandoned terminal owner after desktop process loss. Recording the native owner before activation corrects that path. The subsequent draft failure is retained in `.artifacts/remote-client-crash/native-third.log`: the selected Session ID is unchanged, but the restarted browser has no text-draft record. The second desktop retains its separate record.

A diagnostic run explicitly requesting Electron's storage flush before the same process kill passes the complete journey in 36.8 seconds. Its source and output are retained as `flush-experiment.spec.ts` and `flush-experiment.log`; this diagnosis is separate from qualification of the application correction.

The source candidate is copied independently under `.artifacts/remote-client-crash/source-candidate`, installs the frozen dependency graph offline, and builds its actual native and Client artifacts. The maintained crash test contains no test-only flush. Fifteen source desktop cases pass: fourteen cover remote process loss, normal disconnect/reconnect, offline close/retry, two independent desktops, Conversation/core-provider replacement and attachment drafts; a separate local journey preserves two unsent conversation drafts and prevents submitted text from reappearing after another process kill. The two cleanup-journal cases, application/test types and import/API checks also pass. Source recovery screenshots were reviewed.

The independent 234-package runtime is prepared at `.desktop-build/runtime-crash-recovery-source`. The same local draft journey passes through the installed application, and its recovery screenshot was reviewed. Its first setup attempt fails before application launch because the isolated checkout omits the unchanged example packages required by the fixture; adding those examples permits the complete retry. An earlier source attempt was stopped during Electron acquisition; subsequent runs use the existing identical Electron executable. All failures and passing results remain in `.artifacts/remote-client-crash/checkpoint.json` and its adjacent logs. Subsequent [dev.6 delivery](141-crash-recovery-delivery.md) verifies both local and remote crash journeys through independent installations, using installed Host/plugin dependencies and exact desktop application-path checks. Packaged delivery remains required.

The existing cleanup-journal tests verify authenticated retries, active-owner exclusion, changed forwarding addresses and process-loss recovery. The previous offline-close test's empty-file expectation is updated to check that the acknowledged closed owner is gone and no cleanup remains pending; a newly opened live window intentionally retains its own crash-recovery record.

## Remaining acceptance

1. Carry the correction into matching desktop, SDK and remote Host delivery; retain the preceding qualified and failed artifacts.
2. Verify packaged local/remote workflows, broader interruption timing and native macOS/Windows behavior.
3. Continue every remaining requirement in [Product completion](09-product-completion.md), including real-model quality, plugin compatibility and public distribution. This correction does not complete the full product goal.
