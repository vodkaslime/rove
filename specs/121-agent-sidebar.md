# Agent sidebar controls

**Status:** Delivered in the locally qualified alpha.9 prepared default. Expanded sidebar and capture-preview scenarios pass in source, independent installation, portable and actual AppImage applications. Both complete release qualifiers pass, with 75 manual-download and 78 configured-update desktop cases plus exact SDK upgrades. Actual alpha.8 upgrades retain a nonempty sidebar draft and selected width through hiding, resizing and page reload without extra model requests, including default/custom-profile one/two-window AppImage replacement. The alpha.8 runtime and earlier failures remain retained; public delivery and other-platform qualification remain open.

## User outcome

Developers can give their terminals the whole window, or widen the Agent conversation when reviewing code, plans or results. Hiding the sidebar keeps the Agent, its draft, pending interactions and generated Client plugins running. Showing it returns to the same conversation.

The topbar **Agent** button toggles the sidebar. Its accessible name and expanded state identify the action. A status indicator reports running Agent work and the selected conversation's pending answer, approval or failure. Existing original plugin approval controls remain available in their ordinary global panel and overlay.

The separator supports pointer and keyboard resizing through the existing `react-resizable-panels` dependency. The sidebar starts at 360 pixels, has a 320-pixel expanded minimum, and takes at most 60% of the available width. The terminal work area retains a 280-pixel minimum. The library owns sizing constraints, keyboard interaction and pointer cleanup. No animation delays terminal resizing.

The browser profile remembers the last chosen expanded width and visibility through Harness's original snapshot store. Active windows retain their independent controls; the most recent stored preference supplies the next page or app startup. Window resizing does not overwrite the user's stored width. A corrupted preference resets to the default and cannot block startup.

Attaching terminal evidence reveals the sidebar and retains the original capture's conversation ownership. Hiding it removes its descendants from keyboard navigation; focus returns to the toggle if it was inside the collapsing panel. Showing it through the toggle focuses the original message editor, with a sidebar-container fallback for non-editable views.

Opening a module's author or owning conversation also reveals the sidebar after navigation succeeds. Failed navigation leaves the current presentation unchanged. Automatic startup restoration retains the saved visibility preference.

## Original ownership

The existing native Client plugin owns a presentation-only persisted store. Frame replacement can reuse it. The native desktop frame uses the already installed panel library and keeps the original Conversation component mounted inside a collapsed panel. It does not select a different Session, cancel the Agent, dispose a Client plugin, replace an editor or approve a request.

The original `uiSession.pendingInteractions` remains the source of pending interaction state. Existing native application state supplies execution activity and failures. Terminal capture ownership, original conversation submission, Cordis disposal and operation policies remain unchanged.

Terminal-only compositions do not display the Agent button or separator. The original file/document sidebar retains its independent Layout state. Application/Host restart continues to end shell processes under the existing lifecycle.

## Required qualification

- Hide, reopen and resize a conversation while retaining exact editor/attachment drafts, the live terminal PID and shell variables, and the same mounted editor.
- Verify pointer and keyboard resizing, collapsed keyboard navigation, toggle focus, constrained narrow/wide windows and stored width/visibility after page and app restart.
- Attach terminal context while hidden and verify that the same conversation receives it without a model request.
- Keep an Agent running while hidden, observe pending questions/approvals, reopen and answer through original controls, and require exactly one completion.
- Retain independent controls across native windows, normal project navigation and replacement of the native frame; exercise terminal-only/full composition and original file panels.
- Recover malformed persisted preferences and keep source, managed and packaged failures visible.
- Run source, independently installed and packaged Electron journeys sequentially, inspect their rendered output, and retain the previous qualified release until a successor is qualified.

Public delivery, real-model quality, platform support and the full [product completion plan](09-product-completion.md) remain open.

