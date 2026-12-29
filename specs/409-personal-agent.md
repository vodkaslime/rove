# Rove personal Agent: Muse-equivalent product plan

**Status:** Implemented: desktop-first personal Agent surface and Active-mode integration

**Scope:** Build the user-visible capabilities and safety principles described in
Meta Muse while keeping Rove's own Host, Cordis modules, DeepSeek Harness Agent,
and local-first desktop architecture. This is an independent implementation
plan; it does not copy Meta source code, private models, private infrastructure,
or proprietary connectors.

This plan extends [Active mode and proactive delivery](408-agent-reactions.md)
and [Proactive Agent events](320-proactive-agent-events.md). It does not create a
second Agent loop. The existing Harness Agent remains the only model runtime.

The current desktop delivery provides the first complete user-facing loop: the
Personal Agent workbench reads the authoritative Session, Goal, pending
interactions, observations, activity and jobs; users can create, edit, pause,
resume and complete a Goal; each observation can be handled or dismissed on its
own; and the existing Agent conversation remains the execution surface. The
remaining phases below describe the next Host-owned domains (durable task
orchestration, connector approvals, artifacts and memory) and are intentionally
kept separate from this first release surface.

## Product outcome

Rove should feel like a personal Agent that can take ownership of a goal, work
through the connected modules and tools, ask for approval when an action matters,
continue work in the background, and return only useful progress. A user should
not have to understand Cordis, Host processes, event buses, queues, or connector
implementations to use it.

The primary user journey is:

1. The user states a goal in the Agent conversation.
2. Rove turns it into a visible goal and a small set of tasks.
3. The Agent works through those tasks using approved tools and modules.
4. Rove records progress, artifacts, decisions, and failures in an activity view.
5. Rove asks for approval in a deterministic approval card before an
   irreversible action.
6. Work can continue after the conversation or application is closed.
7. Rove surfaces a message only when there is meaningful progress, a decision,
   a failure, or a completed result.

The module's lifecycle remains the only user-facing switch for **Active mode**.
There will be no separate "quiet", "standard", "suggestion", or "follow-up"
strategy controls. Internal budgets and safeguards remain bounded defaults and
are exposed only when a user explicitly opens advanced settings.

## Design principles

### One Agent runtime

Goals, background work, module observations, scheduled jobs, and user messages
all use the existing Harness Agent, AgentLoop, model route, permissions, and
Inbox. Rove must never create a second hidden conversational runtime for
proactive work.

### Goal-first, conversation-led

Chat is the easiest entry point, but a goal is the durable unit of work. A goal
has a status, tasks, decisions, artifacts, and activity independent of the
visible transcript. Side conversations may reference a goal without creating a
second copy of its state.

### Active, but selective

Modules report bounded observations. Rove decides whether an observation should
be grouped, queued, delivered, or suppressed. A module must not wake an Agent for
every save, keystroke, playback position, or log line. A meaningful notification
must contain a useful change, a blocked decision, a failure, or a completed
result.

### Deterministic control for consequential actions

Conversation is suitable for planning and explanation. It is not the approval
surface for sending mail, publishing content, purchasing, deleting data, or
changing permissions. Those actions use a visible approval card with an exact
action, target, scope, expiry, and accept/reject controls.

### Credentials stay outside the model

The Agent receives a typed capability or connector result, never a password,
OAuth refresh token, API key, or unrestricted network client. Credential-capable
workers live behind a Host-owned boundary and may insert credentials only after
policy and approval checks.

### Local-first execution

The first complete implementation runs on a user's Rove Host and uses a durable
local worker so work can continue after the renderer closes. A future hosted
worker can implement the same contracts. The product model must not require
Meta's cloud infrastructure before Rove can provide the core experience.

### Explainable state

The user can always answer: what is Rove doing, why is it doing it, what did it
read, what will it do next, what is blocked, and what did it change. Technical
names are kept in diagnostics, not in the ordinary product surface.

### No pre-release compatibility burden

The current app is pre-release. These contracts may be reshaped while the
feature is being built; do not carry dead legacy settings or compatibility
branches solely for old development snapshots.

## Current Rove foundation

