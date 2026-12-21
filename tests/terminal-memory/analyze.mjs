import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const minute = 60_000
const fields = { pssKiB: 'summedPssKiB', privateKiB: 'summedPrivateKiB', rssKiB: 'summedRssKiB', swapPssKiB: 'summedSwapPssKiB' }
const mean = values => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null

/** Ordinary least squares over actual elapsed time, expressed as KiB per minute. */
function slope(rows) {
  if (rows.length < 2) return null
  const origin = rows[0].elapsedMs
  const xs = rows.map(row => (row.elapsedMs - origin) / minute), ys = rows.map(row => row.value)
  const xMean = mean(xs), yMean = mean(ys)
  const denominator = xs.reduce((sum, x) => sum + (x - xMean) ** 2, 0)
  return denominator ? xs.reduce((sum, x, i) => sum + (x - xMean) * (ys[i] - yMean), 0) / denominator : null
}

function statistics(rows, start, end) {
  if (!rows.length) return null
  const duration = end - start
  const window = entries => ({ samples: entries.length, meanKiB: mean(entries.map(row => row.value)) })
  // Use disjoint five-minute windows only when the observed interval is long enough.
  const first = duration >= 10 * minute ? window(rows.filter(row => row.elapsedMs < start + 5 * minute)) : null
  const last = duration >= 10 * minute ? window(rows.filter(row => row.elapsedMs > end - 5 * minute)) : null
  const tail = rows.filter(row => row.elapsedMs >= end - 10 * minute)
  return { samples: rows.length, firstKiB: rows[0].value, lastKiB: rows.at(-1).value,
    minKiB: Math.min(...rows.map(row => row.value)), maxKiB: Math.max(...rows.map(row => row.value)),
    firstFiveMinutes: first, lastFiveMinutes: last,
    windowMeanChangeKiB: first?.meanKiB != null && last?.meanKiB != null ? last.meanKiB - first.meanKiB : null,
    slopeKiBPerMinute: slope(rows), finalTenMinutes: duration >= 10 * minute
      ? { samples: tail.length, slopeKiBPerMinute: slope(tail) } : null }
}

function role(row, sample, owned) {
  const owner = owned.find(owner => owner.pid === row.pid && owner.startTimeTicks === row.startTimeTicks)
  if (owner) return owner.role
  const metric = sample.electron.find(metric => metric.pid === row.pid)
  if (metric) return `Electron ${metric.type}${metric.serviceName ? ` (${metric.serviceName})` : ''}`
  if (row.arguments.some(arg => arg.endsWith('/@rove/harness-desktop/lib/host.js'))) return 'Node Host'
  if (/(?:^|\s)--type=zygote(?:\s|$)/.test(row.arguments.join(' '))) return 'Electron zygote'
  return `Unclassified (${row.command})`
}

