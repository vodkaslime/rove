/** Match only the public build's exact paths. Queries, credential-bearing
 * requests, other origins and collaboration routes never enter the shell cache. */
export function recipientShellPath(request: { url: string; method: string; headers: Pick<Headers, 'has'> }, origin: string, paths: ReadonlySet<string>) {
  if (request.method !== 'GET' || request.headers.has('authorization') || request.headers.has('range')) return undefined
  const url = new URL(request.url)
  if (url.origin !== origin || url.search || url.username || url.password) return undefined
  const path = url.pathname === '/share/' ? '/share/index.html' : url.pathname
  return paths.has(path) ? path : undefined
}
