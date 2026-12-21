import { lstat, readdir, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'

interface StaticAsset { bytes: Buffer; type: string }
const mime: Record<string, string> = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', woff2: 'font/woff2', woff: 'font/woff', ttf: 'font/ttf' }

/** Capture only trusted package build artifacts. This never serves workspace
 * paths, source maps, build metadata, invitation secrets or document content. */
export async function documentRecipientPresentation(directory: string) {
  const assets = new Map<string, StaticAsset>(); let total = 0
  const read = async (path: string, prefix = '') => {
    for (const entry of await readdir(path, { withFileTypes: true })) {
      if (!/^[a-zA-Z0-9_.-]+$/.test(entry.name) || entry.name.startsWith('.')) continue
      const relative = prefix + entry.name, target = join(path, entry.name), stat = await lstat(target)
      if (stat.isSymbolicLink()) throw new Error('The shared editor build contains a symbolic link.')
      if (stat.isDirectory()) { if (prefix) throw new Error('The shared editor build has an unsupported directory.'); await read(target, relative + '/'); continue }
      const type = mime[entry.name.split('.').at(-1)!]
      if (!stat.isFile() || !type) continue
      if (stat.size > 32 * 1024 * 1024 || total + stat.size > 100 * 1024 * 1024 || assets.size >= 256) throw new Error('The shared editor build exceeds its resource limit.')
      const bytes = await readFile(target); total += bytes.length
      assets.set('/share/' + relative, { type, bytes })
    }
  }
  await read(directory)
  if (!assets.has('/share/index.html') || !assets.has('/share/app.js') || !assets.has('/share/app.css')) throw new Error('The shared editor build is unavailable.')
  return (req: IncomingMessage, res: ServerResponse) => {
    res.setHeader('Referrer-Policy', 'no-referrer'); res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store'); res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; connect-src 'self' blob:; img-src 'self' blob: data: https:; media-src blob: https:; font-src 'self' data:; worker-src 'self' blob:; frame-src https:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.setHeader('Allow', 'GET, HEAD'); res.writeHead(405); res.end(); return }
    const asset = assets.get(req.url === '/share/' ? '/share/index.html' : req.url ?? '')
    if (!asset) { res.writeHead(404); res.end(); return }
    res.setHeader('Content-Type', asset.type); res.setHeader('Content-Length', asset.bytes.length)
    res.writeHead(200); res.end(req.method === 'HEAD' ? undefined : asset.bytes)
  }
}
