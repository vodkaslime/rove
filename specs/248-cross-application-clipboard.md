# Cross-application clipboard

Status: scoped incoming Chrome/Writer/Calc Linux build-05 acceptance complete.
All eleven affected final-build desktop cases pass. The complete clipboard and
three-layer editor program remain incomplete.

## Requirement

Extend the first-layer writing requirements D06/D08 using actual independent
applications. Pasting real browser/word-processor/spreadsheet content must retain
supported text, emphasis, links, list hierarchy, tables and images, use original
local saving and attachments, and remain editable and undoable after restart.
Internal structured clipboard handling and ordinary source editing remain owned
by their maintained editors. This is part of the full spec 199 program, which
remains incomplete.

## Evidence standard

Use isolated real Chrome and LibreOffice Writer/Calc processes and their actual
copy commands, not a test that writes synthesized HTML directly into Rove's
clipboard. Capture the offered MIME types and HTML, inspect resulting local
document/asset bytes, reopen the documents, and inspect screenshots. Include
mixed inline images, formatting, nested lists, tables, undo and module lifetime.
Fixtures represent a defined corpus; they do not establish Word/Notion parity
or coverage of arbitrary external applications, OS drag/drop or platforms.

Preserve original Cordis/Harness providers, authorization, Settings, filesystem,
editor history and module disposal. No inference, daily-profile mutation or
replacement editor/runtime is required.

## Implementation

- External rich HTML retains its HTML structure instead of being guessed to be
  Markdown from its plain-text alternative. Explicit Markdown MIME, code blocks,
  internal BlockNote content, VS Code content and file-only paste retain the
  maintained default handler.
- The existing BlockNote Office normalizer runs before sanitized HTML is parsed.
  A tracked Core export-only patch exposes that existing utility; its algorithm
  is unchanged. The license notice records the modified distribution entry points.
- Inline paragraph images become media blocks in reading order. The shared DOM
  helper clones inline ancestors to preserve emphasis and links; it now also
  serves HTML import and the existing Markdown reference renderer.
- Embedded image bytes and actual clipboard-owned local PNG/JPEG files enter the
  original Client upload, Host attachment import, guarded document save and
  module-stop drainage. No temporary donor file URL becomes the final asset URL.
  Deferred native bytes are admitted by the same upload owner before awaiting.
- Native intake uses the existing authorized desktop preload/main bridge. It
  reads image locations from the current OS clipboard, requires matching input,
  refuses changed clipboard content, nonlocal file URLs, symlink leaves,
  nonregular/oversized files and unsupported or undecodable images. It returns
  bytes to the ordinary upload owner, including for a remote workspace window;
  it does not grant a general path-reading API or create a separate attachment store.
- Paste is one undo boundary. Asynchronous image resolution updates the original
  transaction without adding another history entry. Undo removes the paste;
  redo restores locally owned image references.
- Neutral inherited paragraph colors from browser HTML follow the destination
  theme. Explicit inline emphasis and links are retained. Checkbox markers retain
  their checked state and become ordinary editable checklist blocks; other form
  controls are excluded.

## Actual evidence and failures

The desktop corpus runs an independent installed Chrome plus real GUI
LibreOffice Writer and Calc, each with a disposable profile in a private desktop.
LibreOffice is driven through its normal UNO copy command, not a fabricated
clipboard payload. Linux prerequisites are `/usr/bin/google-chrome`, LibreOffice,
and `/usr/bin/python3` with `uno`. Tests never change daily desktop settings.

- Baselines 01/02 returned an empty clipboard before content reached Rove.
  Baseline 03 establishes that both X11 donors and Electron must use the same
  display backend in this private Mutter/XWayland fixture. It then reproduces
  the actual defect: paragraph text, nesting and tables save, but inline images
  disappear. Writer offers real temporary `file:` PNGs; Chrome offers data images.
  Each attempt's evidence is retained separately.
- Build 01 fails because the installed Electron uses the asynchronous
  `ClipboardItem` API rather than the removed `readHTML` method. The bridge now
  uses the maintained async API.
- Build 02 passes the first real three-application journey in desktop-01. The
  expanded desktop-02 fails before running because its fixture imported
  `moduleAction` from the wrong helper; desktop-03 fixes that import and passes
  undo/redo, exact asset bytes, module restart, donor exit and app restart.
- Build 03 also handles theme adaptation for HTML without images. Its
  cross-application journey passes in regressions-01, including actual 520px
  Chinese/light presentation. Dark and narrow screenshots are inspected.
- Final build 05 preserves browser checkbox state, supports ordinary checkbox
  edits and undo, and decodes both base64 and percent-encoded binary images
  locally. A build-04 data-URL fetch candidate was removed after source review
  identified its conflict with the unchanged renderer network policy; no network
  exception was added. The stronger final-build journey passes in regressions-02.
- `.artifacts/cross-application-clipboard-tests-04.log`: all 332 editor tests
  pass, including embedded byte decoding and deferred-clipboard upload drainage.
- `.artifacts/cross-application-clipboard-regressions-02.log`: all eleven final
  build-05 desktop cases pass in one private serial run: cross-application paste,
  columns, portability, technical content, delayed uploads, all four writing
  cases and both Markdown-file cases. The earlier build-03 eleven-case run also
  passes in regressions-01. Final dark and 520px Chinese/light screenshots were
  inspected again after the checkbox fix.
- `.artifacts/cross-application-clipboard-native-tests-02.log`: native clipboard
  admission, exact bytes, duplicate references, changed clipboard, invalid image,
  symlink and remote-path checks pass.
- Renderer, desktop Electron build, scenario and Host types pass. Original
  Harness/shell integrity, locales, API/Slots freshness and all three Slot tests
  pass; their command output is recorded in the session.

The desktop assertion checks actual saved document blocks, list hierarchy,
formatting, table content, decoded image dimensions and the exact original PNG
bytes on disk. It performs real undo/redo, stops both donor applications, disables
and re-enables the editor module and restarts Rove before comparing saved content
and images again. No Save command is used.

## Remaining program requirements

This corpus is not arbitrary Word/Notion/Obsidian compatibility or platform parity.
Outgoing rich-media clipboard interoperability, direct Markdown cross-application
media, remote-image ownership, images inside richer table cells and other complex
layouts, native OS file-manager drag/drop, larger transfer/performance coverage,
and non-X11/platform qualification remain open. Remote HTML images still remain
linked rather than locally owned; the current renderer image policy does not
authorize arbitrary network loading. The existing Web provider exposes only
text/HTML results, so binary image intake must preserve original transport and
authorization rather than bypassing it in the renderer. File-backed native intake
currently supports PNG/JPEG; broader formats need actual application evidence. Failed intake uses the existing attachment
error and replacement controls.

The editor program in spec 199 retains every layer, including later linked-note
migration, retention, external APIs, synchronization, publication and collaboration.