The following pieces already exist and are the starting point:

- the Harness Agent, AgentLoop, sessions, Inbox, tools, and background jobs;
- Cordis Host and Client module lifecycles;
- terminal, editor, memo, mail, media, and user-created modules;
- the `proactive` Host service with bounded observations, workspace/session
  ownership, deduplication, rate limiting, and bounded context;
- the optional `agent-reactions` module, whose lifecycle is the Active mode
  switch;
- delivery to an idle live Agent through a normal follow-up and delivery to a
  busy Agent as queued context without interrupting its current turn;
- existing Host-side settings, approvals, storage, attachment, and recovery
  primitives that can be reused by the new services.

The following are not yet equivalent to Muse and are part of this plan:

- durable goals, tasks, runs, and background continuation after app closure;
- an activity ledger and user-facing progress model;
- a common connector and credential boundary;
- browser automation behind a controlled broker;
- deterministic approval cards for all consequential connector actions;
- first-class Artifacts and artifact revisions;
- user-controlled Memory and goal-specific context;
- a product surface for Goals, Activity, pending approvals, and useful
  notifications;
- mobile, Web, voice, and cross-device clients;
- the stronger isolation and egress controls needed for unattended work.

## Target architecture

```text
Rove clients (desktop first; Web/mobile later)
        |
        v
Host application services
  Session / Agent runtime       Goal and task service
  Active mode policy            Scheduler and worker leases
  Activity ledger               Notification service
  Approval broker               Memory service
  Connector registry            Artifact service
  Credential vault              Browser broker
        |
        +--------------------+
        |                    |
        v                    v
  Sandboxed task workers   Credential-capable workers
  terminal/files/modules   connectors/browser/egress
        |                    |
        +----------+---------+
                   v
          Host-owned durable state
       goals, tasks, runs, events,
       approvals, memory, artifacts
```

The renderer consumes snapshots and submits user decisions. It must not own
credentials, schedule durable work, execute connectors, or decide whether an
action is approved.

### Core services

#### `goal`

Owns the durable user-facing objective and its lifecycle. It validates a goal's
title, intent, desired outcome, priority, owner session, and linked context.

#### `task`

Owns actionable work under a goal. Tasks have dependencies, retry limits,
schedule information, execution policy, and a clear next state. A task may be
interactive, scheduled, event-triggered, or waiting for approval.

#### `run`

Owns one execution attempt. It records the Agent steps, tool calls, approvals,
artifacts, errors, cancellation, and final result. A run can be resumed without
replaying completed side effects.

#### `scheduler`

Owns due times, event subscriptions, leases, retries, backoff, and concurrency
limits. It uses the existing Harness job lifecycle where possible and adds the
durable state required to resume work after a renderer or Host restart.

#### `activity`

Owns the user-readable record of work. It stores state changes, decisions,
tool summaries, approvals, artifacts, failures, and notifications. Raw secrets,
unbounded command output, and private message bodies are never copied into the
activity stream.

#### `approval`

Owns pending capabilities and user decisions. Approval state is authoritative
in the Host and cannot be satisfied by a conversational message pretending to
be an approval.

#### `connector`

Registers typed capabilities for mail, calendar, browser, files, media, and
future services. Each connector declares read actions, write actions, risk
class, credential scope, and the approval policy it requires.

#### `credential-vault`

Stores refresh tokens, passwords, API keys, and session cookies in a Host-only
store. Connector workers receive short-lived, scoped surrogates or typed calls;
the main Agent never receives the underlying secret.

#### `artifact`

Stores durable outputs such as documents, PDFs, tables, dashboards, web pages,
images, and generated module views. Artifacts have a stable identity, revision,
owner goal/run, MIME type, and explicit open/download permissions.

#### `memory`

Stores user-approved facts and preferences separately from transient context.
Every memory record is inspectable, editable, and deletable. Automatically
learned material must be marked as a proposal until accepted by the product's
memory policy.

## Durable contracts

The exact TypeScript types may change during implementation, but the product
contracts should contain these concepts:

