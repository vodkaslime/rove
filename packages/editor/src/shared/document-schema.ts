import { defaultBlockSpecs, defaultProps } from '@blocknote/core'
import { columnGroupType, columnType } from './document-columns.js'
import { inlineMathType, type TechnicalKind } from './document-technical.js'
import { webBlockType } from './document-web.js'
import { inlineImageType } from './document-inline-images.js'

/** The native document structure is shared by presentation and Host editing.
 * Renderers remain Client-owned; no DOM or React implementation belongs here. */
export const calloutConfig = { type: 'callout' as const, propSchema: { ...defaultProps,
  tone: { default: 'note', values: ['note', 'tip', 'warning'] as const } }, content: 'inline' as const }
export const imageConfig = { ...defaultBlockSpecs.image.config, propSchema: { ...defaultBlockSpecs.image.config.propSchema, alt: { default: '' } } }
export const fileConfig = { ...defaultBlockSpecs.file.config, propSchema: { ...defaultBlockSpecs.file.config.propSchema, showPreview: { default: true } } }
export const columnGroupConfig = { type: columnGroupType as typeof columnGroupType, propSchema: { gap: { default: 24 } }, content: 'none' as const,
  layoutOnly: true, children: { allow: [columnType], min: 2 } }
export const columnConfig = { type: columnType as typeof columnType, propSchema: { width: { default: 1 } }, content: 'none' as const,
  layoutOnly: true, placeable: 'namedOnly' as const, children: { allow: 'blocks' as const } }
export const technicalConfig = <T extends TechnicalKind>(type: T) => ({ type, propSchema: { source: { default: '' } }, content: 'none' as const })
export const inlineFormulaConfig = { type: inlineMathType as typeof inlineMathType, propSchema: { source: { default: '' } }, content: 'none' as const }
export const inlineImageConfig = { type: inlineImageType as typeof inlineImageType, propSchema: {
  url: { default: '' }, alt: { default: '' }, caption: { default: '' }, width: { default: 0 }, height: { default: 0 }, href: { default: '' },
}, content: 'none' as const }
export const webConfig = { type: webBlockType as typeof webBlockType, content: 'none' as const, propSchema: {
  href: { default: '' }, title: { default: '' }, description: { default: '' }, siteName: { default: '' },
  display: { default: 'bookmark', values: ['bookmark', 'embed'] as const },
} }
export const preservedType = 'rovePreserved'
export const preservedConfig = { type: preservedType as typeof preservedType, propSchema: { payload: { default: '' } }, content: 'none' as const }

/** Enable maintained table controls on every full native writing surface. */
export const documentTableOptions = { splitCells: true, headers: true }
