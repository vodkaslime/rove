# Harness provider snapshot

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/extensions/cordis-host-runner.

Source, JavaScript build snapshots, and declarations are copied with package-name adaptations only. Runtime algorithms are unchanged. Import using `node scripts/import-harness.mjs /path/to/deepseek-harness`; review source and artifacts together. The application consumes the build snapshots. See ../harness-import.json for exact file hashes and ../README.md for integration notes.

The Host closure exposes its existing Schemastery dependency as Schema so generated modules can register their own settings through the original Settings service. Inspection documents the constructor. No Settings persistence, authorization, validation or runner lifecycle is replaced. Source, ESM and declarations use scripts/import-harness-module-schema.mjs.
