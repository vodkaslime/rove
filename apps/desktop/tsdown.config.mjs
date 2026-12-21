import { clientBundle } from '../../packages/plugin-tools/client.mjs'

// Electron's Host entry is built by its existing TypeScript program. The
// browser face uses the same original factory compiler and purity gate as SDK plugins.
const composition = clientBundle('@rove/desktop', ['dist/electron/ui-plugin.js'])
export default args => composition(args).filter(config => config.name === '@rove/desktop/client')
