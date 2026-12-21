/**
 * Rove's built-in palette registry. The registry is intentionally pure so the
 * Host can use it for first-paint/native-window tokens and the Client can use
 * the same definitions to register one complete ThemeRuntime theme.
 */

export const PALETTE_IDS = ['rove-night', 'carbon', 'aurora', 'amber', 'frost', 'paper', 'citrus', 'rose-noir', 'high-contrast'] as const
export type PaletteId = typeof PALETTE_IDS[number]
export const CUSTOM_PALETTE_ID = 'custom' as const
export type PaletteSelectionId = PaletteId | typeof CUSTOM_PALETTE_ID
export const PALETTE_SELECTION_IDS = [...PALETTE_IDS, CUSTOM_PALETTE_ID] as const

export const DEFAULT_PALETTE_ID: PaletteId = 'rove-night'
export const PALETTE_SETTINGS_NAMESPACE = 'rove-appearance'

/** The semantic brightness of a palette's native controls. This is metadata,
 * never a second user preference. */
export type PaletteAppearance = 'light' | 'dark'

/** The roles exposed by the custom editor. Everything else inherits from base. */
export interface CustomPaletteMode {
  canvas: string
  surface1: string
  surface2: string
  surface3: string
  text: string
  muted: string
  border: string
  borderStrong: string
  accent: string
  accentHover: string
  accentSoft: string
  selection: string
  focus: string
  terminalBackground: string
  terminalCursor: string
}

export interface CustomPaletteSettings {
  version: 1
  name: string
  base: PaletteId
  colors: CustomPaletteMode
  /** Legacy fields are accepted only to migrate profiles written by Rove 0.1. */
  light?: CustomPaletteMode
  dark?: CustomPaletteMode
}

export interface PaletteSettings {
  palette: PaletteSelectionId
  custom?: CustomPaletteSettings
}

export interface PaletteDefinition {
  id: PaletteSelectionId
  name?: string
  appearance: PaletteAppearance
  colors: PaletteModeColors
  tokens: Readonly<Record<string, string>>
  preview: Readonly<{
    canvas: string
    surface: string
    accent: string
    cursor: string
  }>
}

export interface PaletteModeColors {
  canvas: string
  surface1: string
  surface2: string
  surface3: string
  platform: string
  text: string
  muted: string
  tertiary: string
  border: string
  borderStrong: string
  accent: string
  accentHover: string
  accentInk: string
  accentSoft: string
  selection: string
  focus: string
  terminalBackground: string
  terminalCursor: string
  success: string
  error: string
  warning: string
  warningSoft: string
  link: string
  ansi: readonly string[]
}

