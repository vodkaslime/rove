import { strToU8, zipSync } from 'fflate'
import { MAX_TRANSFER_BYTES, portablePath } from './document-portability.js'

export interface ReadingPage { path: string; title: string; body: string; style: string; text: string }
export interface ReadingSite { title: string; pages: ReadingPage[]; assets: Map<string, Uint8Array>; warnings: string[] }
export interface ReadingSiteLabels { language: string; documents: string; search: string; noResults: string; results: string; skip: string; close: string; readme: string }
export const siteEscape = (value: string) => value.replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!)
const pagePath = (path: string) => path === 'index.html' || /^note-[1-9]\d*\.html$/.test(path)

/** A static reading copy. Search uses only rendered text, never source documents
 * or application metadata. No server, Rove API or network request is required. */
export function encodeReadingSite(site: ReadingSite, labels: ReadingSiteLabels): Uint8Array {
  if (!site.pages.length || site.pages.length > 256 || site.pages[0]?.path !== 'index.html'
    || site.pages.some(page => !pagePath(page.path)) || new Set(site.pages.map(page => page.path)).size !== site.pages.length) throw new Error('Invalid reading website.')
  const files: Record<string, Uint8Array> = Object.create(null)
  let size = 0
  const add = (path: string, bytes: Uint8Array) => {
    if (!portablePath(path) || files[path] || Object.keys(files).length >= 2048 || (size += bytes.length) > MAX_TRANSFER_BYTES) throw new Error('Document transfers are limited to 64 MiB including attachments.')
    files[path] = bytes
  }
  const links = site.pages.map(page => '<li><a href="' + page.path + '">' + siteEscape(page.title) + '</a></li>').join('')
  for (const page of site.pages) {
    const nav = links.replace('href="' + page.path + '"', 'href="' + page.path + '" aria-current="page"')
    const html = '<!doctype html>\n<html lang="' + siteEscape(labels.language) + '"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
      + '<meta http-equiv="Content-Security-Policy" content="default-src &#39;none&#39;; script-src &#39;self&#39;; style-src &#39;self&#39; &#39;unsafe-inline&#39;; img-src &#39;self&#39; data:; media-src &#39;self&#39; data:; font-src &#39;self&#39; data:; base-uri &#39;none&#39;; form-action &#39;none&#39;">'
      + '<title>' + siteEscape(page.title) + '</title><style>' + page.style + '</style><link rel="stylesheet" href="site.css">'
      + '<script src="site-data.js" defer></script><script src="site.js" defer></script></head><body>'
      + '<a class="site-skip" href="#site-content">' + siteEscape(labels.skip) + '</a>'
      + '<header class="site-top"><button id="site-menu" aria-controls="site-library" aria-expanded="false">' + siteEscape(labels.documents) + '</button>'
      + '<a href="index.html">' + siteEscape(site.title) + '</a></header>'
      + '<aside id="site-library" aria-label="' + siteEscape(labels.documents) + '"><button id="site-close" aria-label="' + siteEscape(labels.close) + '">×</button>'
      + '<label class="site-search">' + siteEscape(labels.search) + '<input id="site-search" type="search" autocomplete="off" aria-controls="site-results"></label>'
      + '<nav id="site-documents" aria-label="' + siteEscape(labels.documents) + '"><ul>' + nav + '</ul></nav>'
      + '<section id="site-matches" hidden><p id="site-count" role="status"></p><ul id="site-results"></ul></section></aside>'
      + '<main id="site-content" tabindex="-1"><article class="site-article">' + page.body + '</article></main></body></html>'
    add(page.path, strToU8(html))
  }
  for (const [path, bytes] of site.assets) {
    if (!/^assets\/file-\d+(?:\.[a-z\d]{1,12})?$/.test(path)) throw new Error('Invalid reading website.')
    add(path, bytes)
  }
  // External script data is still escaped for safe inspection/re-embedding.
  const data = JSON.stringify({ pages: site.pages.map(({ path, title, text }) => ({ path, title, text })), noResults: labels.noResults, results: labels.results }).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029')
  add('site-data.js', strToU8('globalThis.roveReadingSite=' + data + ';\n'))
  add('site.js', strToU8(readingSiteScript)); add('site.css', strToU8(readingSiteStyles))
  add('README.txt', strToU8(labels.readme + '\n\n' + site.warnings.join('\n') + '\n'))
  return zipSync(files, { level: 0 })
}

