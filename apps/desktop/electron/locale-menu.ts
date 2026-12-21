import type { Menu } from 'electron'
import { nativeT as t } from './locale.js'
import type { MessageKey } from '@rove/runtime/i18n'

/** Electron retains role behavior and accelerators; the active window owns labels. */
const roles = {
  editmenu: 'Edit', viewmenu: 'View', undo: 'Undo', redo: 'Redo', cut: 'Cut', copy: 'Copy', paste: 'Paste',
  pasteandmatchstyle: 'Paste and Match Style', selectall: 'Select All', reload: 'Reload', forcereload: 'Force Reload',
  toggledevtools: 'Toggle Developer Tools', resetzoom: 'Actual Size', zoomin: 'Zoom In', zoomout: 'Zoom Out',
  togglefullscreen: 'Toggle Full Screen', minimize: 'Minimize', close: 'Close Window', quit: 'Quit',
  services: 'Services', hide: 'Hide', hideothers: 'Hide Others', unhide: 'Show All',
  speech: 'Speech', startspeaking: 'Start Speaking', stopspeaking: 'Stop Speaking',
} as const satisfies Record<string, MessageKey>
export function localizeMenu(menu: Menu | null, managed: boolean) {
  for (const item of menu?.items ?? []) {
    const role = item.role?.toLowerCase()
    if (role && role in roles) item.label = t(roles[role as keyof typeof roles])
    if (item.id === 'rove-open-workspace') item.label = t('Open Workspace…')
    if (item.id === 'rove-new-window') item.label = t('Open Workspace in New Window…')
    if (item.id === 'local-plugins') item.label = !managed ? t('Desktop Plugins… (requires managed runtime)') : t('Desktop Plugins…')
    if (item.id === 'remote-plugins') item.label = t('Remote Plugins…')
    if (item.submenu) localizeMenu(item.submenu, managed)
  }
}
