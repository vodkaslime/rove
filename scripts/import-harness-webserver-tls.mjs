/** Optional TLS on the original WebServer; route and lifetime owners stay intact. */
export function adaptWebServerTls(name, local, source) {
  if (name !== '@deepseek-ai/dsh-host-webserver'
    || !['src/index.ts', 'lib/types/index.js', 'lib/index.js', 'lib/types/index.d.ts'].includes(local)) return source
  let output = source
  const replace = (before, after) => {
    if (output.split(before).length !== 2) throw new Error(`Missing WebServer TLS adaptation anchor in ${local}: ${before}`)
    output = output.replace(before, after)
  }
  if (local.endsWith('.ts')) replace('export interface Config {', `export interface Config {
  /** Optional PEM files on the Host; private key bytes never belong in settings. */
  tls?: { certificateFile: string; privateKeyFile: string } | null
`)
  if (local.endsWith('.d.ts')) return output
  output = "import { createServer as createHttpsServer } from 'node:https';\nimport { readFile as readTlsFile } from 'node:fs/promises';\n" + output
  const schema = /((?:static Config(?:: z<Config>)?|WebServer\.Config)\s*=\s*z\.object\(\{)/
  if ([...output.matchAll(new RegExp(schema.source, 'g'))].length !== 1) throw new Error(`Missing WebServer config schema in ${local}`)
  output = output.replace(schema, '$1\n    tls: z.union([z.const(null), z.object({ certificateFile: z.string().required(), privateKeyFile: z.string().required() })]).default(null),')
  replace('this.server = createServer((req, res) => {', `const tls = this.config.tls;
    const tlsConnections = new Set${local.endsWith('.ts') ? "<import('node:net').Socket>" : ''}();
    this.server = tls ? createHttpsServer({
      cert: await readTlsFile(tls.certificateFile), key: await readTlsFile(tls.privateKeyFile),
      minVersion: 'TLSv1.2',
    }) : createServer();
    this.server.on('request', (req, res) => {`)
  const upgrades = /this\.server\.on\((['"])upgrade\1,/
  if ([...output.matchAll(new RegExp(upgrades.source, 'g'))].length !== 1) throw new Error(`Missing WebServer socket ownership in ${local}`)
  output = output.replace(upgrades, `// HTTP connection cleanup does not include unfinished TLS handshakes.
    if (tls) this.server.on('connection', socket => {
      tlsConnections.add(socket);
      socket.once('close', () => tlsConnections.delete(socket));
    });
    $&`)
  replace('this.server.closeAllConnections()', 'this.server.closeAllConnections();\n      for (const socket of tlsConnections) socket.destroy()')
  return output
}