export const readingSiteScript = `(() => {
  const data = globalThis.roveReadingSite;
  const input = document.getElementById('site-search'), results = document.getElementById('site-results');
  const matches = document.getElementById('site-matches'), list = document.getElementById('site-documents'), count = document.getElementById('site-count');
  const menu = document.getElementById('site-menu'), close = document.getElementById('site-close');
  const library = document.getElementById('site-library'), compact = matchMedia('(max-width:780px)');
  const pages = data.pages.map(page => ({ ...page, search: (page.title + '\\n' + page.text).toLowerCase() }));
  const toggle = open => {
    document.body.dataset.menu = String(open); menu.setAttribute('aria-expanded', String(open));
    const modal = compact.matches && open;
    document.querySelectorAll('#site-content,.site-top>a,.site-skip').forEach(element => { element.inert = modal; });
    if (modal) { library.setAttribute('role', 'dialog'); library.setAttribute('aria-modal', 'true'); }
    else { library.removeAttribute('role'); library.removeAttribute('aria-modal'); }
  };
  compact.addEventListener('change', () => toggle(false));
  menu.addEventListener('click', () => { toggle(true); input.focus(); });
  close.addEventListener('click', () => { toggle(false); menu.focus(); });
  input.addEventListener('input', () => {
    const query = input.value.trim().toLowerCase(); results.replaceChildren(); matches.hidden = !query; list.hidden = !!query;
    if (!query) { count.textContent = ''; return; }
    const found = pages.filter(page => page.search.includes(query));
    count.textContent = found.length ? data.results.replace('{count}', String(found.length)) : data.noResults;
    for (const page of found) {
      const row = document.createElement('li'), link = document.createElement('a'), title = document.createElement('strong'), snippet = document.createElement('span');
      link.href = page.path; title.textContent = page.title;
      const at = page.text.toLowerCase().indexOf(query), start = Math.max(0, at - 50);
      snippet.textContent = (start ? '…' : '') + page.text.slice(start, start + 160) + (page.text.length > start + 160 ? '…' : '');
      link.append(title, snippet); row.append(link); results.append(row);
    }
  });
  input.addEventListener('keydown', event => { if (event.key === 'ArrowDown' || event.key === 'Enter') { const link = results.querySelector('a'); if (link) { event.preventDefault(); link.focus(); } } });
  results.addEventListener('keydown', event => {
    const links = [...results.querySelectorAll('a')], index = links.indexOf(document.activeElement);
    if (event.key === 'ArrowDown' && links[index + 1]) { event.preventDefault(); links[index + 1].focus(); }
    if (event.key === 'ArrowUp') { event.preventDefault(); (links[index - 1] || input).focus(); }
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Tab' && compact.matches && document.body.dataset.menu === 'true') {
      const links = [...library.querySelectorAll('button,input,a')].filter(element => element.getClientRects().length), first = links[0], last = links[links.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
    if (event.key === '/' && !event.ctrlKey && !event.metaKey && !event.altKey && !/^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName)) { event.preventDefault(); toggle(true); input.focus(); }
    if (event.key === 'Escape') { if (input.value) { input.value = ''; input.dispatchEvent(new Event('input')); input.focus(); } else if (document.body.dataset.menu === 'true') { toggle(false); menu.focus(); } }
  });
  document.addEventListener('pointerdown', event => {
    if (compact.matches && document.body.dataset.menu === 'true' && !library.contains(event.target) && !menu.contains(event.target)) { toggle(false); menu.focus(); }
  });
})();`

