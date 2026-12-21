# Harness local file references

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/context/file-reference-local.

The original Agent prompt cleanup accepts Cordis's single-shot disposer returning undefined after prior disposal. Promise.resolve normalizes that return before the existing rejection diagnostic and tracked cleanup task. Search, invalidation, prompt ownership and release ordering are unchanged. The checked adaptation covers source, emitted ESM and the Host bundle; hashes are recorded in ../harness-import.json. See ../../specs/78-module-management.md.
