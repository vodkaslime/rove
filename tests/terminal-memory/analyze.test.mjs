import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { test } from 'node:test'
import { analyze } from './analyze.mjs'

function fixture() {
  const owned = [{ pid: 100, startTimeTicks: '10', role: 'desktop-main' },
    ...Array.from({ length: 4 }, (_, index) => ({ pid: 200 + index, startTimeTicks: `${20 + index}`, role: `producer-${index}` }))]
  const samples = Array.from({ length: 71 }, (_, index) => {
    const elapsedMs = index * 30_000, minutes = elapsedMs / 60_000
    const row = (pid, startTimeTicks, pssKiB, parentPid = 100) => ({ pid, parentPid, startTimeTicks,
      identity: `boot:${pid}:${startTimeTicks}`, command: 'worker', executable: '/node', arguments: [],
      rssKiB: pssKiB + 50, pssKiB, privateKiB: pssKiB - 10, swapPssKiB: 0 })
    const main = row(100, '10', index < 10 ? 10_000 : 100 + 2 * minutes, 1)
    const host = row(101, '11', index < 10 ? 20_000 : 300 + 8 * minutes)
    host.arguments = ['/node', '/profile/node_modules/@rove/harness-desktop/lib/host.js']
    const processes = [main, host, ...owned.slice(1).map(owner => row(owner.pid, owner.startTimeTicks, 20, 101))]
    const total = field => processes.reduce((sum, row) => sum + row[field], 0)
    return { elapsedMs, phase: index < 10 ? 'warmup' : 'measurement',
      memory: { rootPid: 100, bootId: 'boot', complete: true, unavailable: [], processes,
        summedPssKiB: total('pssKiB'), summedPrivateKiB: total('privateKiB'), summedRssKiB: total('rssKiB'), summedSwapPssKiB: 0 },
      electron: [{ pid: 100, type: 'Browser' }], mainMemory: { heapUsed: 1024, heapTotal: 2048, external: 512, arrayBuffers: 0 },
      progress: owned.slice(1).map(owner => ({ pid: owner.pid, sequence: index + 1, bytes: (index + 1) * 1000, stopped: false })) }
  })
  return { status: 'collected-awaiting-analysis', expectedVersion: 'test', launch: { pid: 100, version: 'test' },
    minutes: 30, warmupMinutes: 5, measuredDurationMs: 1_800_000, settings: { terminals: 4 },
    owned, samples, cleanup: true, modelRequests: 0, mainFrameNavigations: 0 }
}

test('post-warm-up trends preserve attribution and disjoint window means', () => {
  const result = analyze(fixture())
  assert.deepEqual(result.issues, [])
  assert.deepEqual(result.counts, { samples: 71, warmup: 10, measured: 61, completeMeasured: 61 })
  assert.equal(result.interval.satisfiesDefaultDurations, true)
  assert.equal(result.totalMetrics.pssKiB.slopeKiBPerMinute, 10)
  assert.equal(result.totalMetrics.pssKiB.finalTenMinutes.slopeKiBPerMinute, 10)
  assert.equal(result.totalMetrics.pssKiB.windowMeanChangeKiB, 255)
  const host = result.processes.find(row => row.roles.includes('Node Host'))
  assert.ok(Math.abs(host.metrics.pssKiB.slopeKiBPerMinute - 8) < 1e-10)
  assert.equal(host.metrics.pssKiB.maxKiB, 580)
  assert.deepEqual(host.parentIdentities, ['boot:100:10'])
  assert.equal(result.mainHeap.heapUsed.firstKiB, 1)
  assert.equal(Object.hasOwn(result, 'passed'), false)
})

test('slopes use elapsed time instead of assuming a sample cadence', () => {
  const report = fixture()
  report.samples = report.samples.filter((_, index) => index % 7 !== 3)
  const result = analyze(report)
  assert.equal(result.totalMetrics.pssKiB.slopeKiBPerMinute, 10)
  assert.equal(result.processes.find(row => row.pid === 101).metrics.privateKiB.slopeKiBPerMinute, 8)
})

