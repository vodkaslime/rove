import { cp, mkdir, readFile, readdir, realpath, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { migratePluginYaml } from '@rove/config-migration'
import { runPnpm } from './pnpm.mjs'
import { verifyTemplate } from './sdk.mjs'
import { readWorkspaceSdk, upgradeSdkDependencies } from './upgrade.mjs'

function packageName(specifier) {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]
}

/** Rewrite static module references; ordinary strings and generated output are not rewritten. */
export function migrateImports(ts, source, filename, aliases) {
  const tree = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true)
  const edits = []
  const handled = new Set()
  const remaining = []
  const replace = node => {
    if (!node || !ts.isStringLiteralLike(node)) return
    handled.add(node)
    const name = packageName(node.text)
    if (aliases[name]) edits.push({ start: node.getStart(tree) + 1, end: node.end - 1, value: aliases[name] + node.text.slice(name.length) })
  }
  const visit = node => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) replace(node.moduleSpecifier)
    if (ts.isModuleDeclaration(node)) replace(node.name)
    if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) replace(node.argument.literal)
    if (ts.isCallExpression(node)) {
      const expression = node.expression
      if (expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(expression) && expression.text === 'require') ||
          (ts.isPropertyAccessExpression(expression) && ts.isIdentifier(expression.expression) &&
            expression.expression.text === 'require' && expression.name.text === 'resolve')) replace(node.arguments[0])
    }
    ts.forEachChild(node, visit)
  }
  visit(tree)
  const inspect = node => {
    if (ts.isStringLiteralLike(node) && !handled.has(node) && aliases[packageName(node.text)]) {
      remaining.push({ line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1, package: packageName(node.text) })
    }
    ts.forEachChild(node, inspect)
  }
  inspect(tree)
  let output = source
  for (const edit of edits.sort((a, b) => b.start - a.start)) output = output.slice(0, edit.start) + edit.value + output.slice(edit.end)
  return { output, remaining }
}

export { migratePluginYaml } from '@rove/config-migration'

function migrateManifest(manifest, aliases, versions) {
  const rename = value => {
    const name = packageName(value)
    return aliases[name] ? aliases[name] + value.slice(name.length) : value
  }
  for (const field of ['dependencies', 'devDependencies', 'peerDependencies', 'optionalDependencies']) {
    if (!manifest[field]) continue
    const next = {}
    for (const [name, version] of Object.entries(manifest[field])) {
      const target = rename(name)
      if (Object.hasOwn(next, target)) throw new Error(`Both old and canonical dependencies declare ${target}; resolve the conflict before migrating`)
      next[target] = aliases[name] ? versions.get(target) ?? version : version
    }
    manifest[field] = next
  }
  const remap = value => {
    if (typeof value === 'string') return rename(value)
    if (Array.isArray(value)) return value.map(remap)
    if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, value]) => [rename(key), remap(value)]))
    return value
  }
  if (manifest.peerDependenciesMeta) manifest.peerDependenciesMeta = remap(manifest.peerDependenciesMeta)
  if (manifest.dsh?.client) manifest.dsh.client = remap(manifest.dsh.client)
  if (manifest.dsh?.profile?.bundles) manifest.dsh.profile.bundles = remap(manifest.dsh.profile.bundles)
  return manifest
}

