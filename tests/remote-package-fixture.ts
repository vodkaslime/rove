import { cp, mkdir, symlink, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { build } from 'esbuild'
import { fileURLToPath } from 'node:url'

const repository = fileURLToPath(new URL('..', import.meta.url))

/** Build a real external plugin package, with its own dependency tree and Client factory. */
export async function remotePackageFixture(root: string, runtimeManifest = resolve(repository, 'packages/runtime/package.json')) {
  const packageDir = join(root, 'node_modules/@rove-fixture/remote-counter')
  await cp(resolve(repository, 'tests/fixtures/remote-counter'), packageDir, { recursive: true })
  const app = createRequire(runtimeManifest)
  const runtime = createRequire(app.resolve('@deepseek-ai/dsh-typert-registry/package.json'))
  for (const name of ['@deepseek-ai/dsh-typert-protocol', '@deepseek-ai/cordis', 'zod']) {
    const source = name === 'zod'
      ? dirname(runtime.resolve('zod/package.json'))
      : dirname(runtime.resolve(`${name}/package.json`))
    const target = join(root, 'node_modules', name)
    await mkdir(dirname(target), { recursive: true })
    await symlink(source, target, 'dir')
  }
  await buildRemoteClient(packageDir)
  const config = join(root, 'plugins.cordis.yml')
  await writeFile(config, '- id: counter\n  name: "@rove-fixture/remote-counter"\n')
  return { config, packageDir }
}

/** Rebuild the fixture's real Client artifact for development reload checks. */
export async function buildRemoteClient(packageDir: string) {
  await build({
    entryPoints: [join(packageDir, 'client-source.js')], outfile: join(packageDir, 'client.js'), bundle: true,
    platform: 'browser', format: 'cjs', external: ['react'],
    banner: { js: 'window.__ModuleLoader__.load({id:"@rove-fixture/remote-counter",factory:(require)=>{var module={exports:{}};var exports=module.exports;' },
    footer: { js: 'return module.exports;}});' },
  })
}