test('missing observations are excluded from totals and never turn into zero-valued process samples', () => {
  const report = fixture(), memory = report.samples[30].memory
  const removed = memory.processes.splice(1, 1)[0]
  memory.complete = false
  memory.unavailable = [{ pid: removed.pid, startTimeTicks: removed.startTimeTicks, reason: 'Exited during read' }]
  for (const [field, total] of [['pssKiB', 'summedPssKiB'], ['privateKiB', 'summedPrivateKiB'], ['rssKiB', 'summedRssKiB']]) memory[total] -= removed[field]
  report.status = 'collected-with-gaps-awaiting-analysis'
  const result = analyze(report), host = result.processes.find(row => row.pid === 101)
  assert.deepEqual(result.issues, [])
  assert.equal(result.gaps.length, 1)
  assert.equal(result.counts.completeMeasured, 60)
  assert.equal(result.totalMetrics.pssKiB.samples, 60)
  assert.equal(host.measurementSamples, 60)
  assert.deepEqual(host.missingMeasurementElapsedMs, [900_000])
  assert.ok(Math.abs(host.metrics.pssKiB.slopeKiBPerMinute - 8) < 1e-10)
})

test('reused numeric PIDs remain distinct series and changed owned identities are reported', () => {
  const report = fixture()
  for (const sample of report.samples.slice(40)) {
    const host = sample.memory.processes.find(row => row.pid === 101)
    host.startTimeTicks = '99'; host.identity = 'boot:101:99'
  }
  const result = analyze(report)
  assert.deepEqual(result.reusedPids, [{ pid: 101, identities: ['boot:101:11', 'boot:101:99'] }])
  assert.equal(result.processes.filter(row => row.pid === 101).length, 2)
  report.owned.push({ pid: 101, startTimeTicks: '11', role: 'host' })
  assert.ok(analyze(report).issues.some(issue => issue.includes('missing owned identity host:101:11')))
})

test('partial collection, corrupt sums and invalid progress cannot imply a completed investigation', () => {
  const report = fixture()
  report.status = 'running'; report.samples = report.samples.slice(0, 15)
  delete report.measuredDurationMs; delete report.cleanup; delete report.modelRequests
  const partial = analyze(report)
  assert.equal(partial.collected, false)
  assert.equal(partial.interval.completeDuration, false)
  assert.equal(partial.totalMetrics.pssKiB.firstFiveMinutes, null)
  assert.equal(partial.cleanup, null)
  report.samples[12].memory.summedPssKiB++
  report.samples[12].progress[0].bytes = 1
  assert.equal(analyze(report).issues.length, 2)
  delete report.samples[12].memory.processes[0].pssKiB
  assert.throws(() => analyze(report), /missing or invalid pssKiB/)
})

test('CLI retains source hashes and refuses to overwrite evidence', async () => {
  const root = await mkdtemp(join(tmpdir(), 'rove-memory-analysis-'))
  try {
    const source = join(root, 'report.json'), output = join(root, 'analysis.json')
    const bytes = JSON.stringify(fixture())
    await writeFile(source, bytes)
    const run = destination => spawnSync(process.execPath, ['tests/terminal-memory/analyze.mjs', source, destination], { encoding: 'utf8' })
    assert.equal(run(output).status, 0)
    const result = JSON.parse(await readFile(output, 'utf8'))
    assert.match(result.reportSha256, /^[a-f0-9]{64}$/)
    assert.match(result.analyzerSha256, /^[a-f0-9]{64}$/)
    assert.notEqual(run(output).status, 0)
    assert.notEqual(run(source).status, 0)
    assert.equal(await readFile(source, 'utf8'), bytes)
  } finally { await rm(root, { recursive: true, force: true }) }
})
