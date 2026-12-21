/** Import the original Client build preset for independent plugin workspaces. */
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import ts from 'typescript'
import { stableClientBuildPaths } from './harness-build-paths.mjs'

export async function importPluginBuild(upstream, destination, hashes, adapt) {
  const directory = 'harness-plugin-build'
  const target = join(destination, directory)
  await mkdir(target, { recursive: true })
  const sources = {
    'client.ts': 'packages/client/tsdown.client.ts',
    'manifest.ts': 'packages/client/modules/src/client/manifest.ts',
    'platform.ts': 'packages/client/web/src/platform.ts',
    'environment.ts': 'scripts/client-build-environment.ts',
    'watch.ts': 'scripts/dev-web.ts',
  }
  for (const [name, path] of Object.entries(sources)) {
    const source = await readFile(join(upstream, path), 'utf8')
    let output = adapt(name === 'client.ts' ? stableClientBuildPaths(source) : source)
    if (name === 'watch.ts') {
      output = output.replace("fileURLToPath(new URL('..', import.meta.url))", 'process.cwd()')
        .replace("'./client-build-environment.ts'", "'./environment.js'")
    }
    if (name === 'client.ts') {
      const assetResolver = 'function sourceAssetPath(source: string, importer: string): string {'
      const moduleImport = "import { isBuiltin } from 'node:module'"
      if (!output.includes(assetResolver) || !output.includes(moduleImport)) throw new Error('Missing original Client asset resolver')
      // Library styles (such as xterm) resolve through the importing package;
      // the original CSS compiler, watch graph and factory emission still own them.
      output = output.replace(moduleImport, "import { createRequire, isBuiltin } from 'node:module'")
        .replace(assetResolver, `${assetResolver}\n  if (!source.startsWith('.') && !isAbsolute(source)) return createRequire(importer).resolve(source)`)
      output = output.replace("'./modules/src/client/manifest.ts'", "'./manifest.ts'")
        .replace("'./web/src/platform.ts'", "'./platform.ts'")
        .replace("'../../scripts/client-build-environment.ts'", "'./environment.ts'")
        .replace("import { fileURLToPath } from 'node:url'\n", '')
        // The SDK lives in node_modules; the invoking workspace owns sources
        // and package manifests.
        .replace("fileURLToPath(new URL('../..', import.meta.url))", 'process.cwd()')
    }
    if (name === 'client.ts' || name === 'watch.ts') {
      // Retain the upstream grouped author layout and include Rove's actual
      // workspace roots. This changes discovery only, not module identity,
      // external resolution, factory emission, or the Client purity gate.
      const manifest = "globSync('packages/*/*/package.json',"
      if (!output.includes(manifest)) throw new Error(`Missing package discovery in ${path}`)
      output = output.replaceAll(manifest, "globSync(['packages/*/*/package.json', 'packages/*/package.json', 'apps/*/package.json', 'vendor/*/package.json'],")
        .replace('no packages/*/*/package.json declares the name', 'no package manifest in packages/*/*, packages/*, apps/* or vendor/* declares the name')
      if (name === 'watch.ts') {
        const configs = "globSync('packages/*/*/tsdown.config.ts',"
        if (!output.includes(configs)) throw new Error(`Missing library discovery in ${path}`)
        output = output.replace(configs, "globSync(['packages/*/*/tsdown.config.ts', 'packages/*/tsdown.config.ts', 'apps/*/tsdown.config.ts', 'vendor/*/tsdown.config.ts'],")
          .replace('every packages/<group>/<name>', 'every supported workspace package')
          .replaceAll('repository root containing the grouped package directories', 'repository root containing grouped packages, flat packages, apps or vendor directories')
      }
    }
    output = output.replaceAll("'./manifest.ts'", "'./manifest.js'").replaceAll("'./platform.ts'", "'./platform.js'").replaceAll("'./environment.ts'", "'./environment.js'")
    await writeFile(join(target, name), output)
    hashes[`${directory}/${name}`] = { source: digest(source), imported: digest(output) }
    const compiled = ts.transpileModule(output, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText
    const artifact = name.replace(/\.ts$/, '.js')
    await writeFile(join(target, artifact), compiled)
    hashes[`${directory}/${artifact}`] = { source: digest(source), imported: digest(compiled) }
  }
  const upstreamManifest = await readFile(join(upstream, 'package.json'), 'utf8')
  const dependencies = JSON.parse(upstreamManifest).devDependencies
  const manifest = JSON.stringify({
    name: '@rove/harness-plugin-build', version: JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8')).version, private: true,
    type: 'module', license: 'MIT', engines: { node: '^22.19.0 || >=24' },
    exports: { '.': './client.js', './watch': './watch.js', './package.json': './package.json' },
    dependencies: { tsdown: dependencies.tsdown, lightningcss: dependencies.lightningcss, execa: dependencies.execa },
  }, null, 2) + '\n'
  await writeFile(join(target, 'package.json'), manifest)
  hashes[`${directory}/package.json`] = { source: digest(upstreamManifest), imported: digest(manifest) }
  await copyFile(join(upstream, 'LICENSE'), join(target, 'LICENSE'))
  await writeFile(join(target, 'UPSTREAM.md'), `# Plugin build tooling\n\nThe original packages/client/tsdown.client.ts preset and its manifest, platform, public-environment and dev-web watcher helpers are imported by scripts/import-harness-build.mjs. The SDK calls the original exported watch helper with tsdown workspace selection for Host and Client packages without invoking the upstream Web shell entry point. Original package identities and shared-module patterns are preserved; helper imports are relocated. A checked build-path transformation uses repository-relative CSS virtual identities and Lightning CSS filenames while preserving physical stylesheet reads and watch registration. The invoking working directory replaces the SDK installation path as the workspace root. Checked discovery adaptations retain packages/*/* and include Rove's packages/*, apps/* and vendor/* layouts. Bare package stylesheet imports resolve with Node package resolution relative to their importing file before entering the original CSS compiler and watch graph. Build faces, factory format, CSS pipeline, source maps and purity checks remain unchanged. Typert generation uses the separately imported original generator. See ../harness-import.json for source and imported hashes.\n`)
}

function digest(value) { return createHash('sha256').update(value).digest('hex') }
