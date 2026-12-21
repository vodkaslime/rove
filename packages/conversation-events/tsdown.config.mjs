import { typertPlugin } from '../plugin-tools/typert.mjs'

// The original Host build consumes checked TypeScript output, then generates
// reflection and Remote codecs from the same public service declaration.
export default {
  entry: ['lib/types/index.js', 'lib/types/types.js'], outDir: 'lib', format: ['esm'], platform: 'node',
  target: 'es2024', fixedExtension: false, dts: false, clean: false,
  plugins: [typertPlugin({ faces: ['host'] })],
}
