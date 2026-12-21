# Quake

An optional built-in module. Enable it in **Modules → Quake**, then open
**Configure** to choose the whole app or originating pane and one of three
strengths. Enter in all module inputs is the default, including Terminal, the
text editor, Memos and Agent chat. You can restrict Enter to Terminal or turn
automatic Enter triggers off. Settings save per workspace.

Quake observes trusted Enter in editable module inputs without consuming the
key or inspecting text. Terminal's accepted input event avoids double triggers.
The frame supplies module-neutral targets through `rove.workspace.effects`:
any workspace pane, the Agent sidebar, and module-owned editing dialogs.
Paste, output, Agent/API text writes, repeated keydown and IME confirmation do
not trigger the 160 ms effect. Reduced motion, hidden windows, loss of focus,
workspace changes and disposal cancel playback.

Other Client modules may request the same effect through the ordinary Cordis
service API, independently of the automatic Enter preference:

```js
ctx.get('roveQuake')?.shake({ workspaceRoot, source: event.currentTarget });
```

`source` is an element inside the caller's visible module pane, including the
Agent sidebar. It identifies the pane for **Current pane**; it does not override
the user's scope or strength. Omit it to use the focused pane, or for app motion
without a specific pane. Quake publishes this service only for its active workspace. With Quake
disabled there is no service, and the caller does not need a dependency on it.
Only deliberate requests produce motion; background document autosave does not
automatically shake the app. Disabling Terminal leaves other triggers intact.

This is an ordinary original-Harness Host/Client module: its source can be
inspected, customized and exported through Modules. No additional runner or
model is involved.
