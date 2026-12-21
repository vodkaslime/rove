# Harness Skill invalidation

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/api/remotes.

The original Remote assembly forwards the Skill registry's existing skills/change event. Its type-only declaration remains owned by the original Skill package. The original Skill UI subscribes and clears its per-session catalog through its existing invalidation path, preserving scoped reads, cancellation, preset/reset behavior and Fiber disposal. No additional watcher, cache or transport is introduced. Checked transformations in scripts/import-harness-skills.mjs cover source, emitted JavaScript, declarations and runtime bundles; ../harness-import.json records their hashes. See ../../specs/95-live-skill-discovery.md.

Settings namespace registration and disposal emit a distinct invalidation through the original contained event fan-out. The existing Remote event path forwards it and the original shared describe mirror reloads through its existing in-flight queue. Document writes, revisions, validation and persistence are unchanged. The checked source, emitted ESM, declaration and bundle adaptation is scripts/import-harness-settings-lifecycle.mjs.
