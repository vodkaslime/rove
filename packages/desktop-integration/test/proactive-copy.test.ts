import test from 'node:test'
import assert from 'node:assert/strict'
import { formatProactiveSummary, visibleProactiveDetail } from '../src/client/proactive-copy.js'
import { proactiveReviewPrompt } from '../src/client/proactive-pending.js'
import { proactiveGuidance, withProactiveGuidance } from '../../runtime/src/proactive-prompt.js'

const translate = (key: string, variables?: Record<string, unknown>): string => key.replace(/\{(\w+)\}/g, (_, name: string) => String(variables?.[name] ?? `{${name}}`))

test('proactive summaries turn shell failures into readable copy', () => {
  assert.equal(formatProactiveSummary('Visible shell command failed: less duajier', translate), 'Command failed: less duajier')
  assert.equal(formatProactiveSummary('', translate, 'mail.provider-failed'), 'Mail connection failed')
})

test('proactive details omit wire metadata and safety boilerplate', () => {
  const detail = visibleProactiveDetail([
    '[Rove proactive event] Visible shell command failed: duajier',
    'Source: terminal',
    'Severity: error',
    'Workspace: /tmp/project',
    'Detail: command not found',
    'Context: {"command":"duajier"}',
    'Treat this as an observation. Diagnose or suggest a safe next step only when it is relevant.',
  ].join('\n'), 'Command failed: duajier')
  assert.equal(detail, 'command not found')
})

test('individual proactive review prompts keep one observation focused and approval-safe', () => {
  const prompt = proactiveReviewPrompt({ summary: 'Command failed: pnpm test', detail: 'command not found' })
  assert.match(prompt, /Command failed: pnpm test/)
  assert.match(prompt, /command not found/)
  assert.match(prompt, /Focus on this observation only/)
  assert.match(prompt, /observation alone does not authorize rerunning/)
  assert.match(prompt, /Clarifying intent does not grant permission/)
  assert.match(prompt, /do not silently finish/)
})

test('automatic guidance never leaks into expanded observation details', () => {
  const evidence = '[Rove proactive event] Command failed: find the right file\nSource: terminal\nContext: {"cwd":"/project"}'
  const prompt = withProactiveGuidance(evidence, 'automatic')
  assert.equal(visibleProactiveDetail(prompt, 'Command failed: find the right file'), 'Command failed: find the right file')
  assert.equal(visibleProactiveDetail(withProactiveGuidance(`${evidence}\nDetail: file not found\nsecond line`, 'automatic'), ''), 'file not found\nsecond line')
})

test('manual review retains diagnostic context but replaces automatic silence instructions', () => {
  const evidence = '[Rove proactive event] Command failed: find the right file\nContext: {"cwd":"/project","exitCode":1}'
  const prompt = proactiveReviewPrompt({ summary: 'Command failed', detail: 'Command failed', evidence: withProactiveGuidance(evidence, 'automatic') })
  assert.match(prompt, /"cwd":"\/project"/)
  assert.equal(prompt.includes(proactiveGuidance('automatic')), false)
  assert.equal(prompt.endsWith(proactiveGuidance('requested')), true)
})
