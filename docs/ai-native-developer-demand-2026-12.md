# Demand research: lightweight tools for developers working with AI

Research date: 2026-12-10. Status: qualitative research and product hypotheses,
not an implementation plan or a claim of delivered functionality.

This extends the earlier [terminal research](../specs/188-agentic-terminal-opportunity-research.md)
and [developer workflow research](../specs/193-developer-workflow-opportunities.md).
The [lightweight workspace decision](../specs/194-developer-workspace-delivery.md)
remains controlling: no built-in Project entity, task board, mandatory planning
workflow, or replacement agent runtime is proposed here.

OPC is interpreted here as a one-person company: a developer who also operates,
supports and sells a small product. Age is not observable in these sources.
The audience is defined by behavior: frequent AI use, short feedback loops,
multiple tools and a preference for direct control.

## Finding

Generating code is only one part of the work. Repeated friction appears where
people transfer context, answer agent questions, inspect running software,
manage parallel processes, verify changes and reuse something they just built.
These are promising places for small, direct tools that appear beside a terminal.

The strongest Rove hypothesis is:

> Turn the thing in front of me into an action or a working tool; keep it if it
> proves useful, and let it disappear when I am done.

This is compatible with an extensible terminal, but terminal emulation alone
does not deliver it. Rove needs reliable connections to browsers, processes,
files and existing applications. Cordis/Harness provide composition and runtime
building blocks; the useful experience is the complete interaction.

## Method and qualifications

- Queried current GitHub repository metadata and READMEs for cmux, Paradev,
  OpenCode, Happy, Pi, agent-browser, Portless, Chrome DevTools MCP, Screenpipe,
  ccusage and AGENTS.md. The Superset URL now resolves to Paradev; the pi-mono
  URL resolves to `earendil-works/pi`. Resolve redirects before comparing names.
- Sixteen targeted issue searches returned 112 records, 108 distinct issues.
  Most searches used a 2026-09-01 creation cutoff; a few older searches covered
  browser integration, shared instructions and previews. Reviewed selected
  bodies and comment samples, not every result or every linked PR.
- Fetched the first 30 comments for ten selected GitHub issues. Checked
  explanations for closure and corrections to original reports.
- Searched 2026 Hacker News discussions and fetched seven discussion trees.
  Read selected practitioner comments, including dissent and product pitches.
  These are self-reports, not independently verified revenue or performance data.
- Raw responses, search queries and extracted text are retained locally under
  `.artifacts/ai-native-demand-2026-12-10/`. That directory is not a public artifact.
  The reference list below makes the public evidence independently reviewable.

Important sampling corrections:

1. High-comment cmux results were dominated by automated release/CI alarms.
   Those are excluded as evidence of customer demand. Follow-up searches used
   specific titles and excluded two bot authors. A human account does not prove
   that its issue text was written without AI.
2. Closed does not mean fixed. OpenCode's manual-edit undo report was consolidated
   into another issue; Coolify's preview-limit request was moved to Discussions.
3. The cmux notification timeout report initially attributed native macOS Banner
   expiry to the app. Maintainer investigation corrected that attribution: app
   notification history persisted already [S03].
4. Stars, issue counts and comments are discovery aids, not market size or
   willingness to pay. A request for an upstream contribution may explicitly
   reject paying for a separate client [S02].
5. The December 7 field-software article could not be fetched because of a TLS
   timeout. Only its accessible HN discussion is used [S17]. The queried T3
   repository path returned 404 and is not treated as a reviewed product.
6. Screenpipe currently calls itself source-available. It is not classified as
   permissively open-source here. The ccusage root README was a path reference;
   this research makes no detailed capability claim from that file alone.

## Concrete needs and possible Rove experiences

### 1. Give me the decision that needs me, in one step

**Evidence.** The cmux author describes unreadable tab titles and generic
notifications when several agents run [S01]. In Happy #1908, a user describes
permission/question notifications that require opening the app and locating the
session. In a follow-up, the user explicitly says a list of waiting sessions is
unnecessary if each notification opens the relevant question and clears when
answered elsewhere [S02]. The reported volume is anecdotal, not a benchmark.

**Interaction.** “Tell me when this needs an answer or is ready to inspect.”
A notification names the activity, says what decision is needed, and opens that
exact permission request, question, preview or failure. A shortcut jumps to the
next unresolved interruption. Completion, input-needed and disconnection have
different meanings. Duplicate notifications collapse; stale decisions cannot run.

**Product implication.** A contextual notification and a small unread indicator
may solve the need without another monitoring page. Start with local desktop
delivery. Phone actions are a later transport for the same interaction.

