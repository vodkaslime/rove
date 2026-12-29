# Active mode and proactive delivery

**Status:** Implemented

**Scope:** A module-agnostic, user-controlled path from events produced by Rove modules to suggestions or follow-up turns in the existing DeepSeek Harness Agent.

Rove should let any module offer useful observations to the Agent without making every module implement its own wake-up logic. A terminal failure is one example. The same path must support editor conflicts, memo reminders, mail synchronization failures, media errors, dashboards, and modules created by users or Agents.

The design keeps event production separate from Agent delivery. Modules report bounded facts. An optional built-in `agent-reactions` module provides Active mode and uses the original Harness Agent Inbox. The feature is disabled by default because automatic context can consume model tokens and create visual noise.

The initial implementation ships the Host event service, the built-in `agent-reactions` Active mode module, compact collapsed conversation notices, and producers for Terminal, editor, memo, mail, and media. The module settings view keeps only bounded delivery limits.

## Goals

- Give every Host module one event path for observations that may deserve Agent attention.
- Keep the existing Harness Agent, AgentLoop, model route, permissions, and Inbox as the only execution runtime.
- Make proactive behavior opt-in, inspectable, reversible, and bounded.
- Keep a suggestion visually subordinate to the user's message and the Agent's final answer.
- Allow module-level rules without hardcoding Terminal-specific behavior into the application shell.
- Preserve workspace and session ownership for every event.
- Let modules publish events without exposing credentials, unbounded logs, or private document bodies.

## Non-goals

- A second Agent loop or a second model provider.
- Automatic repairs, external side effects, or approval bypasses.
- Waking cold sessions.
- Treating every module state change as an Agent event.
- Turning proactive events into fake user messages in the visible conversation.

## Architecture

```text
Module observation
        |
        v
proactive Host service
  normalize, bound, scope, deduplicate, retain
        |
        v
agent-reactions module
  apply Active mode lifecycle and delivery limits
        |
        v
Harness Agent Inbox
  inject() or followup()
```

### The `proactive` Host service

`proactive` is a low-level Cordis service. It owns the common event format, workspace/session checks, bounded context, deduplication, rate limiting, and in-memory diagnostics history. It emits `rove/proactive-event` for observers such as module views, diagnostics, and telemetry.

The service must expose two distinct operations in the finished design:

- `observe(input)`: normalize, retain, and emit an event without delivering it to a model.
- `deliver(event, policy)`: apply an explicit policy to one already observed event.

The existing `publish()` path is the first implementation slice. It should be refactored so producers do not accidentally spend model tokens merely by reporting an observation. The pre-stable API may change without a compatibility layer.

Every normalized event contains:

- `type`: a stable namespaced event name such as `editor.document-conflict`;
- `source`: the module or service that produced it;
- `summary`: a short human-readable description;
- optional bounded `detail` and `context`;
- `workspaceRoot` and optional `sessionId`;
- `severity`: `info`, `warning`, or `error`;
- an optional stable `dedupKey`;
- a creation timestamp.

Event data is truncated before it reaches history or an Agent. Producers must treat file content, command output, email bodies, webhook payloads, and dashboard data as untrusted external data.

### The `agent-reactions` module

`agent-reactions` is a built-in global system module. It is optional, can be stopped from Module Controls, and is disabled until the user enables it from Modules. While it is running, it subscribes to normalized proactive events and delivers them.

Its settings are stored in its own Settings namespace and rendered through the ordinary module settings surface. The application does not grow a separate Terminal-only control path.

The module applies its delivery budget, cooldown, and deduplication rules before sending the event to the original Agent Inbox. Stopping or disabling the module removes the subscription and immediately prevents later delivery.

## Delivery behavior

While Active mode is enabled, an idle Agent receives a normal follow-up turn. If the Agent is already working, the observation is queued as context without interrupting the current turn. A cold session is never started. The notice remains attributable and visually subordinate to the user's messages and the Agent's answer.

## Review, clarification, and quiet completion

