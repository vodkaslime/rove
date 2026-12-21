# Harness Workspace lifecycle

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/workspace/workspace.

The private unchanged-record Error sentinel retains its original identity, message and no-op transaction behavior. Its unused stack is cleared so importing the package through a Host Loader cannot retain that Host through V8 call-site references. scripts/import-harness-host-lifecycle.mjs checks the source, emitted ESM and bundle adaptation. See ../harness-import.json and ../../specs/152-host-release.md.
