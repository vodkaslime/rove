# Third-party software

Rove's original code is distributed under the MIT license in `LICENSE`.
Third-party packages retain their own licenses and copyright notices.

Word document import uses Mammoth 1.13.1 under BSD-2-Clause. Its unmodified
source is available at <https://github.com/mwilliamson/mammoth.js>; the installed
package retains its license. Rove uses its browser conversion API after bounded
archive preflight, with external file access and embedded style maps disabled.

The Bash, zsh, fish and PowerShell shell integration scripts are imported
from Microsoft Visual Studio Code revision
`c4453f8ea430795f941c1b2ff6c9321135a74a02` under its MIT license. The license,
source paths and original/adapted file hashes are retained in
`packages/runtime/config/shell-integration/LICENSE.txt` and `upstream.json`,
which accompany the runtime package. PowerShell and zsh scripts are unchanged;
checked Bash and fish adaptations belong to `scripts/import-shell-integration.mjs`.

DeepSeek Harness and its Cordis dependencies are imported at revision
`b2e3b2a0125854567a4a5fcba75782e42fe84901`. Source locations, file integrity
and integration adaptations are recorded in `vendor/harness-import.json`,
`vendor/README.md` and the imported packages' `UPSTREAM.md` files. Their
license files accompany the imported packages and their npm archives.

The desktop package includes Electron's `LICENSE.electron.txt` and
`LICENSES.chromium.html`, the verified Node.js distribution's license at
`resources/runtime/node/LICENSE`, and pnpm's license in
`resources/runtime/pnpm`. Dependencies in `resources/app.asar` retain
their package licenses; runtime package archives and the locked offline
dependency store are in `resources/runtime/seed`.

`scripts/prepare-packaged-node.mjs` adapts the official-download, checksum
and executable-verification procedure from Harness's
`apps/desktop/scripts/prepare-runtime.ts`. The Electron Builder layout in
`apps/desktop/electron-builder.config.mjs` follows Harness's
`apps/desktop/electron-builder.config.mjs`: an ASAR application, external
runtime resources and the original installed-profile transactions. The
original MIT notice is retained in `vendor/harness-desktop/LICENSE` and
copied into packaged resources as `LICENSE.deepseek-harness`.

Build-only helpers in `vendor/harness-desktop-release` copy Harness's
platform target resolver, macOS signing/notarization and pnpm CAS signing,
and Windows SafeNet/NSIS signing. Their MIT license, source locations and
environment-prefix adaptation are recorded alongside the imported files.

Release and update services belong to Rove. The package does not use
DeepSeek's signing credentials, publishing infrastructure or update URLs.
Desktop update coordination and native prompts come from the same recorded
Harness source. The MIT-licensed `electron-updater` package retains its
own license in the packaged dependency graph.

The structured document editor uses `@blocknote/core`, `@blocknote/react` and
`@blocknote/mantine` 0.57.1 under MPL-2.0. Their source is
available at <https://github.com/TypeCellOS/BlockNote/tree/v0.57.1>; package
`LICENSE` and `NOTICE.txt` files retain the upstream terms and third-party notices.
Mantine is unmodified. The tracked Core patch
`patches/@blocknote__core@0.57.1.patch` exposes the existing Office HTML
normalizer through the public ESM and type entry points. Its implementation is
unchanged, so custom media paste handling retains upstream Office list handling.
The patch also uses inert documents for image/HTML serialization and an inert
template for HTML-to-Markdown parsing, preventing clipboard export from loading
resources merely while converting them. Existing conversion algorithms remain.
File paste/drop now inserts one ordered batch before admitting asynchronous
uploads, and resolves uploaded URLs without separate undo entries. This fixes
multi-file drops reversing their order as upload completion changes the layout.
Block drag expansion respects half-open text selections: a selection ending at
the next sibling's first character does not include that untouched sibling.
The trailing-block extension refreshes its insertion decorations on mount, so
retained read-only states do not lose the document-end insertion target when
remounted for editing. It leaves document content, selections and history intact.
Image resize handles use CSS hover visibility instead of DOM mutations on mouse
entry/exit; this prevents Chromium from losing selections between non-text blocks.
Their original drag owner still updates widths, checks editability and disposes
its window listeners. The table-row content expression also permits rows fully
covered by earlier rowspans to contain no new cells, matching the maintained
ProseMirror table schema and avoiding fabricated cells during whole-table merges.
The tracked patch
`patches/@blocknote__react@0.57.1.patch` modifies the React link-toolbar controller
and its ESM distribution to open a newly hovered link without requiring a second
pointer event and retain outside focus when Escape dismisses a hover preview.
It also refreshes editor-state snapshots after subscription so an earlier mount
event cannot leave controls attached to a missing or stale editor element.
The patch supplies the complete changes to the corresponding
upstream source and preserves MPL-2.0. Rove's other integration code is separate
from those library files. Mantine is MIT
licensed. No proprietary BlockNote XL add-ons are included. Packaging must retain
these notices and the applicable license/source-availability information.

