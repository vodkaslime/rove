# Retained attachment portability

Date: 2026-12-15. Status: scoped implementation verified; full program incomplete.

## User-visible behavior

Restoring an older native document or Markdown file can restore an attachment's
former filename after a reviewed physical rename. The original resource readers
already retain those bytes. Synchronization now uses those same retained bytes
when the authored path is absent, so the restored document can reach another
device with its attachments intact.

The originating device keeps the physical rename: synchronization does not create
the former filename there or rewrite the restored document. A recipient receives
ordinary local files at the paths its documents reference. A real file created
independently at the former path takes precedence over the retained snapshot.

Native HTML packages, exact-source Markdown packages and linked original-format
bundles use the existing resource/export owners. Their new desktop qualification
covers restored former references, original attachment bytes and actual standalone
HTML rendering without Rove services. Those exports required no replacement
format or exporter for this increment.

## Original owners and consistency

- `DocumentRepository.syncScope` supplies the existing library-move journal's
  `retainedAttachment` reader to `DocumentSyncFiles`.
- Ordinary filesystem reads remain first. Only an absent asset can use retained
  bytes; documents and Markdown do not acquire an alternative persistence path.
- A `null` local version represents actual authored-path absence. Retained bytes
  enter the original immutable AttachmentStore, and managed hashes are checked
  against the authored path. No synthetic filesystem version is introduced.
- Snapshot reads reject an independently occupied former path. Before incoming
  publication, the original guards recheck path state and retained content.
- A remote replacement of an ordinary retained resource preserves its old bytes
  through the existing sync-original receipt and download mechanism. The renamed
  physical file remains untouched.
- Retained originals are fully written and verified in a staging file, then
  linked into the original receipt before incoming content is staged. An
  interrupted partial original is never treated as a captured recovery copy.
- Original document serialization, source bytes, save/undo, file policy, journal,
  AttachmentStore, WebDAV leases, recovery and runtime retain ownership.

## Qualification

`retained-media-baseline-01.log` reproduces both integration failures before the
fix: a restored old reference prevents synchronization with the missing-attachment
error. The updated product passes both scenarios with a real independent WsgiDAV
server and two separate original runtime/storage instances.

Five new domain cases cover absent-path snapshots and exact source, an independent
file occupying the former path, occupation during a retained read, changed retained
bytes/managed corruption/cancellation, and injected interruption while staging a
retained original followed by recovery and retry. The initial domain run used an
incorrect AttachmentStore fixture name for an incoming object. Correcting that
fixture to the original `sync-object` contract makes all 26 affected cases pass;
the failure remains in `retained-media-domain-01.log`.

The new actual Linux desktop journey writes and autosaves a native note, physically
renames its shared image, and undoes ordinary writing while retaining repaired
links. It restores native and exact Markdown files from outside the app, exports
HTML, Markdown and linked bundles, checks source/asset bytes, and displays the HTML
image in a sandboxed window without Rove preload/services. It configures WebDAV
through the UI, transfers to an independent store, opens that store in a second
desktop instance, then restarts the originating app. Both devices display the
image; the origin's former filename remains absent.

The first three desktop attempts retain their failed logs and screenshots. They
exposed test assumptions: pressing End on a non-focusable inline descendant,
expecting writing undo to undo repaired attachment links, and locating settings
only inside the actions menu when the visible control was in the toolbar. The
final journey uses real editor keyboard input, asserts repaired links after
ordinary undo, explicitly restores old files, and selects the visible settings
control. It passes on unchanged product build 01.

Five of the six original desktop regressions passed in the broad run. The sync
journey stopped before synchronization because it assumed the document library
remained open in a compact pane. Its retained screenshot confirms the normal
collapsed library. The corrected scenario uses the existing visible library
toggle before choosing each document, without changing any synchronization
assertion. The complete isolated rerun passes on the same product build,
including offline conflicts, kept copies, media comparison, attachment originals,
module/application restart and Chinese/light narrow presentation.

