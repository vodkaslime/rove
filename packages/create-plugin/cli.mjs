#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { createPluginWorkspace } from './create.mjs'
import { migratePluginWorkspace } from './migrate.mjs'
import { checkSdkUpdate, downloadSdkRelease } from './release.mjs'

const usage = 'Usage: rove-create-plugin <new-directory> [--no-install] [--offline]\n       rove-create-plugin upgrade <existing-project> <new-directory> [--offline]\n       rove-create-plugin migrate <legacy-project> <new-directory> [--offline]\n       rove-create-plugin check-updates <existing-project> <release-manifest-url>\n       rove-create-plugin download-sdk <release-manifest-url> <new-directory>\nCreates or upgrades a copy of a plugin workspace, or checks and downloads an SDK release. Existing directories are never overwritten.'
const args = process.argv.slice(2)
const upgrading = args[0] === 'upgrade'
const migrating = upgrading || args[0] === 'migrate'
const checking = args[0] === 'check-updates'
const downloading = args[0] === 'download-sdk'
const releaseCommand = checking || downloading
const positional = args.filter(arg => !arg.startsWith('-'))
const destination = migrating || releaseCommand ? positional[2] : positional[0]
const flags = releaseCommand ? [] : migrating ? ['--offline'] : ['--no-install', '--offline']
if (args.length === 1 && ['--help', '-h'].includes(args[0])) console.log(usage)
else if (!destination || positional.length !== (migrating || releaseCommand ? 3 : 1) || args.some(arg => arg.startsWith('-') && !flags.includes(arg))) {
  console.error(usage)
  process.exitCode = 1
} else {
  const controller = new AbortController()
  const operation = checking ? 'SDK update check' : downloading ? 'SDK download' : upgrading ? 'SDK upgrade' : migrating ? 'Workspace migration' : 'Workspace creation'
  const interrupt = () => controller.abort(new Error(`${operation} cancelled`))
  process.once('SIGINT', interrupt)
  process.once('SIGTERM', interrupt)
  try {
    const distribution = fileURLToPath(new URL('.', import.meta.url))
    const options = { install: !args.includes('--no-install'), offline: args.includes('--offline'), signal: controller.signal }
    if (checking) console.log(JSON.stringify(await checkSdkUpdate(positional[1], positional[2], options), null, 2))
    else if (downloading) console.log(JSON.stringify(await downloadSdkRelease(positional[1], destination, options), null, 2))
    else if (migrating) await migratePluginWorkspace(distribution, positional[1], destination, { ...options, upgrade: upgrading })
    else await createPluginWorkspace(distribution, destination, options)
  } catch (error) {
    console.error(controller.signal.aborted ? `${operation} cancelled. ${error.message}` : error.message)
    process.exitCode = controller.signal.aborted ? 130 : 1
  } finally {
    process.removeListener('SIGINT', interrupt)
    process.removeListener('SIGTERM', interrupt)
  }
}
