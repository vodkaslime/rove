import { BlockNoteSchema, defaultBlockSpecs, defaultInlineContentSpecs, defaultStyleSpecs } from '@blocknote/core'

export const commentSchema = BlockNoteSchema.create({ blockSpecs: { paragraph: defaultBlockSpecs.paragraph }, inlineContentSpecs: defaultInlineContentSpecs,
  styleSpecs: { bold: defaultStyleSpecs.bold, italic: defaultStyleSpecs.italic, underline: defaultStyleSpecs.underline, strike: defaultStyleSpecs.strike, code: defaultStyleSpecs.code } })
