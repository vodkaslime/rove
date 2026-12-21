# Document formulas and diagrams

Date: 2026-12-11. Status: scoped Linux technical-content workflows verified; full editor program incomplete.

This increment implements editable display formulas, inline formulas and Mermaid
diagrams inside the existing built-in document module. Technical writing is part
of K08 and the original three-layer program; it does not add a separate runtime,
model provider, task system or storage service.

## Content and interaction

- The slash menu inserts Math formula, Inline formula or Mermaid diagram.
- Display blocks retain their source in `props.source`. Inline math uses the
  `roveInlineMath` inline type with the same source property. Stable document/block
  identities, the ordinary transaction history, local autosave, external conflict
  handling, templates and fragments continue to own this content.
- Display blocks offer contextual source editing and a debounced preview. Inline
  formulas offer a compact editor. Reading mode renders content without editing
  controls. Invalid source remains stored and editable; failed rendering must not
  make the note unreadable or erase input.
- KaTeX uses the same version already present in the original Harness renderer.
  Mermaid uses its maintained renderer with strict configuration, no bound click
  handlers and sanitized static SVG. Documents cannot supply renderer directives,
  HTML or image/icon loaders. Preview length and edge limits protect interaction;
  exceeding them retains the source. Module runtime isolation stays unchanged.
- Formula fonts are included locally. SVG identities are unique per rendered
  instance so identical graphs in multiple panes cannot steal each other's markers.

## Interchange

Markdown import uses a maintained syntax parser to recognize display/inline math
and Mermaid/math code fences. Code literals remain code. Markdown exports explicit
math delimiters and sufficiently long Mermaid fences rather than converting the
rendered output back into prose. HTML contains static formula/diagram output and
source attributes for reimport; its fonts are embedded. PDF consumes this static
reading representation. Invalid renderings fall back to retained source in exports.
Canonical packages retain the original document in addition to converted files.

This is structured-document technical content and interchange. The ordinary
Markdown live editor still needs equivalent in-place technical previews, and
broader syntax, clipboard, performance, accessibility and platform qualification
remain in the program. Code-block refinement is not completed by this increment.

## Related daily-writing fix

The source editor's discard disclosure moves into Editor actions. A pending
automatic write no longer inserts a draft-recovery sentence into the footer.
The footer keeps one fixed-height scrolling row; explicit recovery/save failures
remain visible. This removes the known normal-autosave layout jump without hiding
failures or changing persistence and discard protections.

## Acceptance

Required evidence includes native slash insertion, rendered formula/diagram pixels,
source editing and undo, actual automatic disk writes, invalid-source recovery,
restart, reading mode, dark/light and narrow English/Chinese presentation,
Markdown/HTML import/export, independent HTML consumption, PDF reading copies,
no unwanted document-driven network requests, and existing editor/module/terminal
regressions.

The final targeted journey and all 30 related serial desktop journeys pass on
source build 07. They exercise actual formulas and flowcharts, sequence/class/ER
diagrams, invalid formula/diagram source retained across restart, editing/undo,
local saves, reading mode and same-note panes with distinct SVG identities.
Markdown and HTML reimport retain source. Independent HTML consumption loads the
bundled fonts without Rove preload; exported PDF text and raster pixels are
inspected. Both ordinary Markdown journeys also check that autosave does not
change the writing surface's height. Generated dark/wide, Chinese/light/narrow,
PDF and independent-HTML screenshots were visually reviewed.

| Evidence | Result and boundary |
| --- | --- |
| `.artifacts/document-technical-build-07.log` | Source build passed; original one-factory module loading retained |
| `.artifacts/document-technical-tests-03.log` | 90/90 editor tests passed before the later stylesheet deduplication; technical parser/domain source unchanged by that build-only adjustment |
| `.artifacts/document-technical-desktop-07.log` | Strengthened technical journey passed on build 07, including invalid math and three additional diagram kinds |
| `.artifacts/document-technical-regressions-01.log` | 30/30 serial Linux journeys passed on build 07 in 11.7 minutes, before the subsequent attachment-library integration |
| `.artifacts/document-technical-types-06.log`, `document-technical-host-types-03.log`, `document-technical-scenario-types-05.log` | Renderer, Host and scenario types passed within this increment |
| `.artifacts/document-technical-i18n-04.log` | 1,730 EN/ZH messages and 184 owned sources passed before attachment-library strings were introduced |
| `.artifacts/document-technical-harness-03.log`, `document-technical-shell-03.log`, `document-technical-api-03.log`, `document-technical-slots-03.log`, `document-technical-slot-tests-03.log` | Original integrity, API freshness, 73 Slot contracts and three Slot tests passed |

Earlier failures are retained. Desktop 01 exposed relative CommonJS chunks that
the original loader cannot resolve. Subsequent export runs exposed stripped raw
`-->` attributes, an upstream empty-paragraph U+FFFC glyph, stale downloaded
artifacts, a CSS font-source rewrite defect, and BlockNote's generic `data-source`
property parsing overriding custom source decoding. Interchange now uses
URI-encoded `data-rove-source` with an encoding marker; download checks require
complete archives/PDFs, and CSS keeps valid local WOFF2 declarations. Desktop 06
first passed the complete technical workflow; build 07 shares the stylesheet
payload between editing and exports and adds the broader diagram/error checks.

## Loading and performance boundary

The client factory is minified and keeps all library code in the original loader's
supported single-factory format. No module-table entries, global seed words,
runtime isolation or native document-code execution were invented. Reading the
original boot code confirmed that every manifest row is activated; a second
plugin is not by itself an on-demand library-loading solution.

Sharing the formula stylesheet reduced `packages/editor/lib/client.js` from
9,659,513 to 9,291,602 bytes, without removing diagram kinds or local fonts.
The two targeted build-07 fixture launches took 7,142 and 7,223 ms from Electron
launch to terminal readiness. Earlier build-06 launches took 8,681 and 7,536 ms.
These are scoped fixture observations, not a controlled baseline or proof of a
startup-time improvement. The full editor bundle remains substantial; startup,
long-document responsiveness and sustained memory remain required program work.

Ordinary Markdown technical previews, polished code blocks, real cross-app
clipboard, OS input methods, broader syntax/accessibility/platform qualification,
third-party block registration and all unfinished program layers remain open.
No inference, daily-profile mutation, frozen release update or managed-runtime
preparation was performed for this increment.
