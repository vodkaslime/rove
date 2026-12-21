import { defineDomain, domainTable, type KvTable } from '@deepseek-ai/dsh-storage-domain'
import { z } from 'zod'
import { isAbsolute } from 'node:path'
import { createHash } from 'node:crypto'
import { TERMINAL_OUTPUT_MAX_BYTES } from '@rove/runtime/terminal-output'

const directory = z.string().min(1).max(8192).refine(path => isAbsolute(path) && !path.includes('\0'))
const ownership = { workspace: directory.optional(), tab: z.string().min(1).max(100).optional(), clientId: z.string().regex(/^[a-zA-Z0-9-]{1,100}$/).optional() }
export type HistoryOwner = { workspace?: string; tab?: string; clientId?: string }
const validOwner = (record: HistoryOwner) => (record.workspace === undefined) === (record.tab === undefined) && (record.clientId === undefined || record.workspace !== undefined)
const outputSchema = z.object({
  ...ownership,
  data: z.string().max(TERMINAL_OUTPUT_MAX_BYTES).refine(data => Buffer.byteLength(data) <= TERMINAL_OUTPUT_MAX_BYTES),
  cols: z.number().int().min(1).max(1000), rows: z.number().int().min(1).max(1000),
  capturedAt: z.iso.datetime(), truncated: z.boolean(),
}).refine(validOwner)
export const outputHistorySpec = defineDomain({ name: 'rove_terminal_output', version: 3, compatibleVersions: [1, 2], layout: 'per-record', invalidRecords: 'backup-and-skip',
  tables: { terminals: domainTable(outputSchema) },
})
export const directoryHistorySpec = defineDomain({ name: 'rove_terminal_directory', version: 4, compatibleVersions: [1, 2, 3], layout: 'per-record', invalidRecords: 'backup-and-skip',
  tables: { terminals: domainTable(z.object({ ...ownership, path: directory, capturedAt: z.iso.datetime(), source: z.literal('powershell').optional() }).refine(validOwner)) },
})

/** Fixed-length, path-safe record name for the original per-record storage provider. */
export const terminalHistoryKey = (workspace: string, tab: string, clientId?: string) => 'workspace-' + createHash('sha256').update(JSON.stringify(clientId ? [workspace, tab, clientId] : [workspace, tab])).digest('hex')

/** Copy before deleting legacy records; a retry retains an already published scoped value. */
export async function adoptTerminalHistory<T extends HistoryOwner>(records: KvTable<string, T>, legacyWorkspace: string): Promise<void> {
  for (const key of records.keys()) {
    const record = records.get(key)!
    if (record.workspace !== undefined) continue
    const scoped = terminalHistoryKey(legacyWorkspace, key)
    if (records.get(scoped) === undefined) await records.put(scoped, { ...record, workspace: legacyWorkspace, tab: key })
    await records.delete(key)
  }
}
