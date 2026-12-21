# Configurable Chat presentation

## User workflow

The desktop bundle loads the original `@deepseek-ai/dsh-client-ui-chat` entry as `chat-ui`. A profile or bundle can disable that entry and supply another `conversation.view` contribution. The original Session, Conversation controller, Agent and terminal remain available. Removing the replacement restores Chat and displays the canonical conversation, including turns completed while the alternative view was active.

This changes presentation ownership. Disabling Chat removes its transcript, node registrations, transcript settings and Chat-specific contributions. It does not delete conversations, remove the input controller or disable model execution. Other configured views, such as Trajectory, retain their own entries. Replacement views can consume the original Session standard hooks without importing Chat internals.

## Original plugin and desktop adaptation

The original Chat entry owns its projection registrations, Session hook provider, view, node renderers, dictionaries, transcript preferences, statistics and approval command contribution. Its Host entry owns the preference schema; the former manual Host registration is removed. Rove contributes terminal evidence to its context-node slot and gives the existing native approval detail contribution explicit priority so file paths, content and general operation arguments remain reviewable.

A checked importer adaptation sends successful branch navigation through the existing Electron Session selector when the Rove preload is present. This keeps native selection, Conversation input and terminal-context admission on the same Session. Other carriers retain the original `sessions.open` behavior. Fork errors use the original Conversation input notice surface. Source, emitted ESM and the Client bundle carry the same adaptations. There is no additional Session registry, navigation service or plugin evaluator. History paging retains the original Session controller's error handling; its internally caught failures do not reach an outer Promise rejection notice.

Installed bundle changes retain the original staged installation and Host restart. They close terminal processes and clear unsaved temporary definitions. Ordinary interaction with a replacement view retains the terminal process; application restart restores saved history into a fresh shell and resets component-local state.

## Verification

Linux qualification passes the application build, desktop typechecking, generated API gate and all 4,836 imported-file hashes. Sixteen distinct source Electron scenarios and nine independently installed scenarios pass, covering Chat and optional-feature replacement, attachments, file workflows, permissions, terminal context, history paging and branching, compaction, plugin cards, Subagents, Workflows and package transactions within their respective suites. The final Chat scenario passes again in both modes after adding preference withdrawal and restoration checks. Source and installed screenshots were reviewed. No full repository test run or fresh upstream compilation is claimed for this checkpoint.

`tests/chat-composition-scenarios.ts` exercises an ordinary third-party bundle that disables Chat and contributes an interactive Overview view. It checks the Host-generated graph, absent Chat UI and settings, retained Trajectory, original Session identity and running/idle hooks, actual Agent requests with earlier context, real terminal output, component state, restart and restoration of all completed turns and the saved Normal preference. The installed case removes the author sources before installation and uses the installed Electron application package on its second launch outside the checkout. These replacement scenarios require empty Host diagnostics and no captured page errors. They use deterministic model responses, not a live-provider quality evaluation.

Both retained independently built upstream trees reproduce all current import hashes. Only the three Chat source/emitted/bundle files change from the prior import manifest. The prepared 217-package runtime passes offline preparation and external executable startup; all 5,204 packed non-manifest files and all source-declared manifest fields match. It is promoted to `.desktop-build/runtime`, retaining the previous seed at `.desktop-build/runtime-client-composition-qualified`. Logs, earlier failed attempts and verification evidence are recorded in `.artifacts/chat-composition-checkpoint.json`.

## Remaining product scope

The project-aware Cordis panel subsequently moves to its original entry in [Configurable Cordis plugin controls](83-cordis-ui-composition.md). The app root, Workspace/Conversation/input adaptation and Agent preset surfaces still need their corresponding original plugin integration, specified in [Original application composition](84-application-composition.md). Broader stateful-provider replacement, real-model quality, public releases, other platforms and the complete product scope remain in [Product completion](09-product-completion.md). This Chat migration does not establish completion of application composition.
