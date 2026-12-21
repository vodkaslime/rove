/** Import pinned MIT shell integrations with checked application and upstream bug adaptations. */
import { createHash } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const revision = 'c4453f8ea430795f941c1b2ff6c9321135a74a02'
const root = new URL('../packages/runtime/config/shell-integration/', import.meta.url)
const scripts = 'src/vs/workbench/contrib/terminal/common/scripts/'
const sources = {
  'bash.sh': scripts + 'shellIntegration-bash.sh',
  'fish.fish': scripts + 'shellIntegration.fish',
  'powershell.ps1': scripts + 'shellIntegration.ps1',
  'zsh/.zshenv': scripts + 'shellIntegration-env.zsh',
  'zsh/.zprofile': scripts + 'shellIntegration-profile.zsh',
  'zsh/.zshrc': scripts + 'shellIntegration-rc.zsh',
  'zsh/.zlogin': scripts + 'shellIntegration-login.zsh',
  'LICENSE.txt': 'LICENSE.txt',
}
await mkdir(root, { recursive: true })
const files = []
for (const [file, path] of Object.entries(sources)) {
  const url = `https://raw.githubusercontent.com/microsoft/vscode/${revision}/${path}`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  const original = Buffer.from(await response.arrayBuffer())
  let bytes = original
  if (file === 'bash.sh') {
    const anchor = '__vsc_original_prompt_command=${PROMPT_COMMAND:-}\n\nif [[ -z "${bash_preexec_imported:-}" ]]; then\n\tif [[ -n "${__vsc_original_prompt_command:-}" && "${__vsc_original_prompt_command:-}" != "__vsc_prompt_cmd" ]]; then'
    const replacement = '__vsc_original_prompt_command=("${PROMPT_COMMAND[@]}")\n\nif [[ -z "${bash_preexec_imported:-}" ]]; then\n\tbuiltin unset PROMPT_COMMAND\n\tif [[ ${#__vsc_original_prompt_command[@]} -gt 0 && "${__vsc_original_prompt_command[*]}" != "__vsc_prompt_cmd" ]]; then'
    const source = original.toString('utf8')
    if (source.split(anchor).length !== 2) throw new Error('Upstream Bash prompt-array anchor changed')
    bytes = Buffer.from(source.replace(anchor, replacement))
  }
  if (file === 'fish.fish') {
    let source = original.toString('utf8')
    for (const [anchor, replacement] of [
      ['and string match --quiet "$TERM_PROGRAM" "vscode"', 'and string match --quiet "$TERM_PROGRAM" "rove"'],
      ['\tset -l __vsc_nonce $VSCODE_NONCE', '\tset -g __vsc_nonce $VSCODE_NONCE'],
    ]) {
      if (source.split(anchor).length !== 2) throw new Error('Upstream fish integration anchor changed: ' + anchor)
      source = source.replace(anchor, replacement)
    }
    bytes = Buffer.from(source)
  }
  await mkdir(dirname(fileURLToPath(new URL(file, root))), { recursive: true })
  await writeFile(new URL(file, root), bytes)
  files.push({ file, path, upstreamSha256: createHash('sha256').update(original).digest('hex'), sha256: createHash('sha256').update(bytes).digest('hex') })
}
await writeFile(new URL('upstream.json', root), JSON.stringify({ repository: 'https://github.com/microsoft/vscode', revision, files }, null, 2) + '\n')
console.log(`Imported shell integration at ${revision}`)
