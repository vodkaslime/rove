import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export type HookDialect = 'codex' | 'claude-code'
export interface HookRule { decision?: 'deny' | 'ask'; reason?: string; context?: string; hold?: boolean; once?: boolean; stderr?: string; exitCode?: number; plain?: string }
export type HookRules = Record<string, HookRule>
export interface HookRecord { pid: number; cwd: string; phase: 'started' | 'finished' | 'holding' | 'child'; point?: string; childPid?: number; newline?: boolean; projectDir?: string; payload?: Record<string, any> }

const quote = (value: string) => `'${value.replaceAll("'", "'\\''")}'`

/** Real shell commands and original dialect configuration; no mocked bridge. */
export async function hooksFixture(root: string, dialect: HookDialect, options: { rules?: HookRules; timeoutMs?: number; nativePids?: boolean; shippedExample?: boolean } = {}) {
  const config = options.shippedExample
    ? join(root, dialect === 'codex' ? '.codex/hooks.json' : '.claude/settings.json')
    : join(root, 'hooks.json')
  const patch = join(root, 'hooks.patch.yml')
  const command = `${quote(process.execPath)} ${quote(join(root, 'hook-command.mjs'))}`
  await copyFile(fileURLToPath(new URL('./fixtures/hook-command.mjs', import.meta.url)), join(root, 'hook-command.mjs'))
  await writeFile(join(root, 'hook-rules.json'), JSON.stringify(options.rules ?? {}))
  await writeFile(join(root, 'hook-events.jsonl'), '')
  await mkdir(dirname(config), { recursive: true })
  const points = ['SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PostToolUse', 'Stop', ...(dialect === 'claude-code' ? ['SubagentStart', 'SubagentStop'] : [])]
  await writeFile(config, JSON.stringify({ hooks: Object.fromEntries(points.map(point => [point, [{
    ...point === 'PreToolUse' || point === 'PostToolUse' ? { matcher: 'write' } : {},
    hooks: [{ type: 'command', command }],
  }]])) }))
  if (options.shippedExample) await copyFile(fileURLToPath(new URL(`../packages/runtime/config/examples/hooks/${dialect}.patch.yml`, import.meta.url)), patch)
  else await writeFile(patch, JSON.stringify([
    ...(options.nativePids ? [
      { id: 'sandbox-policy', config: { mode: 'danger-full-access', workspaceRoot: root } },
      { id: 'approval', config: { policy: 'never' } },
    ] : []),
    { insert: [{ id: `${dialect}-hooks`, name: `@deepseek-ai/dsh-hooks-${dialect}`, config: {
      configPath: config, defaultTimeoutMs: options.timeoutMs ?? 10000, stderrSummaryMaxChars: 80,
      ...dialect === 'codex' ? { model: 'hook-fixture' } : {},
    } }] },
  ]))
  return { config, patch,
    rules: (rules: HookRules) => writeFile(join(root, 'hook-rules.json'), JSON.stringify(rules)),
    async records(): Promise<HookRecord[]> { return (await readFile(join(root, 'hook-events.jsonl'), 'utf8')).split('\n').filter(Boolean).map(row => JSON.parse(row)) },
  }
}