function makePalette(id: PaletteSelectionId, colors: PaletteModeColors, appearance: PaletteAppearance = 'dark', name?: string): PaletteDefinition {
  const p = (key: keyof PaletteModeColors): string => String(colors[key])
  const tokens: Record<string, string> = {
    '--dsw-alias-bg-base': p('canvas'),
    '--dsw-alias-bg-layer-1': p('surface1'),
    '--dsw-alias-bg-layer-2': p('surface2'),
    '--dsw-alias-bg-layer-3': p('surface3'),
    '--dsw-alias-bg-module-platform': p('platform'),
    '--dsw-alias-bg-overlay': p('surface3'),
    '--dsw-alias-bg-multi-select': p('surface2'),
    '--dsw-specific-sidebar-fill': p('surface1'),
    '--dsw-specific-input-major': p('canvas'),
    '--dsw-specific-login-input': p('surface1'),
    '--dsw-specific-menu': p('surface3'),
    '--dsw-specific-selector': p('surface2'),
    '--dsw-specific-tip': p('surface2'),
    '--dsw-specific-bubble': p('surface1'),
    '--dsw-specific-bubble-highlight': p('accentSoft'),
    '--dsw-alias-label-primary': p('text'),
    '--dsw-alias-label-primary-bluish': p('text'),
    '--dsw-alias-label-primary-dimmed': p('muted'),
    '--dsw-alias-label-secondary': p('muted'),
    '--dsw-alias-label-tertiary': p('tertiary'),
    '--dsw-alias-label-caption': p('tertiary'),
    '--dsw-alias-label-dimmed': p('tertiary'),
    '--dsw-alias-label-primary-foreground': p('accentInk'),
    '--dsw-alias-label-primary-inverted': p('accentInk'),
    '--dsw-alias-brand-primary': p('accent'),
    '--dsw-alias-brand-text': p('accent'),
    '--dsw-alias-brand-primary-invert': p('accentInk'),
    '--dsw-alias-button-primary-fill': p('accent'),
    '--dsw-alias-button-primary-hover': p('accentHover'),
    '--dsw-alias-button-info-fill': p('accent'),
    '--dsw-alias-button-info-hover': p('accentHover'),
    '--dsw-alias-button-primary-dimmed': p('surface2'),
    '--dsw-alias-button-contrast-fill': p('text'),
    '--dsw-alias-button-elevated-fill': p('surface2'),
    '--dsw-alias-button-floating-fill': p('surface3'),
    '--dsw-alias-button-floating-hover': p('accentSoft'),
    '--dsw-alias-button-ghost-active-border': p('borderStrong'),
    '--dsw-alias-button-ghost-active-fill': p('surface2'),
    '--dsw-alias-button-ghost-active-hover': p('accentSoft'),
    '--dsw-alias-interactive-bg-hover': p('surface2'),
    '--dsw-alias-interactive-bg-hover-solid': p('surface2'),
    '--dsw-alias-interactive-bg-hover-accent': p('accentSoft'),
    '--dsw-alias-interactive-bg-active': p('selection'),
    '--dsw-alias-border-l1': p('border'),
    '--dsw-alias-border-l2': p('borderStrong'),
    '--dsw-alias-border-l2-darkmode-thin': p('border'),
    '--dsw-alias-border-l3': p('borderStrong'),
    '--dsw-alias-border-l4': p('borderStrong'),
    '--dsw-alias-border-main': p('border'),
    '--dsw-alias-link': p('link'),
    '--dsw-alias-state-business-primary': p('accent'),
    '--dsw-alias-state-business-tertiary': p('accentSoft'),
    '--dsw-alias-state-success-primary': p('success'),
    '--dsw-alias-state-success-label': p('success'),
    '--dsw-alias-state-error-primary': p('error'),
    '--dsw-alias-state-error-label': p('error'),
    '--dsw-alias-state-warn-primary': p('warning'),
    '--dsw-alias-state-warn-label': p('warning'),
    '--dsw-alias-state-warn-secondary': p('warning'),
    '--dsw-alias-state-warn-tertiary': p('warningSoft'),
    '--dsw-alias-state-success-tertiary': p('accentSoft'),
    '--dsw-alias-state-error-tertiary': p('accentSoft'),
    '--dsw-alias-scrollbar-bg-l1': p('surface2'),
    '--dsw-alias-scrollbar-bg-l2': p('surface2'),
    '--dsw-alias-scrollbar-hover-l1': p('borderStrong'),
    '--dsw-alias-scrollbar-hover-l2': p('borderStrong'),
    '--dsw-alias-markdown-citation': p('surface2'),
    '--dsw-alias-markdown-code-block-banner': p('surface1'),
    '--dsw-alias-markdown-code-block': p('canvas'),
    '--dsw-alias-markdown-code-segment-selected': p('surface3'),
    '--dsw-alias-markdown-code-segment-unselected': p('surface1'),
    '--dsw-alias-markdown-inline-code': p('surface2'),
    '--dsw-alias-markdown-placeholder': p('surface1'),
    '--dsw-alias-markdown-tag': p('surface2'),
    '--rove-accent-soft': p('accentSoft'),
    '--rove-focus': p('focus'),
    '--rove-selection': p('selection'),
    '--rove-terminal-background': p('terminalBackground'),
    '--rove-terminal-foreground': p('text'),
    '--rove-terminal-cursor': p('terminalCursor'),
    '--rove-terminal-selection': p('selection'),
    '--rove-terminal-selection-inactive': p('surface2'),
    '--rove-control-edge': p('borderStrong'),
  }
  // ANSI colors are deliberately independent of the UI accent. They are
  // consumed by the terminal only when a terminal preference has no override.
  const ansiNames = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white',
    'bright-black', 'bright-red', 'bright-green', 'bright-yellow', 'bright-blue', 'bright-magenta', 'bright-cyan', 'bright-white']
  for (const [index, name] of ansiNames.entries()) tokens[`--rove-terminal-ansi-${name}`] = colors.ansi[index]!
  return Object.freeze({
    id,
    ...(name ? { name } : {}),
    appearance,
    colors: Object.freeze(colors),
    tokens: Object.freeze(tokens),
    preview: Object.freeze({ canvas: colors.canvas, surface: colors.surface1, accent: colors.accent, cursor: colors.terminalCursor }),
  })
}