The release qualifier includes the dedicated sidebar scenarios in all four application carriers. The shared version-upgrade capability check additionally hides, shows and resizes the upgraded sidebar, then reloads the page and verifies its width, Session and live terminal identity. The earlier check passes against the retained alpha.7 predecessor and separate corrected alpha.8 candidate: width changes from 360 to 442 pixels and restores to 442 after reload. Its editor was empty at that point, so this earlier result does not establish retention of a nonempty draft. The strengthened alpha.8-to-alpha.9 managed check below supplies that evidence. The complete expanded qualifier remains required.

The three shared `agent-sidebar-*` scenarios pass in the source application. They cover retained editor/file/capture drafts and the live shell, pointer and keyboard resizing, page/app restoration, damaged preferences, terminal capture while hidden, original questions, Client activation approval, module-author navigation and independent native windows. They also exercise a 720-pixel-wide window, topbar control bounds and width restoration after widening. Initial runs exposed early editor focusing and width persistence before React committed the resized panel; the corrected source passes. The question fixture now submits its selected answer through the original control, and navigation assertions allow the original activation-steering completion while requiring no extra model calls during navigation. All earlier failure logs and screenshots remain retained.

Existing Layout and terminal-only scenarios now check retained sidebar preferences through frame replacement and the absence of Agent controls in terminal-only mode. All nine selected source cases pass sequentially, including these checks and the directory, file and window regressions. The independent corrected runtime at `.desktop-build/runtime-agent-sidebar` is prepared and passes all twelve selected installed scenarios. At preparation, all 232 package manifests, 5,472 non-manifest files and 255 seed entries matched the build and integrity inventory; the retained candidate predates the subsequent capture-preview CSS correction. The completed candidate passes five portable and six AppImage cases, including the original sidebar checks, directory restoration and manual-update guidance; the AppImage command also verifies its actual packaged entry and seed. The later capture-visibility correction has separate evidence below; this preceding candidate does not establish its delivery. The reviewed source and installed screenshots show preserved attachments, terminal output, a live generated counter and independent window drafts; narrow-window controls remain within the viewport. Local build, test and development records are retained under `.artifacts/agent-sidebar/`.

## Capture preview correction

Review of the packaged restored-sidebar screenshot exposed a terminal-capture card shrinking beneath its heading when a file draft was also present. The first Remove button had only 21.25% viewport intersection. The expanded retention scenario reproduces that failure and requires the first preview and Remove controls to be fully visible, then opens the preview and removes the capture while retaining the text and file drafts.

The Rove-owned `.terminal-context-drafts` contribution now uses `flex: none` within the original composer stack. Its existing 240-pixel scroll limit remains. No Conversation owner, input admission or Harness implementation changes. The normal desktop build, release scenario typecheck, API metadata and 5,035-file import check pass. All three expanded source sidebar scenarios and all three original attachment scenarios pass; the reviewed screenshot shows the full card and controls. Earlier packaged counts qualify the preceding candidate, which does not contain this final CSS correction. Failure and corrected evidence are retained under `.artifacts/capture-visibility/`.

The corrected [alpha.9 release qualifier](122-agent-sidebar-release.md) also passes all three expanded sidebar cases against the independently installed, actual portable and actual AppImage successors. Their restored screenshots show the complete capture card and Remove control alongside the retained file and text drafts. Actual alpha.8-to-alpha.9 managed and portable upgrades explicitly enter a nonempty draft before exercising the sidebar; the recorded width changes from 360px to 442px and restores to 442px, with that draft retained and no extra model request. Reviewed evidence belongs to `.artifacts/agent-sidebar-release/corrected-visual-review.json`. Both complete qualifiers now pass, including all 75 manual-download and 78 configured-update desktop cases and actual automatic replacement. The verified alpha.9 runtime is the prepared default; final evidence is recorded in the release specification.

The configured successor qualifier exposed a test observation race during native window resizing. Twenty measured cycles retain the selected preference and settle within the unchanged width constraints; three early one-shot reads observe the intermediate flex layout. The shared assertion now waits for both bounds against one sample. [The release record](122-agent-sidebar-release.md#native-resize-assertion-correction) retains the failure, timing evidence and corrected verification status. Application code is unchanged.
