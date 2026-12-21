import { readFile, unlink, realpath } from 'node:fs/promises'
import { join, isAbsolute, resolve } from 'node:path'
import { z } from 'zod'
import { dataPath } from './application-data-files.js'
import { encodeSegment } from '@deepseek-ai/dsh-session-persistence-jsonl/format'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'

export const deletionRecordName = 'rove-conversation-deletions.json'
export const deletionRecordSchema = z.object({
  version: z.literal(1),
  transaction: z.string().uuid(),
  sessionIds: z.array(z.string().min(1)),
  pendingDisplayCaches: z.array(z.object({ id: z.string().min(1), workspace: z.string().refine(value => isAbsolute(value) && !value.includes('\0')) })).optional(),
})
export type ConversationDeletionRecord = z.infer<typeof deletionRecordSchema>

/** Retain deleted IDs for legacy-import exclusion and temporary paths for unfinished display cleanup. */
export async function readConversationDeletions(home: string): Promise<ConversationDeletionRecord | undefined> {
  const path = join(home, deletionRecordName)
  const info = await dataPath(path)
  if (!info) return undefined
  if (!info.isFile()) throw new Error('The conversation deletion record is not a file')
  return deletionRecordSchema.parse(JSON.parse(await readFile(path, 'utf8')))
}

/** Retry only exact native display files from the committed deletion, never project/module directories. */
export async function removeDeletedConversationDisplays(home: string): Promise<void> {
  const record = await readConversationDeletions(home)
  if (!record?.pendingDisplayCaches?.length) return
  for (const { id, workspace } of record.pendingDisplayCaches) {
    if (!(await dataPath(workspace))?.isDirectory()) continue
    if (await realpath(workspace) !== resolve(workspace)) throw new Error(`Conversation display cleanup requires its original workspace directory: ${workspace}`)
    const projectHome = join(workspace, '.rove'), directory = join(projectHome, 'sessions')
    if (!(await dataPath(projectHome))?.isDirectory() || !(await dataPath(directory))?.isDirectory()) continue
    const path = join(directory, `${encodeSegment(id)}.jsonl`)
    const info = await dataPath(path)
    if (info) {
      if (!info.isFile()) throw new Error(`Conversation display cache is not a file: ${path}`)
      await unlink(path)
    }
  }
  const { pendingDisplayCaches: _completed, ...retained } = record
  await writeFileAtomic(join(home, deletionRecordName), JSON.stringify(retained) + '\n', { mode: 0o600 })
}