const commonLightStatus = { success: '#247047', error: '#B83D45', warning: '#8A5C1C', warningSoft: '#F3E8D2', link: '#2876A8' }
const commonDarkStatus = { success: '#83D6A6', error: '#FF9B99', warning: '#F1C978', warningSoft: '#3A3021', link: '#7CC7F0' }

const palettes: PaletteDefinition[] = [
  makePalette('rove-night', { canvas: '#0D0F10', surface1: '#141718', surface2: '#222728', surface3: '#1B1F20', platform: '#181C1D', text: '#E7EBE8', muted: '#A5AFA9', tertiary: '#97A19B', border: '#2A3030', borderStrong: '#68766D', accent: '#D7F064', accentHover: '#E5FA8E', accentInk: '#151B08', accentSoft: '#29321C', selection: '#3C4B35', focus: '#A0AEA3', terminalBackground: '#0B0E0F', terminalCursor: '#D7F064', ...commonDarkStatus, ansi: ['#414868', '#F7768E', '#9ECE6A', '#E0AF68', '#7AA2F7', '#BB9AF7', '#7DCFFF', '#C0CAF5', '#565F89', '#DB4B4B', '#73DACA', '#FF9E64', '#89DDFF', '#C0A7F7', '#2AC3DE', '#E7EBE8'] }, 'dark'),
  makePalette('carbon', { canvas: '#0B0D10', surface1: '#12161C', surface2: '#1B2129', surface3: '#242C36', platform: '#171D25', text: '#F2F5F7', muted: '#A8B0BB', tertiary: '#7F8A98', border: '#2B3542', borderStrong: '#647284', accent: '#8CD8FF', accentHover: '#B6E7FF', accentInk: '#07131A', accentSoft: '#203A4A', selection: '#203A4A', focus: '#8CD8FF', terminalBackground: '#090C10', terminalCursor: '#8CD8FF', ...commonDarkStatus, ansi: ['#495463', '#FF7B8E', '#A6E3A1', '#F5D28A', '#8CD8FF', '#C4A7E7', '#7DCFFF', '#D6E1E8', '#697587', '#FF9AA8', '#B7F2B0', '#FFD993', '#A8E7FF', '#D9C7F8', '#A3E9FF', '#F2F5F7'] }, 'dark'),
  makePalette('aurora', { canvas: '#0B1020', surface1: '#11182B', surface2: '#19233A', surface3: '#222E49', platform: '#151E35', text: '#E9EEFF', muted: '#A7B4D6', tertiary: '#8291B4', border: '#2C3A5B', borderStrong: '#6B7CA2', accent: '#65E6D1', accentHover: '#8CF5E4', accentInk: '#071B1B', accentSoft: '#1D3B43', selection: '#1D3B43', focus: '#65E6D1', terminalBackground: '#080D1A', terminalCursor: '#65E6D1', ...commonDarkStatus, ansi: ['#414D6B', '#F7768E', '#9ECE6A', '#E0AF68', '#7AA2F7', '#BB9AF7', '#65E6D1', '#C8D3F5', '#5C6B8E', '#DB4B4B', '#73DACA', '#FF9E64', '#89DDFF', '#C4A7F7', '#7DCFFF', '#E9EEFF'] }, 'dark'),
  makePalette('amber', { canvas: '#FBF7EE', surface1: '#F5EFE3', surface2: '#ECE1D0', surface3: '#FFFDF8', platform: '#F2E9D9', text: '#2B241A', muted: '#6E6252', tertiary: '#887967', border: '#D7C7AE', borderStrong: '#9C896E', accent: '#A85A0A', accentHover: '#824307', accentInk: '#FFFFFF', accentSoft: '#F3E3C6', selection: '#F0D6AD', focus: '#A85A0A', terminalBackground: '#FBF7EE', terminalCursor: '#A85A0A', ...commonLightStatus, ansi: ['#514635', '#B83D45', '#247047', '#8A5C1C', '#2876A8', '#7658A8', '#287C88', '#6E6252', '#887967', '#D35B62', '#2F8A59', '#A87626', '#3D8EB8', '#946CC7', '#399AA8', '#2B241A'] }, 'light'),
  makePalette('frost', { canvas: '#F3F6FA', surface1: '#EAF0F5', surface2: '#DDE7EF', surface3: '#FBFDFF', platform: '#E5EDF4', text: '#1E2935', muted: '#536476', tertiary: '#718295', border: '#C4D1DC', borderStrong: '#8497A8', accent: '#2A7488', accentHover: '#205A6A', accentInk: '#FFFFFF', accentSoft: '#D8EBF0', selection: '#C7E0E8', focus: '#2A7488', terminalBackground: '#F3F6FA', terminalCursor: '#2A7488', ...commonLightStatus, ansi: ['#394A5A', '#B83D45', '#247047', '#8A5C1C', '#2876A8', '#7658A8', '#287C88', '#536476', '#708090', '#D35B62', '#2F8A59', '#A87626', '#3D8EB8', '#946CC7', '#399AA8', '#1E2935'] }, 'light'),
  makePalette('paper', { canvas: '#FFFFFF', surface1: '#FAFBFC', surface2: '#F1F3F5', surface3: '#FFFFFF', platform: '#F5F7F9', text: '#20252B', muted: '#56616D', tertiary: '#74808C', border: '#D7DDE3', borderStrong: '#9AA6B2', accent: '#2E6B8A', accentHover: '#24556E', accentInk: '#FFFFFF', accentSoft: '#E2F0F6', selection: '#D5EAF3', focus: '#2E6B8A', terminalBackground: '#FFFFFF', terminalCursor: '#2E6B8A', ...commonLightStatus, ansi: ['#3A4652', '#B83D45', '#247047', '#8A5C1C', '#2876A8', '#7658A8', '#287C88', '#56616D', '#697783', '#D35B62', '#2F8A59', '#A87626', '#3D8EB8', '#946CC7', '#399AA8', '#20252B'] }, 'light'),
  makePalette('citrus', { canvas: '#FFFDFC', surface1: '#F4F5F6', surface2: '#ECEEF0', surface3: '#FFFFFF', platform: '#F1F2F3', text: '#2A211D', muted: '#6E625B', tertiary: '#827A74', border: '#D9DDE1', borderStrong: '#9AA2AA', accent: '#D95F23', accentHover: '#B94716', accentInk: '#FFFFFF', accentSoft: '#FFE8D8', selection: '#FFD7BF', focus: '#D95F23', terminalBackground: '#FAFAFA', terminalCursor: '#D95F23', ...commonLightStatus, ansi: ['#4A403B', '#B83D45', '#247047', '#8A5C1C', '#2876A8', '#7658A8', '#287C88', '#6E6252', '#887967', '#D35B62', '#2F8A59', '#A87626', '#3D8EB8', '#946CC7', '#399AA8', '#2A211D'] }, 'light'),
  makePalette('rose-noir', { canvas: '#0D0D0F', surface1: '#141416', surface2: '#1D1D20', surface3: '#242428', platform: '#18181B', text: '#F3F3F5', muted: '#B1B1B8', tertiary: '#8B8B93', border: '#2C2C31', borderStrong: '#63636C', accent: '#FF6FB5', accentHover: '#FF9CCC', accentInk: '#2B0D1E', accentSoft: '#3A162C', selection: '#4C1D39', focus: '#FF6FB5', terminalBackground: '#08080A', terminalCursor: '#FF6FB5', ...commonDarkStatus, ansi: ['#45454D', '#FF7A9F', '#8FE3B0', '#F4D27F', '#8AC7FF', '#D3A3FF', '#7DE4D4', '#F3F3F5', '#6C6C75', '#FF9AB8', '#B1F2C5', '#FFE0A3', '#B7DFFF', '#E5C7FF', '#A5F2E6', '#FFFFFF'] }, 'dark'),
  makePalette('high-contrast', { canvas: '#000000', surface1: '#111111', surface2: '#1D1D1D', surface3: '#292929', platform: '#161616', text: '#FFFFFF', muted: '#E6E6E6', tertiary: '#C6C6C6', border: '#6F6F6F', borderStrong: '#B5B5B5', accent: '#00E5FF', accentHover: '#7CFFFF', accentInk: '#001317', accentSoft: '#004C55', selection: '#004C55', focus: '#00E5FF', terminalBackground: '#000000', terminalCursor: '#00E5FF', ...commonDarkStatus, ansi: ['#FFFFFF', '#FF5F56', '#5AF78E', '#F3F99D', '#57C7FF', '#C38DFF', '#5CECC6', '#FFFFFF', '#B5B5B5', '#FF8C8C', '#9AFFB5', '#FFFFB2', '#9AD9FF', '#DEB7FF', '#9FFFE8', '#FFFFFF'] }, 'dark'),
]

