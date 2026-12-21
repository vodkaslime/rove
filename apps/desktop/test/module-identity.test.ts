import test from 'node:test'
import assert from 'node:assert/strict'
import { canonicalModuleName, moduleForCanonicalName, moduleNameForRegistrant, moduleNameForView } from '../renderer/src/module-identity.js'

const modules = [
  { name: 'package:@rove/mail', packageName: '@rove/mail', displayName: 'mail', icon: 'mail' },
  { name: 'package:@rove/media', packageName: '@rove/media', displayName: 'media-player', icon: 'media' },
] as const

test('workspace contributors resolve to one canonical module name', () => {
  assert.equal(moduleNameForRegistrant('files', modules), 'files')
  assert.equal(moduleNameForRegistrant('@rove/mail', modules), 'mail')
  assert.equal(moduleNameForRegistrant('package:@rove/mail', modules), 'mail')
  assert.equal(moduleNameForRegistrant('mail', modules), 'mail')
  assert.equal(moduleNameForRegistrant('unknown-package', modules), undefined)
  assert.equal(moduleNameForView('media-player', modules), 'media-player')
  assert.equal(moduleNameForView('published-view-key', modules), undefined)
  assert.equal(canonicalModuleName(modules[0]), 'mail')
  assert.equal(moduleForCanonicalName('media-player', modules), modules[1])
})
