/** Shared vocabulary; translation and preference ownership stay with Harness. */
export { en } from './en.js'
export { zh } from './zh.js'
import type { en } from './en.js'
export type MessageKey = keyof typeof en
export type Messages = { readonly [K in MessageKey]: string }
type Placeholders<S extends string> = S extends `${string}{${infer P}}${infer Rest}` ? P | Placeholders<Rest> : never
export type MessageParams<K extends MessageKey> = Record<Placeholders<typeof en[K]>, string | number>
export type MessageArgs<K extends MessageKey> = [Placeholders<typeof en[K]>] extends [never] ? [params?: never] : [params: MessageParams<K>]
export type Translate = <K extends MessageKey>(key: K, ...args: MessageArgs<K>) => string