```ts
type Goal = {
  id: string
  title: string
  objective: string
  status: 'active' | 'paused' | 'blocked' | 'completed' | 'archived'
  priority: 'low' | 'normal' | 'high'
  createdAt: number
  updatedAt: number
  nextReviewAt?: number
  contextRefs: string[]
}

type Task = {
  id: string
  goalId: string
  title: string
  status: 'queued' | 'running' | 'waiting-approval' | 'blocked' |
    'completed' | 'failed' | 'cancelled'
  kind: 'interactive' | 'scheduled' | 'event' | 'retry'
  dependsOn: string[]
  nextRunAt?: number
  attempt: number
  maxAttempts: number
}

type Run = {
  id: string
  taskId: string
  status: 'running' | 'waiting-approval' | 'completed' | 'failed' |
    'cancelled'
  startedAt: number
  finishedAt?: number
  approvalIds: string[]
  artifactIds: string[]
  resultSummary?: string
  errorSummary?: string
}

type Approval = {
  id: string
  runId: string
  action: string
  target: string
  purpose: string
  scope: string
  risk: 'low' | 'medium' | 'high'
  status: 'pending' | 'approved' | 'rejected' | 'expired' | 'cancelled'
  expiresAt: number
}

type Artifact = {
  id: string
  runId: string
  title: string
  kind: 'document' | 'pdf' | 'table' | 'dashboard' | 'web' | 'image' | 'file'
  revision: number
  location: string
}
```

Existing proactive observations remain bounded event records. They should gain
durable delivery state only when they are promoted into a task, notification,
or activity entry. Observation alone still never spends model tokens.

## User flows

### Create and run a goal

1. The user says what outcome they want.
2. The Agent proposes a short plan and asks only for missing information.
3. Rove creates a Goal and Tasks after the user accepts the plan, or creates a
   clearly marked draft when the user asked for exploration.
4. The Agent executes safe read-only steps automatically.
5. A consequential step creates an Approval card and pauses the Run.
6. The user's decision resumes or terminates the Run.
7. The result, artifacts, and next steps appear in the Goal and Activity views.

### Continue work in the background

1. A scheduled or event-triggered Task acquires a Host worker lease.
2. The worker resumes the Run from durable state, not from an unbounded prompt
   replay.
3. The run obeys time, token, tool, network, and concurrency budgets.
4. A result is stored even if no client is open.
5. Rove sends a notification only for completion, a meaningful change, a
   failure, or a decision that needs the user.
6. Opening the notification restores the Goal, Activity entry, and exact
   approval context.

### Handle module observations

1. A module calls `ctx.proactive.observe(...)` with a bounded fact.
2. The Host validates workspace/session ownership and labels external content
   as untrusted.
3. Active mode applies deduplication, grouping, cooldown, and a relevance
   threshold.
4. If a matching Goal exists, the observation is attached to that Goal. If no
   Goal exists, it may become a single pending suggestion or remain in
   diagnostics.
5. An idle live Agent receives a normal follow-up; a busy Agent receives queued
   context; a cold Agent is not conversationally woken merely by noise.
6. A durable scheduled Task may run independently of a live conversation and
   notify the user when it reaches a meaningful state.

### Approve an action

1. A connector or browser worker submits a typed action request.
2. The Approval service checks connector policy, target, scope, risk, and
   expiration.
3. The client shows a direct approval card outside the transcript.
4. Approval creates a narrowly scoped capability; rejection records the reason
   and returns the Agent to a safe state.
5. The worker executes only the approved action and records the outcome.

### Review an Artifact

1. A Run produces an Artifact with a stable identity and revision.
2. The Agent message links to the Artifact rather than dumping a large result
   into the transcript.
3. The user can open, edit, download, share through an approved connector, or
   ask the Agent to revise it.
4. Each revision stays linked to the originating Goal and Run.

## Product surface

The first desktop UI should add only four concepts:

### Agent conversation

Remains the primary entry point. Goal creation, explanations, and ordinary
questions happen here. Background messages are visually distinct but compact;
they do not masquerade as user messages.

### Goals

A focused list of active, blocked, completed, and archived goals. Each row shows
the outcome, current progress, next step, and last meaningful update. Opening a
goal shows Tasks, Activity, Artifacts, and pending approvals.