export const readingSiteStyles = `:root{color-scheme:light dark;--paper:#fcfcfa;--ink:#222824;--muted:#626b64;--line:#dce0da;--hover:#eef1eb;--link:#35614b}
@media(prefers-color-scheme:dark){:root{--paper:#111512;--ink:#e4e9e3;--muted:#a0aaa0;--line:#303930;--hover:#202920;--link:#a9d3b9}}
*{box-sizing:border-box}body{margin:0;padding:0;max-width:none;background:var(--paper);color:var(--ink);font:16px/1.65 system-ui,sans-serif;display:grid;grid-template-columns:250px minmax(0,1fr)}
a{color:var(--link)}button,input{font:inherit;color:inherit}button{cursor:pointer;border:1px solid var(--line);background:var(--paper);border-radius:4px;padding:4px 9px}
:focus-visible{outline:2px solid var(--link);outline-offset:2px}[hidden]{display:none!important}.site-skip{position:fixed;left:16px;top:-100px;background:var(--paper);padding:8px;z-index:5}.site-skip:focus{top:8px}
.site-top{grid-column:1/-1;display:flex;align-items:center;gap:16px;border-bottom:1px solid var(--line);height:58px;padding:0 24px}.site-top>a{color:var(--ink);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
#site-menu,#site-close{display:none}#site-library{margin:0;border-left:0;border-right:1px solid var(--line);padding:24px 16px;position:sticky;top:0;height:calc(100vh - 58px);overflow:auto;font-size:14px}
.site-search{display:grid;gap:7px;color:var(--muted);font-size:12px}.site-search input{min-width:0;width:100%;border:1px solid var(--line);border-radius:4px;background:transparent;padding:7px 9px;font-size:14px}
#site-library ul{list-style:none;padding:0;margin:18px 0}#site-library li{margin:3px 0}#site-library a{display:block;padding:7px 9px;color:var(--ink);text-decoration:none;border-radius:4px;overflow-wrap:anywhere}#site-library a:hover,#site-library a[aria-current=page]{background:var(--hover)}
#site-count{color:var(--muted);font-size:12px;margin:16px 9px 0}#site-results a{display:grid;gap:5px}#site-results strong{font-weight:550}#site-results span{color:var(--muted);font-size:12px}
#site-content{min-width:0;padding:36px clamp(22px,5vw,80px) 80px}.site-article{max-width:800px;margin:auto;overflow-wrap:anywhere}.site-article>:first-child{margin-top:0}.site-article :is(h1,h2,h3,h4){line-height:1.3;scroll-margin-top:20px}.site-article h1{font-size:2em}.site-article h2{margin-top:1.7em}.site-article pre{background:var(--hover)}.site-article :is(td,th){border-color:var(--line)}.site-article figure{max-width:100%;margin-inline:0}.site-article :is(img,video,svg){max-width:100%}.site-article [data-rove-technical=mermaid]{background:#fff;color:#222;padding:16px;border-radius:4px}.site-article [id]{scroll-margin-top:20px}.site-article :target{outline:1px solid var(--line);outline-offset:8px}
@media(max-width:780px){body{display:block}.site-top{padding:0 16px}.site-top>a{font-size:14px}#site-menu,#site-close{display:block}#site-close{margin-left:auto;margin-bottom:18px}#site-library{display:none;position:fixed;inset:0 auto 0 0;width:min(340px,90vw);height:100vh;background:var(--paper);z-index:3;box-shadow:0 0 0 100vmax #0007}body[data-menu=true] #site-library{display:block}#site-content{padding:30px 22px 60px}.site-article h1{font-size:1.8em}}
@media print{body{display:block;color:#111;background:white}.site-top,#site-library,.site-skip{display:none!important}#site-content{padding:0}.site-article{max-width:none}.site-article :target{outline:none}}`
