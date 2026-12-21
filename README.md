<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/brand/rove-logo-dark.svg" />
    <img src="docs/brand/rove-logo-light.svg" alt="Rove" width="240" height="53" />
  </picture>
</h1>

An open, terminal-first agentic workspace. Create, compose, mount and remove modules around the work you are doing.

Keep your shell as the main workspace. Use the Agent sidebar to work with code, tools and terminal context, or ask it to build a capability you can use beside your terminals: a test-results panel, a development-service control, a log viewer or a small interactive tool. Review useful creations, save their source with a project and share them as ordinary plugin packages.

Rove uses Cordis and DeepSeek Harness's plugin runners, service composition, authorization and lifecycle. Generated capabilities and developer-authored packages build on those same mechanisms.

## Try it

Linux x64 is the currently verified desktop platform. Public application and SDK downloads are not available yet. From a source checkout, use Node.js 24, pnpm 10.33.0 and a graphical desktop session:

```sh
pnpm install --frozen-lockfile
pnpm desktop:build
pnpm desktop:start
```

Maintainers can configure [GitHub Releases](docs/github-releases.md) to build
Linux x64 and signed macOS Apple Silicon/Intel installers automatically from
version tags. Hosted builds still require the publisher repository and Apple
signing credentials.

Build once after installing or changing source. `desktop:start` opens the existing
build without recompiling; `pnpm desktop:dev` rebuilds and launches in one step.

New profiles start in Dark. Choose **Settings → General → Appearance** for Light
or System. Existing preferences are preserved.

For personal notes, open **Modules → Memos → Enable → Open view**. The built-in
[Memos module](packages/memo/README.md) provides one stream with automatic saving,
optional dates and reminders, application search and direct Agent access.

Choose **Settings → General → Language** for English or 中文. Language selection
is saved and updates the live workspace. See [Languages and translation](docs/internationalization.md)
for CLI preferences, module language packs and the source verification scope.
The frozen release artifacts below have not been replaced by this source change.

Choose **Workspace menu → Open workspace…**, or select a project at launch:

```sh
ROVE_WORKSPACE=/absolute/path/to/project pnpm desktop:start
```

Terminals and manual module controls work before you configure a model. Open **Modules → New module → Start from a template**, choose **System metrics** and create a module to try a live view. Choose **Model settings** in the Agent to add a provider; **Agent options (…) → Saved profiles** also supports a single Chat Completions endpoint with OS-encrypted credentials.

For a small companion, enable **Modules → Kitty mode**. An original pixel cat
occasionally walks across the window edge. [Kitty mode](packages/kitty-mode/README.md)
is an optional, configurable module with ordinary source review, export and disable
controls; it needs no model or network connection.

Follow [Get started with Rove](docs/getting-started.md) for a complete first session, including terminal context, module review and sharing. The [usage reference](docs/usage.md) covers model configuration, conversations, keyboard controls, remote projects and the CLI.

For Responses, reasoning levels and an API key supplied through the environment,
follow [Use a cloud model](docs/cloud-models.md). No local model is required.

## Make the workspace your own

| Capability | What you can do |
| --- | --- |
| Terminal workspace | Split and rearrange terminals, dock plugin views, save layouts, search output and attach screen text or command records to an Agent message. |
| Agent collaboration | Configure models in the app, keep working while tasks run, send guidance, review approvals and continue saved conversations. Plans, goals, Skills, MCP and delegated Agents use the original Harness services. |
| Temporary capabilities | Ask the Agent to inspect available APIs, create Host/Client plugins, use them immediately through the activation flow, inspect failures and revise them. |
| Saved modules | Review exact source, install it in a workspace, choose reviewed startup behavior, disable it or export an npm archive. Module files remain editable project code. |
| Media player | Play audio/video without installing an external player. Search subtitles, bookmark moments, return from Memos or editor blocks, and control playback through the Agent. [Usage and limits](packages/media/README.md). |
| Party popper | Add an optional burst of colorful paper to deliberate Enter presses across module inputs, with reduced-motion support and configurable palettes. |
| Developer plugins | Build TypeScript/TSX packages with CSS Modules, typed Host/Client APIs and development reload. Contribute tools, services, prompts, Settings and interactive views. |
| Workspace composition | Switch projects or open independent windows. Compose providers and application components through Cordis dependencies and the original configuration layers. |
| Remote projects | Attach to Hosts and prepare managed SSH projects, with remote terminals, files, modules and plugin/configuration repair. [Independent desktop clients](specs/138-remote-clients.md) can share one Host while keeping separate terminal layouts, histories and drafts. |

