/** Add an explicit local package source to the original desktop transaction. */
export function desktopArchiveSources(source) {
  let content = source
  const replace = (before, after, count = 1) => {
    if (content.split(before).length !== count + 1) throw new Error(`Missing desktop archive anchor: ${before}`)
    content = content.replaceAll(before, after)
  }
  replace("import { spawn } from 'node:child_process'", "import { spawn } from 'node:child_process'\nimport { open as openArchive } from 'node:fs/promises'\nimport { Parser } from 'tar'")
  replace('export interface DesktopPluginRecord {', 'export interface DesktopPluginRecord {\n  /** Profile-relative immutable archive source, when installed from a file. */\n  readonly archive?: string')
  replace('export type DesktopProjectMutation =', "export type DesktopProjectMutation =\n  | { readonly type: 'plugin-archive'; readonly path: string; readonly expectedName?: string }")
  replace('function copyMetadata(source: string, target: string): void {', archiveHelpers + '\nfunction copyMetadata(source: string, target: string): void {')
  replace('  cpSync(join(source, DESKTOP_PACKAGES_DIR),', '  copyPluginArchives(source, target)\n  cpSync(join(source, DESKTOP_PACKAGES_DIR),')
  replace('return { name: requestedName, version: manifest.version }', 'return { name: requestedName, version: manifest.version, ...archiveSource(projectDir, requestedName) }')
  replace("          const userPatch = join(this.paths.profile, 'cordis.patch.yml')", "          copyPluginArchives(this.paths.profile, stagingProfile)\n          const userPatch = join(this.paths.profile, 'cordis.patch.yml')")
  replace('...plugins.map(plugin => `${plugin.name}@${plugin.version}`)', '...plugins.map(plugin => plugin.archive ?? `${plugin.name}@${plugin.version}`)')
  replace('        await this.applyMutation(stagingProfile, mutation)', '        await this.applyMutation(stagingProfile, mutation)\n        prunePluginArchives(stagingProfile)')
  replace("    switch (mutation.type) {", `    switch (mutation.type) {
      case 'plugin-archive': {
        if (mutation.expectedName !== undefined && !profilePluginNames(projectDir).includes(mutation.expectedName)) {
          throw new Error('The plugin selected for replacement is no longer installed.')
        }
        const archive = await readPluginArchive(mutation.path)
        if (mutation.expectedName !== undefined && archive.name !== mutation.expectedName) {
          throw new Error('The selected archive is for ' + archive.name + ', not ' + mutation.expectedName + '.')
        }
        if (readDesktopCorePackageSet(projectDir).packages.some(pkg => pkg.name === archive.name)) {
          throw new Error('Application-owned packages cannot be installed as local plugins.')
        }
        const file = createHash('sha256').update(archive.bytes).digest('hex') + '.tgz'
        mkdirSync(join(projectDir, DESKTOP_PLUGIN_ARCHIVES_DIR), { recursive: true, mode: 0o700 })
        writeFileSync(join(projectDir, DESKTOP_PLUGIN_ARCHIVES_DIR, file), archive.bytes, { mode: 0o600 })
        await this.runPnpm(projectDir, ['add', 'file:./' + DESKTOP_PLUGIN_ARCHIVES_DIR + '/' + file, '--save-exact'])
        const installed = inspectPlugin(projectDir, archive.name)
        if (installed.version !== archive.version || !installed.archive) throw new Error('Installed archive identity does not match the selected package.')
        const current = pluginRecords(projectDir).filter(plugin => plugin.name !== installed.name)
        writeProfilePlugins(projectDir, [...current, installed].sort((left, right) => left.name.localeCompare(right.name)))
        return
      }`)
  return content
}

