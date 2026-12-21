# Persistent Host composition and withdrawal shutdown

**Status:** Qualified in source and independently installed Linux applications for the journeys below, succeeding [Host provider lifetimes](88-host-provider-lifetimes.md). Its successor [Native terminal controls](90-native-terminal-controls.md) is the current prepared default. The full [Product completion](09-product-completion.md) goal remains active.

## Persisted configuration

The original profile patch can replace Settings, Credentials, JSON storage, Storage Domain, Session Persistence, Session Controller, Agents and LLM together under different Loader entry IDs. The qualified configuration retains their original implementations and deployment paths. The managed application saves and activates this configuration through the original Core configuration transaction; source launches read the saved overlay on restart.

Conversation identity, canonical history, unsent text, saved split layout and terminal output remain owned by their existing providers. Restoring the default entries reads the same data. Restart starts fresh shells and restores display history; it does not preserve processes or replay shell commands.

## Active work

Withdrawing Session Controller, Agents or LLM while a model request is active cancels that request through the original Agent lifecycle. Native terminal input remains available. Restoring the providers reopens the canonical conversation and original Client subscriptions without resubmitting the interrupted task. A subsequent explicit submission can upload a file, receive a new reply and operate live Plan controls.

The desktop scenarios hold actual HTTP responses, require the provider connection to close, verify that the busy controls clear, and count requests through repeated replacements and application restart. The alternate owners use the original implementations; these checks do not establish third-party provider semantics or uninterrupted Agent execution.

## Closing while a provider is absent

Native runtime shutdown closes the Agent and module adapters only when they still exist. Original dependency withdrawal may already have removed them. The root Cordis Context remains responsible for disposing the complete remaining tree.

Terminal history reports unavailable storage on each retained terminal. Explicit save and retry still fail while storage is absent. Shutdown checkpoints an available history provider and drains the original Context without recreating a withdrawn provider. When storage returns, normal checkpointing saves the retained terminal output and clears its warning. Output produced while storage is unavailable cannot be promised durable if the application closes before recovery.

Native conversation errors preserve their failure details while removing Electron's IPC method wrapper. Missing conversation services explain that the required plugins must be restored and that terminals remain usable.

An installed Agents-withdrawal check exposed a native state-read race: draft loading yielded while its conversation providers were being removed, then the projection dereferenced the absent Agent. Native reads now capture the original conversation providers, verify their Cordis identities after selection and draft loading, and synchronously collect the projection under the same initiating Agent. A changed provider or Agent refuses the stale read. Other draft failures retain their actual errors. Selection also verifies its owners before notifying the Client. This uses existing service identity and initiator scope; it adds no lifecycle engine or automatic request retry.

Withdrawing the original Settings provider leaves the current conversation service available. That case reports unavailable terminal persistence without a false conversation failure. Warnings follow the actual affected services.

## Evidence and limits

Eight runtime shutdown cases cover every provider above. The pre-fix implementation fails for Session Persistence and Agents by calling a missing native adapter's `shutdown`. Nineteen runtime cases now pass across shutdown, idle replacement and active cancellation. Six terminal-history tests and one layout test pass, including unavailable-storage refusal and recovery.

Five native state regression cases pass with actual desktop composition: Agents and Session Controller withdrawal during draft loading, provider replacement during selection, another project's selection during a read, and preservation of an unrelated draft-read error. The previous installed candidate passed eight of nine scenarios and failed its stderr audit on `Cannot read properties of undefined`; it was not promoted. The assertion remains in the final qualification.

All nine source Electron scenarios pass against the final build: three active-request replacements, four shutdowns with a provider absent, combined persisted composition and terminal output restoration. Closing tests check the native application's exit and the actual shell PID's disappearance. The earlier Settings assertion was corrected to reflect its still-available conversation service. Earlier failures remain in the logs. Normal, narrow, persisted-composition and unavailable-storage screenshots were reviewed and are retained under `.artifacts/host-profile` and `.artifacts/host-composition`.

All nine independently installed scenarios pass against the final candidate, including provider-absent shutdown, storage warnings, readable failures and terminal output restoration. Host composition journeys repeat after reopening the actual installed application outside the checkout. The five native state regression cases, desktop production build and desktop typecheck also pass. The unchanged Harness import manifest retains the preceding qualified 4,946-file baseline; this correction changes no imported implementation and claims no new upstream compilation or full repository test run.

Active-withdrawal Diagnostics are captured separately. Each of the three source and installed scenarios reports the original projection-cache warning when a cancelled turn's write reaches a closed Session handle; the same warning is retained in the product. The original cache explicitly treats these writes as fail-soft and permits a later write to repair it. Canonical history, explicit continuation and live Plan recovery are verified; the scenario does not claim zero warnings or unchanged cache freshness during withdrawal. The installed audit accepts only that exact warning for the current Session and rejects other diagnostics. The six source snapshots pass the corresponding captured-output audit.

Broader third-party implementations, other storage backends and migration between their data formats, cross-version compatibility, non-Linux behavior, real-model quality and public distribution remain open. This checkpoint uses the original Loader, service dependencies, persistence, routing and operation policies throughout.

Retained terminal input, display and closure are qualified while conversation providers are absent. New terminal creation, native layout reads and other Agent-scoped controls still depend on a current conversation owner. This checkpoint does not qualify a complete terminal-only startup or every native action with those providers disabled.

[Native terminal controls](90-native-terminal-controls.md) extends this checkpoint with independent native creation and layout operations, explicit project ownership, storage-absent shell binding and configuration repair. Its qualification status and remaining cold-start work are recorded there.

## Prepared runtime

This checkpoint's 225-package runtime passed offline preparation and executable startup. All 5,353 packed files and 225 normalized manifests matched that build. Its seed inventory SHA-256 is `a35fab8e42721ad497557daee9defa40f103da3587955ab0fb49c0447821f369`. It is retained at `.desktop-build/runtime-before-native-terminal-controls`; the preceding `c9f68584` seed remains at `.desktop-build/runtime-before-persistent-host-composition`. Evidence, scope, failures and source hashes are recorded in `.artifacts/host-profile/checkpoint.json`, with the historical promotion in `promotion.json` beside it. The successor above owns the current default.

The earlier `4396b0fd` candidate remains unpromoted after its eight-pass/one-failure installed run. The original installer reuses same-version existing profiles; promotion of this development seed does not upgrade those installations. Public release and the remaining product requirements remain open.
