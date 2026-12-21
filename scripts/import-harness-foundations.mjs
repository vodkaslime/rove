/** Include the original Cordis and cosmokit sources and artifacts in import provenance. */
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'

export async function importFoundations(upstream, destination, hashes, adapt) {
  for (const name of ['cordis', 'cosmokit']) {
    const source = join(upstream, 'vendor', name)
    const target = join(destination, name)
    const copy = async path => {
      const original = await readFile(join(source, path), 'utf8')
      let output = adapt(original)
      if (path === 'package.json') {
        const manifest = JSON.parse(output)
        // Keep the existing application composition: Loader/Include are
        // explicit plugins, not automatically installed optional core peers.
        manifest.private = true
        delete manifest.publishConfig
        delete manifest.peerDependencies
        delete manifest.peerDependenciesMeta
        output = JSON.stringify(manifest, null, 2) + '\n'
      }
      await mkdir(dirname(join(target, path)), { recursive: true })
      await writeFile(join(target, path), output)
      hashes[`${name}/${path}`] = { source: digest(original), imported: digest(output) }
    }
    const visit = async path => {
      for (const entry of await readdir(join(source, path), { withFileTypes: true })) {
        const child = join(path, entry.name)
        if (entry.isDirectory()) await visit(child)
        else if (/\.(?:ts|js|mjs|cjs|map)$/.test(entry.name)) await copy(child)
      }
    }
    await visit('src')
    await visit('lib')
    for (const path of ['package.json', 'LICENSE', 'README.md', 'tsconfig.json', ...(name === 'cordis' ? ['bin.js'] : [])]) await copy(path)
  }
}

function digest(value) { return createHash('sha256').update(value).digest('hex') }
