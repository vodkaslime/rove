# Harness provider snapshot

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/host/webserver.

Source, JavaScript build snapshots, and declarations are copied with package-name adaptations only. Original request dispatch and lifecycle are retained. Import using `node scripts/import-harness.mjs /path/to/deepseek-harness`; review source and artifacts together. The application consumes the build snapshots. See ../harness-import.json for exact file hashes and ../README.md for integration notes.

Optional TLS reads explicit Host PEM certificate/key files and selects node:https inside the original WebServer. Request dispatch, routes, upgrades, compression and Cordis cleanup remain original. scripts/import-harness-webserver-tls.mjs applies the checked source, emitted code and declaration adaptation. No private key bytes are stored in Settings. See ../../specs/377-document-sharing-https.md.
