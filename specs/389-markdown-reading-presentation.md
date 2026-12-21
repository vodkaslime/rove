# Quiet Markdown reading with usable focus and image controls

Date: 2026-12-16. Status: scoped implementation and verification complete.
The complete forty-requirement editor program remains active and incomplete.

## Problem and existing ownership

The actual reading screenshot from spec 387 still shows an insertion caret and
an outline around the entire Markdown page. CodeMirror remains correctly
read-only, but its custom cursor layer and the generic surface focus rule imply
editing. Every loaded image also reserves an invisible action row below it.
Together these undermine the existing reading mode's clarity and media density.

Use the existing `aria-readonly` state, CodeMirror selection, media widgets and
resource leases. This is a presentation correction within the existing mode;
there is no new mode, setting, editor or storage owner.

## Required behavior

- Read-only Markdown does not show a native or drawn insertion caret or a
  page-sized focus outline. Keyboard focus remains visible as a narrow stationary
  rail on the reading pane. Buttons and other controls retain their own focus.
- Text remains selectable and copyable. Search, outline navigation, normal
  keyboard scrolling and internal links remain available. Read-only mutations
  remain refused by the original editor state.
- A successfully loaded local image places its existing original-image action
  over the image on hover or keyboard focus. The compact control has a localized
  accessible name and tooltip, including for small images. It reserves no empty
  action row and does not move surrounding text when revealed. Captions remain
  ordinary content.
- An explicitly small image retains its requested pixel width while its caption
  receives a readable figure width, bounded by the containing column. The reading
  control does not cover the caption, including on a 16-pixel-wide image.
- Loading, failed and remote images retain their existing status/retry layout.
  File/PDF/audio/video controls and their resource/playback lifecycle are unchanged.
  The original locale mapping must supply the existing translated remote-image
  message as well as image actions and failures.
- Returning to editing restores the normal caret and image authoring controls.
  Exact source, undo, autosave, manual drafts and restart retain original owners.
- Verify actual dark and Chinese/light narrow rendering, keyboard copying,
  selection visibility and controls against the built desktop. Preserve earlier
  receipts and distinguish any failed attempts from final-source qualification.

## Acceptance boundary

Extend the original Markdown reading journey, then run the original native/source
reading and continuous-media workflows. Presentation and the existing media
button's localized accessible name require no new domain implementation or
mirrored unit tests. Existing type/integration checks
still apply. Broader media layout, accessibility, physical input, sustained use,
cross-platform qualification and the full three-layer objective remain open.

## Findings during qualification

Build 166 passes 40 affected cases, focused types and ten original engineering
checks. Run 209 reaches real copying, image keyboard access, undo, module restart
and application restart, then fails because the added test reused a locator from
the closed page. The test now resolves it from the current page. An intermediate
type check also rejects an unsupported localization argument to the old test
helper; the fixture now uses localized visible controls directly.

Run 210 fails before editor setup because `/tmp` has exhausted inodes. Its error
screen and log remain retained. The two owned failed workspaces are moved to the
workspace filesystem, and subsequent runs explicitly use that filesystem for
temporary fixture files. Unrelated temporary data is untouched.

Run 211 uses actual Tab navigation and confirms the visible keyboard rail in
Chinese/light reading. It exposes an untranslated remote-image placeholder and
an unusably narrow caption on a 16-pixel image. The original locale mapping and
Markdown figure styles are corrected; these are product fixes, not weakened
expectations. Earlier failed runs do not qualify the final implementation.

Run 212 passes the expanded journey on build 167, including normal captions,
localized failure/remote status, actual image retry and exact source/asset checks.
Screenshot inspection then moves the reading image action to the figure's leading
edge, keeping it beside the image when the caption is wider than a tiny picture.
This final positioning change requires qualification on the following build.

Run 213 passes all nine reading/media workflows on build 168. Final source review
then checks other CodeMirror surfaces, including the history comparison, which
must retain their existing keyboard outline. Run 214 passes reading but exposes
that CodeMirror supplies `aria-readonly` automatically in the comparison too.
Build 170 therefore scopes the new rules to the existing
`data-document-writing-surface` container, leaving history previews outside it.
The strengthened original history journey exercises actual Tab access in dark
and Chinese/light narrow comparisons. The earlier nine-workflow evidence retains
its build-168 boundary; it is not relabeled as an all-scenario final-build rerun.

## Final verification

Build 170 contains 752 captured inputs and 1,190 compiled outputs. Its product
changes from accepted build 165 are the code-surface styles, Markdown figure
styles, original media-button naming and original locale mapping. No document,
attachment, recovery, persistence, runtime or authorization owner changes.

All 40 affected domain cases pass on the final TypeScript product sources.
Final focused types pass, including both strengthened desktop fixtures. The ten
original engineering checks pass at build 167; later changes are CSS positioning
and scope plus the focused history fixture, covered by final types and desktop
qualification. They do not change locale dictionaries, runtime APIs or patches.

Run 213 passes nine complete Linux workflows on build 168: native reading and
delayed-media position retention, source reading, original media/undo/recovery,
primary/private appearance continuity, primary/private image authoring, Markdown
identities and the expanded Markdown reading journey. Run 215 passes both the
expanded reading journey and full original history workflow on final build 170.
These are ten distinct workflows, not eleven distinct scenarios. Both final
launchers and test processes exit successfully without changing tested inputs.

The reading journey verifies exact BOM/CRLF source and local image bytes,
selection/copy, read-only refusal, actual Tab navigation, image action activation,
unchanged image geometry on focus, caption bounds, local retry, remote status,
source editing/undo, autosave, manual drafts, module/app restart, external changes
and English/dark plus Chinese/light/narrow presentation. The history journey
qualifies its independent focus outline, actual files, reviewed restoration,
undo, drafts, moved-file links, original downloads and restart.

Nine inspected screenshots include seven final-build reading/history images
and two build-168 image-authoring/continuous-media views. All 2,959 prior retained
files and 54 preceding receipts remain unchanged. The receipt and verifier are
`.artifacts/reading-presentation-progress.json` and
`.artifacts/verify-reading-presentation.py`. Earlier failures remain retained.

This closes the identified reading-focus, empty-image-action-row, small-caption
and remote-status localization defects. Broader mixed-content layout, accessibility,
physical input, long/media-heavy use, independent interoperability and other
platforms remain open, as does the complete three-layer program.
