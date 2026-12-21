import fs from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { migrateApplicationData, type ApplicationDataMigrationOptions } from '../../electron/application-data-migration.js'

const input = JSON.parse(fs.readFileSync(process.argv[2]!, 'utf8')) as ApplicationDataMigrationOptions & { phase: string }
const interrupt = () => process.kill(process.pid, 'SIGKILL')
if (input.phase === 'active-moved') {
  const rename = fs.renameSync
  fs.renameSync = (source, target) => {
    rename(source, target)
    if (String(source) === input.dataHome) interrupt()
  }
  syncBuiltinESMExports()
}
await migrateApplicationData({ ...input, hooks: {
  async beforeActivate() { if (input.phase === 'prepared') interrupt() },
  async afterActivate() { if (input.phase === 'staging-activated') interrupt() },
} })
throw new Error('The requested migration interruption did not run')