Automatic delivery and user-requested review share the browser-safe behavior
contract in `packages/runtime/src/proactive-prompt.ts`. Evidence is bounded
separately so a large observation cannot truncate the clarification or permission
rules. The presentation extracts evidence without showing these instructions.
Manual review preserves the original command context, including the working
directory when supplied.

- Use relevant existing context and distinguish observations from inferences.
  Visible-shell events carry the completed command's captured output, bounded
  independently of other scrollback. Large excerpts retain their beginning and
  end so trailing errors survive the module's excerpt budget. Missing output
  remains missing; the Agent must not invent stderr.
- Give concrete help when the intent is known. Ask one specific missing question
  through the original `ask_user_question` capability when the answer changes
  the next step. Wait for the answer before dependent work. Dismissal, an empty
  answer, or a timeout supplies neither information nor permission.
- Clarification does not authorize changes. Existing permissions and the
  original approval mechanism continue to govern execution.
- Evaluate each new observation for recoverable intent before considering
  silence. An earlier quiet result does not classify later activity. A repeated
  failed attempt after an explanation may still need the missing question;
  changed targets or constraints are useful new evidence. Missing information
  in a recognizable task calls for clarification, not dismissal. Generic advice
  that merely restates an arbitrary command-not-found error is not useful help.
- Automatic review may finish without assistant prose for an expected,
  redundant, resolved, or otherwise low-value signal. It calls
  `proactive_complete` with the owning event ID; the original Tool execution
  records `no-suggestion` and calls `concludeTurn()`, without a second model
  request or synthetic assistant acknowledgment. An empty provider response
  remains an error. Explicitly requested reviews still receive an answer or a
  necessary question. The completion tool rejects user work, mixed observations,
  other actions, already-visible answers, and mismatched event IDs.
- An automatic check uses one subordinate source row. It shows checking while
  running, waiting while a question tool is pending, and a neutral “Check complete —
  no suggestion” only after a fully loaded Turn ends successfully
  with a matching successful quiet-completion result, no other tool activity,
  no visible answer, and no intervening user task. This
  describes the review outcome, not a claim that the original problem is fixed.
- On quiet completion, the source row becomes the Turn's single visible result,
  with a completion mark and secondary command context. Reasoning rows retire
  only after that verified outcome; normal replies, questions and failed checks
  retain the original Harness renderer. Original events remain in the trajectory.
  Empty slot anchors and bookkeeping wrappers consume no transcript spacing.
- Errors, cancellation, interruption, blocked execution, and output limits have
  distinct terminal states. Incomplete history cannot establish quiet success.
  Observations injected into unrelated ongoing work remain related context;
  they do not claim a separate completed check. All states derive from the
  original Turn and survive replay; later session activity does not restart them.

Verification covers prompt bounds, manual/automatic semantics, incremental and
replayed transcript projection, pending question resolution, incomplete history,
and the desktop reasoning-bearing quiet completion, history reload, empty-row
spacing, and provider-error presentation:
`packages/runtime/test/proactive-prompt.test.ts`,
`packages/desktop-integration/test/proactive-copy.test.ts`,
`packages/desktop-integration/test/proactive-status.test.ts`, and
`tests/proactive-review-desktop.spec.ts`.

## Settings

The module itself is the user-facing switch for Active mode. When it is enabled from Modules, observations can lead to an Agent follow-up. When it is stopped or disabled, observations remain available to diagnostics but are not delivered to the Agent.

The settings view exposes only the safeguards that keep Active mode quiet and bounded:

- a per-minute delivery budget;
- a cooldown window for repeated events;
- a maximum context excerpt length.

There are no separate quiet, suggestion, or follow-up choices.

## Module authoring contract

Modules publish observations through the Host service:

```js
ctx.proactive.observe({
  type: 'editor.document-conflict',
  source: 'editor',
  summary: 'A document changed outside Rove',
  context: { path, revision },
  severity: 'warning',
  dedupKey: `editor.document-conflict:${path}`,
})
```

