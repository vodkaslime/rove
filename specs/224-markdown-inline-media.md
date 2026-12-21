# Markdown inline media

Date: 2026-12-11. Status: scoped Linux workflow verified; full program remains active.

This increment advances D01, D08 and K06 in the unchanged
[three-layer program](199-document-editor-program.md). Markdown presentation uses
the existing CodeMirror buffer, original filesystem/resource route and module
lifetime. Viewing, playing and resizing the window never serialize the file.
Structured documents keep their existing BlockNote implementation.

## Authoring and reading

Live Markdown renders local inline, full-reference, collapsed-reference and
shortcut images, as well as Wiki embeds with explicit relative paths. Parsed
labels decode Markdown escapes and entities, including accessible alt text;
reference titles retain their authored meaning. Wiki `|320` and `|320x200` specify
bounded display dimensions, while a non-numeric alias supplies the accessible
label. Source selection exposes the original syntax for editing and ordinary undo.

The incremental language tree supplies structural boundaries. The shared Markdown
parser decodes individual media fragments and changed reference definitions.
Selection and scrolling do not parse the complete source again. Definitions at
the end of a long file are included by continuing the existing language parser
in bounded background slices. Frontmatter, code blocks, HTML blocks, escaped
syntax and remote URLs do not become local media requests.

Local audio/video embed syntax supplies native playback controls without autoplay.
Paste/drop/file-picker imports now insert embed syntax for images, audio and video;
generic attachments retain ordinary file links. Those edits use the original
mapped import positions, autosave and undo, without reuploading on redo.
Supported `#t=` fragments remain media fragments, not filenames. PDF and other file
embeds provide their name and a preview action into the existing attachment
details/reader; this is not an inline PDF page renderer. Missing/unsupported media
offers a localized retry. Images retain original/preview and source-edit actions.
Actions appear on hover or keyboard focus; media fits a narrow wrapping editor.

## Resource ownership

Each source view owns its media entries. Ordinary edits before an embed map its
source range and preserve the existing player, time and lease. Reference edits,
deleted embeds, source-mode changes, document switching and module disposal stop
the affected players and release their resources. Paused offscreen players unload.

A playing element moves into a hidden, view-owned host when CodeMirror removes
its viewport widget. Returning to that passage moves the same element back.
Supported browsers use atomic DOM movement to preserve playback; the older-browser
fallback resumes an already user-started element after ordinary movement. The
fallback is not separately platform-qualified. A pause/end while parked releases
the decoder and lease. The host is removed with the original view lifecycle.
No global player, shutdown replacement, secondary runtime or new storage service
is introduced.

## Verification and retained failures

The new parser/index tests cover decoded labels/titles, reference forms,
case/whitespace normalization, first-definition precedence, quoted definitions,
Wiki dimensions/aliases/fragments, definition changes/removal, mapped offsets,
excluded syntax and a reference below 8,000 paragraphs. An initial test incorrectly
read the old editor-state tree after advancing its parser; it now performs the
same state promotion as the view. Another initial assertion assumed URL resolution
would reject upward segments instead of resolving them inside the workspace;
absolute/remote URL exclusions are tested without changing the original contained
filesystem semantics.

The desktop journey uses a temporary workspace/profile, real local SVG pixels,
60-second WAV audio, recorded VP8 WebM and a deterministic two-page PDF. It checks
source bytes including BOM/mixed endings, live/source changes, editable syntax,
distant definitions, actual playback, preceding edits, offscreen continuation,
pause/unloading, definition changes, embed deletion/undo, automatic local saves,
outside updates, module stop and app restart. The PDF action checks actual page
pixels through the original reader. Missing local images recover after retry.
The journey also checks Chinese/light/narrow layout and rejects page errors or
model requests.

The strengthened final journey additionally inserts real audio/video with the
file picker and exercises Chromium Chinese composition/commit/undo during
playback. This is not qualification of an OS input-method candidate window.

Retained product failures:

- Desktop attempt 01 exposed browser pausing when the playing element was removed
  from the document. Retaining a JavaScript reference was insufficient. The
  view-owned host and state-preserving movement correct that behavior.
- The first atomic-move type check exposed the older DOM declaration's missing
  method. Feature detection now uses an explicit optional method contract.
