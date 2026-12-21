# Harness provider snapshot

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/ui-primitives.

Source, JavaScript build snapshots, and declarations are copied with package-name adaptations only. Runtime algorithms are unchanged. Import using `node scripts/import-harness.mjs /path/to/deepseek-harness`; review source and artifacts together. The application consumes the build snapshots. See ../harness-import.json for exact file hashes and ../README.md for integration notes.

## Rove appearance adaptation

The checked appearance adapter gives original controls compact corners and semantic focus/elevation. Rich Markdown/code/tool blocks share small corners; code preserves lines with inner horizontal scrolling and accessible copy targets. The dialog adapter constrains keyboard focus and Escape to the current original Modal, preserves IME composition and returns focus on close. Original Menu portals attach to their owning dialog, including native dialogs, and Escape closes the menu before its dialog. Source and consumed ESM/CSS/bundle artifacts agree. Component identities, actions, original cancellation guards and lifecycle remain original.
