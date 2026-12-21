import { createHash } from 'node:crypto'
import { cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'

/** A local npm registry serving real tarballs to the unchanged desktop installer. */
export async function registryFixture(root: string, initialRuntime = process.env.ROVE_TEST_RUNTIME ?? resolve('.desktop-build/runtime')) {
  const tar = createRequire(resolve('vendor/harness-desktop/package.json'))('tar') as typeof import('../vendor/harness-desktop/node_modules/tar/dist/esm/index.js')
  const yaml = createRequire(resolve('packages/config-migration/package.json'))('yaml') as typeof import('../packages/config-migration/node_modules/yaml/dist/index.js')
  const packages = new Map<string, Record<string, unknown>>()
  const archives = new Map<string, Buffer>()
  const requiredVersions = new Map<string, Set<string>>()
  const requests: string[] = []
  let origin = ''
  const cache = resolve('.desktop-build/registry-fixture')
  await mkdir(cache, { recursive: true })
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url!, 'http://fixture').pathname).slice(1)
    requests.push(path)
    if (archives.has(path)) { response.end(archives.get(path)); return }
    const versions = packages.get(path)
    if (!versions) {
      if (path.startsWith('@rove-example/')) { response.writeHead(404); response.end(JSON.stringify({ error: 'Fixture package not found' })); return }
      // pnpm verifies existing lockfile versions against registry publication
      // metadata. Retain that real policy rather than bypassing it in tests.
      try {
        const file = join(cache, encodeURIComponent(path) + '.json')
        let body: Buffer | undefined
        try { body = await readFile(file) }
        catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error }
        // A new seed can lock versions published after this shared cache was
        // populated. Keep npm's real metadata, but refresh an obsolete entry.
        const expected = requiredVersions.get(path)
        if (body && expected) {
          const cached = JSON.parse(body.toString()) as { versions?: Record<string, unknown> }
          if ([...expected].some(version => !cached.versions?.[version])) {
            console.log(`Fixture registry: refreshing ${path} for the prepared lockfile`)
            body = undefined
          }
        }
        if (!body) {
          const upstream = await fetch(`https://registry.npmjs.org${request.url}`, { signal: AbortSignal.timeout(30_000) })
          if (!upstream.ok) { response.writeHead(upstream.status); response.end(await upstream.text()); return }
          body = Buffer.from(await upstream.arrayBuffer())
          await writeFile(file, body)
        }
        response.setHeader('content-type', 'application/json'); response.end(body)
      } catch (error) { console.error('Fixture registry:', error); response.writeHead(502); response.end(JSON.stringify({ error: String(error) })) }
      return
    }
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ name: path, 'dist-tags': { latest: Object.keys(versions).at(-1) }, time: Object.fromEntries(Object.keys(versions).map(version => [version, '2026-01-01T00:00:00.000Z'])), versions }))
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('Registry did not start')
  origin = `http://127.0.0.1:${address.port}`
  try {
    for (const [folder, version] of [['format-duration', '0.1.0'], ['focus-timer', '0.1.0'], ['focus-timer', '0.2.0'], ['focus-timer', '0.3.0']] as const) {
      const directory = join(root, 'packages', folder, version)
      await cp(resolve('examples/plugin-packages', folder), join(directory, 'package'), { recursive: true })
      const manifest = JSON.parse(await readFile(join(directory, 'package/package.json'), 'utf8'))
      manifest.version = version
      if (folder === 'focus-timer') {
        manifest.dependencies = { '@rove-example/format-duration': '0.1.0' }
        manifest.dsh.bundle = { patch: './cordis.patch.yml' }
        await writeFile(join(directory, 'package/cordis.patch.yml'), JSON.stringify([{ insert: [
          { id: 'duration', name: '@rove-example/format-duration' },
          { id: 'focus-timer', name: '@rove-example/focus-timer' },
          { id: 'replacement-bash', name: '@deepseek-ai/dsh-bash-sandbox', config: { maxOutputBytes: version === '0.1.0' ? 32 : 64 } },
        ] }, { id: 'bash', disabled: true }]))
        if (version === '0.2.0') {
          const file = join(directory, 'package/client.js')
          await writeFile(file, (await readFile(file, 'utf8')).replaceAll('Focus timer', 'Focus timer v2'))
        }
        if (version === '0.3.0') await writeFile(join(directory, 'package/index.js'), "export function apply() { throw new Error('Fixture incompatible Host plugin') }\n")
      }
      await writeFile(join(directory, 'package/package.json'), JSON.stringify(manifest))
      const file = join(directory, 'package.tgz')
      await tar.c({ gzip: true, file, cwd: directory }, ['package'])
      const body = await readFile(file)
      const path = `tarballs/${folder}-${version}.tgz`
      archives.set(path, body)
      const versions = packages.get(manifest.name) ?? {}
      versions[version] = { ...manifest, dist: { tarball: `${origin}/${path}`, integrity: `sha512-${createHash('sha512').update(body).digest('base64')}` } }
      packages.set(manifest.name, versions)
    }
    const runtime = join(root, 'runtime')
    await mkdir(join(runtime, 'pnpm/bin'), { recursive: true })
    const useRuntime = async (directory: string) => {
      directory = resolve(directory)
      // Switch only between app launches; preserve the registry origin and its
      // offline metadata while exercising actual previous-version installs.
      const lock = yaml.parse(await readFile(join(directory, 'seed/pnpm-lock.yaml'), 'utf8')) as { packages: Record<string, unknown> }
      requiredVersions.clear()
      for (const key of Object.keys(lock.packages)) {
        const match = /^(.+)@(\d[^()]*)$/.exec(key)
        if (!match) continue // Local core tarballs are served by the seed.
        const versions = requiredVersions.get(match[1]!) ?? new Set<string>()
        versions.add(match[2]!)
        requiredVersions.set(match[1]!, versions)
      }
      for (const [link, target] of [['seed', 'seed'], ['node', 'node'], ['pnpm-source', 'pnpm']]) {
        await rm(join(runtime, link!), { force: true })
        await symlink(join(directory, target!), join(runtime, link!), process.platform === 'win32' ? 'junction' : 'dir')
      }
    }
    await useRuntime(initialRuntime)
    // Only redirect the fixed registry in this test executable. Installation,
    // locking, lifecycle scripts, staging and health checks remain real.
    const pnpm = join(runtime, 'pnpm-source/bin/pnpm.mjs')
    const pause = join(root, 'pause-package-command')
    const failPaused = join(root, 'fail-paused-package-command')
    await writeFile(join(runtime, 'pnpm/bin/pnpm.mjs'), `import { pathToFileURL } from 'node:url'\nimport { appendFileSync, existsSync, readFileSync } from 'node:fs'\nfor (const stream of [process.stdout, process.stderr]) { const write = stream.write.bind(stream); stream.write = (chunk, ...args) => { appendFileSync(${JSON.stringify(join(root, 'pnpm.log'))}, chunk); return write(chunk, ...args) } }\nif (existsSync(${JSON.stringify(pause)}) && process.argv.includes(readFileSync(${JSON.stringify(pause)}, 'utf8'))) { process.stdout.write('Progress: resolving fixture package\\nRetrying fixture download; Authorization: Bearer package-fixture-secret\\n'); const fail = existsSync(${JSON.stringify(failPaused)}); while (existsSync(${JSON.stringify(pause)})) await new Promise(resolve => setTimeout(resolve, 25)); if (fail) { process.stderr.write('Package download fixture failed\\n'); process.exit(23) } }\nprocess.argv = [process.argv[0], ${JSON.stringify(pnpm)}, ...process.argv.slice(2).map(arg => arg.startsWith('--config.registry=') ? ${JSON.stringify(`--config.registry=${origin}/`)} : arg)]\nawait import(pathToFileURL(${JSON.stringify(pnpm)}).href)\n`)
    return { runtime, requests, useRuntime,
      async pauseNextMutation(options: { fail?: boolean; command?: 'add' | 'install' } = {}) {
        if (options.fail) await writeFile(failPaused, '')
        else await rm(failPaused, { force: true })
        await writeFile(pause, options.command ?? 'add')
        return () => rm(pause, { force: true })
      },
      async publishArchive(file: string) {
        const directory = await mkdtemp(join(root, 'published-'))
        await tar.x({ file, cwd: directory })
        const manifest = JSON.parse(await readFile(join(directory, 'package/package.json'), 'utf8'))
        const body = await readFile(file)
        const path = `tarballs/${encodeURIComponent(manifest.name)}-${manifest.version}.tgz`
        archives.set(path, body)
        // Published Harness fixtures also occur in the external SDK's dependency
        // graph. Keep the registry's other versions available to that process.
        let versions = packages.get(manifest.name)
        if (!versions && manifest.name.startsWith('@deepseek-ai/')) {
          const response = await fetch(`https://registry.npmjs.org/${manifest.name}`, { signal: AbortSignal.timeout(30_000) })
          if (!response.ok) throw new Error(`Could not read published plugin versions: ${manifest.name} (${response.status})`)
          versions = (await response.json() as { versions: Record<string, unknown> }).versions
        }
        versions ??= {}
        versions[manifest.version] = { ...manifest, dist: { tarball: `${origin}/${encodeURI(path)}`, integrity: `sha512-${createHash('sha512').update(body).digest('base64')}` } }
        packages.set(manifest.name, versions)
      },
      close: () => new Promise<void>(done => { server.closeAllConnections(); server.close(() => done()) }),
    }
  } catch (error) { server.closeAllConnections(); server.close(); throw error }
}
