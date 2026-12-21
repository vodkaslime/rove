# Harness Subagent tools

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/subagent/tool-subagent.

The original scoped-tool cleanup accepts Cordis's single-shot disposer returning undefined after prior disposal. Promise.resolve normalizes that return before the existing rejection diagnostic. Ownership, release ordering, policies, model selection and tool execution are unchanged. The checked adaptation covers source, emitted ESM and the Host bundle; hashes are recorded in ../harness-import.json. See ../../specs/68-child-module-delivery.md.
