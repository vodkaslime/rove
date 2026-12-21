# Harness Skill invalidation

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-skill.

The original Remote assembly forwards the Skill registry's existing skills/change event. Its type-only declaration remains owned by the original Skill package. The original Skill UI subscribes and clears its per-session catalog through its existing invalidation path, preserving scoped reads, cancellation, preset/reset behavior and Fiber disposal. No additional watcher, cache or transport is introduced. Checked transformations in scripts/import-harness-skills.mjs cover source, emitted JavaScript, declarations and runtime bundles; ../harness-import.json records their hashes. See ../../specs/95-live-skill-discovery.md.
