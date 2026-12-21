/** Contribute the installed capability to the workspace Agent's prompt. */
export const inject = ['systemPrompt']
export function apply(ctx) {
  ctx.systemPrompt.section({ name: 'example:focus-timer', order: 3000, text: 'The workspace has a Focus timer panel. Its Start, Pause and Reset controls belong to the user.' })
}
