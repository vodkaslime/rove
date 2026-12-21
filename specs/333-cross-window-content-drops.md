# Cross-window content drops

Status: scoped Linux implementation and qualification complete. Advances D05;
all forty requirements and complete three-layer acceptance remain open.

## Purpose and boundary

Continue D05 in the forty-item editor program. A captured native block selection
or Markdown selection can be moved or copied to another editor window connected
to the same registered workspace and Host. Canvas insertion and library review
reuse the original converters, attachment leases, transfer journal and undo.

The drag payload remains an opaque, short-lived gesture token. The authenticated
Harness Remote stream binds it to the live source page generation. Drop resolves
the selection through that source owner; an arbitrary serialized path is never a
transfer instruction. Expired, cancelled, disconnected and changed sources fail
closed. Review may outlive native dragend but never its source owner.

Before writing, all registered editor pages guard the complete original transfer
write set using their existing native/source buffer owners. Dirty or live-edited
peers refuse the operation. Original observers receive the resulting journal
receipt after refresh so either window retains ordinary transfer undo/redo.
There is no additional persistence engine, socket, runtime or document database.

Cross-window same-file repositioning is explicitly refused: independent windows
do not share the single-buffer owner used by same-page selection moves. Cross-Host
and cross-workspace transfer are outside this increment. These remain D05 gaps.

## Qualification scope

- Coordinator bounds, workspace/generation checks, cancellation, stale receipts,
  duplicate claims, peer refusal, disconnection and transfer failure cleanup.
- Original planner/journal cases and original same-window drag regressions.
- Actual independent Linux desktop windows: native and Markdown move/copy,
  mixed conversion review, media, saved bytes, source/destination refresh,
  undo/redo, stale source, dirty third peer, cancelled review and forged tokens.
- Module teardown, EN/ZH narrow layout, original Host/Client types and integrity
  gates. Preserve private profiles and earlier immutable qualification evidence.

The final results and narrower evidence boundaries are recorded below.

## Implemented ownership and interaction

The built-in editor registers its transient gesture service through original
Cordis injection and Typert Remote. Each page follows the original Gateway stream;
a stream generation owns its ticket, captured sources and pending file guards.
The Host resolves the existing editor namespace before inspecting or executing
the original transfer. It cannot create a replacement repository from a supplied
namespace. No additional persistent transfer state or parallel undo stack exists.

Native block handles and Markdown selections use the same canvas/library targets
and original conversion review as same-page transfers. A trusted native foreign
hover can reveal compact navigation; a matching synthetic MIME type alone cannot.
Hover is only tentative feedback. At drop, the Host must resolve the opaque token
through the still-live source owner before any transfer can be prepared.

Unclaimed gestures expire after sixty seconds, or two seconds after dragend;
claimed reviews last at most ten minutes and remain tied to the source page.
The coordinator bounds peers, requests, queued frames and retained gestures.
Every affected editor page holds its existing native and Markdown owners before
writing. Source changes, dirty peer files, stale captures, new/disconnected pages
and expired gestures refuse or interrupt the operation. The original journal
retains partial writes and resumes through its established recovery path.

Refresh completes for native and Markdown owners before their original transfer
observers checkpoint undo. Either window can use ordinary undo/redo. Module stop
retires source registrations, and late session notifications cannot register the
same stopping owner again. A re-enabled module creates fresh owners. With peer
coordination installed, losing its transport never falls back to unguarded writes.

Review failures automatically scroll into view while retaining keyboard focus and
the original dialog controls. EN/ZH messages use the shared dictionaries. This
increment adds no permanent toolbar or new settings screen.

## Qualification and observed corrections

Final build **12**, desktop run **12**:

1. The new workflow launches independent Electron processes and private profiles
   against a common original Host. Actual native OS pointer input moves a native
   block between windows; source/destination canvases and saved files agree.
   Source undo/redo and destination undo restore the exact original files.
2. Native image copying preserves the source, exact SVG bytes and rendered natural
   size. Markdown-to-Markdown, native-to-Markdown and Markdown-to-native transfers
   retain their original conversion/expanded-selection review and exact-file undo.
   Files remain unchanged before required confirmation.
