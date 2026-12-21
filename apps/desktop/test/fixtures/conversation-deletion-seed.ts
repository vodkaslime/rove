import { SessionId, SessionSeq, SessionLogOffset, SESSION_FORMAT_VERSION } from '@deepseek-ai/dsh-session'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { openApplicationData } from '@rove/runtime/application-data'

/** Seed original canonical logs before Electron opens their providers. */
export async function seedDeletionFamily(home: string, workspace: string, parent: string, child: string, branch: string, other: string) {
  const ctx = await openApplicationData(home)
  try {
    for (const id of [parent, child, branch, other]) {
      const writer = await ctx.sessionPersistence.create({ version: SESSION_FORMAT_VERSION, id: SessionId(id), cwd: workspace, createdAt: Date.now(),
        isSeeded: id === branch, ...(id === child ? { origin: 'subagent' as const, parentSession: SessionId(parent) } : id === branch ? { parentSession: SessionId(parent) } : {}) },
      id === branch ? { inheritedEventCount: SessionLogOffset(1) } : undefined)
      try {
        await writer.append([{ seq: SessionSeq(0), time: Date.now(), type: 'user/message', surfaceOp: 'append',
          data: createUserMessage({ content: [{ type: 'text', text: `History ${id} uniquedeletionword` }], source: { kind: 'user' } }) },
        ...(id === branch ? [{ seq: SessionSeq(1), time: Date.now(), type: 'session/end-seed' as const, data: { inherited: true as const } }] : [])])
      } finally { await writer.close() }
    }
  } finally { await ctx.fiber.dispose() }
}
