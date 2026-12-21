# Harness provider snapshot

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-settings.

Source, JavaScript build snapshots, and declarations are copied with package-name adaptations only. Runtime algorithms are unchanged. Import using `node scripts/import-harness.mjs /path/to/deepseek-harness`; review source and artifacts together. The application consumes the build snapshots. See ../harness-import.json for exact file hashes and ../README.md for integration notes.

Settings namespace registration and disposal emit a distinct invalidation through the original contained event fan-out. The existing Remote event path forwards it and the original shared describe mirror reloads through its existing in-flight queue. Document writes, revisions, validation and persistence are unchanged. The checked source, emitted ESM, declaration and bundle adaptation is scripts/import-harness-settings-lifecycle.mjs.
