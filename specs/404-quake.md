# Quake: optional motion across modules

Date: 2026-12-18.

## Experience

Quake is an independent built-in module, disabled by default. Enable it from
Modules, then Configure to choose **Whole app** or **Current pane**, and
**Light**, **Medium** or **Strong** shake. **Shake on Enter** defaults to
**All module inputs**, including Terminal, the text editor, Memos and Agent chat.
It can be restricted to Terminal or turned off independently of explicit module
requests. A compact preview moves only its own sample. No permanent view,
toolbar or terminal preference is added.

Settings save automatically per workspace. Enabling remembers automatic startup
through the existing module owner; disabling removes subscriptions, settings UI,
styles and playback. Saved values remain available on re-enable. Previous
scope/strength-only settings acquire the all-input default without losing values.

## Ownership

- Quake observes trusted, non-repeating Enter on editable module inputs in the
  capture phase, before rich editors consume the key. It does not read text,
  consume events or change editing behavior. Terminal's accepted input event
  supplies its own trigger; the generic listener skips terminals to avoid doubles.
  Paste, output, API/Agent text writes, Ctrl/Meta/Alt shortcuts and IME confirmation
  are excluded.
- Other Client modules can call `ctx.get('roveQuake')?.shake({ workspaceRoot, source })`
  through the original Cordis optional-service interface. The optional source is an element in the module's
  visible pane. Quake filters by workspace and respects its scope/strength
  settings. With Quake disabled, the service is unavailable. The active Quake workspace owns service registration and disposal, and stale
  references become inert. No mandatory dependency, additional runner or special
  event bus is introduced.
- `@rove/quake` remains an inspectable/exportable Host/Client source module. The
  original Host settings service validates `scope: app | pane`,
  `strength: light | medium | strong` and `enterTrigger: all | terminal | off`.
  Defaults are `app`, `medium` and `all`.
- The Client owns a 160 ms decaying recipe with peak horizontal displacement of
  2, 4 or 8 CSS pixels. It uses the original settings mirror, locale registry,
  styles owner and Slot lifecycle.
- The frame supplies cancellable `motion.play` through the original
  `rove.workspace.effects` root list slot. Requests carry an optional source
  element, with no terminal identity or terminal availability requirement.
  The frame resolves any workspace pane or the Agent sidebar. A module's active
  native editing dialog moves by itself in pane mode, or alongside app content
  in whole-app mode, because top-layer dialogs do not follow ancestor motion.
  App settings, unrelated overlays, hidden panes and the OS window are excluded.

## Lifecycle and accessibility

At most one motion playback runs at a time; it can include the app and its active
module dialog. New triggers replace playback without queuing offsets. Completion
removes every animation; no persistent transform or containing block remains.
Input focus and layout dimensions are untouched.

Reduced motion suppresses Quake and its preview. Hiding or unfocusing the window,
changing workspaces or disposing the module cancels playback. Leaving workspace
panes cancels their motion; the Agent sidebar remains independently available.
Slot cleanup removes the optional service, Cordis and keyboard listeners, and
cancels playback.
Disabling Terminal does not affect Quake in other modules.

## Verification

The focused Host test covers opt-in defaults, settings validation, stale writes,
exact source export and ordinary disposal without model inference. Electron
journeys cover terminal input/lifecycle and cross-module input, native editing
dialogs, Agent chat, independent Client service callers, legacy settings and
continued operation with Terminal disabled. Build, renderer/test types, locales
and the original Harness Slot catalog are checked as well.

Desktop execution is qualified on Linux; macOS, Windows and physical IME input
are not exercised by this checkpoint. Synthetic composing key events are checked
for exclusion, and the real browser keyboard path is used for ordinary input.
