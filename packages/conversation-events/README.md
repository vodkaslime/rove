# Complete conversation event reads

This ordinary Host plugin exposes complete-event search and exact event reads through Harness's generated Typert Remotes. It depends on the original Session query service and uses its read-only search helpers. It does not select conversations, activate Agents, add an index or write history.

The original Gateway owns input/output validation, request cancellation and service withdrawal. The native Client mounts the generated descriptors through its existing Remote service, for both local and remote Hosts. Exact reads return complete event JSON as text, retaining external event fields without projecting them through a closed event union. Public request/page types live under `./types`, as required by the original Remote generator. Build the checked Host declarations before generating descriptors and compiling their Client consumer; `scripts/build-desktop-ui.mjs` owns that order.

There are no model calls, prompt contributions or KV-cache changes. Full-log preparation and individual large scalar matches can still perform synchronous work. Performance, native presentation and delivery qualification are tracked in [Complete conversation event search](../../specs/150-conversation-event-search.md).
