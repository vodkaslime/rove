import test from 'node:test'
import assert from 'node:assert/strict'
import { captureBlockSuggestion, blockSuggestionOperations, resolveBlockSuggestion, validateBlockSuggestion } from '../src/shared/document-block-suggestions.js'
import { editDocument } from '../src/shared/document-edits.js'
import { nativeCorpus, paragraph } from '../../../tests/native-document-fixture.js'

test('structural suggestions retain complete nested, table, media and opaque payloads until reviewed acceptance', () => {
  const original = nativeCorpus(), captured = captureBlockSuggestion(original, original.blocks.map(block => block.id))
  captured.blocks = [paragraph('new', 'New introduction'), ...captured.blocks.slice().reverse()]
  const before = structuredClone(original)
  const operations = blockSuggestionOperations(original, captured)
  assert.deepEqual(original, before)
  const result = editDocument(original, operations)
  assert.deepEqual(result.blocks, captured.blocks)
  assert.deepEqual(result.properties, original.properties)
  assert.deepEqual(captured.before, original.blocks)
  assert.deepEqual(JSON.parse(JSON.stringify(captured)), captured)
})

test('nested sibling replacement keeps its actual parent, position, outside blocks and unknown data', () => {
  const original = nativeCorpus(), parent = original.blocks.find(block => block.id === 'callout')!
  parent.children = [paragraph('a'), paragraph('b'), paragraph('c')]
  const suggestion = captureBlockSuggestion(original, ['b', 'c'])
  suggestion.blocks = [paragraph('b', 'Revised'), paragraph('new', 'Added')]
  const result = editDocument(original, blockSuggestionOperations(original, suggestion))
  assert.deepEqual(result.blocks[1]!.children, [paragraph('a'), ...suggestion.blocks])
  assert.deepEqual(result.blocks.slice(2), original.blocks.slice(2))
  assert.equal(suggestion.parent, 'callout')
})

test('nontext targets and explicit removal do not require a text selection', () => {
  const original = nativeCorpus(), suggestion = captureBlockSuggestion(original, ['image'])
  suggestion.blocks = []
  const result = editDocument(original, blockSuggestionOperations(original, suggestion))
  assert.deepEqual(result.blocks, original.blocks.filter(block => block.id !== 'image'))
  const all = captureBlockSuggestion(original, original.blocks.map(block => block.id)); all.blocks = []
  assert.deepEqual(editDocument(original, blockSuggestionOperations(original, all)).blocks, [])
})

test('changed or relocated targets refuse acceptance while unrelated changes remain compatible', () => {
  const original = nativeCorpus(), suggestion = captureBlockSuggestion(original, ['image'])
  suggestion.blocks[0]!.props!.alt = 'Suggested alternative'
  const unrelated = structuredClone(original); unrelated.title = 'Other title'; unrelated.blocks.unshift(paragraph('outside'))
  assert.ok(resolveBlockSuggestion(unrelated, suggestion))
  const changed = structuredClone(original); changed.blocks.find(block => block.id === 'image')!.props!.alt = 'Other author'
  assert.throws(() => blockSuggestionOperations(changed, suggestion), /suggested blocks changed/)
  const moved = structuredClone(original), image = moved.blocks.splice(moved.blocks.findIndex(block => block.id === 'image'), 1)[0]!
  moved.blocks[1]!.children!.push(image)
  assert.throws(() => blockSuggestionOperations(moved, suggestion), /suggested blocks changed/)
})

test('ambiguous groups, missing IDs, duplicate output IDs and structural cycles are refused', () => {
  const original = nativeCorpus()
  assert.throws(() => captureBlockSuggestion(original, ['paragraph', 'image']), /adjacent/)
  assert.throws(() => captureBlockSuggestion(original, ['nested', 'formula']), /adjacent/)
  assert.throws(() => captureBlockSuggestion(original, ['missing']), /adjacent/)
  const suggestion = captureBlockSuggestion(original, ['image'])
  suggestion.blocks = [paragraph('paragraph')]
  assert.throws(() => blockSuggestionOperations(original, suggestion), /duplicate/)
  suggestion.blocks = [paragraph('new')]; suggestion.blocks[0]!.children = suggestion.blocks
  assert.throws(() => validateBlockSuggestion(suggestion), /Invalid structured/)
})

test('unchanged content is valid private recovery but not a published suggestion', () => {
  const suggestion = captureBlockSuggestion(nativeCorpus(), ['paragraph'])
  validateBlockSuggestion(suggestion, true)
  assert.throws(() => validateBlockSuggestion(suggestion), /Change the proposed blocks/)
  suggestion.blocks[0]!.content = []
  validateBlockSuggestion(suggestion)
  suggestion.decision = { accepted: true, at: 'invalid', by: crypto.randomUUID() }
  assert.throws(() => validateBlockSuggestion(suggestion), /Invalid suggested/)
})
