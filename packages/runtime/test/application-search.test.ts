import test from 'node:test'
import assert from 'node:assert/strict'
import { SearchRegistry, searchMatches, snapshotSearch, searchWithAbort, type SearchItem, type SearchRequest } from '../src/search.js'
import { Context } from '@deepseek-ai/cordis'
import { AppSearch } from '../../desktop-client/src/client/search.js'
const item = (id: string): SearchItem => ({ id, title: id, reveal() {} })
const tick = () => new Promise(resolve => setTimeout(resolve, 5))
const input = { query: 'needle', scope: 'all' as const, workspaceRoot: '/one' }

test('literal Unicode offsets, punctuation and bounded matches preserve original positions', () => {
  assert.deepEqual(searchMatches('😀A[b] a[b]', 'a[b]').map(({from,to}) => [from,to]), [[2,6],[7,11]])
  assert.equal(searchMatches('one one', 'one', 1).length, 1)
  assert.equal(searchMatches('text', '').length, 0)
})
test('scope, workspace isolation, optional current-only source and pagination', async () => {
  const registry = new SearchRegistry()
  registry.register({ id: 'one', label: () => 'One', workspaceRoot: '/one', viewIds: ['view'], search: snapshotSearch(() => ({ items: Array.from({length:95}, (_, i) => item(String(i))) })) })
  registry.register({ id: 'two', label: () => 'Two', workspaceRoot: '/two', search: () => ({items:[item('foreign')]}) })
  registry.register({ id: 'local', label: () => 'Local', global: false, viewIds:['view'], search: () => ({items:[item('local')]}) })
  const run = registry.run(input); await tick()
  assert.equal(run.getSnapshot().length, 1); assert.equal(run.getSnapshot()[0].items.length, 40)
  await run.more('one'); await run.more('one')
  assert.equal(run.getSnapshot()[0].items.length, 95); assert.equal(run.getSnapshot()[0].cursor, undefined); run.dispose()
  const local = registry.run({...input, scope:'current', viewId:'view'}); await tick()
  assert.equal(local.getSnapshot().length, 2); local.dispose()
})
test('withdrawal cancels completed page lifetimes and ignores pending results from a replaced provider', async () => {
  const registry = new SearchRegistry(); let late!: (value:{items:SearchItem[]}) => void, signal!: AbortSignal
  const off = registry.register({ id:'source',label:()=>'', search: request => {signal=request.signal;return new Promise(resolve=>late=resolve)} })
  const run = registry.run(input); await tick(); off(); assert.equal(signal.aborted,true)
  registry.register({id:'source',label:()=>'',search:()=>({items:[item('new')]})}); await tick(); late({items:[item('late')]}); await tick()
  assert.deepEqual(run.getSnapshot()[0].items.map(item=>item.id), ['new']); run.dispose()
  let completed!: AbortSignal
  const remove = registry.register({id:'complete',label:()=>'',search:request=>{completed=request.signal;return {items:[]}}})
  const next = registry.run(input); await tick(); remove(); assert.equal(completed.aborted,true); next.dispose()
})
test('independent failures, timeouts, retries and invalid non-advancing cursors', async () => {
  const registry = new SearchRegistry(); let fail = true
  registry.register({id:'error',label:()=>'',search:()=>{if(fail) throw Error('fixture'); return {items:[item('recovered')]}}})
  registry.register({id:'slow',label:()=>'',search:()=>new Promise(()=>{})})
  registry.register({id:'cursor',label:()=>'',search:()=>({items:[item('one')],cursor:'same'})})
  const run=registry.run(input,20); await new Promise(resolve=>setTimeout(resolve,40))
  assert.deepEqual(run.getSnapshot().map(group=>group.status), ['error','error','ready'])
  fail=false; await run.more('error'); assert.equal(run.getSnapshot()[0].items[0].id,'recovered')
  await run.more('cursor'); assert.match(run.getSnapshot()[2].error!,/did not advance/); run.dispose()
})
test('run disposal cancels source work and old pages cannot be resumed by another query', async () => {
  const registry = new SearchRegistry(); let signal!:AbortSignal
  const search = snapshotSearch(request=>{signal=request.signal;return {items:Array.from({length:45},(_,i)=>item(String(i)))}})
  registry.register({id:'one',label:()=>'',search}); const run=registry.run(input); await tick(); const cursor=run.getSnapshot()[0].cursor
  run.dispose(); assert.equal(signal.aborted,true)
  await assert.rejects(Promise.resolve(search({...input,cursor,signal:new AbortController().signal,limit:40})),/Refresh/)
})
test('real Cordis Fiber owns search registration without touching another module', async () => {
  const ctx=new Context();new AppSearch(ctx)
  const first=ctx.plugin((scope:Context)=>{scope.roveSearch.register({id:'first',label:()=>'',search:()=>({items:[]})})})
  const second=ctx.plugin((scope:Context)=>{scope.roveSearch.register({id:'second',label:()=>'',search:()=>({items:[]})})})
  await first.await(); await second.await(); assert.deepEqual(ctx.roveSearch.registry.list().map(value=>value.id),['first','second'])
  await first.dispose(); assert.deepEqual(ctx.roveSearch.registry.list().map(value=>value.id),['second'])
  await second.dispose(); await ctx.fiber.dispose()
})


test('navigation cancellation releases the UI even when a provider never settles', async () => {
  const controller = new AbortController()
  const work = searchWithAbort(() => new Promise<never>(() => {}), controller.signal)
  controller.abort(new Error('cancel navigation'))
  await assert.rejects(work, /cancel navigation/)
  await assert.rejects(searchWithAbort(() => { throw new Error('should not run') }, controller.signal), /cancel navigation/)
})
