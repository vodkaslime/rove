import { readFile, readdir, readlink } from 'node:fs/promises'

/** Linux stat identity; comm can contain spaces and closing parentheses. */
export function parseStat(text) {
  const end = text.lastIndexOf(')'), start = text.indexOf('(')
  const fields = text.slice(end + 2).trim().split(/\s+/)
  const pid = Number(text.slice(0, start).trim()), parentPid = Number(fields[1])
  const startTimeTicks = fields[19]
  if (start < 1 || end <= start || !Number.isInteger(pid) || pid <= 0 ||
      !Number.isInteger(parentPid) || parentPid < 0 || !/^\d+$/.test(startTimeTicks ?? '')) {
    throw new Error('Invalid Linux process stat')
  }
  return { pid, parentPid, command: text.slice(start + 1, end), state: fields[0], startTimeTicks }
}

/** Require proportional and private memory instead of treating missing fields as zero. */
export function parseMemory(text) {
  const values = Object.fromEntries([...text.matchAll(/^(\w+):\s+(\d+) kB$/gm)].map(([, name, value]) => [name, Number(value)]))
  for (const key of ['Rss', 'Pss', 'Private_Clean', 'Private_Dirty', 'Swap', 'SwapPss']) {
    if (!Object.hasOwn(values, key)) throw new Error(`Missing smaps_rollup field: ${key}`)
  }
  return { rssKiB: values.Rss, pssKiB: values.Pss,
    privateKiB: values.Private_Clean + values.Private_Dirty,
    privateHugeKiB: values.Private_Hugetlb ?? null, swapKiB: values.Swap, swapPssKiB: values.SwapPss }
}

const sameProcess = (a, b) => a.pid === b.pid && a.startTimeTicks === b.startTimeTicks

/** Sample the owned desktop tree, retaining identity checks and incomplete observations. */
export async function processMemory(rootPid) {
  const startedAt = new Date().toISOString(), before = new Map(), unavailable = []
  const bootId = (await readFile('/proc/sys/kernel/random/boot_id', 'utf8')).trim()
  const rootBefore = parseStat(await readFile(`/proc/${rootPid}/stat`, 'utf8'))
  for (const entry of await readdir('/proc')) {
    if (!/^\d+$/.test(entry)) continue
    try { const row = parseStat(await readFile(`/proc/${entry}/stat`, 'utf8')); before.set(row.pid, row) }
    catch (error) {
      if (error.code !== 'ENOENT' && error.code !== 'ESRCH') throw error
    }
  }
  if (!before.has(rootPid) || !sameProcess(rootBefore, before.get(rootPid))) throw new Error('Desktop process changed during enumeration')
  const descendants = new Set([rootPid])
  let previousSize = 0
  while (previousSize !== descendants.size) {
    previousSize = descendants.size
    for (const row of before.values()) if (descendants.has(row.parentPid)) descendants.add(row.pid)
  }
  const processes = []
  for (const pid of descendants) {
    const initial = before.get(pid)
    try {
      const current = parseStat(await readFile(`/proc/${pid}/stat`, 'utf8'))
      if (!sameProcess(initial, current)) throw new Error('Process identity changed before sampling')
      const memory = parseMemory(await readFile(`/proc/${pid}/smaps_rollup`, 'utf8'))
      const executable = await readlink(`/proc/${pid}/exe`)
      // Only test-owned descendants are recorded; environment variables are never read.
      const arguments_ = (await readFile(`/proc/${pid}/cmdline`, 'utf8')).split('\0').filter(Boolean)
      const after = parseStat(await readFile(`/proc/${pid}/stat`, 'utf8'))
      if (!sameProcess(current, after)) throw new Error('Process identity changed during sampling')
      processes.push({ ...after, identity: `${bootId}:${pid}:${after.startTimeTicks}`, executable, arguments: arguments_, ...memory })
    } catch (error) {
      unavailable.push({ pid, startTimeTicks: initial.startTimeTicks, reason: String(error), code: error.code ?? null })
    }
  }
  const rootAfter = parseStat(await readFile(`/proc/${rootPid}/stat`, 'utf8'))
  if (!sameProcess(rootBefore, rootAfter)) throw new Error('Desktop process changed during sampling')
  if (!processes.some(row => row.pid === rootPid)) throw new Error('Desktop memory observation is unavailable')
  const total = field => processes.reduce((sum, row) => sum + row[field], 0)
  return { startedAt, finishedAt: new Date().toISOString(), bootId, rootPid, complete: unavailable.length === 0,
    processes, unavailable, summedRssKiB: total('rssKiB'), summedPssKiB: total('pssKiB'),
    summedPrivateKiB: total('privateKiB'), summedSwapPssKiB: total('swapPssKiB'),
    scope: 'Sequential /proc snapshot of observed descendants; new or reparented processes can fall outside this observation. RSS double-counts shared pages; totals exclude unavailable entries.' }
}
