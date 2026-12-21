import { test, expect, _electron as electron, type ElectronApplication, type Page } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, mkdir, writeFile, readFile, rm, cp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { selectModule } from './module-manager.js'
import { waitForNativeStartup } from './native-startup.js'
import { seedSearchHistory } from './session-search-fixture.js'
const require = createRequire(resolve('apps/desktop/package.json'))
const probe = `return { inject: ['roveSearch', 'roveEditor', 'locale'], apply(ctx) {
  const search = ctx.roveSearch, editor = ctx.roveEditor;
  const release = search.register({id:'probe:search',moduleId:'search-probe',label:()=> 'Search probe',search(request) {
    if (!request.query.startsWith('probe')) return {items:[]}; const offset=Number(request.cursor || 0);return {items:Array.from({length:Math.min(request.limit,85-offset)},(_,i)=>({id:String(offset+i),title:'probe needle '+(offset+i),reveal(){}})),...(offset+request.limit<85?{cursor:String(offset+request.limit)}:{})};
  }});
  window.appSearchProbe = { withdraw: release, sources:()=>search.registry.list().map(row=>row.id), editor:()=>editor.getSnapshot()[0],
    source:()=>{const e=editor.get(editor.getSnapshot()[0].id);return e.getSnapshot()} };
  ctx.effect(()=>()=>{delete window.appSearchProbe});
}}`

