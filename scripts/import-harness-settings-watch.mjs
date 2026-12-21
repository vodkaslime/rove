/** Keep original settings reloads alive across repeated atomic inode replacements. */
export function adaptSettingsWatch(name, local, source) {
  if (name !== '@deepseek-ai/dsh-settings-file' || !['src/index.ts', 'lib/types/index.js', 'lib/index.js'].includes(local)) return source
  const pattern = /const watcher = this\.spec\.watch\s*\?\s*(chokidarWatch|watch)\(await canonicalizeWatchPath\(this\.spec\.filename\), \{/g
  if ([...source.matchAll(pattern)].length !== 1) throw new Error(`Missing original settings watcher: ${local}`)
  let output = source.replace(pattern, (_, watch) => `const watchedFile = this.spec.watch ? await canonicalizeWatchPath(this.spec.filename) : undefined;
    const watcher = watchedFile ? ${watch}(dirname(watchedFile), {
      depth: 0,
      ignored: path => resolve(path) !== dirname(watchedFile) && resolve(path) !== watchedFile,`)
  const event = /watcher\.on\((['"])all\1, \(\) => \{/g
  if ([...output.matchAll(event)].length !== 1) throw new Error(`Missing original settings event: ${local}`)
  return output.replace(event, `watcher.on('all', (_event, path) => {
      if (resolve(path) !== watchedFile) return;`)
}
