import { createServer, type IncomingHttpHeaders } from 'node:http'

export type SearchProvider = 'deepseek' | 'exa' | 'perplexity'
export interface SearchRequest {
  provider: string
  path: string
  query: string
  headers: IncomingHttpHeaders
  body: Record<string, unknown>
  cancelled: boolean
}

/** Real HTTP endpoints exercising each unchanged provider's own wire protocol. */
export async function webSearchFixture() {
  const requests: SearchRequest[] = []
  let redirectHits = 0
  let origin = ''
  const server = createServer(async (request, response) => {
    if (request.url === '/redirect-target') { redirectHits++; response.end('{}'); return }
    let raw = ''; for await (const chunk of request) raw += chunk
    const body = JSON.parse(raw)
    const provider = request.url!.split('/')[1]!
    const query: string = provider === 'exa' ? body.query : provider === 'perplexity'
      ? body.messages[0].content : body.messages[0].content[0].text.replace(/^Perform a web search for the query: /, '')
    const record: SearchRequest = { provider, path: request.url!, query, headers: request.headers, body, cancelled: false }
    requests.push(record)
    response.on('close', () => { if (!response.writableEnded) record.cancelled = true })
    if (query.includes('SEARCH_WAIT')) return
    if (query.includes('SEARCH_REDIRECT')) { response.writeHead(307, { location: `${origin}/redirect-target` }); response.end(); return }
    response.setHeader('content-type', 'application/json')
    if (query.includes('SEARCH_FAIL')) {
      response.statusCode = 429
      response.end(JSON.stringify({ error: provider === 'exa' ? 'Search service refused the query' : { message: 'Search service refused the query' } }))
      return
    }
    if (query.includes('SEARCH_MALFORMED')) { response.end('{invalid-json'); return }
    const sources = Array.from({ length: query.includes('SEARCH_EMPTY') ? 0 : 10 }, (_, index) => ({
      url: `https://docs.example.test/${index}`, title: `${provider} result ${index}`,
      snippet: `SEARCH_RESULT ${query} ${index}`, publishedAt: '2026-12-01',
    }))
    if (provider === 'deepseek') {
      response.end(JSON.stringify({ content: query.includes('SEARCH_NO_NATIVE_RESULTS') ? [{ type: 'text', text: 'No native retrieval happened.' }] : [
        { type: 'text', text: 'Search findings.', citations: sources.map(source => ({ type: 'web_search_result_location', url: source.url, cited_text: source.snippet })) },
        { type: 'web_search_tool_result', tool_use_id: 'search-1', content: [...sources, ...sources.slice(0, 1)].map(source => ({
          type: 'web_search_result', url: source.url, title: source.title, page_age: source.publishedAt,
        })) },
      ] }))
    } else if (provider === 'exa') {
      response.end(JSON.stringify({ results: sources.map(source => ({
        url: source.url, title: source.title, highlights: ['', source.snippet], publishedDate: source.publishedAt,
      })).concat([{ url: 'https://docs.example.test/no-snippet', title: 'No snippet', highlights: [], publishedDate: '' }]) }))
    } else {
      response.end(JSON.stringify({ choices: [{ message: { content: sources.length ? `Perplexity answer ${query}` : '' } }],
        ...(query.includes('SEARCH_CITATIONS') ? { citations: sources.map(source => source.url) }
          : { search_results: sources.map(source => ({ url: source.url, title: source.title, snippet: source.snippet, date: source.publishedAt })) }),
      }))
    }
  })
  await new Promise<void>(done => server.listen(0, '127.0.0.1', done))
  origin = `http://127.0.0.1:${(server.address() as { port: number }).port}`
  return { requests, get redirectHits() { return redirectHits }, baseURL: (provider: SearchProvider) => `${origin}/${provider}`,
    async close() { server.closeAllConnections(); await new Promise<void>(done => server.close(() => done())) },
  }
}
