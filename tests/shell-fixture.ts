import { accessSync, constants } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { delimiter, join, resolve } from 'node:path'

export type FixtureShell = 'bash' | 'zsh' | 'fish' | 'pwsh'

/** Select real test binaries; extracted distributions can supply zsh's resource paths explicitly. */
export function fixtureExecutable(shell: FixtureShell) {
  if (process.platform === 'win32') return undefined
  const explicit = process.env[`ROVE_TEST_${shell.toUpperCase()}`]
  const candidates = explicit ? [resolve(explicit)] : (process.env.PATH ?? '').split(delimiter).map(path => join(path, shell))
  for (const path of candidates) {
    try { accessSync(path, constants.X_OK); return path }
    catch (error) { if (explicit) throw error }
  }
  return undefined
}

/** Isolated user startup files preserve prompts, hooks, history and redirected ZDOTDIR. */
export async function shellFixture(shell: FixtureShell, root: string, executable = fixtureExecutable(shell)!) {
  const trace = join(root, 'startup-hooks')
  const env: NodeJS.ProcessEnv = { SHELL: executable }
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'"
  let userDirectory: string | undefined
  if (shell === 'zsh') {
    const original = join(root, 'user startup')
    userDirectory = join(root, "redirected ' startup")
    await mkdir(original, { recursive: true }); await mkdir(userDirectory, { recursive: true })
    env.ZDOTDIR = original
    const resources = [
      process.env.ROVE_TEST_ZSH_MODULES && `module_path=(${quote(resolve(process.env.ROVE_TEST_ZSH_MODULES))} $module_path)`,
      process.env.ROVE_TEST_ZSH_FUNCTIONS && `fpath=(${quote(resolve(process.env.ROVE_TEST_ZSH_FUNCTIONS))} $fpath)`,
    ].filter(Boolean).join('\n')
    await writeFile(join(original, '.zshenv'), `${resources}\nprint -r -- env >> ${quote(trace)}\nZDOTDIR=${quote(userDirectory)}\n`)
    await writeFile(join(userDirectory, '.zshrc'), `
export ROVE_SHELL_INIT=loaded
PS1='fixture> '
HISTFILE=${quote(join(userDirectory, 'custom-history'))}
HISTSIZE=100
SAVEHIST=100
setopt INC_APPEND_HISTORY
rove_prompt_hook() { print -r -- "prompt:$?" >> ${quote(trace)}; }
precmd_functions+=(rove_prompt_hook)
`)
  } else if (shell === 'fish') {
    const config = join(root, 'fish config')
    await mkdir(join(config, 'fish'), { recursive: true })
    env.XDG_CONFIG_HOME = config
    env.XDG_DATA_HOME = join(root, 'fish data')
    env.XDG_STATE_HOME = join(root, 'fish state')
    env.XDG_CACHE_HOME = join(root, 'fish cache')
    const fishQuote = (value: string) => "'" + value.replaceAll('\\', '\\\\').replaceAll("'", "\\'") + "'"
    await writeFile(join(config, 'fish/config.fish'), `
set -gx ROVE_SHELL_INIT loaded
printf 'config\\n' >> ${fishQuote(trace)}
function fish_prompt
  printf 'fixture> '
end
function rove_postexec --on-event fish_postexec
  printf 'post:%s\\n' $status >> ${fishQuote(trace)}
end
`)
  } else if (shell === 'pwsh') {
    const config = join(root, 'powershell config')
    await mkdir(join(config, 'powershell'), { recursive: true })
    env.XDG_CONFIG_HOME = config
    env.XDG_DATA_HOME = join(root, 'powershell data')
    env.XDG_STATE_HOME = join(root, 'powershell state')
    env.XDG_CACHE_HOME = join(root, 'powershell cache')
    const psQuote = (value: string) => "'" + value.replaceAll("'", "''") + "'"
    await writeFile(join(config, 'powershell/Microsoft.PowerShell_profile.ps1'), `
$env:ROVE_SHELL_INIT='loaded'
'profile' | Add-Content -LiteralPath ${psQuote(trace)}
function global:prompt { 'fixture> ' }
Set-PSReadLineOption -HistorySavePath ${psQuote(join(config, 'history.txt'))}
`)
  }
  return { env, trace, userDirectory }
}
