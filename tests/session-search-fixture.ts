import { createRoveRuntime } from '../packages/runtime/dist/index.js'
import { planningFixture, planningReply, planningTool } from './planning-fixture.js'

/** Real Agent turns with unrelated titles make title-only fallback insufficient. */
export async function seedSearchHistory(rootDir: string) {
  const model = await planningFixture()
  const runtime = await createRoveRuntime({ rootDir, profile: { provider: 'fixture', model: 'history-search', endpoint: model.endpoint } })
  const records: { id: string; title: string; prompt: string; answer: string }[] = []
  try {
    for (const [title, prompt, answer] of [
      ['Release notes', 'Remember the cobalt constellation for later.', 'The release is ready.'],
      ['Dependency review', 'Review the dependencies.', 'The amber lighthouse marks the result. <img src=x onerror=alert(1)>'],
      ['Unrelated discussion', 'BRAID is a complete word.', 'A separate discussion.'],
    ]) {
      const id = records.length ? await runtime.ctx.agent.select() : runtime.ctx.session.selectedId
      model.respond((_body, response) => planningReply(response, answer))
      await runtime.ctx.agent.run(prompt!)
      await runtime.ctx.agent.rename(id, title!)
      records.push({ id, title: title!, prompt: prompt!, answer: answer! })
    }
    return records
  } finally { await runtime.dispose(); await model.close() }
}

/** Durable nested delegation keeps searchable child answers out of parent message text. */
export async function seedSearchChildren(rootDir: string, observedModel?: Awaited<ReturnType<typeof planningFixture>>) {
  const model = observedModel ?? await planningFixture()
  const runtime = await createRoveRuntime({ rootDir, profile: { provider: 'fixture', model: 'child-search', endpoint: model.endpoint } })
  let delegated = false, nested = false
  model.respond((body, response) => {
    const prompts = body.messages.filter(message => message.role === 'user').map(message => JSON.stringify(message.content))
    if (prompts.some(prompt => prompt.includes('SEARCH_GRANDCHILD'))) planningReply(response, 'The quartz observatory contains the final findings.')
    else if (prompts.some(prompt => prompt.includes('SEARCH_CHILD'))) {
      if (!nested) {
        nested = true
        planningTool(response, 'subagent_fork', { description: 'Inspect final findings', prompt: 'SEARCH_GRANDCHILD', run_in_background: false })
      } else planningReply(response, 'The copper meadow contains the delegated findings.')
    } else if (!delegated) {
      delegated = true
      planningTool(response, 'subagent', { description: 'Inspect delegated findings', prompt: 'SEARCH_CHILD', run_in_background: true })
    } else planningReply(response, 'The investigation has finished.')
  })
  try {
    const parentId = runtime.ctx.session.selectedId
    await runtime.ctx.agent.run('Delegate the investigation and inspect its result.')
    // Harness creates a continuable child only on the background path. Wait for
    // its independently owned turn before closing the seeding runtime.
    const deadline = Date.now() + 15000
    while (runtime.ctx.agent.hasRunningTasks()) {
      if (Date.now() >= deadline) throw new Error('The delegated search history did not finish')
      await new Promise(resolve => setTimeout(resolve, 10))
    }
    await runtime.ctx.agent.rename(parentId, 'Investigation notes')
    const records = await runtime.ctx.sessionPersistence.list()
    const child = records.find(record => record.header.parentSession === parentId && record.header.origin === 'subagent')
    const grandchild = child && records.find(record => record.header.parentSession === child.header.id && record.header.origin === 'subagent')
    if (!child || !grandchild) throw new Error('The original subagent tools did not create the expected nested history')
    return { parentId, childId: child.header.id, grandchildId: grandchild.header.id,
      childQuery: 'copper meadow', grandchildQuery: 'quartz observatory' }
  } finally { await runtime.dispose(); if (!observedModel) await model.close() }
}