export const PALETTES: Readonly<Record<PaletteId, PaletteDefinition>> = Object.freeze(
  Object.fromEntries(palettes.map(palette => [palette.id, palette])) as Record<PaletteId, PaletteDefinition>,
)

export function isPaletteId(value: unknown): value is PaletteId {
  return typeof value === 'string' && (PALETTE_IDS as readonly string[]).includes(value)
}

export function isPaletteSelectionId(value: unknown): value is PaletteSelectionId {
  return isPaletteId(value) || value === CUSTOM_PALETTE_ID
}

const customModeKeys = [
  'canvas', 'surface1', 'surface2', 'surface3', 'text', 'muted', 'border', 'borderStrong',
  'accent', 'accentHover', 'accentSoft', 'selection', 'focus', 'terminalBackground', 'terminalCursor',
] as const satisfies readonly (keyof CustomPaletteMode)[]

const hexColor = /^#[0-9a-f]{6}$/i

function isCustomMode(value: unknown): value is CustomPaletteMode {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return customModeKeys.every(key => typeof (value as Record<string, unknown>)[key] === 'string' && hexColor.test((value as Record<string, unknown>)[key] as string))
}

export function isCustomPalette(value: unknown): value is CustomPaletteSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  return record.version === 1 && typeof record.name === 'string' && !!record.name.trim() && record.name.length <= 64
    && isPaletteId(record.base) && (isCustomMode(record.colors) || (isCustomMode(record.light) && isCustomMode(record.dark)))
}

