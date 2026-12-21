# Harness provider snapshot

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/settings/settings-file.

Source, JavaScript build snapshots, and declarations are copied with package-name adaptations only. Runtime algorithms are unchanged. Import using `node scripts/import-harness.mjs /path/to/deepseek-harness`; review source and artifacts together. The application consumes the build snapshots. See ../harness-import.json for exact file hashes and ../README.md for integration notes.

## Rove appearance adaptation

scripts/import-harness-settings-watch.mjs changes only the original chokidar target: observe the canonical parent directory at depth zero, filtered to the settings file. This preserves observation across repeated atomic inode replacements. Original serialization, locks, validation, debounce, publication and disposal remain unchanged. Source, emitted ESM and Host bundle are adapted together. Alternating native/Host writes are covered by apps/desktop/test/appearance-settings.test.ts.
