# Stateful Host provider lifetimes

**Status:** The original-provider replacement journeys below are qualified in source and independently installed Linux applications. Their qualified runtime is the prepared default. Broader third-party composition and the full [Product completion](09-product-completion.md) scope remain open.

## Ownership

Rove continues to use the original Loader, dependency Fibers, Session Controller, Agent registry, model adapter, Settings and storage providers. Provider withdrawal may dispose its dependent Agents and cancel their work. Reopening a conversation uses its canonical Session identity; restoring a provider never retries a cancelled model request automatically.

The native model catalog and in-memory credentials belong to the model service. The original pi-ai plugin retains its own LLM dependency and can reactivate against a replacement LLM provider without discarding that native configuration. The native Agent adapter releases its binding when the exact original Agent is disposed, so a subsequent selection resolves the current owner instead of using a released Agent.

The native Session display service retains the selected ID and display documents. Its original query helpers live in a dependency Fiber and are replaced with their providers. Losing a query provider must not manufacture a different selected conversation. Canonical logs, writer leases, routing and reconstruction remain original Harness responsibilities.

The original File Upload resolver registration uses a plain registration object for disposer identity. Cordis service tracing can rebind a stored callable; comparing that traced callback to the original callback left the resolver registered after Session Controller disposal. The importer records this correction in the original TypeScript and both compiled faces. The single-resolver contract and original cold-Session resolution are unchanged.

## Native terminal and persistence integration

Native pipe requests originate outside Agent execution. Original Remotes resolve explicit owners. Long-lived carrier stream reads do not enter an Agent registry boundary: otherwise registry withdrawal waits for unrelated transport reads to drain, preventing the same carrier from restoring it. Native operations that execute in a selected Agent still establish the original initiator explicitly.

User operations on an existing terminal validate the terminal ID and native-page ownership without requiring a live Agent. This includes input, resize, capture, command observations, rename and close. The original model-facing terminal-input permission path is unchanged.

Workspace layout registration follows the Settings provider lifetime. Native terminal bindings retain their project and saved-tab identities, while original dependency Fibers own each generation of storage-domain handles, timers and subscriptions. Restoration opens current domain handles and checkpoints the retained shells. An explicit bind, retry or checkpoint awaits that Fiber; it cannot silently report a successful save while a replacement is still opening. Process survival across application exit remains separate unfinished work.

The native projection refreshes after its original conversation dependencies settle. Reading or selecting a conversation requires the Session Controller; a temporarily missing desktop controller cannot accidentally switch to the standalone Agent creation path. Successful refresh clears a prior native projection error.

After a Host Session Controller generation has been replaced, the native carrier notifies the ordinary native Client package. That package remounts the enabled original Client Session entry through the original Loader. Its normal dependency teardown and reactivation rebuild history/control streams, Session scopes, Locale and native presentation. The carrier subscription remains in the package's parent scope so dependent Session teardown cannot remove the recovery listener. A configured absent or disabled original Client entry is left alone. This changes no stream retry contract, adds no Session registry and does not automatically resubmit work.

Native shutdown keeps the Host transport available while admitted selection writes settle and the original Client kernel disposes. The application stopping flag does not mean that existing Client streams have closed. Only completion of that drain releases the Host reference; repeated quit requests still join the same shutdown. Package and workspace mutations retain their existing admission checks.

## Verification

- Eleven runtime scenarios cover two idle withdrawal/restoration cycles for Settings, Credentials, JSON storage, Storage Domain, Session Persistence, Session Controller, Agents and LLM, plus active request cancellation for Session Controller, Agents and LLM. They retain selection, history and native model configuration, close the cancelled HTTP request and require explicit continuation without replay.
- Thirty-eight focused runtime regressions, followed by the three active-request scenarios, pass. Sixteen desktop service tests cover provider replacement, separate projects' layouts/output/directories, original migration transactions, process interruption and preferences. The 32-test CLI suite passes.
- Eight source Electron scenarios install a test-only strict Remote through an original Include. They repeatedly disable each actual Host entry, mount its original implementation under another Loader owner, and restore the original entry. Real shells, shell variables, unsaved splits, text drafts and canonical conversation IDs survive. File upload, a new rendered assistant reply and live Plan controls work after restoration. Each journey repeats after restarting the application.
- The final source build passes 15 Electron scenarios: those eight Host cases, four Client core-provider cases, Plan/Goal, original Workspace navigation and repeated quit with an admitted settings write. The shutdown regression explicitly reads an existing original control stream after quit starts while the selection write remains blocked; the pre-fix carrier rejects it as unavailable. Both that regression and the earlier post-restoration shutdown failure are retained in the evidence.
- All 16 independently installed scenarios pass: eight Host replacements, three attachment journeys, the complete 32-test CLI suite, package installation/update/incompatible-update recovery/removal, saved model routes, Plan/Goal and terminal output restoration. Host fixtures are installed through the original package manager after deleting their author source. Each Host journey restarts the installed application outside the checkout and repeats the exercise. Normal and narrow source/installed Session Controller screenshots were reviewed.
- The application build, desktop typecheck and generated API gate pass. The importer reproduces all 4,946 recorded files from both retained independent upstream builds, with zero differences. The rebuild driver now carries the new importer helper into independent candidates. No new upstream compilation is claimed.

Local logs and screenshots are under `.artifacts/host-composition`. The two-import comparison is `reimport-6hbh1796/report.json` there. Earlier failing experiments are retained alongside passing runs.

## Remaining qualification and behavior

The original Client control stream terminates when its strict Session Remote is withdrawn or its provider is unavailable. Preliminary source checks accepted a subsequent provider request without awaiting its new rendered reply; stronger checks exposed a terminated Client subscription. Those earlier eight passing scenarios do not establish complete recovery. The native Client remount above now passes the complete strengthened source matrix, including the new assistant reply and live Plan projection after replacement and again after restart. Expected upstream withdrawal diagnostics remain visible; other browser errors fail the scenarios. The native shutdown failure is fixed by retaining transport through the Client drain; its diagnostic remains an unexpected error in the scenarios.

The alternate owners above run the original implementations; they do not prove arbitrary third-party service compatibility. At this checkpoint, persisted alternative startup composition and active-request desktop qualification remained open. The successor [Persistent Host composition and withdrawal shutdown](89-persistent-host-composition.md) records their subsequent evidence and current prepared runtime. No uninterrupted Agent execution, transfer of ephemeral plugin state, real-provider model quality, non-Linux qualification or public release is claimed.

## Prepared runtime

This checkpoint's 225-package runtime passed offline preparation and executable startup checks. All 5,351 packed files and 225 normalized manifests matched the source/build. Its promotion retained the Saved CLI models predecessor at `.desktop-build/runtime-before-host-lifetimes`. The seed inventory SHA-256 is `c9f68584018584f0231eb16f775543486064fb202d97531fc01328efa1eb8bb1`. Evidence and source hashes are recorded in `.artifacts/host-composition/checkpoint.json`, with its historical promotion in `promotion.json` beside it. The successor above records the current default and this seed's retained path.

The original installer reuses same-version installations. Promoting this development seed qualifies new installations and does not upgrade existing same-version profiles. Earlier failed and weaker checks remain in the evidence; the final qualified source and installed logs own the completed acceptance claims. No full repository suite or new upstream compilation is claimed for this checkpoint.
