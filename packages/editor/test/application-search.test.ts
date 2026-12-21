import test from 'node:test'
import assert from 'node:assert/strict'
import { searchDocuments, type SearchDocument } from '../src/shared/library-search.js'

test('application literal search preserves punctuation and phrase order without changing library token search', () => {
  const row=(id:string,text:string):SearchDocument=>({summary:{id,path:id+'.md',title:id,updatedAt:'',tags:[],excerpt:''},text,folded:text.toLocaleLowerCase(),properties:{}})
  const corpus={notes:[row('one','first exact "red blue" phrase'),row('two','blue then red'),row('three','red blue')],errors:[]}
  assert.deepEqual(searchDocuments(corpus,{text:'"red blue"',literal:true}).notes.map(row=>row.id),['one'])
  assert.equal(searchDocuments(corpus,{text:'red blue'}).total,3)
  assert.equal(searchDocuments(corpus,{text:'red blue',literal:true}).total,2)
})
