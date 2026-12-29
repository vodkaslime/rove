import test from 'node:test'
import assert from 'node:assert/strict'
import { mailErrorText } from '../src/client/controller.ts'

const t = ((key: string) => key) as never

test('mail provider errors are translated to user actions', () => {
  assert.equal(mailErrorText(new Error('invalid_request'), t), 'The mail service rejected the sign-in. Reconnect the account and try again.')
  assert.equal(mailErrorText(new Error('ACCESS_TOKEN_SCOPE_INSUFFICIENT'), t), 'Gmail needs mail access permission. Reconnect the account and allow access.')
  assert.equal(mailErrorText(new Error('rateLimitExceeded'), t), 'The mail service temporarily limited requests. Try again shortly.')
  assert.equal(mailErrorText(new Error('AUTHENTICATIONFAILED'), t), 'The mailbox sign-in failed. Check the authorization code or password.')
})
