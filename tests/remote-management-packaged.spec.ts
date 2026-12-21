import { test } from '@playwright/test'
import { cp, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { remotePluginManagementScenarios } from './remote-plugin-management-scenarios.js'
import { remoteCoreConfigurationScenarios } from './remote-core-configuration-scenarios.js'

const source = process.env.ROVE_TEST_EXECUTABLE
if (!source) throw new Error('Set ROVE_TEST_EXECUTABLE to the packaged desktop or AppImage')
let root: string, executable: string
test.beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'rove-remote-management-packaged-'))
  if (source.endsWith('.AppImage')) {
    executable = join(root, 'Rove.AppImage')
    await cp(resolve(source), executable)
  } else {
    const application = join(root, 'relocated application')
    await cp(dirname(resolve(source)), application, { recursive: true })
    executable = join(application, basename(source))
  }
})
test.afterAll(async () => { if (root) await rm(root, { recursive: true, force: true }) })
remotePluginManagementScenarios(() => executable)
remoteCoreConfigurationScenarios(() => executable)
