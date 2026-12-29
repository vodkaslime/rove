import type { Context } from '@deepseek-ai/cordis'
import type { PropsLocale } from '@deepseek-ai/dsh-client-ui-slots'
import type { ToolCallViewProps, ToolPresentation } from '@deepseek-ai/dsh-client-ui-tool/client'
import { PROACTIVE_COMPLETE_TOOL } from '@rove/runtime/proactive-prompt'
import { useI18n, withLocale } from '../../../../apps/desktop/renderer/src/i18n.js'

/** Successful bookkeeping is represented by the source row; failures remain inspectable. */
function ProactiveCompletionRow({ block, toolName, inspect, t: toolT, presentation }: ToolCallViewProps & PropsLocale<'conversation'> & { presentation: ToolPresentation }) {
  const { t } = useI18n()
  if (!('kind' in block) || !block.isError) return null
  const { ToolRow, toolRowModel } = presentation
  const model = toolRowModel(toolName, block)
  return <ToolRow t={toolT} variant="others" toolName={toolName} icon={null}
    title={t('Could not finish checking')} summary="" bodyRaw={model.bodyRaw} output={model.output}
    errorSummary={model.errorSummary} state={model.state} inspect={inspect} />
}

export function installProactiveCompletionRow(ctx: Context): void {
  const presentation = ctx.toolPresentation
  ctx.slots.inject('tool.call.toolview', () => ctx.slots.register({
    name: 'tool.call.toolview', key: PROACTIVE_COMPLETE_TOOL, locale: 'conversation', inject: () => ({ presentation }),
  }, withLocale(ctx, ProactiveCompletionRow)))
}
