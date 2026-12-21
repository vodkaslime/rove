/** Discovery preferences never grant access or change a file's storage owner. */
export function markdownExcludedPaths(value: unknown = []): string[] {
  const invalid = 'Use up to 64 unique workspace-relative file or folder paths for Markdown exclusions.'
  if (!Array.isArray(value) || value.length > 64) throw new Error(invalid)
  const paths = value.map(path => {
    if (typeof path !== 'string' || !path || path.length > 2000 || path !== path.trim()
      || /[\\\x00-\x1f*?]/.test(path) || /^[a-z]:/i.test(path)
      || path.split('/').some(part => !part || part === '.' || part === '..')) throw new Error(invalid)
    return path
  })
  if (new Set(paths).size !== paths.length) throw new Error(invalid)
  return paths
}

export const markdownExcluded = (path: string, excluded: readonly string[]) =>
  excluded.some(folder => path === folder || path.startsWith(folder + '/'))
