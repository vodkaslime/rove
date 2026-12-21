import { diff3Merge } from 'node-diff3'

/** Line chunks retain their original terminators and final-newline state. */
export function mergeSource(base: string, local: string, disk: string): string {
  const lines = (value: string) => value.match(/[^\n]*\n|[^\n]+$/g) ?? []
  const result = diff3Merge(lines(local), lines(base), lines(disk))
  if (result.some(part => part.conflict)) throw new Error('These file edits overlap. Choose a version or save a separate copy.')
  return result.flatMap(part => part.ok ?? []).join('')
}

export function workspaceReference(path: string, href: string): string | undefined {
  if (!href || href.startsWith('#') || href.startsWith('/') || /^[a-z][a-z\d+.-]*:/i.test(href)) return
  try {
    const base = new URL(path.split('/').map(encodeURIComponent).join('/'), 'https://workspace.invalid/'), resolved = new URL(href, base)
    if (resolved.origin !== base.origin) return
    const relative = decodeURIComponent(resolved.pathname.slice(1))
    if (!relative || /[\\\x00-\x1f]/.test(relative)) return
    return relative
  } catch { return }
}