**Evidence strength:** strong direct need across independent products; exact
notification preferences vary.

### 2. Let me point at the problem instead of repackaging it as a prompt

**Evidence.** Chrome DevTools MCP users requested selecting a specific element
instead of flooding context with the entire DOM [S04]. Users also wanted to
attach to an existing authenticated browser session [S05]. Corgi's discussion
contains independent reactions identifying image paste over SSH as a reason
to try the tool [S06].

**Interaction.** Select an error, file fragment, image region or browser element
and send it to the chosen agent. Include a bounded evidence bundle: source,
timestamp, relevant command/output, URL and selected context. Show what will be
attached. Preserve the actual bytes and point back to the source.

**Product implication.** Context transfer is a product feature. Keyboard and
clipboard integration, drag-and-drop, browser selection and remote file transfer
can matter more than another chat mode. Do not silently capture the whole desktop
or import every browser cookie as the default implementation.

**Evidence strength:** strong direct need; a unified cross-application interaction
is a proposed design, not a standard already supplied by every agent.

### 3. Show me the running result and let me correct it directly

**Evidence.** agent-browser exposes browser actions through a CLI [S07]. Chrome
DevTools exposes network, console and performance inspection [S08]. Paradev
documents selecting page elements and sending feedback to agents [S09]. A user
reports losing browser state whenever switching preview tabs [S10].

**Interaction.** “Run it, open the correct page, and keep it beside the shell.”
Click a visual defect, describe the change, then compare the result. Keep the
preview alive while switching tabs. Connect a failure to the relevant console
message or network response instead of requiring screenshots and logs to be
assembled manually each time.

**Product implication.** An embedded browser alone is insufficient. The value
comes from preserving state, knowing which running instance it belongs to, and
connecting observed behavior to a correction. Reuse browser tooling rather than
building another browser automation engine.

**Evidence strength:** strong category activity and concrete friction; already a
competitive feature, not a unique Rove claim.

### 4. Let several agents run without making me babysit the machine

**Evidence.** Portless provides stable local names instead of changing port
numbers [S11]. Its #533 report and an independent reproduction describe parallel
starts claiming the same port [S12]. OpenCode #51003 describes multiplied MCP
processes across loaded directories; comments distinguish process residency from
cache growth and caution against calling a partial change a complete fix [S13].
Coolify #12869 describes preview environments exhausting a small worker's memory
and asks for a cap; the request was moved, not implemented by its closure [S14].

**Interaction.** “Open another isolated run of this app.” Give each run a known
checkout and URL, expose its relevant processes, and stop only the resources it
owns. Detect port conflicts and show which process owns the port. Starting a
second run must not silently attach its preview to the first one.

**Product implication.** Keep resource ownership underneath direct actions.
Users need not create a project record or maintain a work board. Reuse mature
worktree, process and proxy tools where applicable. Database state, browsers and
external resources require separate isolation; a worktree is not enough.

**Evidence strength:** strong operational friction. A polished general-purpose
solution requires meaningful platform work and is not merely a dashboard module.

### 5. Make AI changes cheap to inspect and safe to back out of

**Evidence.** OpenCode #55121 reports an undo discarding a human edit even though
the model only read the file. It was consolidated into #54026 [S15]. Another
request asks for finer-grained undo and recovery from lossy compaction [S16].

**Interaction.** “Show what changed, show what was checked, keep these changes,
and undo that part.” Present relevant diffs and actual verification evidence.
Preserve unrelated human or other-agent edits. For a changed external service,
say whether reversal is available; do not label a filesystem snapshot as universal
undo. Detect conflicts instead of silently forcing an old tree onto current work.

**Product implication.** Confidence to experiment can create speed. The visible
surface can be a compact diff/preview action, while the correctness mechanism
belongs in existing file, execution and lifecycle services.

**Evidence strength:** strong direct need. Operation attribution and recovery are
hard engineering, not a cosmetic addition or a promise of arbitrary rollback.

### 6. Turn one useful result into a tool I can use again

**Evidence.** Paradev #9745 asks to render self-contained HTML reports and
dashboards from coding agents without opening another browser or starting a
server [S18]. Pi explicitly presents a minimal extensible harness whose users can
ask for extensions and share packages [S19]. The December HN discussion contains
first-hand accounts of people making narrowly useful tools where existing
software imposed friction [S17]. These accounts do not establish market size.