The intended workflow is straightforward: **create a capability for the task, use it, revise it, then keep or share what is useful**. The Agent can propose source and respond to runtime errors. The selected cloud model has completed this lifecycle in twelve Linux journeys across the source desktop and actual AppImage: test-results and log-summary panels, each repeated three times per application. See [cloud qualification](specs/179-cloud-model-qualification.md) for the tested configuration and scope.

The built-in editor also supports [reviewed structured-document edits](specs/226-structured-document-proposals.md). Companion modules can propose changes to blocks, titles and properties; users compare before/after documents, accept or reject, and undo the complete change. Original Inspect discovers the contract. Native [selection Agent actions](specs/227-document-selection-agent.md) use the same review flow for rewriting, summarizing, translating and explaining selected text through the configured original Agent. Three approved-cloud desktop repetitions verify the recorded native rewrite/translation/explanation workflows. [Markdown selection actions](specs/231-markdown-selection-agent.md) share the original Agent and provide literal source review, acceptance/rejection and undo while respecting the file's saving preference; the linked specification records their verification scope.

[Module-defined document blocks](specs/228-document-module-blocks.md) let independent
modules add charts and controls through the slash menu. Edits use ordinary local
autosave and undo; stopping a provider retains readable content and original data.
The [local chart example](examples/modules/document-chart/README.md) includes inline
settings and English/Chinese controls. This is a scoped native-document capability;
live terminal/provider data, broader editor extensions and the full writing program remain open.

Native [document references](specs/229-document-references.md) can link or embed
whole notes, sections and individual blocks. Read-only embeds follow their sources,
retain a rich saved copy when sources are unavailable, and can become independent
editable content. Ordinary Markdown also supports [live document embeds](specs/230-markdown-document-references.md)
while retaining its authored reference syntax. Its last displayed content is
temporary, rather than a saved native reference copy. The full editor program
remains in progress.

Ordinary Markdown [renders formulas and Mermaid diagrams](specs/232-markdown-formulas-and-diagrams.md)
locally while keeping the original text buffer. Preview controls reveal source for
editing; autosave and undo retain original file bytes outside the edit. Source
mode, invalid-content recovery and module/app lifecycle have scoped Linux evidence.


[Reusable property definitions](specs/304-reusable-property-definitions.md) give
native and Markdown notes shared date, choice, text-list and scalar controls.
Adding a property remembers its type by name. Built-in preferences and external
modules configure the same original settings; changing a definition preserves
stored values, original source, saving and undo. Definitions belong to the editor
and are not automatically bundled or synchronized with note files.

Live Markdown [compacts document properties](specs/305-markdown-property-presentation.md)
while writing in the body. The entry opens the existing property controls; search
and selection reveal original YAML, and source mode remains available. New files
start at the body while restored drafts keep their caret. Presentation retains
original local files, exact-source copying, autosave and undo.

