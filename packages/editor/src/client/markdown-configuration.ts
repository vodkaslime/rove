import type { EditorState } from '@codemirror/state'

/** A field reads its own state's immutable configuration. The same original
 * field/plugin identities can then survive appearance changes in every pane. */
export type MarkdownOptions<T> = T | ((state: EditorState) => T)
export function markdownOptions<T>(options: MarkdownOptions<T>, state: EditorState): T {
  return typeof options === 'function' ? (options as (state: EditorState) => T)(state) : options
}

/** Derived configuration keeps the same identity until its source changes. */
export function mapMarkdownOptions<T extends object, U>(options: MarkdownOptions<T>, map: (value: T) => U): (state: EditorState) => U {
  const values = new WeakMap<T, U>()
  return state => {
    const source = markdownOptions(options, state)
    if (!values.has(source)) values.set(source, map(source))
    return values.get(source)!
  }
}