The example is an observation only. The module does not call `Agent.inject()` or `Agent.followup()` itself. It owns its subscription through `ctx.effect()` and can use `ctx.proactive.list()` for a cold-safe local view.

Modules should publish only events that have a plausible next step for the Agent. They should not publish keystrokes, every playback position, every file save, or every line of a build log.

## Initial producers

The rollout should add producers in this order:

1. **Agent command failures**: keep the existing bounded failure observation for non-zero exit, timeout, signal termination, and spawn failure. User cancellation remains quiet.
2. **Visible Terminal commands**: publish only when shell integration reports a completed command with a known non-zero status. Interrupted commands and unknown statuses remain quiet.
3. **Text editor**: publish save failures, external-change conflicts, and explicitly requested diagnostics results.
4. **Memo**: publish explicit due reminders or sync failures, never every edit.
5. **Mail**: publish synchronization failures and user-configured important-mail rules, with message content excluded by default.
6. **Media and custom modules**: publish bounded playback or service failures when their module author declares the event.

Schedule and background jobs continue to use their existing DeepSeek Harness providers. They should not be reimplemented on top of this module. Future signed external-event adapters may normalize verified deliveries into the same observation path.

## Cost, safety, and lifecycle rules

- The default module state is disabled until the user enables it from Modules.
- Observation alone never spends model tokens.
- Every delivery is subject to deduplication, a per-minute budget, and bounded text.
- Events never authorize file changes, commands, mail sends, or other side effects.
- External content is labeled as untrusted context.
- Workspace and session ownership is verified before delivery.
- A busy Agent is never interrupted by a proactive event.
- A cold Agent is never started by a proactive event.
- Module stop removes subscriptions and prevents later delivery through Cordis effect disposal.
- The existing approval flow remains the only route for actions that change files, processes, or external systems.

## Implementation phases

### Phase 1: Separate observation from delivery

- Split the current `proactive.publish()` behavior into observation and explicit delivery.
- Keep the bounded event, deduplication, rate-limit, and ownership tests.
- Keep the default Host service delivery policy `off`; only the enabled Active mode module delivers events.
- Preserve terminal failure observations while removing implicit Agent delivery from producers.

### Phase 2: Build Active mode

- Add the built-in module manifest and Host settings namespace.
- Make module enable/disable the only user-facing Active mode switch.
- Keep only the budget, cooldown, and excerpt limits in the settings view.
- Subscribe to `rove/proactive-event` through Cordis effects.
- Deliver through the original `Agent.inject()` and `Agent.followup()` methods.
- Add grouped, collapsed context notices to the Agent sidebar.

### Phase 3: Complete visible Terminal coverage

- Emit a bounded observation from `TerminalCommands` when shell integration reports a known failed exit status.
- Preserve terminal/session/workspace identity.
- Use command identity and a cooldown to prevent duplicate notices.
- Verify that user interruption and unknown shell status remain quiet.

### Phase 4: Add module producers

- Add editor, memo, mail, media, and custom-module event contracts.
- Keep each producer opt-in to the shared event path.
- Add module-local tests and one end-to-end test for enabled and disabled lifecycle states.

### Phase 5: External adapters and polish

- Add signed webhook adapters only after the local observation and policy path is stable.
- Add diagnostics for suppressed, deduplicated, rate-limited, and delivered events.
- Measure token usage and visible-context density with representative noisy modules.

## Acceptance criteria

The design is complete when:

- Rove starts with Active mode disabled until the user enables its module.
- A module can publish an event without knowing whether an Agent is live or busy.
- Active mode starts at most one ordinary turn for an idle live Agent and never interrupts a running turn.
- Cold sessions remain cold.
- Repeated events stay within the configured budget and cooldown.
- Stopping `agent-reactions` immediately prevents new deliveries.
- Terminal, editor, memo, and at least one user-created module all use the same event path.
- All model-visible proactive context remains bounded, attributable, and reconstructable from the Agent's existing Session history.
