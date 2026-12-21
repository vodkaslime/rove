import type {} from '@deepseek-ai/dsh-client-locale/client'

export const namespace = 'example.counter'
export const en = {
  title: 'Example counter', tab: 'Counter', description: 'A shared counter beside your terminal.',
  count: 'Count', loading: 'Loading…', increment: 'Increment', invalidLabel: 'Enter a label of 1–80 characters',
}
export const zh: Record<keyof typeof en, string> = {
  title: '示例计数器', tab: '计数器', description: '终端旁的共享计数器。',
  count: '计数', loading: '加载中…', increment: '增加', invalidLabel: '请输入 1–80 个字符的名称',
}
declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap { 'example.counter': keyof typeof en }
}
