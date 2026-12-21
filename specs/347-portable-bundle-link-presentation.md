# Readable portable links in document bundles

Status: scoped implementation verified on Linux. The three-layer program and
all forty requirements remain active and incomplete.

## User contract

Importing a linked note collection must retain the visible names of ordinary
Wiki links, existing rich aliases, heading/block fragments, table structure and
attachment bytes. Ordinary Markdown and Wiki references inside that collection should
remain usable when its containing folder is copied or moved, without encoding a
generated import-directory name into every visible link.

Reuse the original bundle catalog, exact destination rewriter, guarded Host
importer and source/history/navigation owners. Resolve destinations against the
captured collection, then write explicit relative Wiki paths, including `./` for
same-folder references. Those paths must not fall back to unrelated notes with
matching names. Preserve an unaliased ordinary link's authored target as its
display label when its destination changes. Existing aliases and document/media
embeds retain their original semantics. The table rewriter owns separator escapes.
Canonical native identities still use the original identity mapping.

The exported archive retains exact originals. Only imported copies are relocated.
Code, metadata, authored HTML and opaque provider data remain unchanged. Resulting
files must still pass original size/catalog validation before publication.

## Reproduced gap and acceptance

The current bundle importer writes workspace-root Wiki destinations containing
`Notes/Imported-<identity>/...`. It does not add a display label to an unaliased
link. This changes the text visible to readers and couples otherwise ordinary
Markdown links to the generated container folder. The collection importer already
uses explicit relative paths and retains unaliased display text.

Domain and original Host checks must cover rich/plain labels, nested relative
paths, duplicate-name isolation, GFM tables, fragments, media dimensions, exact
original archives and size limits. A real desktop journey must export and import
the collection, verify readable labels and actual navigation, reopen it after
moving its folder, continue writing/autosave/undo and inspect localized layouts.
Existing bundle, collection, link, move and publication regressions remain
required. No narrower checkpoint completes the full three-layer goal.

## Implementation

The original bundle destination rewriter now receives its existing embedded and
aliased flags. The bundle's relative-path helper emits raw Wiki path components,
including `./` for same-folder targets, while ordinary Markdown URLs retain their
encoded components. Rewritten ordinary Wiki links add the original authored
destination as their display label only when there was no alias and the target
changed. Document embeds and existing rich aliases remain unchanged apart from
the destination. The shared table rewriter supplies the escaped separator.

`bundle-link-presentation-logic-01.log` retains the reproduced name/path/folder-copy
failures. The original size limit already passed and remains enforced. The first
implementation passes 33 affected cases in logic 02; the broader original
link, collection, bundle, relocation, export, site and publication set passes all
71 cases in logic 03. Canonical native identities and canonical attachment paths
retain their original mapping; they do not gain an arbitrary outside-folder-move
guarantee from this increment.

## Verified checkpoint and limits

Build 31 passes all six real Electron workflows in desktop run 56. The strengthened
table/library journey exports the original package, imports it into a second
workspace, verifies visible labels and backlinks, then closes the application and
moves the actual imported folder into a third isolated workspace. That workspace
also contains an unrelated same-name note. Explicit relative navigation continues
to open the relocated target, preserving exact image bytes, table source, local
autosave/undo and another app restart. EN/ZH dark/light presentation is inspected.
The original mixed bundle, library move, native/Markdown link, Markdown/HTML/PDF
export and independent reading-site workflows also pass on this build.

All 71 affected logic/Host cases in `bundle-link-presentation-logic-03.log` and all
ten engineering checks in gates 26 pass. Four final-build screenshots are
inspected. `.artifacts/bundle-link-presentation-progress.json` is the immutable
qualification record: 617 unchanged captured inputs, 918 matching compiled
outputs, exact original/imported/relocated files, retained media, observed
same-name isolation and the preceding evidence chain. No private test process
remains running. The earlier reproduced failures remain in logic 01.

The portable-folder guarantee here covers ordinary Markdown/Wiki references and
relative local media in the qualified collection. Native identity links and
canonical resource paths retain their original mapping and still require the
original move/import services. Complete independent-app and dialect fidelity,
cross-platform/input/accessibility coverage, sustained use and the complete
three-layer acceptance remain open. This is not full Notion or Obsidian parity.
