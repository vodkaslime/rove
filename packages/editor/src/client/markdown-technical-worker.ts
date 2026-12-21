import { markdownTechnical } from '../shared/markdown-technical.js'

// Bundled application parser code, not document-supplied executable content.
self.onmessage = (event: MessageEvent<string>) => {
  try { self.postMessage({ entries: markdownTechnical(event.data) }) }
  catch { self.postMessage({ error: true }) }
}