/** Upgrade a copy of an author workspace, then compile it using the original toolchain. */
export async function migratePluginWorkspace(distribution, sourceDirectory, destination, { offline = false, signal, upgrade = false } = {}) {
  const release = await verifyTemplate(distribution)
  const aliases = upgrade ? {} : release.legacyPackages
  if (!aliases || (!upgrade && !Object.keys(aliases).length)) throw new Error('This SDK does not include historical package identities')
  const source = await realpath(resolve(sourceDirectory))
  const previous = upgrade ? await readWorkspaceSdk(source, release.legacyPackages ?? {}) : undefined
  const operation = upgrade ? 'Upgrade' : 'Migration'
  const root = join(await realpath(dirname(resolve(destination))), basename(resolve(destination)))
  const relation = relative(source, root)
  if (!relation || (!relation.startsWith('..' + sep) && relation !== '..' && !isAbsolute(relation))) {
    throw new Error(`The ${upgrade ? 'upgrade' : 'migration'} destination must be outside the original workspace`)
  }
  // This command upgrades the documented Rove SDK layout, not arbitrary Node projects.
  for (const file of ['package.json', 'pnpm-workspace.yaml', 'tsconfig.host.json', 'tsconfig.client.json']) await readFile(join(source, file))
  const original = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'))
  if (!original.devDependencies?.['@rove/plugin-tools']) throw new Error('The source is not a Rove plugin SDK workspace')
  const files = []
  const omitted = []
  const sdkFiles = new Set(previous?.packages.map(item => `.rove-sdk/${item.file}`) ?? [])
  if (upgrade) { sdkFiles.add('.rove-sdk/release.json'); sdkFiles.add('.rove-sdk/upgrade.json') }
  const visit = async (directory, prefix = '') => {
    const entries = await readdir(directory, { withFileTypes: true })
    const packageRoot = /^(?:packages\/[^/]+(?:\/[^/]+)?|apps\/[^/]+|vendor\/[^/]+)\/$/.test(prefix)
      && entries.some(entry => entry.name === 'package.json' && entry.isFile())
    for (const entry of entries) {
      if (['node_modules', '.git'].includes(entry.name) || entry.name.endsWith('.tsbuildinfo')) continue
      const name = prefix + entry.name
      if (upgrade && (sdkFiles.has(name) || (packageRoot && entry.isDirectory() && ['lib', 'dist'].includes(entry.name)))) { omitted.push(name); continue }
      if (entry.isSymbolicLink()) throw new Error(`${operation} does not follow source links: ${name}. Copy the linked source into the workspace first.`)
      if (entry.isDirectory()) await visit(join(directory, entry.name), name + '/')
      else if (entry.isFile()) files.push(name)
      else throw new Error(`Unsupported source entry: ${name}`)
    }
  }
  await visit(source)
  // Earlier SDKs shipped the license without an ownership entry. An identical
  // verified license can be copied again; changed author files still require review.
  if (upgrade) {
    const incoming = new Set(release.files.filter(file => file.path.startsWith('.rove-sdk/')).map(file => file.path))
    for (const file of files.filter(file => incoming.has(file))) {
      if (file === '.rove-sdk/LICENSE' && (await readFile(join(source, file))).equals(await readFile(join(distribution, 'template', file)))) continue
      throw new Error(`The selected SDK would overwrite an unowned file: ${file}. Move or rename it before upgrading.`)
    }
  }
  signal?.throwIfAborted()
  try { await mkdir(root) }
  catch (error) {
    if (error.code === 'EEXIST') throw new Error(`Destination already exists: ${root}. Choose a new directory.`)
    throw error
  }
  const changed = new Set()
  const report = { schemaVersion: 1, source, roveVersion: release.roveVersion, phase: 'copying', changedFiles: [], remainingReferences: [] }
  if (upgrade) Object.assign(report, {
    previousSdk: previous,
    selectedSdk: { roveVersion: release.roveVersion, harnessRevision: release.harnessRevision, packageManager: release.packageManager, packages: release.packages },
    omittedFiles: omitted.sort(), dependencyChanges: [],
  })
  const sdk = join(root, '.rove-sdk')
  const saveReport = async () => {
    report.changedFiles = [...changed].sort()
    await writeFile(join(sdk, upgrade ? 'upgrade.json' : 'migration.json'), JSON.stringify(report, null, 2) + '\n')
  }
  try {
    for (const file of files) {
      signal?.throwIfAborted()
      await mkdir(dirname(join(root, file)), { recursive: true })
      await cp(join(source, file), join(root, file))
    }
    await cp(join(distribution, 'template/.rove-sdk'), sdk, { recursive: true })
    // Start with the new SDK's verified graph; custom dependency constraints
    // remain in package manifests and pnpm resolves them during this upgrade.
    await cp(join(distribution, 'template/pnpm-lock.yaml'), join(root, 'pnpm-lock.yaml'))
    changed.add('pnpm-lock.yaml')
    const versions = new Map(release.packages.map(item => [item.name, item.version]))
    const template = JSON.parse(await readFile(join(distribution, 'template/package.json'), 'utf8'))
    report.phase = 'rewriting-config'
    const sourceFiles = files.filter(file => !file.startsWith('.rove-sdk/') &&
      (upgrade || !/^(?:packages\/[^/]+\/[^/]+\/)?(?:lib|dist)\//.test(file)))
    for (const file of sourceFiles.filter(file => upgrade
      ? /^(?:(?:packages\/[^/]+(?:\/[^/]+)?|apps\/[^/]+|vendor\/[^/]+)\/)?package\.json$/.test(file)
      : basename(file) === 'package.json')) {
      const before = await readFile(join(root, file), 'utf8')
      const manifest = migrateManifest(JSON.parse(before), aliases, versions)
      if (upgrade) {
        if (file !== 'package.json' && versions.has(manifest.name)) throw new Error(`Author package ${manifest.name} conflicts with the selected SDK. Rename it before upgrading.`)
        report.dependencyChanges.push(...upgradeSdkDependencies(manifest, previous, versions).map(change => ({ file, ...change })))
      }
      if (file === 'package.json') {
        manifest.packageManager = release.packageManager
        if (!upgrade) manifest.devDependencies['@rove/plugin-tools'] = release.roveVersion
        const oldPackages = new Set(previous?.packages.map(item => item.name) ?? [])
        const overrides = Object.fromEntries(Object.entries(manifest.pnpm?.overrides ?? {}).filter(([name]) => !aliases[name] && !oldPackages.has(name)))
        manifest.pnpm = { ...manifest.pnpm, overrides: { ...overrides, ...template.pnpm.overrides } }
      }
      const output = JSON.stringify(manifest, null, 2) + '\n'
      if (output !== before) { await writeFile(join(root, file), output); changed.add(file) }
    }
    for (const file of sourceFiles.filter(file => !upgrade && /\.ya?ml$/.test(file) && file !== 'pnpm-lock.yaml')) {
      const before = await readFile(join(root, file), 'utf8')
      const output = migratePluginYaml(before, aliases)
      if (output !== before) { await writeFile(join(root, file), output); changed.add(file) }
    }
    report.phase = 'installing'
    await saveReport()
    await runPnpm(['install', '--ignore-scripts', '--no-frozen-lockfile', ...(offline ? ['--offline'] : [])], root, { signal })
    if (!upgrade) {
      const author = createRequire(join(root, 'package.json'))
      const tools = createRequire(author.resolve('@rove/plugin-tools/package.json'))
      const generator = createRequire(tools.resolve('@deepseek-ai/dsh-typert-generator/package.json'))
      const ts = generator('typescript')
      report.phase = 'rewriting-source'
      for (const file of sourceFiles.filter(file => /\.[cm]?[jt]sx?$/.test(file))) {
        signal?.throwIfAborted()
        const before = await readFile(join(root, file), 'utf8')
        const { output, remaining } = migrateImports(ts, before, file, aliases)
        if (output !== before) { await writeFile(join(root, file), output); changed.add(file) }
        report.remainingReferences.push(...remaining.map(item => ({ file, ...item })))
      }
    }
    report.phase = 'building'
    await saveReport()
    await runPnpm(['run', 'build'], root, { signal })
    report.phase = 'built'
    await saveReport()
    console.log(`${upgrade ? 'Upgraded' : 'Migrated'} and built plugin workspace at ${root}. Original retained at ${source}.\nReview .rove-sdk/${upgrade ? 'upgrade' : 'migration'}.json and the new lockfile before publishing.${report.remainingReferences.length ? '\nSome legacy strings were preserved for manual review; see remainingReferences in the report.' : ''}`)
    return root
  } catch (error) {
    await mkdir(sdk, { recursive: true })
    await saveReport()
    throw new Error(`${error.message}\n${operation} stopped during ${report.phase}. The original is unchanged; the working copy and report remain at ${root}.`, { cause: error })
  }
}
