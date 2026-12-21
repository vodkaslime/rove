import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { adaptPresentation } from '../scripts/import-harness-presentation.mjs'

test('the original PDF source, ESM, declarations and consumed factory reproduce their checked adaptation', async () => {
  const manifest = JSON.parse(await readFile(new URL('../vendor/harness-import.json', import.meta.url)))
  const imports = "import { openPdf } from './pdf/runtime.js'\nimport { renderPdfPage } from './pdf/document.js'\n"
  const hash = value => createHash('sha256').update(value).digest('hex')
  for (const local of ['src/client/index.ts', 'lib/types/client/index.js', 'lib/types/client/index.d.ts', 'lib/client.js']) {
    const relative = 'harness-client-ui-sidebar-documentpreview/' + local
    const adapted = await readFile(new URL('../vendor/' + relative, import.meta.url), 'utf8')
    let original = adapted.replace(imports, '').replace("\n  ctx.provide('pdfPresentation', { openPdf, renderPdfPage });", '')
    const at = original.indexOf('\n/** Original PDF rendering functions.')
    if (at >= 0) original = original.slice(0, at)
    assert.equal(hash(original), manifest.files[relative].source, local + ' original algorithms preserved')
    assert.equal(adaptPresentation('@deepseek-ai/dsh-client-ui-sidebar-documentpreview', local, original), adapted)
  }
})

test('PDF service adaptation refuses drift and leaves unrelated helpers untouched', () => {
  const name = '@deepseek-ai/dsh-client-ui-sidebar-documentpreview'
  assert.throws(() => adaptPresentation(name, 'lib/client.js', 'function apply(ctx) {}'), /Missing original PDF helper/)
  assert.throws(() => adaptPresentation(name, 'src/client/index.ts', 'export function changed(ctx) {}'), /Missing original PDF presentation owner/)
  assert.equal(adaptPresentation(name, 'src/client/pdf/runtime.ts', 'unchanged'), 'unchanged')
  assert.match(adaptPresentation('@deepseek-ai/dsh-client-ui-chat', 'src/client/index.ts', ''), /interface Context \{ chatPresentation: ChatPresentation \}/)
})

test('adding PDF presentation retains the exact Chat and Tool declaration adapters', async () => {
  for (const component of ['chat', 'tool']) {
    for (const local of ['src/client/index.ts', 'lib/types/client/index.d.ts']) {
      const adapted = await readFile(new URL(`../vendor/harness-client-ui-${component}/${local}`, import.meta.url), 'utf8')
      const marker = '\n/** Original presentation functions; availability follows the owning plugin. */'
      const at = adapted.indexOf(marker)
      assert.ok(at >= 0)
      assert.equal(adaptPresentation('@deepseek-ai/dsh-client-ui-' + component, local, adapted.slice(0, at)), adapted)
    }
  }
})