const archiveHelpers = String.raw`
/** Local package bytes travel with the original staged profile and rollback. */
export const DESKTOP_PLUGIN_ARCHIVES_DIR = 'desktop-plugin-packages'
const ARCHIVE_SPEC = /^file:(?:\.\/)?desktop-plugin-packages\/([a-f0-9]{64})\.tgz$/u
const MAX_PLUGIN_ARCHIVE_BYTES = 64 * 1024 * 1024

function archiveSource(project: string, name: string): { archive?: string } {
  const spec = (readJson(join(project, 'package.json')) as DesktopProjectManifest).dependencies[name]
  if (!spec?.startsWith('file:')) return {}
  if (!ARCHIVE_SPEC.test(spec)) throw new Error('Unsupported local plugin source for ' + name)
  return { archive: spec }
}

function archiveReferences(project: string): Map<string, string> {
  const dependencies = (readJson(join(project, 'package.json')) as DesktopProjectManifest).dependencies
  return new Map(Object.entries(dependencies).flatMap(([name, spec]) => {
    if (!spec.startsWith('file:') || !spec.includes(DESKTOP_PLUGIN_ARCHIVES_DIR)) return []
    const match = ARCHIVE_SPEC.exec(spec)
    if (!match) throw new Error('Invalid local plugin source for ' + name)
    return [[match[1]! + '.tgz', match[1]!]]
  }))
}

function copyPluginArchives(source: string, target: string): void {
  for (const [file, digest] of archiveReferences(source)) {
    const path = join(source, DESKTOP_PLUGIN_ARCHIVES_DIR, file)
    if (!lstatSync(path).isFile()) throw new Error('Local plugin archive is not a regular file: ' + file)
    const bytes = readFileSync(path)
    if (createHash('sha256').update(bytes).digest('hex') !== digest) throw new Error('Local plugin archive checksum mismatch: ' + file)
    mkdirSync(join(target, DESKTOP_PLUGIN_ARCHIVES_DIR), { recursive: true, mode: 0o700 })
    writeFileSync(join(target, DESKTOP_PLUGIN_ARCHIVES_DIR, file), bytes, { mode: 0o600 })
  }
}

function prunePluginArchives(project: string): void {
  const directory = join(project, DESKTOP_PLUGIN_ARCHIVES_DIR)
  if (!existsSync(directory)) return
  const references = archiveReferences(project)
  for (const file of readdirSync(directory)) {
    if (/^[a-f0-9]{64}\.tgz$/u.test(file) && !references.has(file)) unlinkSync(join(directory, file))
  }
}

/** Inspect npm metadata from a bounded snapshot; pnpm owns extraction and installation. */
export async function readPluginArchive(path: string): Promise<{ name: string; version: string; bytes: Buffer }> {
  const handle = await openArchive(path, 'r')
  let bytes: Buffer
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.size > MAX_PLUGIN_ARCHIVE_BYTES) throw new Error('Select a plugin package file of at most 64 MiB.')
    bytes = await handle.readFile()
    if (bytes.length > MAX_PLUGIN_ARCHIVE_BYTES) throw new Error('Plugin package exceeds 64 MiB.')
  } finally { await handle.close() }
  const text = await new Promise<string>((resolve, reject) => {
    let found = false
    let manifest: string | undefined
    const parser = new Parser({ strict: true, onReadEntry(entry) {
      if (entry.path !== 'package/package.json') { entry.resume(); return }
      if (found || entry.type !== 'File' || entry.size > 1024 * 1024) {
        entry.resume(); reject(new Error('The archive must contain one regular package/package.json of at most 1 MiB.')); return
      }
      found = true
      const chunks: Buffer[] = []
      entry.on('data', chunk => chunks.push(Buffer.from(chunk)))
      entry.on('end', () => { manifest = Buffer.concat(chunks).toString('utf8') })
    } })
    parser.on('error', reject)
    parser.on('end', () => manifest === undefined ? reject(new Error('The selected file is not an npm plugin archive: package/package.json is missing.')) : resolve(manifest))
    parser.end(bytes)
  })
  const manifest: unknown = JSON.parse(text)
  if (!isRecord(manifest) || typeof manifest.name !== 'string' || typeof manifest.version !== 'string') throw new Error('Plugin archive name and version are required.')
  assertPackageName(manifest.name); assertVersion(manifest.version)
  const dsh = manifest.dsh, bundle = isRecord(dsh) ? dsh.bundle : undefined
  if (!isRecord(bundle) || typeof bundle.patch !== 'string' || !bundle.patch) throw new Error('Plugin archive must declare dsh.bundle.patch.')
  return { name: manifest.name, version: manifest.version, bytes }
}
`

export function desktopArchiveUi(name, source) {
  let content = source
  const replace = (before, after) => {
    if (content.split(before).length !== 2) throw new Error(`Missing desktop archive UI anchor in ${name}: ${before}`)
    content = content.replace(before, after)
  }
  if (name === 'plugin-manager.html') replace('      </form>', '      </form>\n      <button id="install-archive" class="quiet" type="button">Install from file…</button>\n      <p class="archive-help">Choose a plugin .tgz package to install or replace a local plugin. The app keeps its own copy.</p>')
  if (name === 'plugin-manager.js') {
    replace('      update.textContent = messages.update', "      update.textContent = plugin.archive ? 'Replace from file…' : messages.update")
    replace("      update.addEventListener('click', () => {", "      update.addEventListener('click', () => {\n        if (plugin.archive) { void run(() => api.plugins.addArchive(plugin.name), 'Choose a replacement package…'); return }")
    replace('      actions.append(target, update, remove)', `      if (plugin.archive) {
        const source = document.createElement('small')
        source.textContent = 'Local archive'
        identity.classList.add('package-identity')
        identity.append(source)
        actions.append(update, remove)
      } else actions.append(target, update, remove)`)
    replace('      await operation()\n      await render()', "      const result = await operation()\n      if (result === false) { status.textContent = 'No package selected.'; return }\n      await render()")
    replace("  refresh.addEventListener('click'", "  document.querySelector('#install-archive').addEventListener('click', () => void run(() => api.plugins.addArchive(), 'Choose a plugin package…'))\n  refresh.addEventListener('click'")
    replace("        status.textContent = observedBusy ? next.operation", "        if (observedBusy || previousPhase !== next.phase) status.textContent = observedBusy ? next.operation")
  }
  if (name === 'plugin-manager.css') content += '\n.archive-help { color: GrayText; font-size: .85rem; }\n.package-identity small { display: block; color: GrayText; }\n'
  return content
}
