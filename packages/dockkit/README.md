# Rove Dockkit

Rove's owned docking layout and tab presentation package. The initial engine
and interaction model were forked from DeepSeek Harness `ui-dockkit`, but this
package is now the Rove maintenance boundary: visual language, accessibility,
and layout behavior can evolve here without changing the upstream snapshot.

The original MIT license is retained in `LICENSE`. The upstream snapshot is
kept separately under `vendor/harness-client-ui-dockkit` for provenance and
comparison; the desktop application imports `@rove/dockkit`.
