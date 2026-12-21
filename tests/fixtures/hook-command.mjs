import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const log = row => appendFileSync('hook-events.jsonl', JSON.stringify({ pid: process.pid, cwd: process.cwd(), ...row }) + '\n')
if (process.argv[2] === '--child') {
  log({ phase: 'child' })
  setInterval(() => {}, 1000)
} else {
  let raw = ''
  for await (const chunk of process.stdin) raw += chunk
  const payload = JSON.parse(raw)
  const point = payload.hook_event_name
  const rule = JSON.parse(readFileSync('hook-rules.json', 'utf8'))[point] ?? {}
  log({ phase: 'started', point, payload, newline: raw.endsWith('\n'), projectDir: process.env.CLAUDE_PROJECT_DIR })
  if (rule.hold) {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), '--child'], { stdio: 'ignore' })
    log({ phase: 'holding', point, childPid: child.pid })
    await new Promise(() => setInterval(() => {}, 1000))
  }
  let decision = rule.decision
  if (rule.once) {
    const marker = `hook-once-${point}`
    if (existsSync(marker)) decision = undefined
    else writeFileSync(marker, 'used')
  }
  if (rule.stderr) process.stderr.write(rule.stderr)
  if (rule.exitCode) process.exitCode = rule.exitCode
  const output = point === 'PreToolUse'
    ? { hookSpecificOutput: { hookEventName: point, permissionDecision: decision, permissionDecisionReason: rule.reason } }
    : { decision: decision === 'deny' ? 'block' : undefined, reason: rule.reason, hookSpecificOutput: { hookEventName: point, additionalContext: rule.context } }
  if (rule.plain) process.stdout.write(rule.plain)
  else process.stdout.write(JSON.stringify(output))
  log({ phase: 'finished', point })
}
