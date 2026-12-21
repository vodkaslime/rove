# Files in child conversations

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. Its qualified runtime is retained as the predecessor of [Durable attachment drafts](102-durable-attachment-drafts.md), which supplies the current prepared default. The full [product completion plan](09-product-completion.md) remains active.

## User workflow

A continuable child accepts ordinary files through the same picker, paste and drop controls as its parent. Files upload in the background, retain progress and retry controls, and can accompany text, images and terminal captures. Draft ownership stays with the selected child even when the user navigates elsewhere during upload. Failed admission retains the draft. One-shot records remain read-only.

The original attachment store preserves exact file bytes. Child history contains the original durable file references, and its model receives the original file-attachment rendering. Sending to a cold child follows the existing parent-authorized continuation path; uploading a draft must not activate that child or send a model request.

## Original ownership

Harness's public Subagent wire contract accepts text and images. Its file-upload service intentionally stages receipts under ordinary Agents. Rove retains both contracts: its native Conversation carrier stages a child's file under the exact live parent, then transfers the admitted file to the addressed child through the original Host Subagent adapters.

The original upload Workers, streaming transport, attachment store, receipt resolver and binding guard remain authoritative. The app exposes the original Session controller's receipt-resolution helper without replacing its implementation. Native admission parses the original ordinary prompt content schema and the original child address schema, resolves receipts only under that parent, and uses the original queue/steer adapters for exact lineage, continuation and model checks. Failed delivery rolls back the original receipt binding; successful transfer retires the parent's staged receipt after the child inbox owns the durable file reference. The original child submission identity retires browser drafts and pending echoes.

This is an explicit parent-to-child delivery by the native app. Receipts from another parent cannot be used. Child-bound drafts are not silently added to the parent's conversation. No separate upload registry, file store, scheduler, child lifetime or permission system is added. Direct uploads addressed to a child and direct public Subagent file prompts retain their upstream refusal. Without the native carrier, the original image-only child intake remains available.

The original Conversation observes carrier availability through Cordis dependency injection and its existing snapshot-store pattern. Withdrawing the native contribution updates the picker immediately and retains ordinary file drafts. Sending a retained child file while that contribution is absent receives the original unsupported-file refusal; restoring the contribution permits a user retry with the same staged receipt.

Electron's custom protocol cannot read an empty Blob upload body. The original upload Worker sends `null` for that exact zero-byte case, retaining the same POST route, parent address, cancellation and original streamed Host admission. Nonempty files retain their original body. This applies to ordinary and child conversations. Source, emitted JavaScript, declaration and bundle changes belong to the checked importer; no replacement upload transport is introduced.

## Qualification coverage

- Exact bytes and names, multiple files, empty files, file-only input and mixed images/terminal captures.
- Native picker, paste/drop, progress, retry, cancellation and draft ownership across navigation.
- Wrong-parent, fabricated and consumed receipts; one-shot and unavailable-parent refusal; retry after failed admission.
- Queued and immediate guidance, original attachment previews and canonical history after restart.
- Cold-child upload without activation or model calls, followed by ordinary authorized continuation.
- Native contribution withdrawal/restoration and unchanged ordinary upload behavior.
- Source, independently installed and packaged Linux journeys, original import provenance and affected regressions.

These workflows have focused Linux qualification, recorded below. Real-model quality, public distribution and the full product scope remain open.

## Current verification

The native integration case verifies exact binary/Unicode/NUL and empty-file bytes, forged/foreign/consumed receipt refusal, retained receipts after wrong lineage, read-only child refusal and cancellation, parent-history isolation, cold upload without child activation or model execution, and canonical history after Host restart. The original Subagent, child-image and queue-attachment runtime regressions pass.

Source Electron verification covers picker/drop/paste, delayed responses across parent navigation, empty and binary files, file-only input, retry, removal followed by a late upload response, mixed image/file/terminal queue editing, immediate guidance, exact stored bytes and history reopening. Ordinary empty-file upload and repeated native contribution withdrawal/restoration also pass. An upload can have reached storage before its browser draft is removed; cancellation prevents draft revival and submission, without promising deletion of already stored bytes.

Build/typechecking, strict original Client source checks and import/API/shell gates pass. All 4,946 imports reproduce from both retained independent pinned upstream builds; 18 recorded source/artifact files differ from the saved-module startup checkpoint. No new upstream compilation or full repository test run is claimed. Nine distinct source, nine independently installed and nine packaged Linux Electron scenarios pass across focused runs, alongside ten native/runtime cases. The final installed candidate passes the child-file journey and all three ordinary attachment scenarios. Packaged checks cover those four scenarios, both child-image scenarios, local plugin transactions, legacy-data recovery and actual AppImage startup with Chromium sandboxing enabled.

The first installed cancellation fixture held an unread Host response and blocked the shared framed pipe; draining that response before delaying browser delivery preserves the original cancellation assertions, which then pass. Final runtime preparation and the first packaged legacy-data journey encountered temporary-directory quota errors (`-122`). Their original failure records are retained. Preparation succeeds with workspace-backed temporary storage; the unchanged migration journey passes with temporary storage outside the repository on the workspace filesystem.

Both prepared and packaged runtimes match 225 packages, 5,369 non-manifest files and 225 normalized manifests. All 795 portable-archive files and permissions match the unpacked application, and both release archive checksums pass. Source, installed and packaged child history, packaged plugin controls and AppImage presentation were visually reviewed. Evidence, source hashes, retained failures and promotion are recorded in `.artifacts/child-files/checkpoint.json`.

## Local artifacts

The retained `.desktop-build/runtime-child-files-release` and `.desktop-build/runtime-before-attachment-drafts` match, with seed SHA-256 `fb69aa182d50bf0ae275a050d1edd7f00cd9e2a5bb952277e212e9ccfe3dceee`. Its predecessor remains at `.desktop-build/runtime-before-child-files`, with seed SHA-256 `5af9e6e7ab1d1ec90b0005b9706becd8e94974e1e6f273157604b9387420cf80`.

Matching artifacts are under `.desktop-build/packaging-child-files-release/`:

- `linux-unpacked/rove`
- `rove-0.1.0-alpha.2-linux-x86_64.AppImage`
- `rove-0.1.0-alpha.2-linux-x64.tar.gz`
- `release.json` and `SHA256SUMS`

The original installer reuses existing same-version profiles. Local promotion neither upgrades those profiles nor publishes a release.

## Remaining boundaries

File drafts remain browser-profile-owned. [Durable attachment drafts](102-durable-attachment-drafts.md) adds persistence through application restart and records its separate qualification. Sent files use canonical durable history. Native delivery requires the exact live ordinary parent and a continuable child. Direct public Subagent file prompts, direct child uploads, one-shot input and arbitrary child Client activation retain their upstream limitations. This milestone does not establish real-provider quality, remote execution-world compatibility, other-platform behavior or product completion.