3. Trusted foreign hover reveals compact library navigation; dropping chooses the
   intended document and opens the original review. Cancellation retains both
   files. Same-file foreign drops explicitly refuse. Forged MIME tokens are
   consumed/refused without upstream text insertion.
4. A third independent desktop with a manual Markdown draft prevents a write to
   that file. The draft and both saved originals remain unchanged. After undoing
   the draft and closing the third desktop, a fresh transfer succeeds and undoes.
5. Module Disable/Enable retires old sessions; fresh owners can transfer and undo.
   Changing the source during a review refuses application. Closing the source
   desktop during Chinese/light compact review also refuses, retaining both files.
   The actual narrow width is checked, and refusal messages are in the viewport.
   The journey records no renderer page errors and all three processes exit.
6. Four original desktop workflows pass on the same final build: native dragging,
   cross-format canvas drops, library drops and same-file Markdown selection
   drops. Their original media, links, draft protection, undo, cancellation,
   module/application restart and narrow-layout assertions remain intact.

The **77 affected logic/Host cases** pass in `window-drops-logic-06.log`, including
fifteen coordinator cases. Those cover workspace/generation checks, claims,
bounded reviews, expiration, cancellation, dirty peers, joins/disconnects,
destination abort, failure cleanup, undo/redo/resume and pending receipts.
An actual original-Host case disconnects the guard after destination write:
the source remains, the original journal stays pending, and repository restart
resumes and exactly undoes it. This is a Host fixture, not a desktop process-crash
claim. The logic/Host source is unchanged from that run to final build 12; only
review-error scrolling and its desktop assertions changed after build 11.

Renderer/scenario and Host types pass. Original Harness, shell, API, Slot and
locale gates pass, including three Slot tests and **3,083 EN/ZH entries**.
The final checkpoint retains **377 unchanged input hashes, 910 matching compiled
outputs**, five inspected final-build screenshots and the completed private
desktop launcher. `.artifacts/window-drops-validation.json` records the exact
evidence and hashes. The preceding publication checkpoint remains unchanged.

Earlier failures remain retained:

- Runs 01–04 exposed native-input fixture constraints: unavailable `xdotool`,
  XTest's unavailable portal route, unsuitable automatic Wayland positioning,
  and initial virtual-device/modifier state. The fixture now uses a private
  Mutter RemoteDesktop session, explicitly X11 clients and read-only pointer/
  modifier observations. It releases held buttons/keys on exit.
- Run 05 caught use of the default repository instead of the editor's namespace.
  The service now resolves only the original existing scoped repository.
- Run 06 reached a real successful move but stopped on a nested BlockNote locator;
  the test now selects its intended first matching block element.
- Runs 07–08 exposed the first virtual keyboard modifier not taking effect.
  Input warmup and observed modifier state now precede the physical gesture.
- Run 09 passed three original workflows. Its library test drag point was covered
  by the formatting tooltip; the test now dismisses it with existing Escape while
  retaining selection. The cross-window test expected immediate application where
  whole-paragraph expansion correctly requires review; it now confirms that review.
- Run 10 passed the initial cross-window workflow but caught synthetic foreign
  MIME hover revealing compact navigation. Only trusted native foreign hover with
  an available bridge can now reveal it. Drop still requires the live token.
- Run 11 passed the expanded cross-window and library workflows. Lifecycle review
  also fixed stopping-session re-registration. Screenshot inspection then found
  refusal messages below the visible review body; final build 12 scrolls them
  into view and the strengthened final workflow verifies their visibility.

## Remaining boundary

Cross-window repositioning within the same file, unrelated Hosts/workspaces,
broader content/provider fidelity and other desktop platforms remain open.
The actual OS drag qualification is Linux X11 clients in a private Mutter session,
not native Wayland, macOS or Windows. Original live-editing and dirty-buffer
constraints remain; this does not qualify transferring content during live
collaboration. Reading links, authentication, synchronization and all other
three-layer requirements retain their separate acceptance boundaries.
