---
name: cordis-plugin-development
description: Create, modify, debug, or extend dynamic Cordis Plugins, including Host Services and Events, Client Slot and theme UI, Package-private Client-to-Host calls, dynamic Tools, version updates, approval failures, and runtime diagnostics. Use this Skill to route a user request to the correct platform and Inspect Provider, then define, run, repair, or roll back the Plugin.
---

# Develop Dynamic Cordis Plugins

First determine whether a capability belongs on Host or Client, then query the real interface before writing code. Never infer a complete API from a Service name, Event payload, Slot props, theme token, or example.

## Standard workflow

1. Call `cordis_inspect_list` for the registered Host/Client Provider and method names. Directory pages contain names, not schemas. Follow `nextOffset` using the list tool's top-level `offset`. Select `platform`, `provider`, and `method` on that same tool to obtain one complete method schema.
2. Query only the contracts needed for the implementation. Put the selected method's arguments inside `cordis_inspect_query.input`. For a Rove workspace view, inspect the Client `Slots.listSubTree` schema, then query `{"platform":"client","provider":"Slots","method":"listSubTree","input":{"root":"rove.workspace"}}`. Repeating a query without `input` returns the same directory; it does not descend or advance a page.
3. For a new Plugin, design its first Package. To modify an existing Plugin, first use `cordis_inspect_self(pluginId, packageId)` to read the base source and diagnostics.
4. Write plain JavaScript in `code.host`, `code.client`, or both, then call `cordis_define`.
5. Call `cordis_run` with the final `pluginId` and `packageId` returned by define.
6. Handle approval, waiting, Client loading, and render failures from the Run card, steering messages, or `cordis_inspect_self`.
7. Use `cordis_stop` to disable the Plugin temporarily. Use `cordis_undefine` only when it is no longer needed.

Do not wait in the same turn for user approval or asynchronous browser results. After `cordis_run` returns `awaiting-approval` or `starting`, end the current Tool flow and wait for the system to report the final outcome through state updates and steering.

## Execution environment

Both `code.host` and `code.client` are plain JavaScript function bodies that return a Cordis Plugin. They are not compiled by TypeScript, JSX, or a bundler.

Do not use:

- `import`, `require`, TypeScript types, `as`, decorators, or JSX;
- globals not confirmed by `Builtin.listBuiltins`;
- guessed access to `window`, `document`, `process`, `Buffer`, `fetch`, or native timers.

Client React code must use `React.createElement(...)`.

Correct:

```js
return {
  apply(ctx) {
    const slots = ctx.get('slots')
    if (slots === undefined) return
    slots.inject('tool.view.cordis', () => slots.register(
      { name: 'tool.view.cordis', key: 'self' },
      () => React.createElement('div', null, 'Hello'),
    ))
  },
}
```

Incorrect:

```jsx
return {
  apply(ctx) {
    return <div>Hello</div>
  },
}
```

JSX is not the only problem in this example. `apply()` registers lifecycle contributions and cannot return a React Element as the Plugin result. UI must be registered in a queried Slot.

## Read the relevant reference

The full instructions are split by task. Use the original `read` tool to read
the relevant files below before writing that part of a Plugin. Resolve each
path relative to the `Base directory for this skill` supplied above by the
Skill tool. Each file fits in one ordinary read; do not load every file for a
task that needs only some of them.

| Work | Read |
| --- | --- |
| Choose Host/Client, discover exact APIs and use the Cordis tools | [Discovery](references/discovery.md) |
| Access Services, own effects, run timers or listen to Events | [Runtime](references/runtime.md) |
| Register UI, use Slot props, add Settings or style components | [Client UI](references/client-ui.md) |
| Call Host from Client, register model Tools or handle live data | [Host and Client](references/host-client.md) |
| Activate, update, roll back, modify an existing Plugin or repair a failure | [Lifecycle and repair](references/lifecycle.md) |

For a Host/Client view, read Runtime, Client UI and Host and Client, then
inspect the actual APIs you need. Read Lifecycle and repair before updating
an existing Plugin. These files retain the complete Harness guidance; their
examples do not replace inspection of the current application composition.
