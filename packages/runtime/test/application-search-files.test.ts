import test from 'node:test'
import assert from 'node:assert/strict'
import { workspaceFileProvider } from '../../../apps/desktop/renderer/src/search-providers.js'
import type { ApplicationSearch, SearchRequest } from '../src/search.js'
import type { ClientRuntime } from '../../../apps/desktop/renderer/src/client-types.js'
import type { Translate } from '../src/i18n/index.js'

test('file search continues opaque pages, searches beyond first screen, and rejects changed file navigation', async () => {
  let version='one', selected='session'; const reads:string[]=[],opened:string[]=[]
  const text=Array.from({length:600},(_,i)=>'Line '+i).join('\n')+'\nneedle', remote={
    list:async (_:string,path:string)=>{assert.equal(path,'.');return {ok:true,value:{entries:Array.from({length:85},(_,i)=>({name:`file-${i}.txt`,type:'file',size:text.length})),truncated:false}}},
    readBytes:async (_:string,path:string)=>{reads.push(path);return {ok:true,value:{version,data:Buffer.from(text).toString('base64'),eof:true}}},
    stat:async()=>({ok:true,value:{version}}),
  }
  const client={sessionList:{store:{getSnapshot:()=>({current:selected})}},ctx:{get:(name:string)=>name==='remote.workspaceFiles'?remote:{openResource:(value:string)=>opened.push(value)}}} as unknown as ClientRuntime
  const source=workspaceFileProvider({} as ApplicationSearch,'/workspace',client,()=>((key:string)=>key) as Translate)
  const controller=new AbortController(),request:SearchRequest={query:'needle',scope:'all',workspaceRoot:'/workspace',signal:controller.signal,limit:40}
  let page=await source.search(request),items=[...page.items]
  while(page.cursor){page=await source.search({...request,cursor:page.cursor});items.push(...page.items)}
  assert.equal(items.length,85);assert.equal(new Set(items.map(item=>item.id)).size,85);assert.equal(reads.length,85)
  assert.ok(items.every(item=>item.location?.endsWith(':601')))
  await items[0].reveal(controller.signal);assert.equal(opened.length,1)
  version='changed';await assert.rejects(Promise.resolve(items[0].reveal(controller.signal)),/content changed/)
  const next=await source.search(request);selected='another';await assert.rejects(Promise.resolve(source.search({...request,cursor:next.cursor})),/Refresh/)
  controller.abort()
})
