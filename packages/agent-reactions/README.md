# `@rove/agent-reactions`

This built-in module is Rove's **Active mode**. The module itself is the switch: when it is enabled, bounded observations from Terminal, the editor, Memos, Mail, Media, and other modules can prompt the Agent to follow up. When it is stopped or disabled from Modules, no new observations are delivered.

Active mode uses the existing Harness Agent Inbox. An idle Agent starts a normal follow-up turn; an Agent that is already working receives the observation as queued context and is never interrupted. A cold session is never started. Repeated events are guarded by a delivery budget, cooldown, and bounded excerpt length.

The settings view keeps only those advanced limits. There are no separate "quiet", "suggestion", or "follow-up" choices to understand.