/** Describe recorded samples without changing them or assigning a leak/stability verdict. */
export function analyze(report) {
  const issues = [], processes = new Map(), totals = [], measurements = [], gaps = []
  let previousElapsed = -1, measurementSeen = false
  for (const [index, sample] of report.samples.entries()) {
    const { memory, elapsedMs, phase } = sample
    if (!Number.isFinite(elapsedMs) || elapsedMs <= previousElapsed) throw new Error(`Sample ${index}: elapsed time must increase`)
    previousElapsed = elapsedMs
    if (!['warmup', 'measurement'].includes(phase)) throw new Error(`Sample ${index}: invalid phase`)
    if (phase === 'warmup' && measurementSeen) issues.push(`Sample ${index}: warm-up follows measurement`)
    if (phase === 'measurement') {
      measurementSeen = true
      measurements.push(sample)
      if (elapsedMs < report.warmupMinutes * minute) issues.push(`Sample ${index}: measurement precedes configured warm-up`)
    }
    if (memory.rootPid !== report.launch.pid) issues.push(`Sample ${index}: root PID differs from the launched application`)
    if (memory.complete !== (memory.unavailable.length === 0)) issues.push(`Sample ${index}: inconsistent completeness flag`)
    if (!memory.complete) gaps.push({ index, elapsedMs, phase, unavailable: memory.unavailable })
    const seen = new Set()
    for (const row of memory.processes) {
      if (row.identity !== `${memory.bootId}:${row.pid}:${row.startTimeTicks}` || seen.has(row.pid)) {
        throw new Error(`Sample ${index}: invalid or duplicated process identity`)
      }
      seen.add(row.pid)
      for (const field of Object.keys(fields)) {
        if (!Number.isFinite(row[field]) || row[field] < 0) throw new Error(`Sample ${index}: missing or invalid ${field}`)
      }
      let process = processes.get(row.identity)
      if (!process) {
        process = { identity: row.identity, pid: row.pid, startTimeTicks: row.startTimeTicks,
          executable: row.executable, arguments: row.arguments, roles: new Set(), parentIdentities: new Set(), points: [] }
        processes.set(row.identity, process)
      }
      process.roles.add(role(row, sample, report.owned))
      const parent = memory.processes.find(parent => parent.pid === row.parentPid)
      if (parent) process.parentIdentities.add(parent.identity)
      process.points.push({ ...row, elapsedMs, phase })
    }
    for (const owner of report.owned) {
      if (!memory.processes.some(row => row.pid === owner.pid && row.startTimeTicks === owner.startTimeTicks)) {
        issues.push(`Sample ${index}: missing owned identity ${owner.role}:${owner.pid}:${owner.startTimeTicks}`)
      }
    }
    for (const [field, total] of Object.entries(fields)) {
      if (memory[total] !== memory.processes.reduce((sum, row) => sum + row[field], 0)) {
        issues.push(`Sample ${index}: ${total} does not match its recorded processes`)
      }
    }
    for (let producer = 0; producer < report.settings.terminals; producer++) {
      const current = sample.progress[producer], previous = report.samples[index - 1]?.progress[producer]
      const owner = report.owned.find(owner => owner.role === `producer-${producer}`)
      if (!current || !owner || current.pid !== owner.pid || current.stopped ||
          !Number.isFinite(current.bytes) || !Number.isFinite(current.sequence) ||
          (previous && (current.bytes <= previous.bytes || current.sequence <= previous.sequence))) {
        issues.push(`Sample ${index}: producer ${producer} identity or progress changed`)
      }
    }
    if (phase === 'measurement' && memory.complete) totals.push(sample)
  }
  const start = measurements[0]?.elapsedMs ?? null, end = measurements.at(-1)?.elapsedMs ?? null
  const duration = start === null ? 0 : end - start
  if (report.measuredDurationMs !== undefined && report.measuredDurationMs !== duration) issues.push('Recorded measurement duration does not match samples')
  const completeDuration = duration >= report.minutes * minute
  const cadence = measurements.slice(1).map((sample, index) => sample.elapsedMs - measurements[index].elapsedMs)
  const metricStats = (rows, value) => statistics(rows.map(row => ({ elapsedMs: row.elapsedMs, value: value(row) })), start, end)
  const pidIdentities = new Map()
  const series = [...processes.values()].map(process => {
    const points = process.points.filter(point => point.phase === 'measurement')
    const observed = new Set(points.map(point => point.elapsedMs))
    const identities = pidIdentities.get(process.pid) ?? []
    identities.push(process.identity); pidIdentities.set(process.pid, identities)
    return { identity: process.identity, pid: process.pid, startTimeTicks: process.startTimeTicks,
      executable: process.executable, arguments: process.arguments, roles: [...process.roles],
      parentIdentities: [...process.parentIdentities], observedSamples: process.points.length,
      measurementSamples: points.length, missingMeasurementElapsedMs: measurements.filter(sample => !observed.has(sample.elapsedMs)).map(sample => sample.elapsedMs),
      metrics: Object.fromEntries(Object.keys(fields).map(field => [field, metricStats(points, point => point[field])])) }
  })
  const collected = ['collected-awaiting-analysis', 'collected-with-gaps-awaiting-analysis'].includes(report.status)
  return { collectionStatus: report.status, expectedVersion: report.expectedVersion, launch: report.launch,
    settings: report.settings, collected, cleanup: report.cleanup ?? null,
    modelRequests: report.modelRequests ?? null, mainFrameNavigations: report.mainFrameNavigations ?? null,
    counts: { samples: report.samples.length, warmup: report.samples.length - measurements.length,
      measured: measurements.length, completeMeasured: totals.length },
    interval: { startMs: start, endMs: end, durationMs: duration, configuredMinutes: report.minutes, completeDuration,
      satisfiesDefaultDurations: report.warmupMinutes >= 5 && report.minutes >= 30 && completeDuration,
      cadenceMs: cadence.length ? { min: Math.min(...cadence), max: Math.max(...cadence), mean: mean(cadence) } : null },
    issues, gaps, reusedPids: [...pidIdentities].filter(([, ids]) => ids.length > 1).map(([pid, identities]) => ({ pid, identities })),
    totalMetrics: Object.fromEntries(Object.entries(fields).map(([field, total]) => [field, metricStats(totals, row => row.memory[total])])),
    mainHeap: Object.fromEntries(['heapUsed', 'heapTotal', 'external', 'arrayBuffers'].map(field => [field,
      metricStats(measurements.filter(row => Number.isFinite(row.mainMemory[field])), row => row.mainMemory[field] / 1024)])),
    processes: series,
    interpretation: 'Descriptive statistics only; no stability or leak verdict. Warm-up is excluded. Incomplete totals are omitted, never zero-filled. Individual identity series retain available observations and expose missing samples. Means are sample-weighted and slopes use actual elapsed time. Review process turnover, gaps, recorded settings, workload progress, launch and cleanup evidence. Collection cannot detect all newly spawned or reparented descendants. A finite flat series does not prove absence of leaks.' }
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  const [input, output, ...extra] = process.argv.slice(2)
  if (!input || !output || extra.length) throw new Error('Usage: node tests/terminal-memory/analyze.mjs <report.json> <new-analysis.json>')
  const bytes = await readFile(input)
  const result = { report: resolve(input), reportSha256: createHash('sha256').update(bytes).digest('hex'),
    analyzerSha256: createHash('sha256').update(await readFile(new URL(import.meta.url))).digest('hex'),
    analyzedAt: new Date().toISOString(), ...analyze(JSON.parse(bytes)) }
  await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(`${result.counts.measured} measured samples; ${result.issues.length} consistency issues; ${result.gaps.length} incomplete samples. No stability verdict.`)
}