function customColors(value: CustomPaletteSettings, appearance: PaletteAppearance): CustomPaletteMode {
  if (isCustomMode(value.colors)) return value.colors
  // Profiles from the two-mode experiment are migrated deterministically to
  // the base palette's native semantics; the old second copy is never required.
  return appearance === 'dark' ? value.dark ?? value.light! : value.light ?? value.dark!
}

/** Creates a complete custom record from a built-in palette for the editor. */
export function createCustomPalette(base: PaletteId = DEFAULT_PALETTE_ID, name = 'Custom'): CustomPaletteSettings {
  const source = paletteFor(base).colors
  const copy = (value: PaletteModeColors): CustomPaletteMode => Object.fromEntries(customModeKeys.map(key => [key, value[key]])) as unknown as CustomPaletteMode
  return { version: 1, name: name.trim().slice(0, 64) || 'Custom', base, colors: copy(source) }
}

export function paletteFor(value: unknown): PaletteDefinition {
  return PALETTES[isPaletteId(value) ? value : DEFAULT_PALETTE_ID]
}

/** Resolves either a built-in selection or the persisted custom record. */
export function paletteForSettings(value: unknown): PaletteDefinition {
  const record = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined
  if (!record) return paletteFor(value)
  const selected = record?.palette
  if (selected !== CUSTOM_PALETTE_ID || !isCustomPalette(record?.custom)) return paletteFor(selected)
  const custom = record.custom
  const source = paletteFor(custom.base)
  const merge = (mode: PaletteModeColors, overrides: CustomPaletteMode): PaletteModeColors => ({ ...mode, ...overrides })
  return makePalette(CUSTOM_PALETTE_ID, merge(source.colors, customColors(custom, source.appearance)), source.appearance, custom.name)
}

