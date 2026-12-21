import { nativeTranslate as t } from './i18n.js'
import { createRoot, type Root } from 'react-dom/client'
import { prepareClient } from './client-runtime.js'
import { WorkspaceControl, WorkspaceTransition } from './WorkspacesPane.js'
import { AppWebEntry } from '../../../../vendor/harness-browser/boot.js'
import './styles.css'
import './workbench.css'
import './module-library.css'
import { StartupDetails, SetupProgress, StartupPluginRepair } from './StartupProgress.js'
import type { PackageProgressSnapshot } from '../../electron/package-progress.js'
import { ConnectionControl, RemoteRecovery } from './ConnectionControl.js'
import { errorText } from '../../electron/native-error.js'

declare module '@deepseek-ai/cordis' {
  interface Events { 'rove/client-flush'(): void | Promise<void>; 'rove/client-closing'(): void | Promise<void> }
}

function bootError(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const detail = error instanceof AggregateError ? error.errors.map(bootError).join('\n') : error.cause === undefined ? '' : bootError(error.cause)
  if (detail && error.message.includes(detail)) return error.message
  return [error.message, detail].filter(Boolean).join('\n')
}

const container = document.getElementById('root')!
let root: Root | undefined
let closing = false
let draining: Promise<void> | undefined
let progress: PackageProgressSnapshot | null = null
// Original seed extraction can occupy the native event loop. Paint the
// original boot page before the first status IPC, then keep it until mount.
// Constructing the entry draws the page; only run() starts the Client kernel.
let entry: AppWebEntry | undefined = new AppWebEntry(container)
const dispose = async () => {
  try { await entry?.ctx?.get('cordisInspect')?.dispose() }
  finally { await entry?.dispose() }
}
const starting = (async () => {
  try {
    // Native setup can outlive a page reload. Read its current operation before
    // asking the original kernel for any Host-owned bootstrap resources.
    while (!closing) {
      const state = await window.rove.client.startup()
      if (closing) return
      progress = state.progress
      if (progress?.setup) {
        // Only an actual install/update needs native controls and output.
        await entry?.dispose()
        entry = undefined
        if (closing) return
        root ??= createRoot(container)
        root.render(<SetupProgress progress={progress} stopping={state.stopping} />)
      }
      if (!state.pending && !state.stopping) break
      await new Promise(resolve => setTimeout(resolve, 250))
    }
    if (closing) return
    root?.unmount()
    root = undefined
    // Ordinary launches retain the same page. Installation releases its
    // controls before the original entry resumes normal workspace startup.
    entry ??= new AppWebEntry(container)
    await prepareClient()
    if (closing) return
    await entry.run()
    if (entry.failure) throw entry.failure
  } catch (error) {
    await dispose()
    throw error
  }
})()
window.rove.client.onStopping(() => draining ??= (async () => {
  // Cordis disposes sibling providers concurrently. Give their owners an
  // awaited persistence opportunity before teardown can withdraw Remote RPC.
  const wasInert = container.inert
  container.inert = true
  try { await entry?.ctx?.parallel('rove/client-flush') }
  catch (error) { container.inert = wasInert; draining = undefined; throw error }
  closing = true
  // Persistence guards have accepted closure. Give domain owners their final
  // awaited handoff before kernel disposal withdraws the original Remote carrier.
  try { await entry?.ctx?.parallel('rove/client-closing') }
  catch (error) { console.error('Client closing handoff:', error) }
  root?.unmount()
  root = undefined
  // Native shutdown drains the original kernel before its Host transport closes.
  await starting.catch(() => undefined)
  await dispose()
})())
void starting.catch(error => {
  if (closing) return
  const detail = bootError(error)
  root ??= createRoot(container)
  root.render(<main className={`boot-screen ${window.rove.connections.remote ? 'remote-recovery' : 'boot-failure'}`}>
    <WorkspaceTransition />
    {window.rove.connections.remote ? <>
      <RemoteRecovery />
      <details><summary>{t("Connection details")}</summary><pre>{detail}</pre></details>
    </> : <>
    <h1>{t("Rove could not start")}</h1>
    <div className="startup-error" role="alert">
      <p>{errorText(error).split('\n')[0]}</p>
      <details><summary>{t("Error details")}</summary><pre aria-label={t("Startup error")}>{detail}</pre></details>
    </div>
    <p className="startup-hint">{t("If you changed a plugin or its configuration, correct it before retrying. You can also open another workspace.")}</p>
    <div className="startup-actions">
      <button onClick={() => window.rove.client.retry()}>{t("Retry")}</button>
      <button onClick={() => window.rove.client.retry(true)}>{t("Retry with a new conversation")}</button>
      <StartupPluginRepair />
      <WorkspaceControl />
      <ConnectionControl />
    </div>
    <StartupDetails progress={progress} />
    </>}
  </main>)
})

