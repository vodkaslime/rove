import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'
import { parseMemory, parseStat, processMemory } from './proc-memory.mjs'

test('process identities retain kernel tick precision and unusual command names', () => {
  const fields = ['S', '41', ...Array(17).fill('0'), '9007199254740993', '0']
  assert.deepEqual(parseStat(`42 (worker ) name) ${fields.join(' ')}`), {
    pid: 42, parentPid: 41, command: 'worker ) name', state: 'S', startTimeTicks: '9007199254740993',
  })
  assert.throws(() => parseStat('42 (incomplete) S 1'), /Invalid Linux process stat/)
})

test('memory reports distinguish proportional, private and shared accounting and reject omissions', () => {
  const fixture = 'Rss: 200 kB\nPss: 120 kB\nPrivate_Clean: 30 kB\nPrivate_Dirty: 50 kB\nPrivate_Hugetlb: 0 kB\nSwap: 8 kB\nSwapPss: 4 kB\n'
  assert.deepEqual(parseMemory(fixture), { rssKiB: 200, pssKiB: 120, privateKiB: 80, privateHugeKiB: 0, swapKiB: 8, swapPssKiB: 4 })
  assert.throws(() => parseMemory(fixture.replace('Pss: 120 kB\n', '')), /Missing smaps_rollup field: Pss/)
})

test('real owned child memory carries its kernel identity and disappears after exit', { skip: process.platform !== 'linux' }, async () => {
  const child = spawn(process.execPath, ['-e', 'process.stdout.write("ready\\n"); setInterval(() => {}, 1000)'], { stdio: ['ignore', 'pipe', 'pipe'] })
  const exited = once(child, 'exit')
  try {
    await once(child.stdout, 'data')
    const identity = parseStat(await readFile(`/proc/${child.pid}/stat`, 'utf8'))
    const snapshot = await processMemory(process.pid)
    const row = snapshot.processes.find(row => row.pid === child.pid)
    assert.ok(row)
    assert.equal(row.startTimeTicks, identity.startTimeTicks)
    assert.equal(row.parentPid, process.pid)
    assert.ok(row.pssKiB > 0 && row.privateKiB > 0 && row.rssKiB >= row.pssKiB)
    assert.equal(row.identity, `${snapshot.bootId}:${child.pid}:${identity.startTimeTicks}`)
    assert.equal(snapshot.summedPssKiB, snapshot.processes.reduce((sum, process) => sum + process.pssKiB, 0))
    child.kill('SIGTERM'); await exited
    assert.ok(!(await processMemory(process.pid)).processes.some(process => process.identity === row.identity))
  } finally {
    if (child.exitCode === null && child.signalCode === null) { child.kill('SIGTERM'); await exited }
  }
})
