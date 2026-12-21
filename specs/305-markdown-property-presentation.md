# Markdown property presentation

Date: 2026-12-15. Status: scoped implementation verified; full program incomplete.

## Writing behavior

Live Markdown presents complete frontmatter as one restrained Document properties
entry while the caret is in the body. Pointer and keyboard activation open the
existing property controls in the owning editor pane. The controls retain their
original Edit YAML source action, advanced-YAML handling and validation messages.
There is no separate property store or replacement editor.

Moving a caret or selection into the header, including through ordinary search,
reveals its authored source. Moving all selections back into the body compacts it
again. Source mode remains fully visible; reading mode retains its existing hidden
frontmatter behavior. The first body heading starts outside the replacement range
and keeps its own heading presentation. Existing clipboard handling copies original
Markdown, including hidden source, BOM and mixed line endings.

Newly opened live Markdown files place the initial caret at the first body line.
Existing tabs, retained panes and restored drafts retain their original selections.
An unfinished header stays visible. A header-only file without a final newline
also stays visible: its end caret still belongs to the closing delimiter. After
the user inserts a newline, the compact entry becomes available and typing starts
in an ordinary body line. Display operations never insert this newline themselves.

Empty headers, BOM, whitespace on delimiters and the alternate `...` closing marker
use the original property editor's delimiter grammar. This also prevents media
and Markdown styling from interpreting property text in those complete headers.

## Ownership and implementation

CodeMirror decorations replace only the header presentation. Its original text,
transactions, source clipboard, independent pane states, file writer, autosave,
undo and recovery remain authoritative. The existing view attachment owns and
disposes the property-navigation listener; activation checks the actual clicked
pane before opening its original React controls. Localized labels use the existing
locale bridge and complete EN/ZH dictionaries.

No Harness runtime, permissions, Settings store, filesystem provider, document
format or external API is replaced. There are no model requests and no daily
desktop profile changes. This increment does not change metadata value types,
definition portability or the native/Markdown conversion contract.

## Qualification findings

The baseline Linux desktop journey fails at the missing compact entry on the
preceding build. The first implementation run renders the entry but exposes the
decorative arrow in its accessible name. An explicit localized accessible label
fixes that product defect. A later run reaches property editing and exposes an
incorrect test expectation: the existing YAML writer deliberately quotes changed
string values. The scenario now expects those exact targeted edits while still
requiring unchanged comments, BOM, body and mixed line endings. A nullable test
application handle was also corrected before final scenario type checking.

The complete expanded build-02 journey passes pointer/keyboard entry, immediate
body typing, property edit/undo/redo, source search, exact-source clipboard copy,
source and reading modes, inactive-pane activation, peer refresh, application
restart, invalid/empty frontmatter and live Chinese/light narrow presentation.
A separate header-only baseline then reproduces hiding a closing delimiter without
a following body line. Build 03 adds the visible-delimiter guard, with a real
desktop case that inserts the newline and writes a body without altering metadata.

The original metadata regression's menu action now scopes its button to the opened
menu: the document also has a visible property entry with the same accessible name.
The assertions and original workflow remain intact. Historical fixed evidence
directories are temporarily relocated and restored by the regression wrapper;
new build, log, output and manifest destinations refuse existing names.

The first broad build-03 regression run passes seven original workflows and
finds two clipboard issues. The actual pending-paste indicator was masked by an
older File saved notice; the status now gives current work, paste, saving and
dirty states priority over previous completion notices. The other failure was
the rich-clipboard test waiting for a library row after compact navigation had
closed. It now waits for the selected tab's exact file path, preserving its
original requirement to avoid typing into a previously mounted document.

During that run an execution-session reset removed the orchestration parent.
The existing private desktop continued, was observed live by its original PID,
and completed all nine cases. Its launcher and failures are retained. The fixed
historical artifact directories were restored after terminal completion. The
observation/recovery records explicitly distinguish observation-time source hashes
from unavailable pre-run provenance; subsequent wrappers persist hashes before
launch. No historical evidence was overwritten.

All ten affected Linux desktop workflows pass together on final build 04. They
cover the expanded property journey, original metadata and typed definitions,
reference presentation, reading, file editing and outside conflicts, source panes,
delayed clipboard images and real browser/native rich clipboard interchange.
The latter retains actual local image bytes, undo, manual drafts and restart.

| Evidence in `.artifacts` | Result and boundary |
| --- | --- |
| `markdown-properties-baseline-01.log` | The preceding build fails at the missing compact property entry. |
| `markdown-properties-header-only-baseline.log` | Reproduces the hidden closing delimiter in a header-only file without its final newline. |
| `markdown-properties-domain-04.log` | All 59 affected logic cases pass on build-03 source, including delimiters, selection/read-only boundaries, exact bytes, undo, initial/retained carets, metadata, media, creation and pane owners. The only later product edit is status precedence in `editor-panel.tsx`; final desktop tests cover it. |
| `markdown-properties-desktop-04.log` | The complete strengthened journey passes on build 03, including real header-only body creation, inactive panes, restart and Chinese/light narrow controls. |
| `markdown-properties-regression-02.log` | All ten affected actual desktop workflows pass on final build 04. Earlier baseline, accessibility, YAML-expectation and clipboard failures remain retained. |
| `markdown-properties-regression-start-02.json`, `markdown-properties-regression-provenance-02.json` | Persisted pre-run scenario hashes match after the complete final run and remain current at validation. |
| `markdown-properties-host-types-01.log`, `markdown-properties-renderer-types-04.log`, `markdown-properties-scenario-types-05.log` | Host, final renderer and final scenario types pass. Host inputs remain unchanged after their check; earlier nullable scenario-handle failure remains retained. |
| `markdown-properties-{verify-harness,verify-shell,verify-api,verify-slots,test-slots,verify-i18n}-04.log` | Original gates pass: 5,099 Harness files, 73 Client Slot contracts and 2,730 complete EN/ZH messages. |
| `markdown-properties-regression-observation-01.json`, `markdown-properties-regression-recovery-01.json` | Explicit observation and restoration records for the interrupted first regression wrapper; these do not replace missing pre-run provenance. |
| `markdown-properties-final-validation.json` | Matching 251 product inputs and 832 compiled outputs, all forty retained requirement IDs, seven terminal private launchers and no owned live desktop processes. |

Three visually inspected final-build screenshots are under
`markdown-properties-regression-run-02/markdown-properties-deskto-5a154-ocal-saves-remain-available/evidence/`:
the compact writing surface, original property controls without duplicated raw
YAML in the body, and Chinese/light controls at a 780px window width. The screenshot
hash record supplements interaction evidence; it does not establish full screen
reader, native Wayland, macOS or Windows acceptance.

## Remaining scope

This resolves one writing-surface inconsistency. Markdown properties still use the
existing drawer, whereas native properties use inline controls. Complete writing
quality, input/accessibility across platforms, media-heavy and sustained-use
performance, metadata interoperability, retention, migration, synchronization,
publication and collaboration remain open. All D01–D19, K01–K12 and A01–A09
requirements remain in the complete three-layer program.