test('unified search navigates terminal, live documents, files, settings, conversations and dynamic sources', async () => {
  test.setTimeout(240000)
  const root=await mkdtemp(join(tmpdir(),'rove-application-search-')), profile=join(root,'.profile'), evidence=test.info().outputPath('evidence')
  await mkdir(profile); await mkdir(join(root,'Notes')); await mkdir(evidence,{recursive:true})
  await seedSearchHistory(root)
  const settings=join(profile,'settings.json');await writeFile(settings,JSON.stringify({locale:{preference:'en'}}))
  const notePath=join(root,'Notes/search.rove.json'), note={format:'rove-document',schemaVersion:1,id:crypto.randomUUID(),title:'Search writing',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString(),tags:[],properties:{},blocks:[{id:'body',type:'paragraph',content:[{type:'text',text:'Native cobalt needle and native cobalt needle.',styles:{bold:true}}]}]}
  await writeFile(notePath,JSON.stringify(note));const markdown='\ufeff# Search source\r\n\r\nMarkdown orchard needle.\r\n';await writeFile(join(root,'Notes/search.md'),markdown)
  await writeFile(join(root,'late.txt'),Array.from({length:650},(_,i)=>i===600?'late-file-needle':'Line '+i).join('\n'))
  const module=join(root,'.rove/modules/search-probe');await mkdir(module,{recursive:true});await cp(resolve('examples/modules/searchable-status'),join(root,'.rove/modules/searchable-status'),{recursive:true})
  await writeFile(join(module,'module.json'),JSON.stringify({schemaVersion:2,name:'search-probe',version:'1.0.0',description:'Search registration fixture',clientEntry:'client.js',source:'local',scope:'workspace',capabilities:[]}));await writeFile(join(module,'client.js'),probe)
  const env={...process.env,SHELL:'/bin/bash',ROVE_WORKSPACE:root,ROVE_SETTINGS_PATH:settings,ROVE_MODEL:''}
  for(const key of ['ELECTRON_RUN_AS_NODE','ROVE_SESSION_ID','ROVE_RUNTIME_DIR','ROVE_PLUGIN_DEV','ROVE_PLUGIN_PROFILE','ROVE_CONFIG_PATCH','ROVE_PLUGIN_CONFIG']) delete env[key as keyof typeof env]
  let app:ElectronApplication|undefined,page!:Page;const errors:string[]=[]
  const dialog=()=>page.locator('dialog[data-application-search]'), query=()=>dialog().getByRole('combobox',{name:'Search query',exact:true})
  const search=async(text:string)=>{await page.getByRole('button',{name:'Search Rove',exact:true}).click();await query().fill(text)}
  const group=(name:string)=>dialog().getByRole('group',{name,exact:true})
  try {
    app=await electron.launch({executablePath:require('electron'),args:['--disable-gpu',`--user-data-dir=${profile}`,resolve('apps/desktop')],env});page=await app.firstWindow();page.on('pageerror',error=>errors.push(error.stack??error.message));await waitForNativeStartup(page)
    const terminal=page.locator('.terminal-session').first();await expect(terminal).toHaveAttribute('data-phase','ready')
    const id=(await terminal.getAttribute('data-terminal-id'))!
    await page.evaluate(({id})=>window.rove.terminal.write(id,'stty -echo; printf "\\033[2J\\033[3J\\033[HTerminal search-needle 中文😀\\n"\n'),{id})
    await expect.poll(()=>page.evaluate(async id=>(await window.rove.terminal.capture(id)).text,id)).toContain('search-needle')
    await expect(terminal.locator('.terminal-pane')).toContainText('Terminal search-needle')
    await expect(terminal.locator('.terminal-pane')).not.toContainText('stty -echo')
    await terminal.locator('.xterm-helper-textarea').focus();await page.keyboard.press('Control+f');await expect(query()).toBeFocused();await query().fill('search-needle')
    await expect(dialog().getByRole('button',{name:'Current view',exact:true})).toHaveAttribute('aria-pressed','true')
    await expect(group('Terminal 1').getByRole('option')).toHaveCount(1);await group('Terminal 1').getByRole('option').click();await expect(dialog()).toHaveCount(0);await expect(terminal.locator('.xterm-helper-textarea')).toBeFocused();await expect(terminal.getByRole('button',{name:'Attach selection',exact:true})).toBeVisible()
    await search('late-file-needle');await expect(group('Files').getByRole('option')).toHaveCount(1);await expect(group('Files')).toContainText('late.txt:601');await group('Files').getByRole('option').click();await expect(dialog()).toHaveCount(0);await expect(page.locator('[data-textpreview-target="601"]')).toBeInViewport()
    await search('Terminal font size');await group('Settings').getByRole('option').click();await expect(page.locator('[data-search-setting="fontSize"]')).toBeFocused();await page.getByRole('checkbox',{name:'Terminal native shortcuts',exact:true}).check();await page.getByRole('button',{name:'Save terminal settings',exact:true}).click();await expect(page.getByText('Terminal settings saved.',{exact:true})).toBeVisible();await page.keyboard.press('Escape')
    await terminal.locator('.xterm-helper-textarea').focus();await page.keyboard.press('Control+f');await expect(dialog()).toHaveCount(0)
    await page.keyboard.press('Control+Shift+f');await expect(query()).toBeFocused();await expect(dialog().getByRole('button',{name:'All modules',exact:true})).toHaveAttribute('aria-pressed','true');await query().press('Escape')
    await selectModule(page,'Text editor');const enable=page.getByRole('button',{name:'Enable',exact:true});if(await enable.isVisible())await enable.click();await page.getByRole('button',{name:'Open view',exact:true}).click()
    await search('native cobalt needle');await expect(dialog().getByRole('option').filter({hasText:'Search writing'})).toHaveCount(1);await dialog().getByRole('option').filter({hasText:'Search writing'}).click()
    const canvas=page.locator('[data-application-editor] .bn-editor');await expect(canvas).toBeFocused();await expect.poll(()=>page.evaluate(()=>window.getSelection()?.toString())).toMatch(/Native cobalt needle/i)
    await page.keyboard.press('Control+f');await query().fill('native cobalt needle');await expect(dialog().getByRole('option')).toHaveCount(2);await query().press('Escape');await expect(canvas).toBeFocused()
    await canvas.press('Control+End');await page.keyboard.insertText(' live-buffer-needle');await page.keyboard.press('Control+f');await query().fill('live-buffer-needle');await expect(dialog().getByRole('option')).toHaveCount(1);await query().press('Enter');await expect(canvas).toBeFocused()
    await search('Markdown orchard needle');await dialog().getByRole('group').filter({has:page.getByRole('heading',{name:/^Documents/})}).getByRole('option').click();await expect(page.locator('[data-application-editor] .cm-content')).toBeFocused();await expect.poll(()=>page.evaluate(()=>window.getSelection()?.toString())).toBe('Markdown orchard needle');expect(await readFile(join(root,'Notes/search.md'),'utf8')).toBe(markdown)
    await search('amber lighthouse');await expect(group('Conversations').getByRole('option')).toHaveCount(1);await group('Conversations').getByRole('option').click();await expect(dialog()).toHaveCount(0);await expect(page.locator('#rove-agent-panel-content [data-chat-anchor-key]:focus')).toContainText('amber lighthouse')
    await selectModule(page,'search-probe');await page.getByRole('button',{name:'Enable',exact:true}).click()
    await search('probe needle');await expect(group('Search probe').getByRole('option')).toHaveCount(40);await dialog().getByRole('button',{name:'Search probe · Load more results',exact:true}).click();await expect(group('Search probe').getByRole('option')).toHaveCount(80)
    await dialog().getByRole('button',{name:'Search probe · Load more results',exact:true}).click();await expect(group('Search probe').getByRole('option')).toHaveCount(85)
    await page.evaluate(()=> (window as any).appSearchProbe.withdraw());await expect(group('Search probe')).toHaveCount(0)
    await query().fill('Terminal');await page.screenshot({path:join(evidence,'search-wide.png')});await page.setViewportSize({width:500,height:740});await page.screenshot({path:join(evidence,'search-narrow.png')})
    expect(await dialog().evaluate(element=>element.scrollWidth<=element.clientWidth)).toBe(true)
    await query().press('Escape');await page.setViewportSize({width:1280,height:850})
    await selectModule(page,'searchable-status');await page.getByRole('button',{name:'Enable',exact:true}).click();await page.getByRole('button',{name:'Open view',exact:true}).click()
    const status=page.locator('[data-example-status="editor"]');await expect(status).toBeVisible();await status.focus();await page.keyboard.press('Control+f');await query().fill('Editor available');await expect(dialog().getByRole('listbox').getByRole('option')).toHaveCount(1);await query().press('Enter');await expect(status).toBeFocused()
    const config=JSON.parse(await readFile(settings,'utf8'));config.locale={preference:'zh'};config['ui-theme']={preference:'light'};await writeFile(settings,JSON.stringify(config));await expect(page.locator('html')).toHaveAttribute('lang','zh-CN')
    await page.getByRole('button',{name:'搜索 Rove',exact:true}).click();await dialog().getByRole('combobox',{name:'搜索内容',exact:true}).fill('终端');await expect(dialog().getByRole('listbox').getByRole('option').first()).toBeVisible();await page.screenshot({path:join(evidence,'search-chinese-light.png')});await page.keyboard.press('Escape')
    expect(errors).toEqual([])
    await writeFile(join(evidence,'result.json'),JSON.stringify({passed:true,errors,coverage:['terminal','files:line601','settings','native:selection','native:live-buffer','markdown:CRLF+BOM','conversation:exact-event','dynamic:paging+withdrawal','native-shortcuts','global-shortcut','narrow','Chinese+light','example:scoped-search+navigation']},null,2))
  } finally { if(page) { await writeFile(join(evidence,'screen.txt'), await page.locator('body').innerText()).catch(()=>{}); await writeFile(join(evidence,'errors.json'),JSON.stringify(errors)).catch(()=>{}); const coverage = page.locator('[data-application-search] details'); if (await coverage.count()) await coverage.evaluate(element => element.setAttribute('open','')).catch(()=>{}); await writeFile(join(evidence,'search.txt'),await page.locator('body').innerText()).catch(()=>{}); } if(page)await page.screenshot({path:join(evidence,'final.png')}).catch(()=>{});await app?.close();await rm(root,{recursive:true,force:true}) }
})