**Interaction.** “Turn this JSON into a filterable table.” “Make this webhook
replay into a button.” “Keep this log filter for next time.” Open the result as a
temporary view first. Keep, duplicate, customize, share or disable it when useful.
Ordinary refresh/filter/replay should run deterministic code when possible,
without another conversation or model request.

**Product implication.** This is Rove's strongest architectural fit. A module can
contain an interface, operations, settings and agent tools. Reuse should carry
code and declared setup requirements, not silently copy secrets or machine paths.
Expose source and updates through the existing module review and lifecycle flow.

Not every result needs to become a module. Viewing a file or changing a font can
use an existing viewer or setting. Avoid requiring users to name, package or save
everything they try. Persistence creates maintenance responsibilities, so test
repeat use and recovery, not only successful generation.

**Evidence strength:** direct artifact-viewing need plus strong supply-side
activity; general willingness to maintain/share generated modules remains to be
validated. Pi and other tools already cover parts of the proposition.

### 7. Keep my tools, preferences and progress when I change agents or machines

**Evidence.** AGENTS.md #91 describes duplicated global preferences across
agent-specific paths. Its ongoing discussion also describes large instruction
files becoming a maintenance problem [S20]. Happy documents multiple harnesses,
existing subscriptions and phone continuity [S21]. Corgi users describe seamless
access from workstation and laptop as a prerequisite for switching [S06].

**Interaction.** Reuse installed tools and named credential references. Carry
explicit constraints, source links, relevant diffs and verification results into
a handoff. Find and resume the right session quickly. A remote session clearly
shows which machine owns it and whether that machine is still reachable.

**Product implication.** Give existing CLIs and agents good integration surfaces.
Avoid demanding adoption of Rove's built-in chat for every workflow. Cross-agent
handoff cannot promise lossless hidden state, identical permissions or universally
reusable subscriptions. Laptop sleep does not preserve a local process; a remote
owner or durable execution mechanism must actually support continuity.

**Evidence strength:** strong desire for portability. A shared instruction
location is still a proposal, and credential/protocol compatibility varies.

### 8. Stop spending my attention, tokens and memory on overhead

**Evidence.** Happy #1893 asks for a per-session spend cap for unattended work and
confirms that pausing for a phone decision would help [S22]. OpenCode #64073 asks
for control over foreground/background execution because repeated waiting/status
turns pollute context and waste tokens [S23]. HN's discussion of an output-style
skill documents frustration with verbose, hard-to-scan agent responses [S24].
Happy #1902 reports transcript polling causing idle resource use [S25].

**Interaction.** “Stop when this reaches my limit.” “Only tell me what changed
and what needs me.” Show concise results with expandable evidence. Read events
and bounded outputs instead of asking a model whether another model is done.
Load tools when needed, and dispose of idle resources according to their owner.

**Product implication.** Cost estimates, actual charges and subscription quotas
are different facts. Clearly label unavailable or estimated values. A cap needs
admission/cancellation behavior and may overshoot for an in-flight request; a
counter alone is not a spend limit. Visual restraint must preserve critical
failures, permissions and the next available action.

**Evidence strength:** strong direct need, with product/provider-specific limits.

## OPC: connect building to running a small business

The same terminal can sit beside the code, deployed service, support report,
payment event and release artifact. That creates useful opportunities without
building a CRM, project manager or campaign suite into the application.

A 2026 HN founder discussion describes repeatedly shipping products and failing
to reach customers. Replies emphasize customer contact and offer examples of
using coding agents for market analysis [S26]. This is evidence that faster
coding does not remove distribution work. It is not evidence that another
marketing dashboard would solve it.

Another one-person-company post describes content, research and operations
automation, but its commercial claims are self-reported and challenged in the
thread [S27]. Treat it as a workflow example, not proof of autonomous-business
economics. Do not build a product thesis around unattended outreach or generated
engagement volume.

| Optional tool hypothesis | Immediate interaction | Result worth measuring |
| --- | --- | --- |
| Support-to-reproduction | Give an agent a user report; collect the relevant permitted error, release version and repro inputs | Time from report to reproducible failure; unnecessary manual transfers |
| Payment/webhook inspector | Open a failed test event, inspect its payload and replay it against a chosen local endpoint | Correct event/target selection and repeatability |
| Release check | Open the real deployed page, check the changed path and capture actual results | Time to discover a broken release; evidence accuracy |
| Small market monitor | Watch a few chosen public sources and show new relevant items with citations | Useful findings, false alerts and recurring manual effort |
| Launch asset helper | Turn a real product change into a screenshot, small demo, changelog or draft announcement | Editing effort and whether the output is actually used |
| Lightweight business pulse | Show a chosen pair of signals, such as new signups and failed payments, with links to the source service | Actionable exceptions versus dashboard-checking time |