- Attempt 02 completed the playback/lifetime checks but used the structured
  editor's translated region name for the source editor. Its screenshot also
  exposed intrinsic media width forcing horizontal overflow in a narrow pane.
  The correct region and wrapping-content minimum-width fix are in attempt 03.
- The added Chromium composition check reproduces a separate playback stop on
  build 04: the old global composing flag exposed every embed as source.
  The final code exposes only the selected line, leaving unrelated media intact.

| Evidence | Result and scope |
| --- | --- |
| `.artifacts/document-markdown-embeds-tests-01.log` | Four initial parser tests passed; two test assumptions corrected as described above |
| `.artifacts/document-markdown-embeds-tests-02.log` | All 143 editor domain tests pass before the desktop playback/layout corrections |
| `.artifacts/document-markdown-embeds-tests-final.log` | All 143 domain tests pass on build-04 product source |
| `.artifacts/document-markdown-embeds-desktop-01.log` | Failed offscreen playback before the connected-element fix |
| `.artifacts/document-markdown-embeds-desktop-02.log` | Playback/lifetime checks pass; the translated region lookup fails |
| `.artifacts/document-markdown-embeds-desktop-03.log` | Complete strengthened Linux journey passes on build 04 |
| `.artifacts/document-markdown-embeds-regressions-01.log` | All 14 affected Linux desktop journeys pass on build 04 before the final composition/import changes |
| `.artifacts/document-markdown-embeds-ime-reproduction.log` | Chromium composition reproduces the unrelated-player stop on build 04 |
| `.artifacts/document-markdown-embeds-tests-final-02.log` | All 144 domain tests pass on final build-05 product source, including direct media import/undo/redo |
| `.artifacts/document-markdown-embeds-final-01.log` | All five affected Linux desktop journeys pass on final build 05: strengthened embeds/Chinese composition/imports, both source-file journeys, resource uploads/repair and mixed-library navigation |
| `.artifacts/document-markdown-embeds-desktop-final.log` | Final strengthened journey passes on the same build; it additionally verifies playback after pane expansion and captures settled native controls |
| `.artifacts/document-markdown-embeds-types-final.log`, `document-markdown-embeds-host-types-01.log`, `document-markdown-embeds-test-types-01.log`, `document-markdown-embeds-scenario-types-final.log` | Renderer, Host, domain-test and desktop-scenario types pass |
| `.artifacts/document-markdown-embeds-types-final-03.log`, `document-markdown-embeds-scenario-types-final-03.log`, `document-markdown-embeds-import-test-types-final.log` | Final renderer, strengthened desktop-scenario and new import-test types pass |
| `.artifacts/document-markdown-embeds-scenario-types-final-04.log` | The final resize/playback/screenshot scenario types also pass |
| `.artifacts/document-markdown-embeds-i18n-01.log` | 1,824 English/Chinese messages and 193 owned sources pass |
| `.artifacts/document-markdown-embeds-harness-01.log`, `document-markdown-embeds-shell-01.log`, `document-markdown-embeds-api-01.log`, `document-markdown-embeds-slots-01.log`, `document-markdown-embeds-slot-tests-01.log` | Original integrity, API freshness and Slot checks pass |

Final dark images/media and Chinese/light narrow-pane screenshots in
`.artifacts/document-markdown-embeds-desktop/` were visually inspected. The final
expanded-pane capture waits for actual playback and rendering after resize.
All desktop processes completed normally. Tests used temporary workspaces and
profiles; daily settings, prepared/frozen releases and the managed runtime were
unchanged. No model inference was performed. These are source-build results,
not a claim about the version in an existing user window.

## Remaining full-program work

Inline media syntax spanning multiple source lines, vault-wide media basename
resolution, inline PDF pages, advanced media layout, remote embeds and Markdown
math/diagram previews remain open. This increment preserves and renders authored
relative paths; it does not add file rename/move rewriting or portable multi-note
packages. Broader codecs/platforms, OS input methods, real file-manager drag/drop,
accessibility, large-file performance and crash durability need their own evidence.
Appearance/locale reconfiguration and explicit resource invalidation also replace
this presentation and release its players; uninterrupted playback through those
changes is not implemented.

Independent source panes, history/reuse parity, safe attachment cleanup,
structured Agent editing, independent module blocks/actions, terminal snapshots
and live content, synchronization, publication and collaboration remain in the
unchanged three-layer objective. Passing this increment does not establish
Notion/Obsidian parity or completion of any entire layer.