| Evidence in `.artifacts` | Result and boundary |
| --- | --- |
| `retained-media-domain-02.log` | All 26 affected domain cases pass: retained-resource guards, original sync planning/review, renames and linked bundles. |
| `retained-media-webdav-02.log` | All 23 independent-WebDAV cases pass, including the two new retained-resource journeys and original lease, conflict, keep-both, interruption, attachment and review cases. |
| `retained-media-desktop-04.log` | The complete new Linux desktop journey passes on build 01. |
| `retained-media-regression-01.log` | Five original Linux desktop journeys pass: both attachment rename workflows, linked bundles, native portability and exact Markdown/HTML/PDF export. The sync navigation failure is retained. |
| `retained-media-sync-desktop-02.log` | The complete original sync journey passes after correcting its compact-library navigation. All seven distinct affected workflows have passing build-01 evidence across these runs. |
| `retained-media-regression-provenance-01.json` | Test sources stayed unchanged during the broad run. Fixed artifact directories were retained separately and previous evidence restored. |
| `retained-media-{host,renderer}-types-01.log`, `retained-media-scenario-types-05.log` | Host, renderer, final new tests and the corrected original sync test types pass. |
| `retained-media-{verify-harness,verify-shell,verify-api,verify-slots,test-slots,verify-i18n}-01.log` | Original gates pass: 5,099 Harness files, 73 Client Slot contracts and 2,713 EN/ZH messages. |
| `retained-media-final-validation.json` | Matching product inputs/outputs, all forty requirement IDs, final test hashes, inspected screenshots and six terminal private launchers are recorded. |

Build 01 records 247 product inputs and 830 compiled outputs. Its product changes
relative to shared-attachment build 01 are limited to `host/documents.ts` and
`host/document-sync-files.ts`. No product edits followed the build. All seven
affected desktop journeys use this unchanged build; final validation confirms
matching product inputs and compiled outputs with no owned desktop processes.

Inspected screenshots from `retained-media-desktop-bq5WX0/` include
`02-standalone-html.png`, `03-retained-synchronized.png` and `04-second-device.png`.
They show the independently rendered original image, synchronized restored
Markdown and the original native content on the receiving desktop. The fourth
inspected image, `library-sync-desktop-9D7OcD/06-native-media-comparison-chinese-light-narrow.png`,
shows the original sync comparison and version-bound media in Chinese/light at
520px width. These scoped checks do not establish complete accessibility or
cross-platform acceptance.

## Remaining scope

This closes restored former-reference synchronization and adds scoped export
qualification. It does not complete retention policy, attachment management,
cross-window concurrent renaming, closed recovery-draft coordination, broader
codecs, providers, platforms or arbitrary external-app interoperability. The
actual desktop fixture uses an SVG; it is not an all-media portability corpus.
Its standalone HTML checks image rendering, not linked-collection publication.

Cross-device tests use independent stores on one Linux host and a local WsgiDAV
server. Wider network/provider behavior, sustained-use storage and library scale
remain open. The injected staging interruption is a domain failure scenario;
the original process-termination WebDAV tests retain their separate boundaries.
Writing quality, whole-library migration, publication and collaboration remain
required. All D01–D19, K01–K12 and A01–A09 stay in the complete three-layer program.

## Historical evidence preservation correction

During the subsequent property-definition increment, a copied build runner kept
this increment's output prefix and overwrote `retained-media-build-01.log`,
`retained-media-inputs-01.json` and `retained-media-compiled-01.json`. The misplaced
new records have been moved to the property-definition prefix, and the runner now
refuses existing destinations. The original build log and compiled manifest are
unavailable. An explicitly labelled input reconstruction is recorded separately;
it is not presented as the original manifest.

The completed `retained-media-final-validation.json`, all original test/type/gate
logs, failed attempts, screenshots and launcher records remain unchanged. They
retain the results observed at this checkpoint, but its original manifest-based
validation cannot now be independently rerun. Details are recorded in
`.artifacts/property-definitions-artifact-correction.json`.