### Activity

A readable timeline for what Rove did, what it observed, what it is waiting for,
and what changed. Raw tool traces remain behind an optional details affordance.

### Approval cards and notifications

Approvals show exact action and target with explicit controls. Notifications
deep-link to the relevant Goal or Run. A notification can be dismissed, snoozed,
or opened; it never forces the user to process a global batch of unrelated
observations.

The existing Modules surface continues to show **Active mode** as an ordinary
optional module. There is no separate global proactive settings dashboard.

## Delivery phases

### Phase 0: Contract and instrumentation

Deliver:

- stable Host contracts for Goal, Task, Run, Approval, Activity, Artifact,
  Connector, and Memory;
- a Host-owned durable state boundary and migration-free pre-release schema;
- structured run IDs, correlation IDs, cancellation, and bounded diagnostics;
- contract tests for restart, duplicate delivery, stale decisions, and ownership.

Exit criteria:

- the renderer cannot mutate durable state directly;
- every background action has a Goal/Task/Run identity;
- existing proactive tests continue to prove disabled, enabled, busy, idle, and
  cold-session behavior.

### Phase 1: Durable goals, tasks, and runs

Deliver:

- Goal and Task services with explicit lifecycle transitions;
- Run persistence and resumable Harness execution;
- scheduler leases, retries, backoff, cancellation, and concurrency limits;
- a local background Host worker that survives renderer closure;
- completion/failure notifications tied to a Goal.

Exit criteria:

- a user can create a goal, close the renderer, reopen it, and see correct
  progress;
- a worker crash never duplicates a completed side effect;
- a cancelled task remains cancelled after restart;
- no cold conversational Agent is silently started by a module observation.

### Phase 2: High-signal Active mode

Deliver:

- durable observation receipts and delivery outcomes;
- relevance scoring based on severity, user intent, Goal linkage, novelty, and
  expected next step;
- grouping of repeated observations into one readable update;
- single-item actions: handle now, later, dismiss, and mute this source;
- notification center and deep links to Goal/Activity;
- explicit budgets for Agent turns, tokens, tools, and notifications.

Exit criteria:

- a noisy module cannot fill the transcript or consume an unbounded token
  budget;
- users can resolve one pending item without processing unrelated items;
- Active mode remains one module-level on/off control;
- every surfaced suggestion explains why it appeared and what can happen next.

### Phase 3: Approval and credential boundary

Deliver:

- Host-owned credential vault;
- typed connector action requests and capability tokens;
- approval cards for mail sends, purchases, publication, deletion, permission
  changes, and other irreversible actions;
- scoped allow-once, allow-for-task, allow-for-session, and allow-always
  policies;
- audit entries for requested, approved, rejected, expired, and executed
  actions.

Exit criteria:

- the main Agent cannot read stored credentials;
- a prompt-injected page or email cannot bypass the Approval service;
- outbound requests are attributable to a Connector, Run, and user policy;
- replaying a conversational message cannot satisfy an approval.

### Phase 4: Connectors and browser work

Deliver in this order:

1. finish and harden Gmail, Microsoft, and IMAP mail actions;
2. add calendar read/write actions;
3. add a controlled Chromium browser worker with accessibility-tree input;
4. add browser login through the credential vault;
5. add connector manifests, scopes, capability discovery, and per-connector
   settings;
6. let the Agent propose a custom connector or module only through the normal
   reviewed module-authoring flow.

Exit criteria:

- read-only work flows without unnecessary prompts;
- sends, purchases, and publishing pause at the correct approval boundary;
- browser actions can be inspected and taken over by the user;
- untrusted web/email content is labeled and cannot redefine Agent policy.

### Phase 5: Artifacts and controlled tool building

Deliver:

- Artifact storage, revisions, previews, download, and permissions;
- document, PDF, table, dashboard, web page, and image artifact types;
- links from Agent messages, Goals, and Activity;
- generated tool/module proposals that require review before installation;
- artifact cleanup and recovery ownership.

Exit criteria:

- large or interactive results never need to be pasted into the transcript;
- every artifact is tied to a Run and can be reopened after restart;
- generated code cannot silently install or gain new credentials.

