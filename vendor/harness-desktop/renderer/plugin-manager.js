const api = window.dshDesktop

async function main() {
  let locale = await api.locale()
  let messages = { ...locale.messages, ...locale.rove }
  const message = (key, values = {}) => (messages[key] ?? key).replaceAll(/\{([^{}]+)\}/gu, (placeholder, name) => values[name] ?? placeholder)
  function applyLocale() {
  document.documentElement.lang = locale.id
  document.querySelector('#page-title').textContent = messages.pluginManagerTitle
  document.querySelector('#title').textContent = messages.pluginManagerTitle
  document.querySelector('#description').textContent = messages.pluginManagerDescription
  document.querySelector('#refresh').textContent = messages.refresh
  document.querySelector('#package-label').textContent = messages.npmPackage
  document.querySelector('#install').textContent = messages.install
  document.querySelector('#installed-heading').textContent = messages.installed
  document.querySelector('#empty').textContent = messages.noPlugins
    const copy = {"#open-core-profile":"Core configuration","#install-archive":"Install from file…",".archive-help":"Choose a plugin .tgz package to install or replace a local plugin. The app keeps its own copy.","#progress-details summary":"Package manager output","#copy-progress":"Copy details","#core-profile-heading":"Core configuration","#core-profile > p:not([id])":"Advanced YAML overrides for this Host. Changes apply to all its workspaces. Applying checks the configuration and restarts the workspace, closing terminals and discarding temporary plugins.","label[for=\"profile-source\"]":"Core configuration YAML","#profile-help":"Use a YAML patch list. An empty list ([]) uses bundle defaults. Edit config to replace a row’s configuration; disable and insert rows to replace a provider. Drafts remain while Rove is open.","#profile-error summary":"Error details","#profile-apply":"Apply and restart","#profile-reload":"Reload saved configuration","#profile-discard-confirm > p":"Discard your unsaved edits and load the saved configuration?","#profile-keep":"Keep editing","#profile-discard":"Discard edits and reload"}
    for (const [selector, key] of Object.entries(copy)) document.querySelector(selector).textContent = message(key)
    document.querySelector('#package-progress').setAttribute('aria-label', message('Package operation'))
    document.querySelector('#progress-bar').setAttribute('aria-label', message('Package operation in progress'))
    document.querySelector('#progress-output').setAttribute('aria-label', message('Package manager output'))
  }
  applyLocale()

  const list = document.querySelector('#plugins')
  const empty = document.querySelector('#empty')
  const status = document.querySelector('#status')
  const form = document.querySelector('#install-form')
  const input = document.querySelector('#package-spec')
  const refresh = document.querySelector('#refresh')
  let localBusy = false
  let observedBusy = false
  let previousPhase
  let localeChanged = false
  let disposed = false
  let pollTimer
  const progress = document.querySelector('#package-progress')
  const progressTitle = document.querySelector('#progress-title')
  const progressPhase = document.querySelector('#progress-phase')
  const progressTime = document.querySelector('#progress-time')
  const progressBar = document.querySelector('#progress-bar')
  const progressOutput = document.querySelector('#progress-output')
  const progressDetails = document.querySelector('#progress-details')
  const progressHint = document.querySelector('#progress-hint')
  const progressError = document.querySelector('#progress-read-error')
  const copyProgress = document.querySelector('#copy-progress')
  const phases = { preparing: 'Preparing packages', installing: 'Downloading and installing packages',
    checking: 'Checking the updated workspace', activating: 'Activating the update',
    restarting: 'Restarting the workspace', completed: 'Completed', failed: 'Failed' }

  function refreshControls() {
    for (const control of document.querySelectorAll('button:not([data-progress-action]), input, textarea')) control.disabled = localBusy || observedBusy
    refreshProfileControls()
  }
  copyProgress.addEventListener('click', async () => {
    copyProgress.disabled = true
    try { await api.plugins.copyProgress(); progressHint.textContent = message("Copied package operation details.") }
    catch (error) { progressHint.textContent = String(error) }
    finally { copyProgress.disabled = false }
  })
  async function pollProgress() {
    try {
      const next = await api.plugins.progress()
      if (disposed) return
      progressError.hidden = true
      progress.hidden = next === null
      observedBusy = Boolean(next && !next.finishedAt)
      refreshControls()
      if (next) {
        progress.dataset.phase = next.phase
        const operationLabel = next.message ? message(next.message.key, next.message.values) : message(next.operation)
        progressTitle.textContent = operationLabel
        const profileOperation = next.operation === 'Apply core configuration'
        const phaseLabel = profileOperation && next.phase === 'installing' ? message("Preparing the saved dependency graph") : message(phases[next.phase])
        progressPhase.textContent = phaseLabel
        const elapsed = Math.max(0, Math.floor(((next.finishedAt ?? Date.now()) - next.startedAt) / 1000))
        progressTime.textContent = message("Elapsed: ") + Math.floor(elapsed / 60) + 'm ' + (elapsed % 60) + 's'
        progressBar.hidden = !observedBusy
        if (progressOutput.textContent !== next.output) {
          const follow = progressOutput.scrollHeight - progressOutput.scrollTop - progressOutput.clientHeight < 24
          progressOutput.textContent = next.output || message("Waiting for package-manager output…")
          if (follow) progressOutput.scrollTop = progressOutput.scrollHeight
        }
        if (previousPhase !== next.phase || localeChanged) {
          progressHint.textContent = profileOperation ? (observedBusy ? message("Checking the saved dependencies and configuration.") : next.phase === 'failed' ? message("Correct the configuration below and apply again. Your draft is retained.") : message("The updated workspace is ready.")) : observedBusy ? message("Package downloads may retry. The output below shows their progress.")
            : next.phase === 'failed' ? message("Review the output, then retry the package action above. Refresh checks the installed versions.")
            : message("The updated workspace is ready.")
          if (next.phase === 'failed') progressDetails.open = true
          if (previousPhase !== next.phase && !observedBusy) await render()
          if (previousPhase !== next.phase && next.phase === 'completed' && next.operation === 'Apply core configuration') await readProfile()
        }
        if (observedBusy || previousPhase !== next.phase || localeChanged) status.textContent = observedBusy ? operationLabel + ' — ' + phaseLabel
          : next.phase === 'failed' ? errorSummary(next.error) : messages.operationComplete
        previousPhase = next.phase
        localeChanged = false
      }
    } catch (error) {
      if (!disposed) { progressError.hidden = false; progressError.textContent = message("Could not read package progress. Retrying… ") + String(error) }
    } finally {
      if (!disposed) pollTimer = setTimeout(pollProgress, 500)
    }
  }
  window.addEventListener('pagehide', () => { disposed = true; clearTimeout(pollTimer) }, { once: true })


  function setBusy(busy, statusMessage = '') {
    localBusy = busy
    refreshControls()
    status.textContent = statusMessage
  }

  async function render() {
    const plugins = await api.plugins.list()
    const focused = list.contains(document.activeElement) && document.activeElement.dataset.package
      ? { name: document.activeElement.dataset.package, start: document.activeElement.selectionStart, end: document.activeElement.selectionEnd } : undefined
    const targets = new Map([...list.querySelectorAll('input[data-package]')]
      .filter(target => target.value !== target.dataset.installedVersion)
      .map(target => [target.dataset.package, target.value]))
    list.replaceChildren(...plugins.map(plugin => {
      const item = document.createElement('li')
      const identity = document.createElement('span')
      const version = document.createElement('span')
      version.className = 'package-version'
      version.textContent = plugin.version
      identity.append(document.createTextNode(plugin.name), version)
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.textContent = messages.remove
      remove.addEventListener('click', () => void run(
        () => api.plugins.remove(plugin.name),
        message('removing', { name: plugin.name }),
      ))
      const update = document.createElement('button')
      update.type = 'button'
      update.textContent = plugin.archive ? message("Replace from file…") : messages.update
      const target = document.createElement('input')
      target.value = targets.get(plugin.name) ?? plugin.version
      target.dataset.package = plugin.name
      target.dataset.installedVersion = plugin.version
      target.setAttribute('aria-label', message('targetVersion', { name: plugin.name }))
      update.addEventListener('click', () => {
        if (plugin.archive) { void run(() => api.plugins.addArchive(plugin.name), message("Choose a replacement package…")); return }
        const next = target.value.trim()
        if (next === undefined || next === '' || next === plugin.version) return
        void run(() => api.plugins.update(plugin.name, next), message('updating', { name: plugin.name }))
      })
      const actions = document.createElement('span')
      actions.className = 'package-actions'
      if (plugin.archive) {
        const source = document.createElement('small')
        source.textContent = message("Local archive")
        identity.classList.add('package-identity')
        identity.append(source)
        actions.append(update, remove)
      } else actions.append(target, update, remove)
      item.append(identity, actions)
      return item
    }))
    empty.hidden = plugins.length !== 0
    refreshControls()
    if (focused) {
      const target = [...list.querySelectorAll('input[data-package]')].find(input => input.dataset.package === focused.name)
      if (target) { target.focus(); target.setSelectionRange(focused.start, focused.end) }
    }
  }

  async function run(operation, statusMessage) {
    setBusy(true, statusMessage)
    try {
      const result = await operation()
      if (result === false) { status.textContent = message("No package selected."); return }
      await render()
      status.textContent = messages.operationComplete
    } catch (error) {
      status.textContent = errorSummary(error)
    } finally {
      setBusy(false, status.textContent)
    }
  }

  async function load(statusMessage, success) {
    setBusy(true, statusMessage)
    try {
      await render()
      status.textContent = success
    } catch (error) {
      status.textContent = errorSummary(error)
    } finally {
      setBusy(false, status.textContent)
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault()
    const spec = input.value.trim()
    if (spec === '') return
    void run(async () => {
      await api.plugins.add(spec)
      input.value = ''
    }, message('installing', { spec }))
  })
  document.querySelector('#install-archive').addEventListener('click', () => void run(() => api.plugins.addArchive(), message("Choose a plugin package…")))
  refresh.addEventListener('click', () => void load(messages.refreshing, messages.refreshed))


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
    profileState.textContent = !profileSnapshot ? message("Configuration is not loaded.")
      : profileSource.value === profileSnapshot.source ? message("Matches the loaded configuration.") : message("Unsaved changes.")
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
    }, message("Loading saved core configuration…"))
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
      profileState.textContent = message("Configuration applied. The workspace has restarted.")
    } catch (error) { profileFailure(error); throw error }
  }, message("Applying core configuration…")))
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

  let localeRevision = 0
  const offLocale = api.onLocaleChanged?.(async () => {
    const revision = ++localeRevision
    const next = await api.locale()
    if (disposed || revision !== localeRevision) return
    locale = next
    messages = { ...next.messages, ...next.rove }
    applyLocale()
    refreshProfileControls()
    localeChanged = true
    await render()
  })
  window.addEventListener('beforeunload', () => offLocale?.(), { once: true })
  await load(messages.loadingPlugins, '')
  if (profileEnabled) await readProfile()
  void pollProgress()
}

void main()
