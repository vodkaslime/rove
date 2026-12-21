/** Original Harness Desktop static-asset carrier with an app-supplied root. */
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
const MIME = {
    '.css': 'text/css; charset=utf-8',
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
};
export async function serveDesktopAsset(request, root) {
    if (request.method !== 'GET' && request.method !== 'HEAD')
        return new Response(null, { status: 405 });
    const url = new URL(request.url);
    let pathname;
    try {
        pathname = decodeURIComponent(url.pathname);
    }
    catch {
        return new Response(null, { status: 400 });
    }
    const target = resolve(normalize(join(root, pathname)));
    if (target !== root && !target.startsWith(root + sep))
        return new Response(null, { status: 403 });
    try {
        const body = request.method === 'HEAD' ? null : await readFile(target);
        return new Response(body, { headers: { 'content-type': MIME[extname(target)] ?? 'application/octet-stream' } });
    }
    catch {
        return new Response(null, { status: 404 });
    }
}
