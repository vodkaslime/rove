# Terminal context in child conversations

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. This runtime is retained as the predecessor of the [model-migration checkpoint](98-native-model-migration.md). The full [product completion plan](09-product-completion.md) remains active.

## User workflow

Open a continuable child conversation, then use **Attach screen**, **Attach selection**, or **Attach command** in the terminal. The captured text appears in that child's composer with its terminal, timestamp, directory provenance and command metadata. Send it alone, with text, or with images. Queue and immediate guidance retain the original child input behavior. Captures are bounded, immutable historical evidence; sending them never executes their contents.

An asynchronous capture belongs to the conversation selected when capture began. Switching to the parent while capture is pending does not redirect the result or replace the parent's draft. Failed submission retains text, images and captures for correction. One-shot records refuse capture input, and an unavailable parent prevents submission. Generic child files remain unsupported by the original contract.

Submitted captures persist in canonical child history and use the existing terminal-context cards. The original compact transcript can fold context into the turn's process disclosure; Normal transcript shows the cards directly. Reading history does not activate a child. Sending a new capture cold-continues through its durable direct-parent address. Unsent captures remain memory-only, as in ordinary conversations.

## Original ownership and native integration

`App.tsx` selects the displayed child's ID for capture attachment while keeping native state and module controls attached to the ordinary parent. The existing native Conversation carrier retains the original `beginSubmission`, image serialization and pending-submission retirement. Only submissions containing native captures use the added native child address; other child inputs retain the original Remote path.

`apps/desktop/electron/subagent-input.ts` validates the native payload with the original strict `subagents/prompt` codec and the existing capture validator. It checks nonempty IDs and equality between the addressed child and the submission owner. Images use the original attachment admission service. The helper calls Harness's exported `queueHostSubagentPrompt` or `steerHostSubagentPrompt`, preserving the original request ID and attaching validated capture metadata as native user provenance. The original continuation manager retains exact live-parent authorization, one-shot refusal, model-image checks, cancellation cutoff, locks, parent admission holds and cold residency.

The existing pre-step contribution expands claimed capture metadata for children as well as ordinary conversations. It retains the original hook decision and emits source-attributed `rove-terminal-context` notices. Historical notices are not re-expanded. Capture-only child input contains no fabricated user text. Ordinary Session admission, including its empty-message refusal, remains unchanged.

Native invocation forwards the Host request's abort signal to child admission. The existing Electron native carrier still owns delivery; this change does not add a second transport cancellation protocol. No imported Harness implementation, general Remote schema, dependency, lockfile, scheduler or persistence engine changes.

## Verification and remaining work

`apps/desktop/test/subagent-input.test.ts` exercises original AgentLoop delegation, real PTY evidence retained after terminal closure, exact source/request identity, wrong-parent and mismatched-address refusal, malformed captures and attachments, cancellation before submission and after original image persistence, one-shot refusal, unavailable-parent recovery and cold continuation. It verifies empty user content for capture-only input and absence of duplicated historical notices.

`tests/subagent-terminal-scenarios.ts` shares the real Electron workflow across source, installed and packaged entry points. It delays a real native capture response across parent navigation, retains the parent's draft, sends mixed images and captured text, selects actual terminal cells, sends capture-only input, queues and edits command evidence, steers screen evidence, refuses one-shot input, reopens history and cold-continues. A separate scenario verifies image-capability refusal and complete draft recovery.

Retained evidence is under `.artifacts/child-terminal`. The baseline fails because the previous parent-only guard prevents capture from starting. Initial test corrections use the original Ctrl+Enter alternate busy action and Normal transcript for visible context-card assertions. The existing parent-context regressions also now await the native startup boundary before inspecting the workspace, including after restart. Their earlier failures show the loading page. No product behavior was changed to make those controls differ from Harness.

Ten distinct source, eight independently installed and three packaged Electron scenarios pass across focused runs. They cover the new child journeys, ordinary attachments and queue editing, original parent terminal context, child images, the complete registry installation/update/rejection/removal workflow and actual AppImage extraction-mode launch with Chromium sandboxing. All 70 desktop service cases and 11 related runtime cases pass, along with desktop build/typecheck, strict new-test compilation and the API/import/shell gates. No full repository test run or fresh upstream compilation is claimed.

All 4,946 Harness imports are unchanged from the preceding qualified checkpoint and pass their hash gate. The prepared and packaged seeds match 225 packages, 5,367 non-manifest files and 225 normalized manifests. Third-party package versions are unchanged. All 795 portable-archive files match the unpacked application. Source, independently installed, packaged and AppImage screenshots were reviewed. Source/evidence hashes and retained failures are recorded in `.artifacts/child-terminal/checkpoint.json`.

## Local artifacts

This checkpoint remains at `.desktop-build/runtime-child-terminal` and `.desktop-build/runtime-before-model-migration`, with seed SHA-256 `24c6cc7945177c530d98edaaacc07e897ece474e7835eac56dcce13038fa8266`. The current prepared default is recorded in [Move native profiles to Models](98-native-model-migration.md). The previous child-image runtime is retained at `.desktop-build/runtime-before-child-terminal`, with seed SHA-256 `03673b3989e862e223b23994f3a4cde0a13b499179740f062fa82166c60cda54`.

Matching artifacts are under `.desktop-build/packaging-child-terminal/`:

- `linux-unpacked/rove`
- `rove-0.1.0-alpha.2-linux-x86_64.AppImage`
- `rove-0.1.0-alpha.2-linux-x64.tar.gz`
- `release.json` and `SHA256SUMS`

The original installer reuses existing same-version profiles. This local promotion neither upgrades those profiles nor publishes a release. Real-model quality, generic child files, durable unsent drafts, direct child Client activation, public distribution and all other [product completion](09-product-completion.md) requirements remain open.
