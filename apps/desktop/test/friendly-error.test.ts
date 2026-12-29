import test from 'node:test'
import assert from 'node:assert/strict'
import { friendlyErrorText } from '../renderer/src/friendly-error.js'

const t = ((key: string) => key) as never

test('friendly errors hide Host and RPC internals', () => {
  assert.equal(friendlyErrorText(new Error('dsh desktop host response pipe ended'), t), 'Rove is temporarily unavailable. Retry or reconnect.')
  assert.equal(friendlyErrorText(new Error("Error invoking remote method 'rove:remote:next': dsh desktop host is unavailable"), t), 'Rove is temporarily unavailable. Retry or reconnect.')
})

test('friendly errors map provider failures to actions', () => {
  assert.equal(friendlyErrorText(new Error('{"reason":"insufficientPermissions"}'), t), 'The service needs additional permissions. Check access settings.')
  assert.equal(friendlyErrorText(new Error('AUTHENTICATIONFAILED'), t), 'Sign-in failed. Check the credentials in settings.')
  assert.equal(friendlyErrorText(new Error('Quota exceeded for quota metric'), t), 'The service is limiting requests. Try again shortly.')
})

test('a model request failure does not direct the user to mailbox settings', () => {
  assert.equal(friendlyErrorText(new Error('400 {"error":{"type":"invalid_request_error"}}'), t), 'The service rejected this request. Check its settings and try again.')
  assert.equal(friendlyErrorText(new Error('ECONNREFUSED'), t), 'Could not connect to the service. Check your connection and try again.')
})

test('friendly errors keep remote workspace wording in the default surface', () => {
  assert.equal(friendlyErrorText(new Error('This Host already has a window. Reconnect from that window.'), t), 'This remote workspace is already open. Continue in that window or reconnect there.')
  assert.equal(friendlyErrorText(new Error('This path belongs to the remote Host.'), t), 'That file is in the remote workspace. Open Files to browse it.')
})
