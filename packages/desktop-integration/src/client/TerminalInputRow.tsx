import { useI18n, withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'
import type { Context } from '@deepseek-ai/cordis'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ToolCallViewProps } from '@deepseek-ai/dsh-client-ui-tool/client'
import type { ToolPresentation } from '@deepseek-ai/dsh-client-ui-tool/client'
import { IconApiOutline14 } from '@deepseek-ai/dsh-client-ui-primitives'

/** A terminal input acknowledgement, without a synthetic command exit status. */
function TerminalInputRow({ toolName, block, inspect, t: toolT, presentation }: ToolCallViewProps & PropsLocale<'conversation'> & { presentation: ToolPresentation }) {
  const { t, locale } = useI18n()
  const { ToolRow, toolRowModel, parsedToolCall } = presentation
  const model = toolRowModel(toolName, block)
  const call = parsedToolCall(block)
  const text = call?.args.text
  const input = text === '\u0003' ? 'Ctrl+C' : typeof text === 'string' ? JSON.stringify(text).slice(0, 100) : t("Receiving input…")
  return <ToolRow t={toolT} variant="code" toolName={toolName} icon={<IconApiOutline14 />}
    title={t("Send input to visible terminal")} summary={`${input}${call?.args.submit === true ? t(" · Enter") : ''}`}
    bodyRaw={model.bodyRaw} output={model.output} errorSummary={model.errorSummary} state={model.state} inspect={inspect} />
}

/** Reuse the original conversation Tool slot and disclosure renderer. */
export function installTerminalInputRow(ctx: Context) {
  const presentation = ctx.toolPresentation
  return ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
    name: 'tool.call.toolview', key: 'terminal_input', locale: 'conversation', inject: () => ({ presentation }),
  }, withLocale(ctx, TerminalInputRow)))
}