These are testable product ideas, not independently validated demand for six
Rove modules. Start with technical solo builders already using terminals; do not
assume a terminal is the right entry point for all nontechnical business owners.
Integrations should use the tools' existing APIs/CLIs and authentication. Sending
messages, publishing and financial actions retain their actual approval semantics.

## Competition and counter-signals

- cmux already documents notifications, browser interaction, SSH integration and
  programmability [S28]. Paradev already documents parallel agents, review and
  page-element feedback [S09]. “Terminal plus agents plus browser” is competitive
  parity, not an empty market.
- Pi already positions itself around minimal defaults and user-authored/shared
  extensions [S19]. Rove must prove easier creation, operation and reuse of useful
  visual tools, not rely on extensibility as a unique slogan.
- Minimalism can add friction if navigation disappears. OpenCode #48882 asks for
  persistent navigation because switching context became more expensive [S29].
  Reduce steps and duplication; keep frequent actions discoverable.
- A February opinion argued for CLI simplicity partly because Pi had no MCP.
  Pi's September engineering post explicitly explains adopting MCP, with tool
  discovery and composition as the goal [S30]. Choose working integrations;
  do not turn “CLI versus MCP” into a permanent product ideology.
- The personal-software-factory discussion includes maintenance and distribution
  concerns as well as enthusiasm [S31]. More generated software is not itself a
  useful outcome. Repeated use, low maintenance and portability matter.
- Open-source interest does not automatically transfer to a new terminal or to
  paid demand. Some users want a fix in their current tool, not another app [S02].

## Suggested order of validation

Keep the default application compact: terminal, optional Agent and Modules.
Present capabilities at the current object through a shortcut, context action,
preview or notification. Do not add permanent tabs for every research category.

1. **Point, inspect, fix.** Use a real UI defect or failed request. Carry exact
   evidence to the agent, run the correction and let the user inspect it in a
   stateful preview. Measure manual transfers, time to observed correctness and
   mistakes caused by stale/wrong context.
2. **Make this useful again.** Build a small data inspector or webhook/log tool,
   use it immediately, then keep and reuse it after restart. Measure whether it
   is reused without regeneration, how often it needs repair and how easily it
   can be removed. Deterministic refresh is an explicit acceptance criterion.
3. **Only interrupt me when needed.** Observe an existing agent or command, route
   a meaningful decision/result to the user, then clear it on resolution. Measure
   attention checks, false alerts and clicks to the relevant action.

Resource ownership, bounded work and evidence preservation are prerequisites
where these flows need them, not separate management surfaces. Reuse existing
Cordis/Harness providers, execution and permissions. Do not introduce a new
runtime or infer that an arbitrary external CLI has observable agent lifecycle.

After those interactions work, validate one OPC flow with real users and their
existing tools. Broader phone access, cross-agent handoff and automatic resource
allocation should follow observed needs rather than inflate the initial app.

Recruit habitual CLI-agent users and technical solo builders. Observe them doing
their own work in their current tools first. Compare interruptions, transfers,
time to a verified result, repeated module use, repair effort, startup time and
idle resource use. Agent counts, generated LOC and screenshots of busy dashboards
are poor success criteria for this product.

## Public references

Issue states are those observed on 2026-12-10; linked projects can change.

