import test from 'node:test'
import assert from 'node:assert/strict'
import { embeddedImage } from '../src/shared/embedded-image.js'

test('embedded clipboard images retain exact binary or UTF-8 bytes and reject unsupported data', async () => {
  const bytes = Uint8Array.from([137, 80, 78, 71, 0, 255, 123])
  const image = await embeddedImage('data:image/png;base64,' + Buffer.from(bytes).toString('base64'), 2)
  assert.equal(image.name, 'pasted-image-3.png'); assert.equal(image.type, 'image/png')
  assert.deepEqual(new Uint8Array(await image.arrayBuffer()), bytes)
  const svg = '<svg xmlns="http://www.w3.org/2000/svg"><text>图片</text></svg>'
  assert.equal(await (await embeddedImage('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))).text(), svg)
  const binary = await embeddedImage('data:image/png,%89PNG%00%FF%7B')
  assert.deepEqual(new Uint8Array(await binary.arrayBuffer()), bytes)
  assert.throws(() => embeddedImage('data:text/html;base64,PGgxPnRleHQ8L2gxPg=='), /Unsupported/)
  assert.throws(() => embeddedImage('data:image/png;base64,!not-base64'))
  assert.throws(() => embeddedImage('data:image/png;base64,'), /empty/)
})
