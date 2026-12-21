import test from 'node:test'
import assert from 'node:assert/strict'
import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment'
import type { DocumentBlock } from '../src/shared/document.js'
import { completeAttachment, findDocumentBlock, pendingAttachments, stageAttachment, type PendingAttachment } from '../src/shared/document-attachments.js'
import { inlineImage } from '../src/shared/document-inline-images.js'

test('attachment receipts survive nested blocks while newer replacements and malformed data are preserved', () => {
  const blocks: DocumentBlock[] = [{ id: 'parent', type: 'paragraph', children: [{ id: 'image', type: 'image', props: { url: '', alt: 'Keep this description', future: { retained: true } } }] }]
  const receipt: PendingAttachment = { blockId: 'image', ref: { attachmentId: 'sha256:' + 'a'.repeat(64), bytes: 20, name: 'photo.png' } as FileAttachmentRef, mediaType: 'image/png', previousUrl: '' }
  const staged = stageAttachment(blocks, receipt)
  assert.deepEqual(pendingAttachments(staged), [receipt])
  assert.equal(findDocumentBlock(blocks, 'image')?.props?.rovePendingAttachment, undefined)
  const complete = completeAttachment(staged, receipt, 'rove-asset:photo')
  assert.equal(findDocumentBlock(complete, 'image')?.props?.url, 'rove-asset:photo')
  assert.equal(findDocumentBlock(complete, 'image')?.props?.alt, 'Keep this description')
  assert.deepEqual(findDocumentBlock(complete, 'image')?.props?.future, { retained: true })
  assert.deepEqual(pendingAttachments(complete), [])
  findDocumentBlock(staged, 'image')!.props!.url = 'rove-asset:newer'
  assert.equal(findDocumentBlock(completeAttachment(staged, receipt, 'rove-asset:old'), 'image')?.props?.url, 'rove-asset:newer')
  const malformed = [{ id: 'bad', type: 'image', props: { rovePendingAttachment: { original: true } } }]
  assert.throws(() => pendingAttachments(malformed), /invalid/)
  assert.deepEqual(malformed[0]!.props.rovePendingAttachment, { original: true })
})

test('one native block retains independent durable inline receipts and exact neighboring content', () => {
  const urls = [crypto.randomUUID(), crypto.randomUUID()].map(id => 'rove-pending-image:' + id)
  const blocks: DocumentBlock[] = [{ id: 'table', type: 'table', props: { future: { retained: true } }, content: { type: 'tableContent', rows: [{ cells: [[{ type: 'text', text: 'Keep ', styles: { bold: true } }, inlineImage({ url: urls[0], alt: 'First' }), inlineImage({ url: urls[1], alt: 'Second', href: 'https://example.com' })], []] }] } }]
  const receipts = urls.map((inlineUrl, index): PendingAttachment => ({ blockId: 'table', inlineUrl, previousUrl: inlineUrl, ref: { attachmentId: 'sha256:' + String(index).repeat(64), bytes: 20, name: index + '.png' } as FileAttachmentRef, mediaType: 'image/png' }))
  const first = stageAttachment(blocks, receipts[0]!), both = stageAttachment(first, receipts[1]!)
  assert.deepEqual(pendingAttachments(both), receipts)
  assert.deepEqual(blocks[0]!.props, { future: { retained: true } })
  const secondDone = completeAttachment(both, receipts[1]!, 'rove-file:second.png')
  assert.deepEqual(pendingAttachments(secondDone), [receipts[0]])
  const complete = completeAttachment(secondDone, receipts[0]!, 'rove-file:first.png')
  assert.deepEqual(pendingAttachments(complete), [])
  assert.deepEqual(complete, JSON.parse(JSON.stringify(blocks).replace(urls[0]!, 'rove-file:first.png').replace(urls[1]!, 'rove-file:second.png')))
  assert.deepEqual(completeAttachment(complete, receipts[0]!, 'rove-file:late.png'), complete)
  for (const marker of [[], [receipts[0], receipts[0]], [{ ...receipts[0], inlineUrl: 'https://example.com' }]])
    assert.throws(() => pendingAttachments([{ ...blocks[0]!, props: { rovePendingAttachment: marker as never } }]), /invalid/)
})

test('inline attachment retry preserves newer edits and refuses ambiguous placeholder copies', () => {
  const inlineUrl = 'rove-pending-image:' + crypto.randomUUID()
  const receipt: PendingAttachment = { blockId: 'cell', inlineUrl, previousUrl: inlineUrl, ref: { attachmentId: 'sha256:' + 'a'.repeat(64), bytes: 20, name: 'image.png' } as FileAttachmentRef, mediaType: 'image/png' }
  for (const urls of [['rove-file:replaced.png'], [inlineUrl, inlineUrl], []]) {
    const blocks: DocumentBlock[] = [{ id: 'cell', type: 'paragraph', content: urls.map(url => inlineImage({ url })) }]
    const staged = stageAttachment(blocks, receipt), complete = completeAttachment(staged, receipt, 'rove-file:old.png')
    assert.deepEqual(complete[0]!.content, blocks[0]!.content); assert.deepEqual(pendingAttachments(complete), [])
  }
})
