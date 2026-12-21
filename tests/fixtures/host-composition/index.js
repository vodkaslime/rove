import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'

/** Test-only controls owned independently of the providers being withdrawn. */
export default class HostComposition extends TypertRemoteService {
  static inject = ['loader']
  replacements = new Map()
  constructor(ctx) { super(ctx, 'hostComposition') }
  async change(target, mode) {
    const entry = this.ctx.loader.resolve(`include:${target}`)
    const replacement = this.replacements.get(target)
    if (replacement) {
      await entry.parent.remove(replacement)
      this.replacements.delete(target)
    }
    await entry.update({ disabled: mode !== 'original' })
    await this.ctx.loader.await()
    let owner = entry
    if (mode === 'alternate') {
      // Keep the original implementation, configuration and Loader rules;
      // replace its configured owner, not its service with a test double.
      const id = `host-composition-${target}`
      await entry.parent.create({ ...entry.options, id, disabled: false })
      this.replacements.set(target, id)
      await this.ctx.loader.await()
      owner = this.ctx.loader.resolve(`include:${id}`)
    }
    const failures = []
    for (const runtime of this.ctx.registry.values()) for (const fiber of runtime.fibers) {
      if (fiber.state !== 3) continue
      try { await fiber.await() } catch (error) { failures.push(String(error)) }
    }
    return { active: Boolean(owner.fiber?.uid), owner: owner.id, failures }
  }
}
