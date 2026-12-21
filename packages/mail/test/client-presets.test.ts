import test from 'node:test'
import assert from 'node:assert/strict'
import { detectMailPreset, mailPresets, presetEndpoints, presetForAccount } from '../src/client/mail-presets.js'

test('common Chinese mailbox domains resolve to simple IMAP presets', () => {
  assert.equal(detectMailPreset('person@qq.com'), 'qq')
  assert.equal(detectMailPreset('person@foxmail.com'), 'qq')
  assert.equal(detectMailPreset('person@163.com'), 'netease')
  assert.equal(detectMailPreset('person@126.com'), 'netease')
  assert.equal(presetForAccount('person@example.com', 'imap.qq.com'), 'qq')
  assert.equal(presetForAccount('person@example.com', 'imap.163.com'), 'netease')
  assert.equal(presetForAccount('person@example.com', 'imap.example.com'), 'custom')
  assert.equal(mailPresets.qq.imapHost, 'imap.qq.com')
  assert.equal(mailPresets.netease.smtpHost, 'smtp.163.com')
  assert.equal(presetEndpoints('netease', 'person@126.com').imapHost, 'imap.126.com')
  assert.equal(presetEndpoints('netease', 'person@yeah.net').smtpHost, 'smtp.yeah.net')
})
