# Durable attachment drafts

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. This runtime is retained as the predecessor of [Terminal page reconnection](103-terminal-page-reconnection.md), which supplies the prepared default. The full [product completion plan](09-product-completion.md) stays active.

## User workflow

Unsent images, files and terminal captures reopen in their original conversation after a page reload or application restart. Preserve their order, names, MIME types and exact bytes. Restoration must not submit a message or invoke a model. Existing text drafts remain owned by the original Conversation store.

Interrupted or failed file uploads should restore from the selected file's bytes and use the original uploader again. A receipt from the previous Host is not a continuation capability. Child files must still stage under their exact ordinary parent, without activating the child during upload.

Explicit removal and observed submission retire the saved draft. Pending submission identity must be reconciled with the original queue and canonical history before offering recovered attachments again. Late persistence, upload or restoration completions must not revive a removed draft or move it to another conversation. Native provider withdrawal should retain saved captures for restoration when the provider returns.

## Ownership

Extend the original Conversation attachment controller with browser-profile persistence for its draft objects. IndexedDB can retain browser File objects without converting large binary input to localStorage JSON. This is draft persistence, not an upload receipt registry, attachment admission path or model-visible store. The original FileUploads service, receipt checks, attachment storage, submission identity and canonical history remain authoritative.

Terminal captures retain their existing native carrier and validation. Their draft payloads share the Conversation persistence owner; they do not become synthetic uploaded files. Original Cordis effects own subscriptions and disposal, and native shutdown drains admitted persistence work with the existing Client teardown.

Persistence failures must remain visible and retryable while retaining the live draft. A failed save must not claim restart durability. Corrupt records must be reported and retained for explicit recovery instead of silently replacing them. Browser profiles remain independent; this feature does not synchronize drafts between devices.

## Qualification workflows

- Mixed text, images, binary/empty files and terminal captures across reload and full restart, including ordinary and continuable child conversations.
- Drafts in multiple conversations and projects, exact ownership and navigation during upload or restoration.
- Removal and successful submission followed by restart; no duplicate drafts or automatic model calls.
- Failed uploads and failed admission, saving/restoring failures, retry, pending writes during shutdown and late completion after removal.
- Provider withdrawal/restoration, original queue editing and canonical attachment-history regressions.
- Source, independently installed and packaged Linux workflows, original import reproducibility, typechecking and affected service checks.

## Implementation and evidence

`scripts/import-harness-drafts.mjs` inserts the storage and controller methods into the original Conversation package's source, ESM, declarations and Client bundle. The native carrier validates restored terminal captures with the same parser as Host admission. Failed writes retain explicit retry operations. Invalid stored records remain until the user chooses to discard damaged attachments; healthy records are retained. An unavailable browser storage API does not display a saved claim. The native restart confirmation describes saved draft retention, and themed error controls separate recovery actions from the retained input.

Restoration waits for matching original live submissions before reading the queue and canonical history, including older pages. A resident InputHub retains sole ownership of failed-send text; recovered text is supplied only when that resident owner is absent. Empty-text submissions also clear recovery metadata. The regression deliberately holds original failure settlement to verify that a late failure cannot duplicate text after retry.

Eighteen distinct source, twelve independently installed and twelve packaged Linux Electron scenarios pass across focused runs. They cover the five draft workflows, Conversation/native-provider replacement, independent project drafts, ordinary attachments, queue editing, child image/file/terminal input, relocated package operations, legacy-data recovery and actual AppImage startup. The final presentation build passes the two affected source and installed journeys and all twelve packaged journeys. The canonical reconciliation journey moves the original request beyond the default history tail with 27 messages; restoration loads older history without sending an extra model request.

Six affected runtime/native cases, production build, app typechecking, original Client compilation and changed-scenario compilation pass. API/import/shell gates pass. Both retained independently built upstream trees reproduce all 4,946 imported files with zero differences; no new upstream compilation is claimed. Both final runtime comparisons match 225 packages, 5,371 non-manifest files and 225 normalized manifests. All 795 portable-archive files and permissions match the tested unpacked application; both archive checksums pass. Source, installed, packaged and AppImage screenshots were reviewed.

Evidence and source hashes are retained in `.artifacts/attachment-drafts/checkpoint.json`. Initial failures remain alongside successful runs: background-child completion was distinguished from restoration requests, the resident InputHub text race was corrected, history assertions were scoped to the original message view, and corruption injection now waits for the asynchronously attached capture before observing its saved status. No full repository test run or real-provider quality claim is made.

## Local artifacts and remaining scope

The retained `.desktop-build/runtime-before-terminal-reconnection` matches `.desktop-build/runtime-attachment-drafts-final`, with seed SHA-256 `fc7e018dfc13a4aaff19197b0c24e02fa848dd37382fe69e415fcab9885315aa`. The current prepared default is recorded in [Terminal page reconnection](103-terminal-page-reconnection.md). The previous qualified child-file runtime remains at `.desktop-build/runtime-before-attachment-drafts`, with seed SHA-256 `fb69aa182d50bf0ae275a050d1edd7f00cd9e2a5bb952277e212e9ccfe3dceee`.

Matching artifacts are under `.desktop-build/packaging-attachment-drafts-final/`:

- `linux-unpacked/rove`
- `rove-0.1.0-alpha.2-linux-x86_64.AppImage`
- `rove-0.1.0-alpha.2-linux-x64.tar.gz`
- `release.json` and `SHA256SUMS`

The original installer reuses existing same-version profiles. Local promotion neither upgrades those profiles nor publishes a release. Draft persistence belongs to the current browser profile; cross-device synchronization, terminal process survival, process-local queued-message durability, broader platforms, real-model authoring quality and public distribution remain outside this checkpoint. The full product goal stays active.
