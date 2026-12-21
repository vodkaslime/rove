import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile, chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash, X509Certificate } from 'node:crypto'
import { request } from 'node:https'
import type { TLSSocket } from 'node:tls'

const execute = promisify(execFile)
/** Ephemeral test CA, never installed into user or system trust. */
export async function sharingCertificate(directory: string, hostname = 'rove-share.test', days = 1) {
  await mkdir(directory, { recursive: true, mode: 0o700 })
  const caKey = join(directory, 'ca.key'), caFile = join(directory, 'ca.pem')
  const privateKeyFile = join(directory, 'server.key'), certificateFile = join(directory, 'server.pem'), csr = join(directory, 'server.csr'), extensions = join(directory, 'extensions.cnf')
  const openssl = (...args: string[]) => execute('openssl', args)
  await openssl('req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', caKey, '-out', caFile, '-days', '2', '-subj', '/CN=Rove isolated test CA', '-addext', 'basicConstraints=critical,CA:TRUE')
  await openssl('req', '-new', '-newkey', 'rsa:2048', '-nodes', '-keyout', privateKeyFile, '-out', csr, '-subj', '/CN=' + hostname)
  await writeFile(extensions, 'subjectAltName=DNS:' + hostname + '\nbasicConstraints=critical,CA:FALSE\nkeyUsage=critical,digitalSignature,keyEncipherment\nextendedKeyUsage=serverAuth\n')
  await openssl('x509', '-req', '-in', csr, '-CA', caFile, '-CAkey', caKey, '-CAcreateserial', '-out', certificateFile, '-days', String(days), '-extfile', extensions)
  await chmod(caKey, 0o600); await chmod(privateKeyFile, 0o600)
  const ca = await readFile(caFile), certificate = new X509Certificate(await readFile(certificateFile))
  await writeFile(certificateFile, certificate.toString() + '\n' + ca.toString())
  const spki = createHash('sha256').update(certificate.publicKey.export({ type: 'spki', format: 'der' })).digest('base64')
  return { hostname, privateKeyFile, certificateFile, ca, spki }
}

export function sharingHttpsRequest(port: number, ca: Buffer | undefined, hostname: string, path = '/share/', headers: Record<string, string> = {}, body?: string, address = '127.0.0.1') {
  return new Promise<{ status: number; body: Buffer; authorized: boolean; protocol: string | null }>((resolve, reject) => {
    const req = request({ hostname: address, servername: hostname, port, path, ca, method: body === undefined ? 'GET' : 'POST',
      headers: { host: hostname + ':' + port, ...headers }, agent: false, timeout: 10000,
    }, res => {
      const socket = res.socket as TLSSocket, authorized = socket.authorized, protocol = socket.getProtocol(), chunks: Buffer[] = []
      res.on('data', data => chunks.push(data)); res.on('error', reject)
      res.on('end', () => resolve({ status: res.statusCode!, body: Buffer.concat(chunks), authorized, protocol }))
    })
    req.on('error', reject); req.on('timeout', () => req.destroy(new Error('HTTPS fixture timeout'))); req.end(body)
  })
}
