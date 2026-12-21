import { contextBridge, ipcRenderer } from 'electron'

// Original Harness management channels, available only in the dedicated shell window.
contextBridge.exposeInMainWorld('dshDesktop', {
  protocolVersion: 1,
  onLocaleChanged: (callback: () => void) => {
    const listener = () => callback()
    ipcRenderer.on('rove:language:changed', listener)
    return () => ipcRenderer.removeListener('rove:language:changed', listener)
  },
  locale: () => ipcRenderer.invoke('dsh-desktop:locale-get'),
  profile: {
    read: () => ipcRenderer.invoke('rove:profile:read'),
    edit: (revision: string, source: string) => ipcRenderer.invoke('rove:profile:edit', revision, source),
    reload: () => ipcRenderer.invoke('rove:profile:reload'),
    apply: (revision: string, source: string) => ipcRenderer.invoke('rove:profile:apply', revision, source),
  },
  plugins: {
    list: () => ipcRenderer.invoke('dsh-desktop:plugins-list'),
    progress: () => ipcRenderer.invoke('rove:plugins:progress'),
    copyProgress: () => ipcRenderer.invoke('rove:plugins:copy-progress'),
    add: (spec: string) => ipcRenderer.invoke('dsh-desktop:plugins-add', spec),
    addArchive: (expectedName?: string) => expectedName === undefined ? ipcRenderer.invoke('rove:plugins:add-archive') : ipcRenderer.invoke('rove:plugins:add-archive', expectedName),
    remove: (name: string) => ipcRenderer.invoke('dsh-desktop:plugins-remove', name),
    update: (name: string, version: string) => ipcRenderer.invoke('dsh-desktop:plugins-update', name, version),
  },
})

// Pre-Host appearance reads already-loaded original settings; no disk/network work in this IPC.
const initialAppearance = ipcRenderer.sendSync('rove:appearance:read') as {
  palette: string; appearance: 'light' | 'dark'; colorScheme: 'light' | 'dark'; fontSize: number; tokens: Record<string, string>
} | null
let appliedAppearanceTokens: string[] = []
function applyAppearance(value: typeof initialAppearance) {
  if (!value || !document.body) return
  document.documentElement.style.colorScheme = value.colorScheme
  document.body.toggleAttribute('data-ds-dark-theme', value.colorScheme === 'dark')
  document.body.dataset.rovePalette = value.palette
  document.body.dataset.roveAppearance = value.appearance
  document.body.style.setProperty('--dsh-content-font-size', `${value.fontSize}px`)
  for (const name of appliedAppearanceTokens) document.body.style.removeProperty(name)
  appliedAppearanceTokens = Object.keys(value.tokens)
  for (const [name, token] of Object.entries(value.tokens)) document.body.style.setProperty(name, token)
}
contextBridge.exposeInMainWorld('roveAppearance', {
  applyInitial: () => applyAppearance(initialAppearance),
  publish: (value: unknown) => ipcRenderer.send('rove:appearance:publish', value),
})
ipcRenderer.on('rove:appearance:changed', (_event, value) => applyAppearance(value))
