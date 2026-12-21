import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { deleteConversationHistory } from '../../electron/conversation-deletion.js'

const input = JSON.parse(fs.readFileSync(process.argv[2]!, 'utf8')) as Parameters<typeof deleteConversationHistory>[0] & { phase: string }
const interrupt = () => process.kill(process.pid, 'SIGKILL')
if (input.phase === 'active-moved') {
  const rename = fs.renameSync
  fs.renameSync = (source, target) => {
    rename(source, target)
    if (String(source) === input.dataHome) interrupt()
  }
  syncBuiltinESMExports()
}
await deleteConversationHistory({ ...input, hooks: {
  async beforeActivate() { if (input.phase === 'prepared') interrupt() },
  async afterActivate() { if (input.phase === 'staging-activated') interrupt() },
} })
throw new Error('The requested deletion interruption did not run')
