import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdtemp, mkdir, readFile, writeFile, rm } from 'node:fs/promises'
import { createServer } from 'node:net'
import { tmpdir, userInfo } from 'node:os'
import { join } from 'node:path'

const exec = promisify(execFile)

/** Actual OpenSSH daemon with disposable keys, configuration and known_hosts. */
export async function sshServerFixture(options: { isolatedHome?: boolean } = {}) {
  const root = await mkdtemp(join(tmpdir(), 'rove-sshd-'))
  const hostKey = join(root, 'host'), identityFile = join(root, 'identity'), configFile = join(root, 'client.conf')
  const knownHosts = join(root, 'known_hosts'), passphrase = 'rove fixture passphrase 雪🔑'
  const listener = createServer()
  await new Promise<void>(resolve => listener.listen(0, '127.0.0.1', resolve))
  const port = (listener.address() as { port: number }).port
  await new Promise<void>(resolve => listener.close(() => resolve()))
  let child: ReturnType<typeof spawn> | undefined, exited = Promise.resolve(), diagnostics = ''
  const stop = async () => {
    if (child && child.exitCode === null && child.signalCode === null) child.kill('SIGTERM')
    await exited
  }
  const start = async () => {
    diagnostics = ''
    child = spawn('/usr/bin/sshd', ['-D', '-e', '-f', join(root, 'sshd.conf')], { stdio: ['ignore', 'ignore', 'pipe'] })
    const current = child
    exited = new Promise<void>((resolve, reject) => { current.once('error', reject); current.once('exit', () => resolve()) })
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`SSH daemon startup timed out: ${diagnostics}`)), 5000)
      current.stderr!.on('data', data => {
        diagnostics = (diagnostics + data).slice(-12000)
        if (diagnostics.includes('Server listening on')) { clearTimeout(timer); resolve() }
      })
      exited.then(() => { clearTimeout(timer); reject(new Error(`SSH daemon exited: ${diagnostics}`)) }, reject)
    })
  }
  try {
    const remoteHome = options.isolatedHome ? join(root, 'home') : undefined
    if (remoteHome) await mkdir(remoteHome)
    await exec('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', hostKey])
    await exec('ssh-keygen', ['-q', '-t', 'ed25519', '-N', passphrase, '-f', identityFile])
    await writeFile(join(root, 'authorized_keys'), await readFile(identityFile + '.pub'))
    await writeFile(join(root, 'sshd.conf'), `ListenAddress 127.0.0.1\nPort ${port}\nHostKey ${hostKey}\nPidFile ${join(root, 'sshd.pid')}\nAuthorizedKeysFile ${join(root, 'authorized_keys')}\nStrictModes no\nPasswordAuthentication no\nKbdInteractiveAuthentication no\nUsePAM no\nAllowTcpForwarding local\nAllowUsers ${userInfo().username}\nLogLevel VERBOSE\n${remoteHome ? `SetEnv HOME=${remoteHome}\n` : ''}`)
    await writeFile(configFile, `Host rove-fixture\n  HostName 127.0.0.1\n  Port ${port}\n  User ${userInfo().username}\n  IdentityFile ${identityFile}\n  IdentitiesOnly yes\n  IdentityAgent none\n  UserKnownHostsFile ${knownHosts}\n  GlobalKnownHostsFile /dev/null\n  StrictHostKeyChecking ask\n  UpdateHostKeys no\n  ConnectTimeout 5\n`)
    await start()
    return { root, configFile, identityFile, knownHosts, passphrase, destination: 'rove-fixture', port, remoteHome,
      diagnostics: () => diagnostics,
      async trust() {
        const key = (await readFile(hostKey + '.pub', 'utf8')).trim().split(' ').slice(0, 2).join(' ')
        await writeFile(knownHosts, `[127.0.0.1]:${port} ${key}\n`)
      },
      async changeHostKey() {
        await stop()
        await rm(hostKey); await rm(hostKey + '.pub')
        await exec('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', hostKey])
        await start()
      },
      async close() { try { await stop() } finally { await rm(root, { recursive: true, force: true }) } },
    }
  } catch (error) { await stop(); await rm(root, { recursive: true, force: true }); throw error }
}
