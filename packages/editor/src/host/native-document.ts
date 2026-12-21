import { BlockNoteEditor, BlockNoteSchema, createBlockSpec, createExtension, createInlineContentSpec, defaultBlockSpecs, defaultInlineContentSpecs } from '@blocknote/core'
import { CommentMark } from '@blocknote/core/comments'
import type { Schema } from 'prosemirror-model'
import { calloutConfig, columnConfig, columnGroupConfig, fileConfig, imageConfig, inlineFormulaConfig, inlineImageConfig, preservedConfig, technicalConfig, webConfig } from '../shared/document-schema.js'
import { DocumentNodeCodec } from '../shared/document-node.js'
import type { NoteDocument } from '../shared/document.js'

const browserOnly = (): never => { throw new Error('Document rendering requires a browser.') }
let schema: Schema | undefined

/** BlockNote builds the same structural schema as the mounted editor. Only
 * rendering hooks differ; Host operations never mount an editor or a DOM. */
export function nativeDocumentSchema(): Schema {
  if (schema) return schema
  const blocks = BlockNoteSchema.create({ inlineContentSpecs: { ...defaultInlineContentSpecs,
    [inlineFormulaConfig.type]: createInlineContentSpec(inlineFormulaConfig, { render: browserOnly }),
    [inlineImageConfig.type]: createInlineContentSpec(inlineImageConfig, { render: browserOnly }),
  }, blockSpecs: { ...defaultBlockSpecs,
    image: createBlockSpec(imageConfig, { meta: { fileBlockAccept: ['image/*'] }, runsBefore: ['file'], render: browserOnly })(),
    file: createBlockSpec(fileConfig, { meta: defaultBlockSpecs.file.implementation.meta, render: browserOnly })(),
    callout: createBlockSpec(calloutConfig, { render: browserOnly })(),
    [columnGroupConfig.type]: createBlockSpec(columnGroupConfig, { renderFrame: browserOnly })(),
    [columnConfig.type]: createBlockSpec(columnConfig, { renderFrame: browserOnly })(),
    math: createBlockSpec(technicalConfig('math'), { render: browserOnly })(),
    mermaid: createBlockSpec(technicalConfig('mermaid'), { render: browserOnly })(),
    [webConfig.type]: createBlockSpec(webConfig, { render: browserOnly })(),
    [preservedConfig.type]: createBlockSpec(preservedConfig, { render: browserOnly })(),
  } })
  const editor = BlockNoteEditor.create({ schema: blocks, extensions: [createExtension(() => ({ key: 'roveNativeCommentSchema', tiptapExtensions: [CommentMark] }))()] })
  schema = editor.pmSchema
  return schema
}

export class NativeDocumentCodec extends DocumentNodeCodec {
  constructor(document: NoteDocument) { super(document, nativeDocumentSchema()) }
}
