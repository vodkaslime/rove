import { staticLinked } from '../plugin-tools/client.mjs'

// Dockkit is a reusable browser library, not a Cordis plugin. The static-linked
// preset keeps its public imports and emits the stylesheet beside lib/index.js.
export default staticLinked('@rove/dockkit', ['lib/types/index.js'])
