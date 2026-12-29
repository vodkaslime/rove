import test from 'node:test'
import assert from 'node:assert/strict'
import { MAX_PROACTIVE_MESSAGE, proactiveEvidence, proactiveGuidance, proactiveReviewPrompt, withProactiveGuidance } from '../src/proactive-prompt.js'

test('oversized evidence cannot truncate clarification, permission or quiet completion rules', () => {
  for (const mode of ['automatic', 'requested'] as const) {
    const prompt = withProactiveGuidance('x'.repeat(40000), mode)
    assert.equal(prompt.length, MAX_PROACTIVE_MESSAGE)
    assert.ok(prompt.endsWith(proactiveGuidance(mode)))
    assert.match(prompt, /Do not perform dependent work until the user answers/)
    assert.match(prompt, /timeout, dismissal or empty answer is not an answer or permission/)
    assert.match(prompt, /if error output is missing, do not invent it/)
    assert.match(prompt, /normal approval flow/)
  }
})

test('automatic review may finish quietly while explicit requests still receive an answer', () => {
  const event = '[Rove proactive event] expected no-match result\nContext: {"exitCode":1}'
  const automatic = withProactiveGuidance(event, 'automatic')
  assert.match(automatic, /call proactive_complete with its Event ID/)
  assert.match(automatic, /Do not send an empty model response/)
  assert.match(automatic, /Continue any actual user request normally/)
  assert.equal(proactiveEvidence(automatic), event)
  const requested = proactiveReviewPrompt({ summary: 'Check this', detail: '', evidence: automatic })
  assert.match(requested, /do not silently finish/)
  assert.equal(requested.includes('Quiet completion:'), false)
})
