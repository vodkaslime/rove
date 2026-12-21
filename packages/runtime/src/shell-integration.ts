import { basename } from 'node:path'
import { homedir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { randomUUID } from 'node:crypto'

export type IntegratedShell = 'bash' | 'zsh' | 'fish' | 'pwsh'

/** Apply the pinned VS Code startup conventions to a copy of the visible shell's environment. */
export function shellIntegrationLaunch(executable: string, environment: Record<string, string>, enabled: boolean) {
  const env = { ...environment }
  const shell = basename(executable)
  if (!enabled || process.platform === 'win32' || !['bash', 'zsh', 'fish', 'pwsh'].includes(shell)) return { argv: [executable], env }
  const nonce = randomUUID()
  for (const key of Object.keys(env)) if (key.startsWith('VSCODE_')) delete env[key]
  Object.assign(env, { TERM_PROGRAM: 'rove', VSCODE_INJECTION: '1', VSCODE_NONCE: nonce, VSCODE_STABLE: '1' })
  const script = (path: string) => fileURLToPath(new URL('../config/shell-integration/' + path, import.meta.url))
  let argv: string[]
  if (shell === 'bash') argv = [executable, '--init-file', script('bash.sh')]
  else if (shell === 'zsh') {
    env.USER_ZDOTDIR = env.ZDOTDIR ?? homedir()
    env.ZDOTDIR = script('zsh')
    argv = [executable, '-i']
  } else if (shell === 'pwsh') {
    // PowerShell loads its ordinary profiles before dot-sourcing the original
    // integration. No execution-policy override or profile bypass is supplied.
    const path = script('powershell.ps1').replaceAll("'", "''")
    argv = [executable, '-NoLogo', '-NoExit', '-Command', `. '${path}'`]
  } else {
    // Fish only treats backslash and single quote specially inside a quoted
    // string. The source pathname remains one literal argument to source.
    const path = script('fish.fish').replaceAll('\\', '\\\\').replaceAll("'", "\\'")
    argv = [executable, '--init-command', `source '${path}'`]
  }
  return { argv, env, shell: shell as IntegratedShell, nonce }
}