[Native document discussions](specs/308-native-document-discussions.md) introduce
text-anchored comments, rich replies and resolution inside local native documents.
Posted discussions use the original autosave, recovery and reviewed file merge.
[Private comment drafts](specs/309-durable-comment-drafts.md) retain rich input,
independent panes and captured targets through navigation, module stop and restart.
[Continuing a discussion](specs/310-continuing-document-discussions.md) preserves
private writing through file errors and offers explicit reply or new-passage
destinations when the original comment changes or disappears. Unsupported comment
links remain in private drafts until explicitly converted to text or edited.
[Suggested edits](specs/311-native-suggested-edits.md) keep proposed text separate
from the original until accepted, with captured-passage checks and the original
whole-document undo. Their current qualification scope is recorded in the spec.
[Markdown discussions](specs/312-markdown-discussions.md) add rich comments, replies
and resolution to ordinary `.md` files, with private recovery drafts, source-context
checks and exact undo through the existing source editor. Reading exports omit the
discussion metadata; original-format packages retain it.
[Markdown suggested edits](specs/313-markdown-suggested-edits.md) add private source
replacements, independent-file review and exact body/decision undo. Structural
proposals, real-time collaboration and authenticated sharing remain open.

[Markdown web cards](specs/314-markdown-web-cards.md) save bookmark details and
supported media links as readable HTML inside ordinary Markdown. Metadata requests
and players start explicitly through the existing owners; original source,
autosave, recovery and undo remain intact. Reading exports keep static links.

[Calendar property search](specs/315-calendar-property-search.md) finds native
notes and Markdown together by a named date property. Inclusive ranges use actual
saved `YYYY-MM-DD` values and leave source files unchanged; file modification
dates remain a separate native-document filter.

[Creating notes from links](specs/307-linked-note-creation.md) connects `[[`
completion to local note creation in both writing formats. Missing Markdown links
show their exact destination and a create/open action; existing drafts and autosave
retain their original behavior.

[Markdown collection import](specs/306-markdown-collection-import.md) accepts
folders, multiple notes and raw multi-note ZIPs. Notes stay ordinary local Markdown
with their directories and attachments. The preview identifies skipped files and
missing or ambiguous links; Wiki targets become relative while their visible labels
remain familiar. Interrupted publication uses the existing resumable import journal.
External app configuration, plugin behavior and Canvas layouts are not migrated.

[Markdown templates and fragments](specs/235-markdown-reusable-content.md) retain
ordinary local files, adjusted resource links and source undo. Native and Markdown
pickers provide rich previews. Templates produce independent copies; selected
fragments carry their reference definitions. The full document program remains
incomplete; the specification records acceptance scope and remaining limitations.

[Native document columns](specs/238-document-columns.md) arrange text, pictures and
tables side by side. Resize with a pointer or keyboard, move columns, or stack
them back into normal blocks; changes use the existing local autosave and undo.
Narrow panes stack automatically. HTML and PDF retain the layout; Markdown exports
in reading order with an explicit conversion notice.

[Native web bookmarks](specs/239-document-web-cards.md) retain links, titles and
descriptions locally, with explicit metadata refresh and normal autosave/undo.
Saved cards remain readable offline and export as static links. Optional
YouTube/Vimeo frames load only on request; live-service playback and desktop-origin
qualification remain open.

[Native document history](specs/237-native-document-history.md) compares rich saved
content, including images, formatting, tables and captured references. Restoration
uses the original file guards; **Undo restoration** returns body and metadata
together until another edit invalidates the receipt.

[Continuous transfer history](specs/280-continuous-transfer-history.md) connects
native typing with cross-document block moves and copies. Undo/redo follows the
writing sequence while the original editor views survive; dismissing a transfer
notice keeps keyboard history. Durable transfer receipts offer undo and redo after
restart, with current-file checks and original attachment ownership.

[Writing panes](specs/281-writing-pane-headings.md) keep close controls beside the
editable title. **Document actions → Close editor pane** remains available while
reading farther down; closing a view retains its document and source draft.

[External document locations](specs/282-external-document-locations.md) retain
open native notes and identifiable local Markdown across outside renames, including
pending writing, manual drafts and original editor history. Conflicting outside
content uses the existing comparison workflow. Following an open file does not
rewrite its authored links; reviewed library moves maintain those references.

[Historical Markdown links](specs/283-historical-links-after-outside-moves.md)
retain that same outside-move behavior when restoring earlier versions, including
images moved with a folder. Original historical source stays downloadable, and
restoration keeps the existing saving preference and undo.

