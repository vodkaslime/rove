# Harness Client development reload

Source: deepseek-ai/deepseek-harness, commit b2e3b2a0125854567a4a5fcba75782e42fe84901, packages/client/hmr.

Upstream package identities are preserved. The browser EventSource resolves the original endpoint against rove-plugin://app so it uses Rove's native desktop carrier. The original WebServer route, bundle polling, SSE frame parser, serialized module invalidation and Loader/Fiber replacement are unchanged. Source, emitted ESM and the browser bundle carry the same URL adaptation. This package is composed only by explicit source development mode. See ../harness-import.json and specs/32-plugin-development.md.