Native tables use `prosemirror-tables` 1.8.5 under MIT, from
<https://github.com/ProseMirror/prosemirror-tables>. The tracked pnpm patch
`patches/prosemirror-tables@1.8.5.patch` changes the existing single-row merge
command to join adjacent cell boundaries instead of deleting and copying their
text. Cross-row merges use a cell-content move step registered through the public
ProseMirror Step interface. Its inverse moves the current paragraphs back into
their original cell wrapper, including subsequent peer input; its position map
also retains peer selections and pending edits. The original merge command retains
known column widths across the entire selected rectangle. Both ESM and CommonJS
distributions carry the same changes. In the native BlockNote schema, the command
replaces each paragraph boundary with a canonical hard break through one ordinary
ProseMirror replacement step, retaining mapped text and reversible history.
Existing history, collaboration, command
entry points and runtime remain. Spec 336 records qualification and limitations;
this is not a replacement history engine or a general-purpose document move API.

Markdown document-link completion uses `@codemirror/autocomplete` 6.20.4 under
MIT, through CodeMirror's public completion and editor APIs. Its source is
available at <https://github.com/codemirror/autocomplete>. The tracked pnpm patch
`patches/@codemirror__autocomplete@6.20.4.patch` cancels completion timers and
aborts queries when the original view plugin is removed. Late results, errors
and input callbacks cannot act on a replacement document or destroyed view.
Both ESM and CommonJS distributions retain the upstream license and copyright.

The source editor uses MIT-licensed `@codemirror/view` 6.44.2, available at
<https://github.com/codemirror/view>. The tracked pnpm patch
`patches/@codemirror__view@6.44.2.patch` retains a requested scroll target through
the original measurement cycle while long wrapped-line gaps are refined. It
updates both ESM and CommonJS distributions and preserves the upstream license
and copyright notices. No alternative editor or scrolling runtime is included.

Markdown and native document version comparisons use the unmodified `@codemirror/merge` 6.13.0
package under MIT. Its source is available at <https://github.com/codemirror/merge>;
the package license retains the upstream copyright notice.

Markdown link-preserving moves use unmodified `@lezer/markdown` 1.8.3 (MIT) to
identify exact authored destination spans. Its source is available at
<https://github.com/lezer-parser/markdown>; its package license retains the
upstream copyright notice.

Document find/replace, local pane synchronization and read-only history decorations use `prosemirror-search` 1.1.1, `prosemirror-state` 1.4.4,
`prosemirror-model` 1.25.13, `prosemirror-view` 1.44.3, `prosemirror-transform` 1.12.8 and `prosemirror-history`
1.5.3 under MIT. Their package
license files retain the copyright notices. Search integrates through BlockNote's
public extension and transaction APIs. The tracked pnpm patch
`patches/prosemirror-search@1.1.1.patch` fixes a replacement-parser defect that
dropped a leading escaped dollar sign; it changes the same condition in the
source and the ESM/CommonJS distributions. Other ProseMirror packages are unmodified.

Document interchange uses `fflate` 0.8.3 (MIT) for ZIP containers and
`DOMPurify` 3.3.3 (Apache-2.0 OR MPL-2.0) for HTML sanitization. Both packages
are unmodified and retain their upstream license files. Canonical Rove block
data is included separately from BlockNote's explicitly lossy conversions.

External document reconciliation uses unmodified `node-diff3` 4.0.0 (MIT).
Its package license retains the Project Synchrotron, Tony Garnock-Jones,
LShift Ltd. and Bryan Housel copyright notices. Rove supplies document identity,
block structure, explicit conflict choices and guarded persistence around it.

Document formulas use unmodified KaTeX 0.16.47 (MIT), matching the version used
by the original Harness Markdown renderer. Mermaid 11.17.2 (MIT) renders local
diagram sources. Markdown technical-content interchange uses unmodified
`mdast-util-from-markdown` 2.0.3, `mdast-util-math` 3.0.0 and
`micromark-extension-math` 3.1.0 (MIT). Their distributed dependency and font
license notices remain in the packaged dependency graph.

Markdown frontmatter uses unmodified `yaml` 2.9.1 (ISC), by Eemeli Aro and
contributors: <https://github.com/eemeli/yaml>. The package license is retained
in dependencies and distribution notices. Existing YAML source is edited through
parser ranges; whole-header reserialization is not used.

Image crop selection uses unmodified `react-image-crop` 11.1.2 (ISC), by Dominic
Tobias: <https://github.com/dominictobias/react-image-crop>. Its distributed license
is retained. Rove supplies local PNG generation and uses the original attachment,
replacement and undo owners to apply a crop; the upstream pointer/keyboard crop
selection and proportional geometry remain unmodified.

Web bookmark metadata uses unmodified `parse5` 7.3.0 (MIT), by Ivan Nikulin
and contributors: <https://github.com/inikulin/parse5>. Its HTML entity decoding
dependency `entities` 6.0.1 (BSD-2-Clause), by Felix Boehm, retains its own license
and copyright notice. Both licenses remain in the distributed dependency graph.

The document recipient composes the original Harness PDF worker and renderer
with unmodified `pdfjs-dist` 6.3.289 (Apache-2.0), matching the original runtime.
Its worker, character maps, fonts and image decoders are bundled locally;
PDF.js and all accompanying asset license notices remain in the generated
JavaScript artifacts. No CDN or main-thread parsing fallback is introduced.