[Editor save and recovery](specs/240-document-save-and-crash-recovery.md) now drains
pending automatic file saves before native window closure and requests prompt
persistence of original browser drafts. Failed writes keep current typing for
retry. Manually saved Markdown remains a draft until explicitly saved. Scoped
Linux crash evidence and remaining platform/storage limits are recorded in the spec.

[Long-document measurements](specs/271-long-document-writing.md) distinguish
correct saving from responsive writing. Native recovery avoids redundant copies
and unchanged writes; [incremental block conversion](specs/272-incremental-document-blocks.md)
also retains unchanged editing snapshots. [Source writing response](specs/298-writing-response.md)
avoids repeated recovery serialization and full-text byte counting. Three final-build
Linux runs at each size meet the unchanged 50/100 ms p95 targets for both formats
at 2,000/5,000 passages. The 5,000-passage Markdown median p95 improves from
80.4 to 48.1 ms, with about 3.5 MB more collected renderer heap. Sustained use,
mixed-library, media-heavy and cross-platform performance remain active quality work.

The [document library](specs/273-document-library-writing-layout.md) keeps search
and document range visible, moves secondary actions into a menu and shows active
filters even when their controls are collapsed. Compact panes open navigation
over the writing surface, with keyboard and pointer dismissal.

[Adaptive writing space](specs/299-adaptive-writing-space.md) gives the writing
panes priority beside Terminal and other modules. Navigation docks when there is
room for the current pane count and otherwise opens over the page. Choosing or
creating a note returns focus to its destination pane. Dragging existing document
content over the library button reveals destinations without replacing the
selection; original preview, file saving and undo still own the transfer.

[Markdown writing](specs/300-markdown-writing-surface.md) uses the editor's page
width and document typography, with centered, wrapping prose in live and reading
views. Source mode retains its configured gutters, highlighting and wrapping;
switching presentation preserves the file, saving preference and original undo.

[Attachment filenames](specs/301-attachment-file-renaming.md) can be changed from
the attachment library, with a preview of native and Markdown reference updates.
The existing file-move journal retains originals and interrupted recovery. Media
details expose a separate display name, so changing a label has an explicit meaning.
[Shared attachment references](specs/302-shared-attachment-references.md) include
other configured editor libraries, including hidden Markdown roots. Reviewed
changes preserve each module's folders and refuse publication over another
module's unsaved draft; successful changes refresh the original open buffers.

[Restored attachment references](specs/303-retained-attachment-portability.md)
can use the same retained originals in exports and cross-device synchronization.
The originating device keeps the physical rename and exact restored document;
recipients receive ordinary files at the referenced paths. An independently
created file at a former path takes precedence over retained bytes.

[Contextual creation](specs/274-document-creation-context.md) places Markdown notes
in the selected mixed-library directory or workspace root. Creation tooltips show
the destination, and same-title native tabs expose their distinguishing locations.

[Rich Markdown paste](specs/275-markdown-rich-clipboard.md) converts copied
headings, formatting, lists, tables and local images in one undoable insertion.
It retains automatic/manual saving, ordinary code/plain paste and original
document links. Preparing a paste never overwrites newer writing or another
document. Broader clipboard interoperability and the editor program remain open.

[Library content drops](specs/285-library-content-drops.md) let you drag native
blocks or Markdown selections to another document's library row. The original
conversion preview opens at that destination, with placement, copy/move and undo.
Original files stay unchanged until confirmation.
[Direct canvas drops](specs/289-cross-format-canvas-drops.md) also move or copy
native blocks and Markdown passages between visible documents at the pointer's
insertion position. Complete ordinary content transfers immediately; lossy
conversion and selections expanded to whole blocks use the existing review.
Local assets, links and exact-file undo use the original transfer history.
[Same-file selection drops](specs/290-same-file-selection-drops.md) move or copy
the exact selected text between two views of one Markdown file, with inline
placement, ordinary undo and retained manual drafts.
[Markdown list destinations](specs/291-markdown-list-transfer-positions.md) accept
transferred content between ordered, unordered and nested items through the same
picker or direct drop, preserving local assets, references and exact undo.
[Individual Markdown list items](specs/292-markdown-list-source-transfers.md)
can also move or copy with their children, media and references. Partial selections
receive the existing review; retained source items keep their shared definitions
and list identities. Cross-window dragging and broader writing fidelity remain open.