export function resolvedPaletteTokens(value: unknown): Record<string, string> {
  const palette = paletteForSettings(value)
  return Object.fromEntries(Object.entries(palette.tokens))
}

export function paletteTokenPairs(value: unknown): Readonly<Record<string, string>> {
  return paletteForSettings(value).tokens
}

function channel(value: string): number {
  const normalized = value.length === 4 ? value.slice(1).split('').map(part => part + part).join('') : value.slice(1)
  const raw = Number.parseInt(normalized, 16) / 255
  return raw <= 0.03928 ? raw / 12.92 : ((raw + 0.055) / 1.055) ** 2.4
}

function luminance(value: string): number {
  if (!/^#[0-9a-f]{6}$/i.test(value)) return 0
  return .2126 * channel('#' + value.slice(1, 3)) + .7152 * channel('#' + value.slice(3, 5)) + .0722 * channel('#' + value.slice(5, 7))
}

/** WCAG contrast ratio for two opaque six-digit colors. */
export function contrastRatio(foreground: string, background: string): number {
  const a = luminance(foreground), b = luminance(background)
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
}

export interface PaletteContrastReport {
  primaryText: number
  secondaryText: number
  accent: number
  terminalCursor: number
  passes: boolean
}

/** Reports the roles a custom editor must keep readable in the selected palette. */
export function paletteContrastReport(value: unknown): PaletteContrastReport {
  const colors = paletteForSettings(value).colors
  const primaryText = contrastRatio(colors.text, colors.canvas)
  const secondaryText = contrastRatio(colors.muted, colors.canvas)
  const accent = contrastRatio(colors.accent, colors.canvas)
  const terminalCursor = contrastRatio(colors.terminalCursor, colors.terminalBackground)
  return { primaryText, secondaryText, accent, terminalCursor, passes: primaryText >= 7 && secondaryText >= 4.5 && accent >= 3 && terminalCursor >= 3 }
}

export function validatePaletteSettings(value: PaletteSettings): void {
  if (!isPaletteSelectionId(value.palette)) throw new Error('Unknown Rove palette')
  if (value.palette !== CUSTOM_PALETTE_ID) return
  if (!isCustomPalette(value.custom)) throw new Error('Custom palette is incomplete')
  if (!paletteContrastReport(value).passes) throw new Error('Custom palette does not meet the contrast requirements')
}

