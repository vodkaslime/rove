import { createRoveRuntime } from '../dist/index.js'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { SessionSeq, type SessionEvent } from '@deepseek-ai/dsh-session'

declare module '@deepseek-ai/dsh-session' {
  interface SessionEventMap { 'rove/archive-fixture': { literal: string; ordinal: number } }
}

/** Real canonical history with replaced text, attempts and unknown durable plugin records. */
export async function seedConversationEvents(rootDir: string) {
  let runtime = await createRoveRuntime({ rootDir, profile: null })
  const session = runtime.ctx.agent.native().session, id = session.id
  try {
    const before = session.append('user/message', createUserMessage({ content: [{ type: 'text', text: 'hidden cobalt message' }], source: { kind: 'user' } }), { surfaceOp: 'append' })
    session.append('user/message', createUserMessage({ content: [{ type: 'text', text: 'current replacement message' }], source: { kind: 'user' } }),
      { surfaceOp: { op: 'replace', startSeq: before.seq, endSeq: before.seq }, sourceEventSeqs: [before.seq] })
    session.append('assistant/attempt', { turn: 1, step: 1,
      stream: [{ type: 'text-chunks', time0: 0, index: 0, dt: [], texts: ['unpublished violet attempt'] }] })
    await runtime.ctx.agent.rename(id, 'Archive investigation')
    await runtime.dispose()
    runtime = await createRoveRuntime({ rootDir, profile: null })
    const writer = await runtime.ctx.sessionPersistence.open(id, 'write')
    try {
      const snapshot = await writer.read()
      const events: SessionEvent<'rove/archive-fixture'>[] = Array.from({ length: 35 }, (_, ordinal) => ({
        type: 'rove/archive-fixture', seq: SessionSeq(snapshot.events.length + ordinal), time: Date.now(), ignorable: true,
        data: { literal: `orchid archive ${ordinal} ${ordinal === 34 ? '<img src=x onerror=alert(1)>' : 'C:\\project\\"quoted"'}`, ordinal },
      }))
      await writer.append(events); await writer.flush()
      return { id, events }
    } finally { await writer[Symbol.asyncDispose]() }
  } finally { await runtime.dispose() }
}