[Markdown version history](specs/236-markdown-version-history.md) keeps local
snapshots, highlights changes and restores earlier content with ordinary undo.
It retains manual drafts and follows the file through reviewed moves.
[Markdown reading and navigation](specs/286-markdown-reading-and-navigation.md)
adds a retained reading mode, heading outline and document statistics. Reading
keeps local content selectable and searchable while protecting it from editing;
returning to editing retains the previous source/live view and original undo.
[Reference definitions](specs/293-markdown-reference-presentation.md) collapse to
a compact editable entry in Live Markdown and disappear from reading mode.
Selection and search reveal their original source; editing a definition retains
local image updates, automatic saving and ordinary undo.
[Markdown writing structure](specs/294-markdown-writing-structure.md) adds readable
lists and highlighted fenced code with language, copy and source-editing controls.
Reading hides the fences; Live Markdown retains direct source access. Source
copy/cut preserves authored mixed line endings through ordinary undo.
[Multiline document search](specs/295-document-multiline-search.md) adds native
cross-paragraph matching and multiline replacement fields. Alt+Enter inserts a
line break; Enter/Shift+Enter navigate matches. Replacement newlines are soft line
breaks, while unchanged captured boundaries retain their original blocks. Media,
module blocks and separate cells or columns bound searchable text runs.
[Markdown selection formatting](specs/296-markdown-selection-formatting.md)
provides contextual bold, italic, strike, inline code and heading controls.
Parsed operations preserve prose structure and untouched source bytes through
original autosave and undo. Alt-F10 reaches the selected-text controls; source
search also accepts pasted queries immediately. The complete writing program
and broader interoperability remain open.
[Markdown link authoring](specs/297-markdown-link-authoring.md) adds Mod-K and a
contextual dialog for creating, editing and removing links. The original document
library supplies local-note choices. Rich labels, reference identities, actual
file saving and ordinary undo remain intact; outside changes invalidate an open
edit. Web links use the existing desktop browser-opening policy.
[Mixed writing panes](specs/287-mixed-editor-panes.md) place Markdown beside a
block document, retaining separate editing, undo, local saving and reading
positions. [Source writing panes](specs/288-source-editor-panes.md) also support
two Markdown/source files or two views of the same file, with independent undo,
reading modes and positions through one file-saving owner. The shared toolbar
follows the selected pane, and narrow layouts stack the two views. Broader
writing quality, interoperability and performance remain active work.
[History retention](specs/284-document-history-retention.md) adds explicit age/latest
review, selected-version deletion and interrupted cleanup in editor settings.
Current documents, attachments, drafts and undo remain intact. Automatic retention,
broader storage management and the editor quality program remain open.

## Develop and share plugins

Use the [SDK matching your target application](docs/plugin-compatibility.md), then follow [Plugin authoring](packages/plugin-tools/README.md). The standalone SDK can create an independent author workspace and upgrade a copy of an existing project. The local dev.40 SDK also supports explicit release checks and verified downloads; independent download, installation, author upgrade, build and export pass. Both complete dev.40 local Linux release variants also pass. Public SDK hosting remains open.

