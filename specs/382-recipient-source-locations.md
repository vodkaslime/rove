# Share ordinary Markdown throughout the workspace

Status: scoped Linux implementation verified. Part of A09;
all forty requirements and complete three-layer acceptance remain open.

Explicitly opened Markdown files can use the original desktop sharing dialog
from the workspace root or a portable nested folder outside library discovery.
Library folders control discovery rather than the authority of an existing
Markdown invitation. Native document placement retains its configured-root rule.
Original exact-path grants, roles, expiry, revocation, file-version checks,
filesystem policy and local-file validation remain authoritative.

Online and offline recipient uploads use one shared managed-folder rule. Nested
documents place their media below their containing folder's `assets` directory.
Root-level Markdown uses `Notes/assets`, matching already-retained private
uploads and the existing managed-asset representation. The content hash and
original filename select the immutable file. This does not create a replacement
storage service, rewrite existing source links or broaden attachment grants.

Reopening an invitation still requires original recovery review before private
writing and files publish. Existing source preserves relative links, BOM and
line endings, and failed or read-only publication retains the local draft.
No new permanent controls or settings are introduced.

## Verification

The pre-fix Host reproduction fails for both root and non-library nested Markdown
because sharing incorrectly invokes native creation-folder admission. The new
Host journeys exercise exact uploaded bytes, reading peers, source collaboration,
discovery changes, fresh scopes, read-only policy before consuming upload bytes
and revocation. Existing access coverage now explicitly distinguishes Markdown
discovery independence from unchanged native placement constraints.

Final build 154 contains 746 matching base inputs and 1,188 matching compiled
outputs. Product inputs and outputs did not change after the build. The separate
final inventory includes browser fixtures, documentation and their overlapping
dependencies.

- All 82 affected domain/Host cases pass in
  `recipient-source-locations-domain-02.log`. Besides the new source locations,
  they cover original invitation authority, media streaming and interruption,
  transport, recovery packages, private writing, local cleanup and rejoining.
- All ten browser workflows pass together in
  `recipient-source-locations-browser-01.log` on build 154. The four original
  offline-writing journeys cover native, library Markdown, root Markdown and a
  nested Unicode path outside discovery. Each actually restarts Chrome three
  times, retains original and private files, checks denied storage and retry,
  protects writing from read-only access, and publishes only after reviewing
  owner changes. Exact attachment bytes, BOM/newlines and no private-work network
  requests are verified. Original recipient, recovery-package and cleanup
  workflows also pass.
- Final comprehensive source/fixture types pass in
  `recipient-source-locations-types-03.log`; the three source/Host checks in
  `recipient-source-locations-types-01.json` also pass. All ten engineering gates
  pass in `continuous-presentation-gates-101.json`.
- All five desktop workflows pass on build 154 in run 177: four native/library/
  root/nested sharing journeys and the original multimedia journey. Sharing
  originates in the actual desktop dialog and continues through application
  restart, module Disable/Enable, source close/reopening, independent reader and
  writer browsers, undo/redo, attachment permission removal and revocation.
  Root and nested source reopen through Browse files without being added to the
  library. Media upload/playback/PDF/copy/move/recovery/restart also passes. The
  outer launcher exits normally with code 0, restores preceding evidence and
  records no test changes while running.
- Twelve screenshots were inspected: six private/root/nested browser views,
  four desktop root/nested writing and sharing views, and two desktop media
  views. They include English/dark and Chinese/light narrow layouts. All 47
  previous receipts and 1,425 previous artifact files remain unchanged.

Failures remain recorded. The pre-fix reproduction fails both new Host journeys.
The first broad domain run passes 48 of 49 cases but retains the previous test's
expectation that changing discovery roots revokes Markdown access. The revised
case explicitly checks continued source access and unchanged native-root refusal,
with the original stale-version, filesystem-policy and disposal checks retained.
The comprehensive types then found a literal-path union in the expanded browser
fixture. After that browser run completed, its path was widened to `string`.
The before/after fixtures transpile to byte-identical JavaScript, recorded in
`recipient-source-locations-fixture-equivalence.json`; no browser behavior or
assertion changed. No running test was edited.

## Remaining work

Paths still follow the existing portable workspace rules; arbitrary absolute,
outside-workspace or disallowed filenames are not introduced. Legacy raw recovery
identity/import, recovery-original retention, broader interrupted/concurrent media,
verified identities, deployment, physical-device/platform qualification,
accessibility and sustained-use acceptance remain open. This increment does not
complete A09, any layer or the full editor program.
