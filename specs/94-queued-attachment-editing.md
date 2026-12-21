# Editing queued messages with attachments

**Status:** Qualified in source, independently installed and packaged Linux x64 applications. Four distinct source, four installed and four packaged scenarios pass across focused runs. Its qualified runtime is retained; [Images in child conversations](96-child-image-input.md) records the latest prepared default. The full [product completion plan](09-product-completion.md) remains active.

## User workflow

Queued messages containing images or files support **Edit queued message**. Editing changes their text while keeping the original attachments. Image thumbnails and file labels remain visible above the editor, including in the narrow conversation column. Enter saves; Escape or **Cancel editing** discards the text draft.

Users can clear text when the message retains an image or file, and add text to an attachment-only message. A text-only message still requires non-whitespace text. This operation does not add, replace or remove attachments; removing the complete queued message retains the original removal behavior.

Switching conversations preserves the saved edit and its attachments. If the Agent consumes a message while its editor is open, the editor closes and the last saved text is sent. Unsubmitted edit drafts are not transferred to another message. Submitted messages retain their edited text, attachment bytes and terminal context in canonical history after restart.

## Original queue ownership

The original `session/updateQueue` operation, request schema, inbox, occurrence identity, source metadata, RPC attribution and upload receipts remain in use. The operation accepts text blocks only. It replaces old text blocks at their first position, retaining every original non-text block in order; if there was no text, it appends the new text blocks. It validates the complete resulting content before the original `freezeMessage` and inbox replacement.

The existing live-Agent lookup, child ownership checks, queue lookup, steering and removal remain authoritative. An already consumed or removed occurrence cannot be recreated by an edit. Editing cannot inject another attachment reference or stage a new upload. Terminal captures remain in the original message source.

The original Client queue mirror projects editable text for text/image/file messages. Unsupported block kinds retain the original unavailable-edit state. The original QueueDock retains its action, pending-submission, cancellation, notification and disposal behavior. Its existing attachment components stay mounted during editing; the editing row gives them a separate line without changing ordinary queue presentation.

`scripts/import-harness-queue.mjs` applies checked transformations to original source, declarations, emitted ESM, Host/Client bundles and queue styles. Import hashes and package provenance record these adaptations. No queue, attachment store, upload protocol, Agent scheduler or lifecycle engine is added.

## Qualification

`packages/runtime/test/queue-attachments.test.ts` uses the original desktop composition and a held model request. It covers multiple old text blocks, admitted image references, original source and message identity, direct Remote refusal of non-text edits, clearing and adding text, steering, empty text-only refusal, stale mutations, actual model requests and canonical restart. The initial regression reproduced attachment loss before implementation.

The shared source/installed/packaged Electron scenario in `tests/attachment-scenarios.ts` exercises images, files and real terminal captures together. It covers cancel, clear, add and save, attachment visibility, editor width, removal after editing, conversation navigation, consumption with an unsaved edit, actual file bytes, restart rendering and a subsequent model request. Existing attachment admission/upload/retry and plain-text queue scenarios remain regressions.

The first source journey reached restored history and failed because its new assertion used the nonexistent `user-message` flow kind. The retained UI evidence showed the edited message and both attachments. The assertion now uses the original `user` kind. Screenshot review separately exposed an unusably narrow inline editor; the original queue styles now place attachments above a full editing row.

The initial installed batch passed all three attachment journeys. Its separate registry regression completed package installation, update, incompatible-update recovery and removal, then asserted terminal readiness while the restarted window still displayed native Host preparation. That test's launch helper now awaits the existing `waitForNativeStartup` signal before the original UI assertions. The full registry scenario is qualified separately; the earlier failure remains recorded.

The initial packaged batch passed mixed submission/replay and mixed queue editing. Its upload retry fixture still resolved the source-checkout transport class, so the real packaged upload succeeded without showing the expected Retry control. Failure injection now resolves `@rove/harness-desktop` from the actual application's package location. The upload journey is checked again in all three application forms; no upload implementation or assertion is bypassed.

These local model fixtures verify integration behavior, not real-model quality. Child attachment intake, unsent attachment persistence, arbitrary attachment mutation, other-platform qualification and all other product requirements remain open.

Four runtime/native service cases, the desktop build/typecheck and API/import/shell gates pass. The adapted Session Controller Host/Client sources and Conversation source also pass their original strict compiler settings. Both retained independent upstream builds reproduce all 4,946 imported files; only 13 queue-related source/artifact/style files differ from the preceding import. No new upstream compilation or full repository test run is claimed.

Source, installed and packaged editing screenshots were reviewed. The installed journeys relaunch the actual installed shell for restart checks. The packaged journeys and actual AppImage extraction-mode launch use Chromium sandboxing. All 225 packages, 5,365 packed non-manifest files and 225 normalized manifests match the current build in both the prepared and packaged seeds. The portable archive's 795 files match the unpacked application. Exact evidence, earlier failures and hashes are recorded in `.artifacts/queue-attachments/checkpoint.json`.

## Prepared runtime and local artifacts

This checkpoint is retained at `.desktop-build/runtime-before-live-skills`, matching `.desktop-build/runtime-queue-attachments`. Its seed inventory SHA-256 is `967a0148fef50a1749b3e28df12bb585d3f438b8a2610f24fa25d59eca838dff`. The preceding startup-feedback runtime remains at `.desktop-build/runtime-before-queue-attachments`, with seed SHA-256 `9cad60ba76de301d3592e318f6c13d80c39b251a9fe0ff9424055ae63596a1d7`.

Matching local artifacts are in `.desktop-build/packaging-queue-attachments`: `linux-unpacked/rove`, `rove-0.1.0-alpha.2-linux-x86_64.AppImage`, `rove-0.1.0-alpha.2-linux-x64.tar.gz`, `release.json` and `SHA256SUMS`. Build commands remain in [Desktop packaging](92-linux-desktop-packaging.md).

The original installer reuses existing same-version profiles. This local promotion neither upgrades those installations nor publishes a release. Public hosting, signing, updates and every remaining product requirement stay open.