Saved modules can be exported directly from the app. Managed installations accept npm bundles and local archives through **Desktop Plugins…**, with replacement, removal and failed-update recovery. Source development can use `pnpm desktop:managed` to prepare that installation flow. See [Sharing modules](docs/usage.md#share-a-saved-module) and [Managed packages](specs/26-managed-plugin-packages.md).

Package installation and updates restart the Host, ending live terminals and background jobs. Saved source and conversation history remain; arbitrary live plugin state is not restored. Dynamic plugins retain Harness's cooperative trust model: its VM is not a hostile-code security boundary. Client plugins need a connected page. These execution and lifecycle boundaries are described in the [compatibility guide](docs/plugin-compatibility.md).

## Current status

Rove is pre-stable. Public application and SDK releases are not available yet.

The [editor capability checklist](docs/editor-capabilities.md) separates existing
writing, personal-library and Agent/module features from their remaining gaps.
The editor is not yet qualified as equivalent to Notion or Obsidian.

The source checkout includes a workbench UI redesign and a separate module
library after the frozen dev.40 qualification below. New workspaces open with
Terminal; additional tools are created or installed when needed.
Those retained release results describe the earlier source snapshot.
See [UI implementation](specs/184-ui-overhaul-foundation.md) for the shared Dark/Light
foundation and [workspace direction](specs/194-developer-workspace-delivery.md)
for the current product scope. Packaged release inputs have not been replaced.

| Surface | Verification status |
| --- | --- |
| Retained predecessor: **0.1.0-alpha.10-dev.20** | Both complete local Linux x64 release variants pass, including application/SDK upgrades and automatic replacement. Independent clone installation/build and focused Orca screen reader checks also pass. |
| Prepared default: **0.1.0-alpha.10-dev.40** | Adds explicit SDK release checks and verified archive downloads. Sixteen initializer tests pass. Build/type/integration gates, matching runtime/SDK preparation and independent downloaded-archive installation, dev.39 author upgrade, build and export pass. Independent source build and exact runtime/SDK archive comparison also pass. Both matching desktop packaging variants, exact contents and local release verification pass, with frozen inputs reviewed. Both complete Linux release variants and their evidence reviews pass, covering 350 desktop cases. Six selected-cloud source-desktop and six actual AppImage module journeys also pass. A normal independent Git clone installation/build and four matching Orca terminal checks pass. Dev.20 is retained for local rollback. |
| Frozen candidate: **0.1.0-alpha.10-dev.39** | Fixes usable output and controls in small stacked terminals. Both complete local Linux release variants pass: 350 desktop cases, with 778 screenshots reviewed, including actual AppImage replacement/relaunch and matching SDK workflows. The unchanged 30-minute source, independently installed and actual AppImage workloads also pass with reviewed measurements and screenshots. The seven corrected installed-desktop entry cases also pass, with fourteen launch receipts and eleven screenshots reviewed. The separate fixed-setting memory investigation and its review complete with a largely level final aggregate window; broader memory behavior remains unqualified. This candidate has not replaced the prepared default. See [qualification and limits](specs/175-terminal-pane-space.md). |

The selected cloud configuration passes creation, direct refresh, same-plugin repair, exact-source saving, cold restart and disabling across two randomized tasks and three repetitions in both the source desktop and actual AppImage. All twelve journeys pass with 428 model requests and zero retries. Other models, tasks and presets need their own evidence; the earlier failed local-model attempts remain recorded.

The independent source clone also passes all 581 existing service-test cases
across the complete suite and a focused supplement for its four optional shell
cases. Source files and compiled application outputs remain unchanged.

Native macOS/Windows execution, public delivery and updates, hosted CI, broader plugin compatibility, accessibility and long-running load remain open. [Capability status](specs/101-capability-status.md) records supported workflows, limits and earlier candidate failures. [Terminal layout verification](specs/175-terminal-pane-space.md) records the latest native fixes and remaining delivery work. [Product completion](specs/09-product-completion.md) preserves the full requirements.

## Contribute

Read [Contributing](CONTRIBUTING.md) for setup, code ownership and focused checks. Shared runtime behavior follows the corresponding Harness implementation; terminal-specific behavior contributes through its existing services and slots. All project documentation and product text are in English.

The [specifications](specs/README.md) describe the vision, product behavior and acceptance evidence. The [product completion plan](specs/09-product-completion.md) retains the full remaining scope. [Vendored dependencies](vendor/README.md) documents the pinned upstream sources and adaptations.

Rove is [MIT licensed](LICENSE). Bundled dependencies retain their [third-party notices](THIRD_PARTY_NOTICES.md).
