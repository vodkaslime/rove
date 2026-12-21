/** Add application-owned profile controls to the original desktop management page. */
export function profileEditorUi(name, content) {
  if (name === 'plugin-manager.html') return content
    .replace('<button id="refresh" class="quiet" type="button"></button>', '<div class="manager-actions"><button id="refresh" class="quiet" type="button"></button><button id="open-core-profile" class="quiet" type="button">Core configuration</button></div>')
    .replace('    </main>', `      <section id="core-profile" aria-labelledby="core-profile-heading">
        <h2 id="core-profile-heading">Core configuration</h2>
        <p>Advanced YAML overrides for this Host. Changes apply to all its workspaces. Applying checks the configuration and restarts the workspace, closing terminals and discarding temporary plugins.</p>
        <p id="profile-path"></p>
        <label for="profile-source">Core configuration YAML</label>
        <textarea id="profile-source" spellcheck="false" autocomplete="off" rows="12" disabled aria-describedby="profile-help"></textarea>
        <p id="profile-help">Use a YAML patch list. An empty list (<code>[]</code>) uses bundle defaults. Edit <code>config</code> to replace a row’s configuration; disable and insert rows to replace a provider. Drafts remain while Rove is open.</p>
        <p id="profile-state" aria-live="polite"></p>
        <div id="profile-error" role="alert" hidden><p id="profile-error-summary"></p><details><summary>Error details</summary><pre id="profile-error-details" tabindex="0"></pre></details></div>
        <div class="profile-actions"><button id="profile-apply" type="button" disabled>Apply and restart</button><button id="profile-reload" class="quiet" type="button">Reload saved configuration</button></div>
        <div id="profile-discard-confirm" hidden><p>Discard your unsaved edits and load the saved configuration?</p><div class="profile-actions"><button id="profile-keep" class="quiet" type="button">Keep editing</button><button id="profile-discard" type="button">Discard edits and reload</button></div></div>
      </section>
    </main>`)
  if (name === 'plugin-manager.css') return content + `
#description { white-space: pre-line; overflow-wrap: anywhere; }
#core-profile { border-top: 1px solid ButtonBorder; padding-top: 20px; }
#core-profile p { line-height: 1.5; }
#profile-path { font-family: monospace; overflow-wrap: anywhere; font-size: 0.8rem; color: GrayText; }
#profile-source { box-sizing: border-box; width: 100%; min-height: 200px; resize: vertical; margin-top: 8px; padding: 12px; font: 13px/1.6 monospace; color: FieldText; background: Field; border: 1px solid ButtonBorder; border-radius: 6px; tab-size: 2; }
#profile-source:focus-visible { outline: 2px solid Highlight; outline-offset: 2px; }
#profile-help { font-size: 0.85rem; color: GrayText; }
#profile-error { white-space: pre-wrap; overflow-wrap: anywhere; }
#profile-error-details { max-height: 180px; overflow: auto; font-size: 0.8rem; white-space: pre-wrap; }
#profile-error details { margin-bottom: 16px; }
.profile-actions { display: flex; gap: 10px; flex-wrap: wrap; }
.manager-actions { display: flex; flex-direction: column; gap: 8px; flex-shrink: 0; }
`
  if (name !== 'plugin-manager.js') return content
  const anchor = "  await load(messages.loadingPlugins, '')"
  if (content.split(anchor).length !== 2) throw new Error('Missing profile editor UI anchor')
  content = content.replace("button:not([data-progress-action]), input'", "button:not([data-progress-action]), input, textarea'")
    .replace('control.disabled = localBusy || observedBusy\n', 'control.disabled = localBusy || observedBusy\n    refreshProfileControls()\n')
    .replace('          if (!observedBusy) await render()', "          if (!observedBusy) await render()\n          if (next.phase === 'completed' && next.operation === 'Apply core configuration') await readProfile()")
    .replace('        progressPhase.textContent = phases[next.phase]', "        const profileOperation = next.operation === 'Apply core configuration'\n        const phaseLabel = profileOperation && next.phase === 'installing' ? 'Preparing the saved dependency graph' : phases[next.phase]\n        progressPhase.textContent = phaseLabel")
    .replace("progressHint.textContent = observedBusy ? 'Package downloads", "progressHint.textContent = profileOperation ? (observedBusy ? 'Checking the saved dependencies and configuration.' : next.phase === 'failed' ? 'Correct the configuration below and apply again. Your draft is retained.' : 'The updated workspace is ready.') : observedBusy ? 'Package downloads")
    .replace("next.operation + ' — ' + phases[next.phase]", "next.operation + ' — ' + phaseLabel")
    .replace("next.phase === 'failed' ? next.error : messages.operationComplete", "next.phase === 'failed' ? errorSummary(next.error) : messages.operationComplete")
    .replaceAll('status.textContent = error instanceof Error ? error.message : String(error)', 'status.textContent = errorSummary(error)')
  return content.replace(anchor, String.raw`
  const profileEnabled = locale.capabilities?.coreProfile !== false
  document.querySelector('#core-profile').hidden = !profileEnabled
  document.querySelector('#open-core-profile').hidden = !profileEnabled
  const profileSource = document.querySelector('#profile-source')
  const profileApply = document.querySelector('#profile-apply')
  const profileReload = document.querySelector('#profile-reload')
  const profileState = document.querySelector('#profile-state')
  const profileError = document.querySelector('#profile-error')
  const discardConfirm = document.querySelector('#profile-discard-confirm')
  let profileSnapshot
  let draftWrites = Promise.resolve()
  let editSequence = 0

  function errorSummary(error) {
    const detail = error instanceof Error ? error.message : String(error)
    return detail.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '').split(/\n\s+at\s/)[0]
  }

  function refreshProfileControls() {
    if (!profileEnabled) return
    const busy = localBusy || observedBusy
    profileSource.disabled = busy || !profileSnapshot
    profileApply.disabled = busy || !profileSnapshot || profileSource.value === profileSnapshot.source
    profileState.textContent = !profileSnapshot ? 'Configuration is not loaded.'
      : profileSource.value === profileSnapshot.source ? 'Matches the loaded configuration.' : 'Unsaved changes.'
  }
  function profileFailure(error) {
    profileError.hidden = false
    document.querySelector('#profile-error-summary').textContent = errorSummary(error)
    document.querySelector('#profile-error-details').textContent = error instanceof Error ? error.message : String(error)
  }
  function adoptProfile(snapshot) {
    profileSnapshot = snapshot
    profileSource.value = snapshot.draft
    document.querySelector('#profile-path').textContent = snapshot.path
    profileError.hidden = true
    discardConfirm.hidden = true
    refreshControls()
  }
  async function readProfile() {
    const sequence = editSequence
    try {
      const snapshot = await api.profile.read()
      if (!disposed && sequence === editSequence) adoptProfile(snapshot)
    } catch (error) { profileFailure(error) }
  }
  async function reloadProfile() {
    await run(async () => {
      try { await draftWrites.catch(() => { /* Explicit reload also recovers a failed draft write. */ }); adoptProfile(await api.profile.reload()) }
      catch (error) { profileFailure(error); throw error }
    }, 'Loading saved core configuration…')
  }
  if (profileEnabled) {
  profileSource.addEventListener('input', () => {
    editSequence++
    const revision = profileSnapshot.revision
    const source = profileSource.value
    profileError.hidden = true
    draftWrites = api.profile.edit(revision, source)
    void draftWrites.catch(profileFailure)
    refreshControls()
  })
  profileApply.addEventListener('click', () => void run(async () => {
    try {
      await draftWrites
      adoptProfile(await api.profile.apply(profileSnapshot.revision, profileSource.value))
      profileState.textContent = 'Configuration applied. The workspace has restarted.'
    } catch (error) { profileFailure(error); throw error }
  }, 'Applying core configuration…'))
  profileReload.addEventListener('click', () => {
    if (profileSnapshot && profileSource.value !== profileSnapshot.source) {
      discardConfirm.hidden = false
      document.querySelector('#profile-keep').focus()
    } else void reloadProfile()
  })
  document.querySelector('#profile-keep').addEventListener('click', () => { discardConfirm.hidden = true; profileSource.focus() })
  document.querySelector('#profile-discard').addEventListener('click', () => void reloadProfile())
  document.querySelector('#open-core-profile').addEventListener('click', () => {
    document.querySelector('#core-profile').scrollIntoView({ block: 'start' })
    profileSource.focus({ preventScroll: true })
  })
  }

` + anchor + '\n  if (profileEnabled) await readProfile()')
}
