/** Application-owned artwork shared by desktop assets and the original boot page. */
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

export const brandInputs = ['docs/brand/rove-open-r.svg', 'docs/brand/rove-wordmark.svg']

export async function readBrand() {
  const [mark, wordmark] = await Promise.all(brandInputs.map(path => readFile(new URL('../' + path, import.meta.url), 'utf8')))
  const paths = source => [...source.matchAll(/<path\s+([^>]+)\/>/g)].map(([, attributes]) => {
    const d = attributes.match(/\bd="([^"]+)"/)?.[1]
    assert.ok(d, 'Brand master must contain path geometry')
    return { d, ...(attributes.includes('fill-rule="evenodd"') ? { fillRule: 'evenodd' } : {}) }
  })
  const symbol = paths(mark), letters = paths(wordmark)
  assert.equal(symbol.length, 2, 'Review the Open R master before changing its construction')
  assert.equal(letters.length, 4, 'Review the four-letter wordmark before changing its construction')
  const elements = items => items.map(({ d, fillRule }) => `<path${fillRule ? ' fill-rule="evenodd"' : ''} d="${d}"/>`).join('')
  const logo = (signal, text) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 292 64" role="img" aria-label="Rove"><g fill="${signal}">${elements(symbol)}</g><g fill="${text}" transform="translate(80 -8)">${elements(letters)}</g></svg>`
  // Match Brand.tsx's separate SVG viewports and retain the approved startup
  // proportions through the application's .startup-brand sizing.
  const startupLogo = `<span class="rove-brand" role="img" aria-label="Rove"><svg class="brand-symbol" viewBox="0 0 64 64" width="24" height="24" aria-hidden="true" focusable="false">${elements(symbol)}</svg><svg class="brand-wordmark" viewBox="-2 12 208 59" width="50" height="14" aria-hidden="true" focusable="false">${elements(letters)}</svg></span>`
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 512 512" role="img" aria-label="Rove"><rect width="512" height="512" rx="112" fill="#0d0f10"/><g fill="#d7f064" transform="translate(64 64) scale(6)">${elements(symbol)}</g></svg>`
  return { symbol, letters, logo, startupLogo, icon }
}
