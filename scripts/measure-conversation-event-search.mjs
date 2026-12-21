import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { cpus, totalmem } from 'node:os'
import { join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { writeHeapSnapshot } from 'node:v8'

// Diagnostic against an already built checkout. Never builds or launches Electron.
const [candidateArg, outputArg, ...flags] = process.argv.slice(2)
if (!candidateArg || !outputArg || flags.some(flag => !['--seed', '--long-session', '--concurrent', '--heap-after-disposal'].includes(flag))) {
  throw new Error('Usage: node --expose-gc scripts/measure-conversation-event-search.mjs BUILT_CHECKOUT NEW_OUTPUT_DIRECTORY [--long-session] [--concurrent] [--heap-after-disposal]')
}
const candidate = resolve(candidateArg), output = resolve(outputArg)
const seedOnly = flags.includes('--seed'), longSession = flags.includes('--long-session'), concurrent = flags.includes('--concurrent')
if (!seedOnly) await mkdir(output)
const { createRoveRuntime, createClientTransport } = await import(pathToFileURL(join(candidate, 'packages/runtime/dist/index.js')).href)
const version = JSON.parse(await readFile(join(candidate, 'package.json'), 'utf8')).version
const parameters = longSession
  ? { sessions: 1, eventsPerSession: 65536, payloadBytes: 4096, matchEvery: 79, pageSize: 30, scalarBytes: 64 * 1024 * 1024 }
  : { sessions: 6, eventsPerSession: 4000, payloadBytes: 2048, matchEvery: 79, pageSize: 30, scalarBytes: 8 * 1024 * 1024 }
const hash = data => createHash('sha256').update(data).digest('hex')
const report = {
  status: 'running', candidate, version, parameters, concurrent,
  driverSha256: hash(await readFile(fileURLToPath(import.meta.url))),
  eventServiceSha256: hash(await readFile(join(candidate, 'packages/conversation-events/lib/index.js'))),
  environment: { node: process.version, platform: process.platform, architecture: process.arch,
    cpus: cpus().length, memoryBytes: totalmem() },
  scope: 'Original compiled desktop Host and event service; cold means a fresh Host observation cache, not a dropped OS file cache. No native UI, network or real model is measured. Timings include diagnostic memory/heartbeat sampling.',
  targets: { maxHeartbeatGapMs: 250, cancellationFromScheduledTimeMs: 250,
    ...(concurrent ? { repeatedAfterGcHeapGrowthMiB: 64, disposedAfterGcHeapGrowthMiB: 64 } : {}) },
  measurements: [],
}
const checkpoint = () => writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
const open = rootDir => createRoveRuntime({ rootDir, profile: null, composition: {
  installAnchor: join(candidate, 'apps/desktop/package.json'), bundles: ['@rove/runtime', '@rove/desktop'],
} })

async function fingerprint(root) {
  const rows = await readdir(root, { withFileTypes: true, recursive: true })
  return Object.fromEntries(await Promise.all(rows.filter(row => row.isFile()).map(async row => {
    const file = join(row.parentPath, row.name)
    return [file, hash(await readFile(file))]
  })))
}

async function assertRetained(files) {
  for (const [file, expected] of Object.entries(files)) assert.equal(hash(await readFile(file)), expected, file)
}

async function seed(root, scalar = false) {
  await mkdir(root)
  const runtime = await open(root), expected = []
  let logicalBytes = 0
  try {
    const count = scalar ? 1 : parameters.sessions
    for (let sessionIndex = 0; sessionIndex < count; sessionIndex++) {
      const id = `search-performance-${randomUUID()}`
      const header = runtime.ctx.sessions.prepare(id, { meta: { cwd: root, createdAt: Date.now() + sessionIndex } }).header
      const writer = await runtime.ctx.sessionPersistence.create(header)
      try {
        const size = scalar ? 1 : parameters.eventsPerSession
        for (let start = 0; start < size; start += 256) {
          const events = []
          for (let seq = start; seq < Math.min(start + 256, size); seq++) {
            const matches = scalar || seq % parameters.matchEvery === 0
            const payload = `${randomBytes((scalar ? parameters.scalarBytes : parameters.payloadBytes) / 2).toString('hex')}${matches ? ' midnight orchard evidence' : ''}`
            const event = { type: 'rove/performance-fixture', seq, time: Date.now(), ignorable: true,
              data: { payload, sessionIndex, ordinal: seq, literal: 'C:\\project\\"quoted"', nested: { ready: true } } }
            logicalBytes += Buffer.byteLength(JSON.stringify(event)) + 1
            events.push(event)
            if (matches) expected.push(`${id}:${seq}`)
          }
          await writer.append(events)
        }
        await writer.flush()
      } finally { await writer[Symbol.asyncDispose]() }
    }
  } finally { await runtime.dispose() }
  return { expected, logicalBytes, files: await fingerprint(join(root, '.rove/history')) }
}

async function measure(name, runtime, action) {
  globalThis.gc?.()
  const agents = runtime.ctx.agents.list().map(agent => agent.id)
  const before = process.memoryUsage(), started = performance.now()
  let previous = started, maxHeartbeatGapMs = 0, samples = 0
  const peak = { ...before }, observations = []
  let leases = 0
  const sample = () => {
    const now = performance.now()
    maxHeartbeatGapMs = Math.max(maxHeartbeatGapMs, now - previous)
    previous = now
    const current = process.memoryUsage()
    for (const key of Object.keys(peak)) peak[key] = Math.max(peak[key], current[key])
    samples++
  }
  const heartbeat = setInterval(sample, 10)
  const provider = runtime.ctx.sessionQuery, original = provider.observeSession.bind(provider)
  provider.observeSession = async (id, options) => {
    const begin = performance.now()
    try {
      const lease = await original(id, options)
      observations.push({ id, elapsedMs: performance.now() - begin, source: lease.source, events: lease.events.length })
      leases++
      let disposed = false
      return { ...lease, [Symbol.dispose]() {
        if (!disposed) { disposed = true; leases--; lease[Symbol.dispose]() }
      } }
    } catch (error) {
      observations.push({ id, elapsedMs: performance.now() - begin, error: String(error) })
      throw error
    }
  }
  let result
  try { result = await action() }
  finally { sample(); clearInterval(heartbeat); provider.observeSession = original }
  const elapsedMs = performance.now() - started
  assert.equal(leases, 0, 'all observation leases must be released')
  assert.deepEqual(runtime.ctx.agents.list().map(agent => agent.id), agents, 'search must not activate Agents')
  globalThis.gc?.()
  const measurement = { name, elapsedMs, maxHeartbeatGapMs, samples, before, peak,
    afterGc: process.memoryUsage(), processPeakRssBytes: process.resourceUsage().maxRSS * 1024,
    observations, releasedLeases: true, agentIdsUnchanged: true, result }
  report.measurements.push(measurement)
  await checkpoint()
  console.log(JSON.stringify({ name, elapsedMs, maxHeartbeatGapMs, peakRssMiB: peak.rss / 1024 ** 2, result }))
}

async function complete(runtime, expected) {
  const found = [], latencies = []
  let cursor
  do {
    const begin = performance.now()
    const page = await runtime.ctx.roveConversationEvents.search({ query: 'midnight orchard evidence', limit: parameters.pageSize, cursor }, new AbortController().signal)
    latencies.push(performance.now() - begin)
    found.push(...page.items.map(hit => `${hit.sessionId}:${hit.seq}`))
    cursor = page.next
    assert.ok(found.length <= expected.length, 'no repeated cursor or duplicate results')
  } while (cursor)
  assert.deepEqual(found.toSorted(), expected.toSorted())
  assert.equal(new Set(found).size, expected.length)
  return { matches: found.length, pages: latencies.length, pageLatenciesMs: latencies }
}

async function cancel(runtime, phase, targetId) {
  const provider = runtime.ctx.sessionQuery, original = provider.observeSession.bind(provider)
  const controller = new AbortController(), reason = new Error(`cancel ${phase}`)
  let timer, scheduledAt, abortedAt
  const arm = () => {
    if (scheduledAt !== undefined) return
    scheduledAt = performance.now()
    timer = setTimeout(() => { abortedAt = performance.now(); controller.abort(reason) }, phase === 'cold-observation' ? (longSession ? 100 : 5) : 0)
  }
  provider.observeSession = async (id, options) => {
    if (id === targetId && phase === 'cold-observation') arm()
    const lease = await original(id, options)
    if (id === targetId && phase === 'prepared-scan') arm()
    return lease
  }
  try {
    await assert.rejects(runtime.ctx.roveConversationEvents.search({ query: 'absent magnolia query', limit: 30 }, controller.signal), error => {
      assert.ok(controller.signal.aborted, 'the query must still be pending when cancellation is requested')
      return error === reason || error.name === 'AbortError'
        || (error.code === 'SESSION_QUERY_ABORTED' && error.cause === reason)
    })
    const settledAt = performance.now()
    return { targetId, requestedDelayMs: phase === 'cold-observation' ? (longSession ? 100 : 5) : 0,
      scheduledAt, abortedAt, settledAt, timerDelayMs: abortedAt - scheduledAt,
      afterAbortMs: settledAt - abortedAt, fromScheduledMs: settledAt - scheduledAt }
  } finally { clearTimeout(timer); provider.observeSession = original }
}

const sharedClientRequestId = 'independent-client-history'

function invokeClientSearch(client, cursor, query = 'midnight orchard evidence') {
  return client.request(sharedClientRequestId, '/api/roveConversationEvents/search', {
    type: 'client-request', rpcId: sharedClientRequestId, method: 'roveConversationEvents/search',
    payload: { args: { request: { query, limit: parameters.pageSize, ...(cursor ? { cursor } : {}) } } },
  }).then(response => response.result)
}

async function completeClient(client, expected, first) {
  const found = [], latencies = []
  let result = first ?? await invokeClientSearch(client)
  do {
    assert.equal(result.ok, true, JSON.stringify(result))
    const page = result.value
    found.push(...page.items.map(hit => `${hit.sessionId}:${hit.seq}`))
    assert.ok(found.length <= expected.length, 'no repeated cursor or duplicate results')
    if (!page.next) break
    const begin = performance.now()
    result = await invokeClientSearch(client, page.next)
    latencies.push(performance.now() - begin)
  } while (true)
  assert.deepEqual(found.toSorted(), expected.toSorted())
  assert.equal(new Set(found).size, expected.length)
  return { matches: found.length, pages: latencies.length + 1, laterPageLatenciesMs: latencies }
}

async function concurrentClients(runtime, expected) {
  const transport = await createClientTransport(runtime.ctx)
  const clients = Array.from({ length: 3 }, () => transport.createPage())
  const provider = runtime.ctx.sessionQuery, original = provider.observeSession.bind(provider)
  const targetId = expected.at(-1).split(':')[0]
  let started = 0, reached, timeout
  const allReached = new Promise((resolve, reject) => {
    reached = resolve
    timeout = setTimeout(() => reject(new Error('Three concurrent fixture observations did not start')), 30000)
  })
  provider.observeSession = (id, options) => {
    if (id === targetId && ++started === clients.length) reached()
    return original(id, options)
  }
  try {
    const settled = [false, false, false], began = performance.now(), firstPageLatenciesMs = []
    const firstRequests = clients.map((client, index) => invokeClientSearch(client, undefined, index === 0 ? 'absent magnolia query' : undefined)
      .then(result => { settled[index] = true; firstPageLatenciesMs[index] = performance.now() - began; return result }))
    const firstResponses = Promise.all(firstRequests)
    await Promise.race([allReached, firstResponses.then(() => { throw new Error('Requests settled before concurrent cold observations') })])
    clearTimeout(timeout)
    const scheduledAt = performance.now(), requestedDelayMs = longSession ? 100 : 0
    await new Promise(resolve => setTimeout(resolve, requestedDelayMs))
    assert.deepEqual(settled, [false, false, false], 'all three requests must be in flight when the first Client cancels')
    const cancelledAt = performance.now()
    await clients[0].close(sharedClientRequestId)
    const cancelled = await firstRequests[0], settledAt = performance.now()
    assert.equal(cancelled.ok, false)
    assert.equal(cancelled.error.code, 'gateway/cancelled')
    const first = await firstResponses
    const successfulClients = await Promise.all([completeClient(clients[1], expected, first[1]), completeClient(clients[2], expected, first[2])])
    const retriedClient = await completeClient(clients[0], expected)
    return { clients: clients.length, sharedRpcId: sharedClientRequestId,
      initialConcurrentObservations: clients.length, totalTargetObservations: started,
      requestedDelayMs, fromScheduledMs: settledAt - scheduledAt, afterCancellationMs: settledAt - cancelledAt,
      cancellationCode: cancelled.error.code, firstPageLatenciesMs, successfulClients, retriedClient }
  } finally { clearTimeout(timeout); provider.observeSession = original; await transport.closeAll() }
}

async function concurrentMeasurements(root, expected) {
  let runtime = await open(root)
  const references = {
    runtime: new WeakRef(runtime),
    context: new WeakRef(runtime.ctx),
    query: new WeakRef(runtime.ctx.reflect._getImpl('sessionQuery')),
    persistence: new WeakRef(runtime.ctx.reflect._getImpl('sessionPersistence')),
  }
  try {
    await measure('concurrent-cold-clients', runtime, () => concurrentClients(runtime, expected))
    for (let round = 1; round <= 5; round++) {
      await measure(`repeated-clients-${round}`, runtime, async () => {
        const transport = await createClientTransport(runtime.ctx)
        try {
          const clients = Array.from({ length: 3 }, () => transport.createPage())
          return { clients: await Promise.all(clients.map(client => completeClient(client, expected))) }
        } finally { await transport.closeAll() }
      })
    }
  } finally { await runtime.dispose(); runtime = undefined }
  return references
}

if (seedOnly) {
  const dense = await seed(join(output, 'dense-history')), large = concurrent ? undefined : await seed(join(output, 'large-scalar'), true)
  await writeFile(join(output, 'fixtures.json'), JSON.stringify({ dense, large }, null, 2) + '\n')
} else try {
  await checkpoint()
  const denseRoot = join(output, 'dense-history'), largeRoot = join(output, 'large-scalar')
  // Keep fixture allocation out of the measured process's memory baseline.
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['--expose-gc', fileURLToPath(import.meta.url), candidate, output, '--seed', ...(longSession ? ['--long-session'] : []), ...(concurrent ? ['--concurrent'] : [])], { stdio: 'inherit' })
    child.once('error', reject)
    child.once('exit', (code, signal) => code === 0 ? resolve() : reject(new Error(`Fixture process failed: ${code ?? signal}`)))
  })
  const { dense, large } = JSON.parse(await readFile(join(output, 'fixtures.json'), 'utf8'))
  report.fixtures = { dense: { logicalBytes: dense.logicalBytes, expectedMatches: dense.expected.length }, ...(large ? { large: { logicalBytes: large.logicalBytes } } : {}) }
  await checkpoint()
  if (concurrent) {
    const references = await concurrentMeasurements(denseRoot, dense.expected)
    // Allow settled async frames to release references before checking Host teardown.
    for (let round = 0; round < 3; round++) {
      await new Promise(resolve => setImmediate(resolve))
      globalThis.gc?.()
    }
    report.afterHostDisposal = process.memoryUsage()
    if (flags.includes('--heap-after-disposal')) report.heapSnapshot = writeHeapSnapshot(join(output, 'disposed.heapsnapshot'))
    report.retainedAfterDisposal = Object.fromEntries(Object.entries(references).map(([name, reference]) => [name, reference.deref() !== undefined]))
  } else {
  let runtime = await open(denseRoot)
  try {
    await measure('cold-complete', runtime, () => complete(runtime, dense.expected))
    await measure('repeat-complete', runtime, () => complete(runtime, dense.expected))
  } finally { await runtime.dispose() }
  runtime = await open(denseRoot)
  try {
    const newestFixtureId = dense.expected.at(-1).split(':')[0]
    await measure('cold-cancellation', runtime, () => cancel(runtime, 'cold-observation', newestFixtureId))
    // Warm only the newest matching Session; cancellation then targets its scan.
    await runtime.ctx.roveConversationEvents.search({ query: 'midnight orchard evidence', limit: 1 }, new AbortController().signal)
    await measure('prepared-cancellation', runtime, () => cancel(runtime, 'prepared-scan', newestFixtureId))
    await measure('retry-after-cancellation', runtime, () => complete(runtime, dense.expected))
  } finally { await runtime.dispose() }
  runtime = await open(largeRoot)
  try {
    await measure('large-scalar-cold-search', runtime, () => complete(runtime, large.expected))
    await measure('large-scalar-repeat-search', runtime, () => complete(runtime, large.expected))
    const [sessionId, seq] = large.expected[0].split(':')
    let text
    await measure('large-event-read', runtime, async () => {
      text = await runtime.ctx.roveConversationEvents.read(sessionId, Number(seq), new AbortController().signal)
      return { bytes: Buffer.byteLength(text) }
    })
    assert.equal(JSON.parse(text).data.payload.length, parameters.scalarBytes + ' midnight orchard evidence'.length)
  } finally { await runtime.dispose() }
  }
  await assertRetained(dense.files)
  if (large) await assertRetained(large.files)
  report.originalHistoryBytesUnchanged = true
  report.targetViolations = report.measurements.flatMap(row => [
    ...(row.maxHeartbeatGapMs > report.targets.maxHeartbeatGapMs ? [`${row.name}: Host heartbeat gap ${row.maxHeartbeatGapMs.toFixed(1)} ms`] : []),
    ...(row.result.fromScheduledMs > report.targets.cancellationFromScheduledTimeMs ? [`${row.name}: cancellation ${row.result.fromScheduledMs.toFixed(1)} ms`] : []),
  ])
  if (concurrent) {
    const first = report.measurements[0]
    report.repeatedAfterGcHeapGrowthMiB = Math.max(...report.measurements.slice(1)
      .map(row => (row.afterGc.heapUsed - first.afterGc.heapUsed) / 1024 ** 2))
    report.disposedAfterGcHeapGrowthMiB = (report.afterHostDisposal.heapUsed - first.before.heapUsed) / 1024 ** 2
    for (const key of ['repeatedAfterGcHeapGrowthMiB', 'disposedAfterGcHeapGrowthMiB']) {
      if (report[key] > report.targets[key]) report.targetViolations.push(`${key}: ${report[key].toFixed(1)} MiB`)
    }
  }
  report.status = report.targetViolations.length ? 'behavior-passed-performance-targets-missed' : 'behavior-and-measured-targets-passed'
  await checkpoint()
} catch (error) {
  report.status = 'failed'
  report.error = error.stack ?? String(error)
  await checkpoint()
  throw error
}
