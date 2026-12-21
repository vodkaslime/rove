import { createReadStream } from 'node:fs'
import { createHash } from 'node:crypto'
import { posix } from 'node:path'
import { Readable } from 'node:stream'
import { readRemoteHostPackage, type RemoteHostTarget } from './remote-host-package.js'
import { desktopApplicationVersion, readRemoteHostInfo } from './remote-host-info.js'
import { sshHostUrl } from './ssh-types.js'
import type { openSshSession } from './ssh-tunnel.js'
import { executeHostInstaller } from './ssh-host-installer.js'

export interface RemoteHostPreparation {
  phase: 'checking' | 'transferring' | 'installing' | 'starting'
  transferred?: number
  bytes?: number
}
export interface ManagedSshProject { workspace: string; home: string; runtime: string }

/** The matching installer is reachable even when its installed Host cannot start. */
export class SshProjectStartupError extends Error {
  constructor(readonly project: ManagedSshProject, cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause), { cause })
  }
}

const upload = String.raw`set -eu
umask 077
rove_root=$1
rove_target=$2
rove_digest=$3
mkdir -p "$rove_root"
rove_stage=$(mktemp -d "$rove_root/.upload.XXXXXX")
trap 'rm -rf "$rove_stage"' EXIT
trap 'exit 1' HUP INT TERM
cat > "$rove_stage/host.tar.gz"
if command -v sha256sum >/dev/null 2>&1; then
  rove_actual=$(sha256sum "$rove_stage/host.tar.gz")
else
  rove_actual=$(shasum -a 256 "$rove_stage/host.tar.gz")
fi
rove_actual=$(printf '%s' "$rove_actual" | cut -d ' ' -f 1)
if [ "$rove_actual" != "$rove_digest" ]; then echo 'Remote Host transfer checksum failed.' >&2; exit 1; fi
mkdir "$rove_stage/payload"
tar -xzf "$rove_stage/host.tar.gz" -C "$rove_stage/payload"
"$rove_stage/payload/runtime/node/node" -e '
const fs = require("node:fs"), path = require("node:path");
const [source, target, hash] = process.argv.slice(1);
fs.writeFileSync(path.join(source, ".rove-package-sha256"), hash, { mode: 0o600 });
try { fs.renameSync(source, target); }
catch (error) {
  if (!["EEXIST", "ENOTEMPTY"].includes(error.code) || fs.readFileSync(path.join(target, ".rove-package-sha256"), "utf8") !== hash) throw error;
}
' "$rove_stage/payload" "$rove_target" "$rove_digest"
`

function remotePath(input: string): string {
  if (!posix.isAbsolute(input) || /[\u0000-\u001f\u007f]/.test(input)) throw new Error('Use an absolute remote project path or a path starting with ~/.')
  return input
}

/** Prepare one project through the authenticated master, then forward the installed Host's actual port. */
export async function provisionSshProject(session: Awaited<ReturnType<typeof openSshSession>>, project: string,
  packageDirectory: string, signal: AbortSignal, progress: (value: RemoteHostPreparation) => void, localPort?: number) {
  progress({ phase: 'checking' })
  const platformResponse = await session.execute(['sh', '-c', 'printf "\\036rove-platform\\n%s\\n%s\\n%s\\n" "$(uname -s)" "$(uname -m)" "$HOME"'], undefined, signal)
  const platformFields = platformResponse.stdout.split('\x1erove-platform\n').at(-1)!.replace(/\n$/, '').split('\n')
  if (platformFields.length !== 3) throw new Error('The SSH machine did not return its platform and home directory.')
  const [os, cpu, userHome] = platformFields as [string, string, string]
  const platform = os === 'Linux' ? 'linux' : os === 'Darwin' ? 'darwin' : undefined
  const architecture = ['x86_64', 'amd64'].includes(cpu) ? 'x64' : ['arm64', 'aarch64'].includes(cpu) ? 'arm64' : undefined
  if (!platform || !architecture) throw new Error(`Remote Host provisioning is unavailable for ${os}/${cpu}.`)
  remotePath(userHome)
  const requested = remotePath(project.startsWith('~/') ? posix.join(userHome, project.slice(2)) : project)
  const directory = await session.execute(['sh', '-c', 'cd "$1" || exit; printf "\\036rove-project\\n"; pwd -P', 'rove-project', requested], undefined, signal)
  const workspace = remotePath(directory.stdout.split('\x1erove-project\n').at(-1)!.replace(/\n$/, ''))
  const target: RemoteHostTarget = { platform, architecture }
  const bundle = await readRemoteHostPackage(packageDirectory, target, signal)
  const root = posix.join(userHome, '.local/share/rove/remote')
  const runtimeRoot = posix.join(root, 'runtimes')
  const runtime = posix.join(runtimeRoot, `${bundle.applicationVersion}-${platform}-${architecture}-${bundle.sha256}`)
  const home = posix.join(root, 'projects', createHash('sha256').update(workspace).digest('hex'))
  const cached = await session.execute(['sh', '-c', 'if [ -f "$1/.rove-package-sha256" ] && [ "$(cat "$1/.rove-package-sha256")" = "$2" ]; then printf cached; else printf missing; fi', 'rove-cache', runtime, bundle.sha256], undefined, signal)
  if (cached.stdout.trim() !== 'cached') {
    let transferred = 0
    const input = Readable.from((async function* () {
      for await (const chunk of createReadStream(bundle.path, { signal })) {
        transferred += chunk.length
        progress({ phase: 'transferring', transferred, bytes: bundle.bytes })
        yield chunk
      }
    })())
    progress({ phase: 'transferring', transferred, bytes: bundle.bytes })
    try { await session.execute(['sh', '-c', upload, 'rove-upload', runtimeRoot, runtime, bundle.sha256], input, signal) }
    finally { input.destroy() }
  }
  progress({ phase: 'installing' })
  let answer: { stdout: string }
  try { answer = await executeHostInstaller(session, [posix.join(runtime, 'runtime/node/node'), posix.join(runtime, 'install.mjs')], JSON.stringify({ workspace, home }), signal) }
  catch (error) { signal.throwIfAborted(); throw new SshProjectStartupError({ workspace, home, runtime }, error) }
  let result: { running?: unknown; info?: unknown; loginUrl?: unknown }
  try { result = JSON.parse(answer.stdout.trim().split('\n').at(-1)!) }
  catch { throw new Error('The remote installer did not return a Host startup result.') }
  if (!result || result.running !== true || typeof result.loginUrl !== 'string') throw new Error('The remote installer did not start its Host.')
  const info = readRemoteHostInfo(result.info)
  if (info.applicationVersion !== desktopApplicationVersion || info.workspace !== workspace || info.platform !== platform) throw new Error('The installed Host does not match this application and project.')
  const url = sshHostUrl(result.loginUrl)
  progress({ phase: 'starting' })
  const tunnel = await session.forward(Number(url.port), localPort, signal)
  url.port = String(tunnel.options.localPort)
  return { tunnel, loginUrl: url.href, info, project: { workspace, home, runtime } satisfies ManagedSshProject }
}
