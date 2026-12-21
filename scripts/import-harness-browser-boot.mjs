/** Import the original browser kernel with native carrier access and existing Rove boot policy. */
import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { readBrand } from './import-harness-brand.mjs'

/** Expose the existing dictionary beside LocaleRuntime for native English composition. */
export function adaptBrowserLocale(name, local, source) {
  if (name !== '@deepseek-ai/dsh-client-locale') return source
  if (['src/client/index.ts', 'lib/types/client/index.js', 'lib/types/client/index.d.ts'].includes(local)) {
    return source + "\nexport { en } from '../locales/index.js'\n"
  }
  if (local !== 'lib/client.js') return source
  const marker = 'exports.LocaleRuntime = LocaleRuntime;'
  assert.equal(source.split(marker).length, 2, 'Original LocaleRuntime export changed')
  const dictionary = source.match(/locale\.register\(COMMON_NS,\s*\{\s*zh: [\w$]+,\s*en: ([\w$]+)\s*\}\)/)
  assert.ok(dictionary, 'Original common English dictionary registration changed')
  return source.replace(marker, marker + `\n\t\texports.en = ${dictionary[1]};`)
}

export async function importBrowserBoot(upstream, destination, hashes, adapt = value => value) {
  const brand = await readBrand()
  for (const name of ['boot.ts', 'boot-page.ts', 'boot-page.module.css', 'base.css']) {
    const source = await readFile(join(upstream, 'packages/client/web/src', name), 'utf8')
    let output = adapt(source)
    const replace = (before, after) => {
      assert.equal(output.split(before).length, 2, `${name}: expected one ${before}`)
      output = output.replace(before, after)
    }
    if (name === 'boot.ts') {
      replace('  private ctx: Context | undefined', '  /** Context owned by this entry; native shutdown drains its inspection before disposal. */\n  ctx: Context | undefined\n  /** Startup failure retained for the native recovery page. */\n  failure: Error | undefined')
      replace('      console.error(reason)', '      this.failure = reason instanceof Error ? reason : new Error(String(reason))\n      console.error(reason)')
      replace("ctx.inject(['uiRenderer'],", 'ctx.inject({ uiRenderer: {}, loader: { await: true } },')
      const begin = output.indexOf("      if (state === 'active') continue")
      const end = output.indexOf('\n    }\n    if (failures.length', begin)
      assert.ok(begin > 0 && end > begin, 'Original entry audit changed')
      output = output.slice(0, begin) + "      // Optional application compositions retain original Cordis dependency suspension.\n      if (state === 'active' || state === 'pending') continue\n      failures.push(`${name}: ${state}`)" + output.slice(end)
      output = output.replace('Reject entries that failed import/apply or still wait on missing services.', 'Reject failed entries; optional providers retain Cordis dependency suspension.')
    }
    if (name === 'boot-page.ts') {
      replace("div(css.failedTitle, 'Failed to load plugins')", "div(css.failedTitle, window.roveLanguage?.initial.messages['Plugin startup failures'] ?? 'Failed to load plugins')")
      replace("this.root.dataset.dshBoot = ''", "this.root.dataset.dshBoot = ''\n    this.root.setAttribute('role', 'main')\n    this.root.setAttribute('aria-label', window.roveLanguage?.initial.messages['Workspace startup'] ?? 'Workspace startup')")
      replace("this.wordmark = div(css.wordmark, 'HARNESS')",
        `this.wordmark = div(css.wordmark)\n    this.wordmark.classList.add('startup-brand')\n    // Fixed application artwork; no user markup.\n    this.wordmark.innerHTML = ${JSON.stringify(brand.startupLogo)}`)
      replace("this.spinner.dataset.dshBootSpinner = ''", "this.spinner.dataset.dshBootSpinner = ''\n    this.spinner.setAttribute('aria-hidden', 'true')")
      replace("this.hint = div(css.hint, 'Loading plugins…')", "this.hint = div(css.hint, window.roveLanguage?.initial.messages['Opening workspace…'] ?? 'Opening workspace…')\n    this.hint.setAttribute('role', 'status')")
    }
    await writeFile(join(destination, 'harness-browser', name), output)
    hashes[`harness-browser/${name}`] = {
      source: createHash('sha256').update(source).digest('hex'),
      imported: createHash('sha256').update(output).digest('hex'),
    }
  }
  await writeFile(join(destination, 'harness-browser/UPSTREAM.md'), '# Harness browser kernel\n\nThe pinned revision is recorded in ../harness-import.json. Original sources are packages/client/web/src/{boot.ts,boot-page.ts,boot-page.module.css,base.css,seed.ts,platform.ts,loader-status.ts} and the Layout theme presenter.\n\nThe complete AppWebEntry kernel owns module-system creation, Context and Loader construction, graph prefetch and activation, renderer mounting, and Context disposal. Checked native adaptations expose its Context for the existing inspection drain, retain startup failures for native recovery controls, use the original Loader await dependency condition before renderer mounting, retain Rove\'s allowance for pending optional providers, and render the approved Open R symbol and wordmark from the application SVG masters. The brand helper is shared with the desktop asset generator. The desktop constructs this entry before native preparation and runs its kernel after bootstrap delivery. The same BootPage stays mounted throughout ordinary startup, with one Opening workspace status and the approved smaller wordmark proportion; only installation/update controls and failure recovery use native React surfaces. The original boot lifecycle and spinner are retained. No package roster, additional loader or readiness scheduler is introduced.\n\nThe native desktop-client package restores selection and provides English Locale through original services. The existing common English dictionary is exported beside LocaleRuntime in its source, ESM, declarations and Client factory. The factory export uses the same dictionary symbol as the original common registration. Evaluators, module graph, bundle purity and Locale algorithms remain unchanged. See ../../specs/84-application-composition.md.\n')
}
