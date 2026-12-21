# Reading websites from linked documents

Status: implemented with scoped Linux desktop and independent-browser qualification. This increment advances
A08/K10 in the original three-layer program; it does not replace publication,
access control or collaboration requirements with a narrower export requirement.

Add a Reading website format to the existing native and Markdown export flows.
Reuse linked-bundle capture, source/version checks, original resource leases and
module lifetime. Review the included notes and actual reading attachments before
download. The current root uses its captured edit and dependencies use saved
versions; exporting never saves or modifies a source.

The ZIP opens through index.html without Rove or a server, and can also be hosted
unchanged on a static web service, including under a path prefix. Provide readable
pages, a compact document list, full-text search, keyboard navigation and working
document, heading and block links. Use the maintained block/Markdown parsers and
exporters, original reference expansion and static module fallbacks. Retain local
media and technical content, without executing providers or fetching remote media.
Make simplification and unavailable embeds explicit.

Only reading content and its referenced attachments belong in the website.
Do not export original .rove.json/Markdown files, frontmatter, properties,
discussion metadata or private drafts. Rendered raw HTML stays code. The result is
an ordinary public reading copy: possession permits reading and there is no
password, remote revocation or hosted publication account implied by downloading.

Use bounded original archive/file rules. Generated page and asset names must not
depend on unsafe source paths. Serialize search text as data, escape titles and
labels, sanitize generated markup and keep page scripts/styles local. Abort on
missing local links/anchors, changed source/resource data, disposal or cancellation;
never silently download an incomplete collection.

Qualification must inspect real downloaded files and independent browser behavior
over file URLs and a static HTTP path prefix. Cover mixed cyclic links, duplicate
headings/block anchors, local media, native and Markdown roots, searchable visible
text, hidden/private content exclusion, stale/cancelled exports, keyboard and
compact EN/ZH presentation. Existing bundle and single-document export workflows
remain regressions. No daily profile changes or model inference apply.

## Implementation and qualification findings

The original DocumentBundleRun owns capture, resource leases, cancellation,
disposal and both pre/post-encoding checks. Website preparation is a detached
reading conversion, not a new document store or publication runtime. Generated
filenames are independent of authored paths. The bounded ZIP retains only
rendered-page assets and local navigation/search scripts. Generated pages use a
local-content CSP, sanitized body markup and text-only search-result rendering.
Search excludes metadata, renderer style data and hidden technical markup.

Actual qualification found and repaired three output defects: workspace document
links sharing the attachment scheme, IDs removed by the maintained HTML serializer,
and parsed block identities discarded while expanding an embed or converting
remote media to a link. The exporter now validates final sanitized targets. Code
containing a literal resource URL remains literal, and opaque provider URL fields
are not staged as media. Technical source rendering and list/table/column structure
remain with the original parsers and serializers.

Screenshot inspection corrected inherited aside styling in the website navigation
and low-contrast diagram connectors on a dark page. Compact navigation retains
keyboard focus and disables the obscured reading surface until closed.
An existing content-transfer regression also reproduced a Markdown formatting
popover covering document tabs after Select All. Its original CodeMirror tooltip
owner now fits controls within the visible writing area; the original click
workflow is retained for requalification rather than bypassed with forced clicks.

Initial run 01 stopped on an invalid CRLF discussion fixture before app launch;
the fixture now uses normalized passage offsets. Runs 02/03 retained the actual
attachment-routing and stripped-anchor failures. Run 04 reached all reading and
navigation checks but combined ordinary native-image display requests with export
requests. The corrected scenario separately records original display requests and
still refuses requests during export and independent reading. Run 05 added embed
and remote-image block targets and reproduced their lost identities. These
failures remain evidence, not successful qualification.

## Accepted evidence and remaining scope

All 52 affected domain/Host cases pass, including bounded archives, escaped search
data, transclusion identity/context, exact original bundles, stale checks around
custom encoding, cancellation and disposal. All nine desktop workflows pass on
build 07: reading websites, original linked bundles, native portability, Markdown
HTML/PDF/packages, both cross-format transfer variants, Markdown formatting, link
authoring and embeds. Run 06 retains four export passes and the two actual toolbar
interception failures; run 07 uses the product positioning fix without changing
those transfer scenarios.

Final build 08 changes only native reference snapshot/child identity handling in
the reading website converter. Its strengthened complete website journey passes
again in run 08, including copied snapshot IDs, authored child targets and an
opaque provider URL. This final targeted run is distinguished from the nine-case
build-07 regression; the other eight workflows were not redundantly rerun.

The website journey downloads both native-root and unsaved Markdown-root ZIPs,
checks exact media bytes and private-content exclusion, then closes Rove and
moves the original library away. An independent installed Chrome reads the
extracted pages over file URLs and a local static HTTP service with a path prefix.
Actual heading/paragraph/embed targets, search and keyboard result navigation,
image/audio readiness, formulas/diagrams, lists/tables/columns, custom fallbacks,
EN/dark and ZH/light/compact layouts all pass. No export or independent-reading
remote requests or page errors occur. Ordinary authored native-image display
requests are separately recorded rather than mislabeled as export traffic.

Renderer, Host and scenario type checks pass. The scenario configuration uses the
ES2023 library available in the required Node runtime; preceding configuration and
parser-signature failures are retained. Original i18n (2,896 EN/ZH messages),
Harness, shell, API, Slot and Slot-test gates pass. Four final screenshots were
inspected, two actual website ZIPs retained, 271 source inputs and 848 compiled
outputs match, and all eight private launchers are terminal with no live owned
processes. `.artifacts/reading-site-final-validation.json` records hashes, logs,
run results and these exact boundaries. Previous fixed-directory evidence was
preserved and restored by each run's wrapper.

This completes the scoped linked reading-copy export. Original Markdown expansion
limits remain in place; larger real-world collections and broader browser/platform
coverage need further qualification. Hosted publication, authentication,
password/revocation, simultaneous collaboration and the full forty-requirement
three-layer program remain incomplete.
