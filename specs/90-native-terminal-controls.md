# Native terminal controls without conversation providers

**Status:** Qualified in source and independently installed Linux applications for the live operations and repair journeys below. This checkpoint succeeds [Persistent Host composition](89-persistent-host-composition.md); its prepared runtime is now superseded by [Terminal-only startup](91-terminal-only-startup.md). The full [Product completion](09-product-completion.md) goal remains active.

## User behavior

Native terminal creation, listing, naming, input, capture, command history, resizing, restart and closure do not enter through the selected Agent. Layout reads and writes also use the existing native application routes. Removing conversation providers can therefore leave these actions available while the existing terminal frame remains mounted. This does not make an invalid plugin composition bootable or preserve a terminal whose own provider is removed.

Terminal creation and layout controls pass their owning workspace directory explicitly. Native terminal listing also accepts that directory. Calls without a directory resolve the selected canonical Session header, using a live Session or the original Session Persistence provider. If neither supplies a directory, the call asks for an explicit directory instead of silently operating on the launch project. Ordinary Workspace navigation retains its default listing behavior.

When terminal-history storage is unavailable, a new shell still opens. Each affected terminal explains that new output cannot be saved until storage returns; a requested restore also explains that the shell starts without restored output or directory. Explicit history saving reports the missing provider. Layout saving remains available when its Settings provider exists. Missing Settings produces a readable layout error.

The original Cordis dependency lifetime restores history checkpointing when storage returns, including shells opened during the outage. Closing the application before recovery cannot make that unsaved output durable. No withdrawn provider is recreated to satisfy a save or shutdown request.

## Repair through Desktop Plugins

Native package health checks, configuration changes and workspace restart checks read activity directly from the original execution owners. They do not require the native conversation projection to be available. A running original Agent still blocks a restart even when the native projection plugin has been removed.

Desktop Plugins can apply a repaired Core configuration through the existing staged installation, Host health check, activation and rollback transaction. This restarts the application workspace with its normal process-lifetime consequences; it does not replay an interrupted model request. The original Loader, Gateway, runners, persistence and operation policies remain unchanged.

## Qualification

The shared source/installed scenarios withdraw Agents, Session Controller, Session Persistence, Settings and Storage Domain individually. They navigate away from the launch project, operate new and existing shells, verify the actual shell directory and process cleanup, retain canonical conversation history and text drafts, and recover uploads and live Plan controls. They repeat after application restart. Installed scenarios additionally repair the configuration through Desktop Plugins while the selected provider remains absent.

Service regressions cover history bindings created without Settings, JSON storage or Storage Domain, late-output persistence after restoration, optional versus explicit checkpointing, and activity from an original Agent that has no native conversation projection. The activity check holds a real model HTTP request and observes cancellation.

Nine source Electron scenarios pass: five provider-withdrawal journeys, original cross-workspace navigation, two layout scenarios and terminal output restoration. Eight independently installed scenarios pass: the same five provider journeys with configuration repair, original navigation, output restoration and the Core configuration editor's busy-work, conflict, rollback and startup-repair workflow. The installed provider scenarios reopen the actual installed application outside the checkout before repeating their exercises.

The implementation batch also passes sixteen distinct service cases: nine terminal-history cases, six native state/activity cases and one layout case. The desktop production build and typecheck, generated API check, 4,946 pinned Harness file checks and seven shell integration file checks pass. No new upstream compilation or full repository test run is claimed. Source and installed screenshots were reviewed, including narrow controls and unavailable-storage feedback.

The original terminal-create failure, cross-project inventory regression, test selector and picker corrections, narrow-pane capture correction and omitted-argument transport correction remain in `.artifacts/terminal-providers`. The final installed run encountered one upstream npm metadata connection timeout and subsequently completed through the existing installation behavior. No retry mechanism or test assertion was bypassed. The checkpoint records exact source, test, documentation and evidence hashes.

## Prepared runtime

The 225-package candidate passes offline installation and executable checks. All 5,355 packed files and 225 normalized manifests match the current build. Its seed inventory SHA-256 is `73f750d5a052a8aec72ff3f1d399e3e1bd7b3da54f174f13f0db122830e3bced`. It was promoted to `.desktop-build/runtime` and is now retained at `.desktop-build/runtime-before-terminal-startup`; the previous `a35fab8e` seed remains at `.desktop-build/runtime-before-native-terminal-controls`. The current prepared default is recorded in [Terminal-only startup](91-terminal-only-startup.md). The exact identities and qualification are retained in `.artifacts/terminal-providers/promotion.json` and `checkpoint.json`.

The intermediate `f0d0961e` seed differs from the final build's preload and remains unpromoted. The original installer reuses same-version existing profiles; this development seed promotion does not upgrade those installations. Public release remains separate work.

## Startup work addressed by the next checkpoint

This checkpoint addressed live native operations and repair. [Terminal-only startup](91-terminal-only-startup.md) now qualifies cold startup and page reload; the following records the earlier probe that established that work. At this checkpoint, the launcher required conversation services; native model initialization and startup selection open a conversation; the native Client initializes through Sessions; and the application frame waits for conversation state before mounting terminals.

Disabling only the Host Agents entry in the current default composition leaves thirteen enabled consumers waiting for missing services. The original activation audit correctly rejects that composition. Terminal-only startup needs an explicit valid original composition and removal of the native frame's actual conversation dependencies. Ignoring the audit, inventing substitute services or returning fictitious conversation state would not meet that requirement.

The startup probe also explicitly disables those thirteen consumer entries. That live Host composition passes the original activation audit. Starting the same fourteen-row patch from cold then fails Rove's launcher requirement for `agent`, `modules`, `dynamicModules` and `appTools`, before Client startup. `.artifacts/terminal-providers/startup-inventory.json` records the actual 124 Host entries, 49 Client graph rows, explicit patch and failure. This narrows the next work to real native startup and presentation dependencies; it does not establish a working terminal-only application.

Third-party provider implementations, other storage formats, process survival, non-Linux qualification, real-model creation quality and public release remain in the complete product plan.
