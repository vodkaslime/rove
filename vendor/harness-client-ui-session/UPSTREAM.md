# Harness Session UI integration

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-session.

The original UiSession service and its original slot adapter are owned by separate Cordis child fibers in an ordered effect. The adapter is installed before the service becomes available and remains installed until service dependents finish withdrawal. The original class, source registry, pending interactions, Session bindings and renderer semantics remain unchanged. Checked source, ESM, declarations and Client-bundle transformations live in import-harness-client-lifecycle.mjs; hashes are recorded in ../harness-import.json. See ../../specs/84-application-composition.md.
