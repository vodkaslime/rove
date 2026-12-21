import { adaptDialogs } from './import-harness-dialogs.mjs'
/** Product appearance defaults; the original theme/settings lifecycle is unchanged. */
export function adaptAppearance(name, local, source) {
  source = adaptDialogs(name, local, source)
  if (name === '@deepseek-ai/dsh-client-ui-primitives') return adaptControls(local, adaptRichStyles(local, source))
  if (name === '@deepseek-ai/dsh-client-ui-chat') return adaptChatAppearance(local, source)
  if (name === '@deepseek-ai/dsh-client-ui-conversation') return adaptComposerAppearance(local, source)
  if (name === '@deepseek-ai/dsh-client-ui-agent-preset') return adaptPresetAppearance(local, source)
  if (name !== '@deepseek-ai/dsh-client-ui-theme') return source
  let output = source
  const replace = (pattern, replacement) => {
    if ([...output.matchAll(pattern)].length !== 1) throw new Error(`Appearance import changed: ${local}: ${pattern}`)
    output = output.replace(pattern, replacement)
  }
  if (['src/theme-settings.ts', 'lib/types/theme-settings.js', 'lib/index.js', 'lib/client.js'].includes(local)) {
    replace(/(const DEFAULT_PREFERENCE(?:: ThemePreference)? = )(['"])system\2/g, '$1"dark"')
  }
  if (['src/client/settings-store.ts', 'lib/types/client/settings-store.js'].includes(local)) {
    replace(/import \{ DEFAULT_FONT_SIZE/g, 'import { DEFAULT_PREFERENCE, DEFAULT_FONT_SIZE')
    replace(/preference: 'system'/g, 'preference: DEFAULT_PREFERENCE')
  }
  if (local === 'lib/client.js') replace(/preference: "system",/g, 'preference: DEFAULT_PREFERENCE,')
  // Native boot reuses the exact schema and bootstrap projector, with no second parser.
  if (['src/index.ts', 'lib/types/index.js', 'lib/types/index.d.ts'].includes(local)) {
    const ext = local.startsWith('src/') ? 'ts' : 'js'
    output += `\nexport { ThemeSettingsSchema } from './theme-settings.${ext}'\nexport { bootThemeInjection } from './boot-theme.${ext}'\n`
  }
  if (local === 'lib/index.js') replace(/export \{ DEFAULT_FONT_SIZE,/g, 'export { ThemeSettingsSchema, bootThemeInjection, DEFAULT_FONT_SIZE,')
  return output
}

export function adaptPresetAppearance(local, source) {
  const restyle = css => {
    // The original Client factory contains minified CSS with module-scoped
    // names. Resolve its actual selectors instead of appending global classes.
    const selector = name => {
      const matches = [...new Set([...css.matchAll(new RegExp(`\\.([\\w-]*${name})(?=[\\s{:])`, 'g'))].map(match => match[1]))]
      if (matches.length !== 1) throw new Error(`Missing preset selector: ${local}/${name}`)
      return '.' + matches[0]
    }
    if (!/minmax\(268px,\s*1fr\)/.test(css)) throw new Error(`Missing preset grid: ${local}`)
    return css
      .replace(/minmax\(268px,\s*1fr\)/g, 'minmax(min(100%, 268px), 1fr)')
      .replace(/border-radius:\s*(?:20|12|10|7)px(?=[;}])/g, 'border-radius: var(--rove-radius-overlay, 6px)')
      .replace(/border-radius:\s*12px 12px 0 0/g, 'border-radius: 6px 6px 0 0')
      .replace(/border-color:\s*var\(--dsw-static-neutral-bluish-400\)/g, 'border-color: var(--rove-focus)')
      .replace(/border-color:\s*var\(--dsw-alias-brand-primary\)/g, 'border-color: var(--rove-focus)')
      .replace(/outline:\s*2px solid var\(--dsw-alias-brand-primary\)/g, 'outline: 1px solid var(--rove-focus)')
      .replace(/transition:\s*border-color \.16s,\s*background \.16s/g, 'transition: none')
      + `\n${selector('card')} { border-color: var(--dsw-alias-border-l1); }\n${selector('cardActive')} { border-color: var(--rove-focus); }\n${selector('viewerCode')} { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l1); font-family: var(--rove-font-mono); font-size: 12px; }\n${selector('viewerCode')}:focus-visible { outline: 1px solid var(--rove-focus, currentColor); outline-offset: -1px; }\n`
  }
  if (local.endsWith('/AgentPresetSection.module.css')) return restyle(source)
  if (local !== 'lib/client.js') return source
  const pattern = /(const css(?:\$\d+)? = )("(?:\\.|[^"\\])*")(;\s+const tagId(?:\$\d+)? = "@deepseek-ai\/dsh-client-ui-agent-preset\/AgentPresetSection\.module\.css";)/g
  if ([...source.matchAll(pattern)].length !== 1) throw new Error('Missing original preset styles')
  return source.replace(pattern, (_, prefix, css, suffix) => prefix + JSON.stringify(restyle(JSON.parse(css))) + suffix)
}

/** Keep rich content readable in a terminal-adjacent column without changing it. */
export function adaptRichStyles(local, source) {
  const component = local.split('/').at(-1)
  if (component === 'CodeBlock.module.css') {
    if (!source.includes('--dsl-code-block-border-radius: 12px')) throw new Error(`Missing code geometry: ${local}`)
    return source.replace('--dsl-code-block-border-radius: 12px', '--dsl-code-block-border-radius: var(--rove-radius-overlay, 6px)')
      .replace('padding: 9px 14px', 'padding: 6px 10px')
      .replace('white-space: pre-wrap;\n  word-break: break-all;', 'white-space: pre;\n  word-break: normal;')
      .replace('--dsl-code-block-line-white-space, pre-wrap', '--dsl-code-block-line-white-space, pre')
      + '\n.block { min-width: 0; max-width: 100%; }\n.copyButton { min-height: 24px; min-width: 24px; padding-inline: 4px; }\n.copyButton:focus-visible, .block :where(pre):focus-visible { outline: 1px solid var(--rove-focus, currentColor); outline-offset: -1px; }\n'
  }
  if (component === 'MarkdownText.module.css') {
    return source.replaceAll('margin: 32px 0 16px', 'margin: 24px 0 12px')
      .replaceAll('box-shadow: 0 0 0 2px var(--dsw-alias-state-business-primary)', 'outline: 1px solid var(--rove-focus, currentColor); outline-offset: -1px; box-shadow: none')
      .replaceAll('border-bottom: 0.5px solid var(--dsw-alias-border-l2)', 'border-bottom: 1px solid var(--dsw-alias-border-l1)')
      + '\n.fileMention:focus-visible { outline: 1px solid var(--rove-focus, currentColor); outline-offset: 1px; }\n'
  }
  if (['DiffBlock.module.css', 'ReadBlock.module.css', 'SearchBlock.module.css', 'TerminalBlock.module.css'].includes(component)) {
    return source.replace(/(--dsl-[\w-]+radius: )12px/g, '$1var(--rove-radius-overlay, 6px)')
  }
  return source
}

function adaptComposerAppearance(local, source) {
  const restyle = css => {
    if ([...css.matchAll(/color:\s*#fff;/g)].length !== 1) throw new Error(`Missing composer foreground: ${local}`)
    return css.replace(/color:\s*#fff;/, 'color: var(--dsw-alias-label-primary-foreground);')
  }
  if (['src/client/skeleton/InputBar.module.css', 'lib/types/client/skeleton/InputBar.module.css'].includes(local)) return restyle(source)
  if (local !== 'lib/client.js') return source
  const pattern = /(const css(?:\$\d+)? = )("(?:\\.|[^"\\])*")(;\s+const tagId(?:\$\d+)? = "@deepseek-ai\/dsh-client-ui-conversation\/InputBar\.module\.css";)/g
  if ([...source.matchAll(pattern)].length !== 1) throw new Error('Missing composer stylesheet bundle')
  return source.replace(pattern, (_, prefix, css, suffix) => prefix + JSON.stringify(restyle(JSON.parse(css))) + suffix)
}

function adaptChatAppearance(local, source) {
  const restyle = (component, css) => {
    if (component === 'MessageItem') {
      if ([...css.matchAll(/border-radius:\s*22px/g)].length !== 1) throw new Error(`Missing message bubble geometry: ${local}`)
      return css.replace(/border-radius:\s*22px/g, 'border-radius: var(--rove-radius-overlay, 6px)')
    }
    if (!/animation:[^;{}]*dsh-turn-status-shimmer/.test(css)) throw new Error(`Missing original turn status: ${local}`)
    return css.replace(/background:\s*linear-gradient\([\s\S]*?\);/, 'background: none;')
      .replace(/color:\s*(?:transparent|#0000);/, 'color: var(--dsw-alias-label-secondary);')
      .replace(/-webkit-text-fill-color:\s*transparent;/, '-webkit-text-fill-color: currentColor;')
      .replace(/animation:[^;{}]*dsh-turn-status-shimmer[^;{}]*(?=[;}])/, 'animation: none')
  }
  for (const component of ['ChatView', 'MessageItem']) {
    if ([`src/client/chat/${component}.module.css`, `lib/types/client/chat/${component}.module.css`].includes(local)) return restyle(component, source)
    if (local === 'lib/client.js') {
      const pattern = new RegExp(`(const css(?:\\$\\d+)? = )("(?:\\\\.|[^"\\\\])*")(;\\s+const tagId(?:\\$\\d+)? = "@deepseek-ai/dsh-client-ui-chat/${component}\\.module\\.css";)`, 'g')
      if ([...source.matchAll(pattern)].length !== 1) throw new Error(`Missing original chat styles: ${local}/${component}`)
      source = source.replace(pattern, (_, prefix, css, suffix) => prefix + JSON.stringify(restyle(component, JSON.parse(css))) + suffix)
    }
  }
  return source
}

/** Narrow changes to original CSS modules, including the consumed emitted styles. */
function adaptControls(local, source) {
  const component = local.split('/').at(-1)
  if (!['Button.module.css', 'Input.module.css', 'Modal.module.css', 'Menu.module.css', 'Tooltip.module.css', 'HoverCard.module.css', 'Toast.module.css'].includes(component)) return source
  if (!source.includes('border-radius:')) throw new Error(`Missing control geometry: ${local}`)
  let output = source.replace(/border-radius: (?:8|10|12|14|16|18|20|24)px/g, 'border-radius: var(--rove-radius, 4px)')
  if (component === 'Button.module.css') output = output
    .replace('font-size: 14px', 'font-size: 12px').replace('height: 36px', 'height: 32px')
    .replace('border: 0.5px solid', 'border: 1px solid')
    + '\n.button:focus-visible { outline: 1px solid var(--rove-focus, currentColor); outline-offset: -2px; }\n.primary:focus-visible { outline-color: var(--dsw-alias-label-primary-foreground); }\n'
  if (component === 'Input.module.css') output = output
    .replace('border: 0.5px solid', 'border: 1px solid')
    .replace('border-color: var(--dsw-alias-brand-primary)', 'border-color: var(--rove-focus, var(--dsw-alias-label-secondary))')
    .replace('font-size: 14px', 'font-size: 13px')
  if (component === 'Modal.module.css') output = output
    .replace('background: var(--dsw-alias-bg-layer-2)', 'background: var(--dsw-specific-menu)')
    .replace('box-shadow: var(--dsw-elevation-prominent)', 'box-shadow: var(--rove-elevation, var(--dsw-elevation-prominent))')
    + '\n.dialog { max-height: calc(100dvh - 48px); border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--rove-radius-overlay, 6px); }\n.content { min-height: 0; overflow: auto; }\n.footer { flex-shrink: 0; flex-wrap: wrap; }\n'
  return output
}

/** Presentation only; package transactions, drafts, and review controls stay original. */
export function adaptManagerAppearance(name, source) {
  if (name === 'plugin-manager.html') {
    if (!source.includes('<body>')) throw new Error('Missing management body')
    return source.replace('<body>', '<body>\n    <script src="rove-appearance.js"></script>')
  }
  if (name !== 'plugin-manager.css') return source
  const roles = {
    AccentColorText: 'var(--dsw-alias-label-primary-foreground)', AccentColor: 'var(--dsw-alias-button-primary-fill)',
    CanvasText: 'var(--dsw-alias-label-primary)', Canvas: 'var(--dsw-alias-bg-base)',
    ButtonBorder: 'var(--dsw-alias-border-l2)', ButtonFace: 'var(--dsw-alias-bg-layer-2)', ButtonText: 'var(--dsw-alias-label-primary)',
    FieldText: 'var(--dsw-alias-label-primary)', Field: 'var(--dsw-alias-bg-base)', Highlight: 'var(--rove-focus)',
  }
  return `@import './rove-foundation.css';\n` + source
    .replace(/\b(AccentColorText|AccentColor|CanvasText|Canvas|ButtonBorder|ButtonFace|ButtonText|FieldText|Field|Highlight)\b/g, word => roles[word])
    .replace('color-scheme: light dark;', '')
    .replace(/border-radius: (?:6|7|10)px/g, 'border-radius: 4px')
    .replace('outline: 2px solid var(--rove-focus); outline-offset: 2px;', 'outline: 1px solid var(--rove-focus); outline-offset: -1px;')
    + `\n/* Native management uses the same compact controls as the workbench. */
* { box-sizing: border-box; }
body { background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); }
main { max-width: 880px; padding: 24px; }
h1 { font-size: 18px; font-weight: 600; letter-spacing: -.02em; }
h2 { font-size: 13px; font-weight: 600; }
p { line-height: 1.6; }
button, input, textarea { font: inherit; }
button, input { min-height: 30px; padding: 5px 9px; }
button { border-color: transparent; }
button:not(:disabled):hover { filter: brightness(.95); }
button.quiet, li button { border: 1px solid var(--dsw-alias-border-l2); background: transparent; }
:is(button, summary):focus-visible { outline: 1px solid var(--rove-focus); outline-offset: -2px; }
:is(input, textarea):focus { outline: none; border-color: var(--rove-focus); }
#core-profile, li { border-color: var(--dsw-alias-border-l1); }
#package-progress { padding: 14px; border-color: var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
#profile-path, #profile-source, #progress-output, .package-version { font-family: var(--rove-font-mono); }
#status[data-error="true"], #profile-error { color: var(--dsw-alias-state-error-primary); }
progress { accent-color: var(--dsw-alias-brand-primary); }
::selection { background: var(--rove-selection); }
@media (max-width: 640px) {
  main { padding: 16px; } header, li { align-items: flex-start; flex-wrap: wrap; }
  .install-row, .package-actions { flex-wrap: wrap; }
}
@media (forced-colors: active) { :is(button, input, textarea):focus-visible { outline: 1px solid Highlight; } }
`
}

export const appearanceUpstreamNotes = {
  '@deepseek-ai/dsh-client-ui-agent-preset': 'The appearance adapter gives original preset cards, copy fields and composition viewers compact corners and neutral focus; the grid can shrink below its former 268px minimum. The viewer uses shared code/text roles. Source and consumed Client stylesheet agree; preset defaults, composition, creation and deletion ownership remain original.',
  '@deepseek-ai/dsh-client-ui-settings-general': 'The checked dialog adapter keeps the original Settings panel and sections, adds scoped keyboard focus containment and dismisses only the current layer. IME composition does not dismiss the dialog; original trigger focus return remains intact.',
  '@deepseek-ai/dsh-client-ui-conversation': 'The appearance adapter maps the original composer send/queue/stop glyph foreground to the shared semantic foreground token, keeping contrast against both themes. Source, emitted CSS and the Client bundle agree; the original composer actions and input lifecycle are unchanged.',
  '@deepseek-ai/dsh-client-ui-theme': 'Rove defaults new profiles and the Appearance row to Dark. The original schema and bootstrap projector are exported for native integration; saved Light/Dark/System, ThemeRuntime, override precedence and disposal remain original. Source, emitted ESM, declarations and Client factory are adapted together by scripts/import-harness-appearance.mjs.',
  '@deepseek-ai/dsh-client-ui-primitives': 'The checked appearance adapter gives original controls compact corners and semantic focus/elevation. Rich Markdown/code/tool blocks share small corners; code preserves lines with inner horizontal scrolling and accessible copy targets. The dialog adapter constrains keyboard focus and Escape to the current original Modal, preserves IME composition and returns focus on close. Original Menu portals attach to their owning dialog, including native dialogs, and Escape closes the menu before its dialog. Source and consumed ESM/CSS/bundle artifacts agree. Component identities, actions, original cancellation guards and lifecycle remain original.',
  '@deepseek-ai/dsh-client-ui-chat': 'The appearance adapter gives user-message bubbles compact corners and renders the original working status as steady semantic text instead of a blue shimmer. Source CSS, emitted CSS and the original Client factory carry the same presentation change; messages, tools and execution remain original.',
  '@deepseek-ai/dsh-settings-file': 'scripts/import-harness-settings-watch.mjs changes only the original chokidar target: observe the canonical parent directory at depth zero, filtered to the settings file. This preserves observation across repeated atomic inode replacements. Original serialization, locks, validation, debounce, publication and disposal remain unchanged. Source, emitted ESM and Host bundle are adapted together. Alternating native/Host writes are covered by apps/desktop/test/appearance-settings.test.ts.',
}
export const managerAppearanceNote = 'The independent management document consumes Rove semantic tokens and compact controls through scripts/import-harness-appearance.mjs. rove-foundation.css is an application-owned asset sourced from scripts/import-harness-ui-foundation.css; rove-appearance.js applies the native preload snapshot before content, under the unchanged self-only script CSP. Their manifest source hashes identify application inputs, not upstream source files. The workbench bundles this same foundation. Native appearance remains a projection of original settings and per-Host Client themes; package transactions and YAML ownership are unchanged.'
