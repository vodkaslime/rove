/** Recognize external package declarations at their physical workspace paths. */
export function adaptTypertPackagePaths(source, local) {
  const region = /function externalModuleIdentityForFile\(file[^]*?\n}/
  const match = source.match(region)
  if (!match || source.match(new RegExp(region.source, 'g')).length !== 1) throw new Error(`Missing Typert external package lookup in ${local}`)
  const missing = /if \(index < 0\)\s+return (?:undefined|void 0);?/
  if (!missing.test(match[0])) throw new Error(`Missing Typert non-node_modules lookup in ${local}`)
  // Workspace symlinks resolve to vendor/package directories. Use their real
  // package manifest, as installed declarations use their node_modules owner.
  // Registered workspace sources still take precedence in the original analyzer.
  const lookup = `if (index < 0) {
    let directory = dirname(file);
    while (true) {
      const manifest = join(directory, 'package.json');
      if (existsSync(manifest)) {
        const name = JSON.parse(readFileSync(manifest, 'utf8')).name;
        return typeof name === 'string' ? { package: name, subpath: '.' } : undefined;
      }
      const parent = dirname(directory);
      if (parent === directory) return undefined;
      directory = parent;
    }
  }`
  return source.replace(region, match[0].replace(missing, lookup))
}