| ID | Source and observed status | What it supports |
| --- | --- | --- |
| S01 | [cmux launch discussion](https://news.ycombinator.com/item?id=47079718), 2026-02-19 | Author's workflow and generic notification problem; older baseline |
| S02 | [Happy #1908](https://github.com/slopus/happy/issues/1908), opened 2026-10-18, open; [specific follow-up](https://github.com/slopus/happy/issues/1908#issuecomment-6547821300) | Direct question navigation; user explicitly does not need a waiting-session list |
| S03 | [cmux #15490](https://github.com/manaflow-ai/cmux/issues/15490), opened 2026-09-29, closed | Native notification timeout attribution corrected by investigation |
| S04 | [Chrome DevTools MCP #268](https://github.com/ChromeDevTools/chrome-devtools-mcp/issues/268), closed | Selecting a bounded DOM region instead of full-page context |
| S05 | [Chrome DevTools MCP #140](https://github.com/ChromeDevTools/chrome-devtools-mcp/issues/140), closed; [#2458](https://github.com/ChromeDevTools/chrome-devtools-mcp/issues/2458), closed | Existing authenticated browser sessions and attachment friction |
| S06 | [Corgi discussion](https://news.ycombinator.com/item?id=50214373), 2026-10-23; [image-paste reaction](https://news.ycombinator.com/item?id=50222090) | Remote paste and continuity as concrete switching criteria |
| S07 | [agent-browser](https://github.com/vercel-labs/agent-browser) | Existing browser CLI and bounded accessibility snapshots |
| S08 | [Chrome DevTools MCP](https://github.com/ChromeDevTools/chrome-devtools-mcp) | Existing live browser, network and console inspection |
| S09 | [Paradev, formerly Superset](https://github.com/ParadevAI/Paradev) | Existing parallel agent, review and browser feedback features |
| S10 | [Paradev #1834](https://github.com/ParadevAI/Paradev/issues/1834), opened 2026-02-26, closed | Preview state loss on tab switching |
| S11 | [Portless](https://github.com/vercel-labs/portless) | Stable named local URLs and existing process/proxy integration |
| S12 | [Portless #533](https://github.com/vercel-labs/portless/issues/533), opened 2026-10-31, closed | Port-allocation race and independent reproduction |
| S13 | [OpenCode #51003](https://github.com/anomalyco/opencode/issues/51003), opened 2026-09-24, closed/consolidated | MCP process multiplication; residency versus startup cost |
| S14 | [Coolify #12869](https://github.com/coollabsio/coolify/issues/12869), opened 2026-12-09, closed/moved to Discussions | Small-machine preview resource limits; closure is not delivery |
| S15 | [OpenCode #55121](https://github.com/anomalyco/opencode/issues/55121), opened 2026-10-13, closed/duplicate | Undo affecting unrelated human edits |
| S16 | [OpenCode #54294](https://github.com/anomalyco/opencode/issues/54294), opened 2026-10-10, open | Finer undo and compaction recovery request |
| S17 | [Field-software HN discussion](https://news.ycombinator.com/item?id=50797510), 2026-12-07; [niche-tools comment](https://news.ycombinator.com/item?id=50799937); [workflow-friction comment](https://news.ycombinator.com/item?id=50800620) | Self-reported creation of small, specific tools; linked article not fetched |
| S18 | [Paradev #9745](https://github.com/ParadevAI/Paradev/issues/9745), opened 2026-11-14, open | Direct rendering of generated HTML reports/dashboards |
| S19 | [Pi](https://github.com/earendil-works/pi) | Minimal defaults, extensions, skills and shareable packages |
| S20 | [AGENTS.md #91](https://github.com/agentsmd/agents.md/issues/91), opened 2025-10-22, open, updated 2026-12-03 | Repeated cross-tool configuration; unresolved standardization |
| S21 | [Happy](https://github.com/slopus/happy) | Multi-harness use, existing subscriptions and mobile continuity claims |
| S22 | [Happy #1893](https://github.com/slopus/happy/issues/1893), opened 2026-10-12, open | Spend limit and pause/continue request for unattended work |
| S23 | [OpenCode #64073](https://github.com/anomalyco/opencode/issues/64073), opened 2026-11-15, open | Background status churn and unnecessary context/token use |
| S24 | [Agent-output discussion](https://news.ycombinator.com/item?id=49610631), 2026-09-08 | Readability and information overload; preferences differ |
| S25 | [Happy #1902](https://github.com/slopus/happy/issues/1902), opened 2026-10-16, open | Idle transcript polling and resource cost; reporter measurements |
| S26 | [Solo-founder marketing discussion](https://news.ycombinator.com/item?id=47667504), 2026-04-06 | Distribution/customer work remains after software is easy to build |
| S27 | [One-person-company automation discussion](https://news.ycombinator.com/item?id=47296664), 2026-03-08 | Anecdotal operational workflows; commercial claims disputed/unverified |
| S28 | [cmux](https://github.com/manaflow-ai/cmux) | Current README feature claims and competitive overlap |
| S29 | [OpenCode #48882](https://github.com/anomalyco/opencode/issues/48882), opened 2026-09-14, open | Hidden navigation can increase everyday interaction cost |
| S30 | [Earendil: You Said No MCP!](https://earendil.com/posts/you-said-no-mcp/), 2026-09-29; [earlier CLI opinion](https://ejholmes.github.io/2026/02/28/mcp-is-dead-long-live-the-cli.html), 2026-02-28 | Changing integrations; compose and discover tools rather than fixating on protocol |
| S31 | [Personal-software-factory discussion](https://news.ycombinator.com/item?id=50144175), 2026-10-18 | Mixed reception, maintenance/distribution concerns; article not reviewed |
