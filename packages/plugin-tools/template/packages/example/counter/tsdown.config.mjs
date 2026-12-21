import { clientBundle } from '@rove/plugin-tools/client'
import { typertPlugin } from '@rove/plugin-tools/typert'

export default clientBundle('@rove-example/counter', ['lib/types/index.js'], {
  hostPhase: true,
  lib: { plugins: [typertPlugin({ faces: ['host'] })] },
})