### Phase 6: Memory and goal intelligence

Deliver:

- user-visible Memory records with edit/delete/forget actions;
- source and confidence metadata;
- goal-specific context compaction and retrieval;
- side conversations that share approved Goal and Memory references without
  copying all history;
- a plan review UI that shows assumptions, dependencies, and open questions.

Exit criteria:

- the user can inspect why a memory affected a decision;
- deleting a memory removes it from future retrieval;
- long-running goals stay within bounded context and token budgets.

### Phase 7: Client expansion

Deliver after the local desktop contract is stable:

- Web client using the same Host API;
- mobile notifications and approval decisions;
- voice input/output;
- cross-device Goal, Activity, Artifact, and approval synchronization;
- optional hosted workers for users who want cloud continuation.

Exit criteria:

- all clients show the same authoritative Goal/Run/Approval state;
- a client disconnect cannot cancel or duplicate a Host-owned run;
- credentials remain in the chosen Host boundary.

### Phase 8: Hardening and release qualification

Deliver:

- prompt-injection, SSRF, credential-exfiltration, confused-deputy, and
  approval-replay evaluations;
- offline, restart, crash, timeout, duplicate-event, and partial-network tests;
- token/noise benchmarks with intentionally noisy modules;
- Linux deb/rpm/AppImage qualification and later macOS/Windows packaging;
- user-facing recovery, diagnostics, and export of activity and artifacts.

Release gate:

- no unapproved consequential action succeeds;
- no secret appears in model context, renderer state, ordinary logs, or
  artifacts;
- background work is resumable and attributable;
- Active mode is quiet by default and easy to disable;
- every visible failure has a recoverable next step;
- the complete desktop workflow passes with the application closed and
  restarted during a running goal.

## Testing strategy

### Contract tests

- lifecycle transition tables for Goal, Task, Run, Approval, Artifact, and
  Memory;
- stale revision and stale approval rejection;
- workspace/session ownership and cancellation convergence;
- renderer restart and Host restart recovery;
- duplicate delivery, grouping, cooldown, rate limit, and cold-session rules.

### End-to-end product tests

- create a goal, approve a write, close Rove, reopen, and inspect the result;
- a terminal failure becomes one useful suggestion and can be dismissed alone;
- a busy Agent receives context without interruption;
- a mail send always presents an approval card;
- a browser login never exposes the password to the model;
- a generated Artifact opens after a restart and retains its revision history;
- a user-created module publishes an observation through the same path as a
  built-in module.

### Security tests

- prompt injection in terminal output, email, files, and web pages;
- credential access attempts from the Agent and generated tools;
- SSRF and private-network egress;
- approval scope widening, replay, expiration, and confused-deputy attacks;
- artifact path traversal and unauthorized sharing;
- secrets in logs, diagnostics, crash reports, and model-visible context.

### Product quality metrics

- time from goal creation to first useful result;
- goal completion and recovery rates;
- percentage of proactive messages dismissed or muted;
- approvals per completed goal and unnecessary approval rate;
- background run success after restart;
- token cost per goal and per surfaced notification;
- false-positive proactive events per active hour;
- number of user-visible failures without a clear next action.

## Explicit non-goals

- copying or reverse engineering Meta Muse source, models, or internal services;
- making Active mode automatically repair systems without approval;
- sending every module event into the transcript;
- letting an Agent read raw credentials or obtain unrestricted network access;
- requiring a cloud account before the local desktop experience works;
- adding a large settings matrix that users must understand before using Rove;
- preserving obsolete pre-release settings or data formats.

## Definition of feature parity

Rove can claim product-level parity for this plan only when a user can:

1. give Rove a multi-step goal;
2. see the plan and current state without reading internal logs;
3. let it continue after closing the renderer;
4. connect a service without exposing its credentials to the model;
5. approve or reject consequential actions in a direct UI;
6. inspect activity, memory, and artifacts;
7. receive only meaningful proactive updates;
8. resume the same work from another supported client.

Until those conditions pass, Rove should describe itself as having an Agent
with optional Active mode and background jobs, rather than as a Muse-equivalent
personal Agent.
