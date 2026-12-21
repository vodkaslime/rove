import type { Context } from '@deepseek-ai/cordis'
import schema from '@deepseek-ai/schemastery'
import type {} from '@deepseek-ai/dsh-settings'
import { isAbsolute } from 'node:path'
import { z } from 'zod'

const path = z.string().refine(value => isAbsolute(value) && !value.includes('\0'))
/** An explicit decision applies to these exact source bytes, never to future changes. */
export const legacyRevisionSchema = z.object({ home: path, workspace: path, digest: z.string().regex(/^[a-f0-9]{64}$/) }).strict()
export type LegacyDataRevision = z.infer<typeof legacyRevisionSchema>
export const sameLegacyRevision = (a: LegacyDataRevision, b: LegacyDataRevision) => a.home === b.home && a.workspace === b.workspace && a.digest === b.digest

/** Native Settings owns deferred imports independently of the stopped Host's data. */
export function legacyDataDecisions(ctx: Context) {
  const scope = ctx.settings.register('rove-legacy-data', schema.object({ deferred: schema.array(schema.object({
    home: schema.string(), workspace: schema.string(), digest: schema.string(),
  })).default([]) }), { validate(value) {
    z.array(legacyRevisionSchema).parse(value.deferred)
    if (new Set(value.deferred.map(row => row.home)).size !== value.deferred.length) throw new Error('Duplicate deferred legacy data source')
  } })
  let tail: Promise<unknown> = Promise.resolve()
  ctx.effect(() => () => tail.then(() => undefined))
  return {
    read: (): LegacyDataRevision[] => scope.get().deferred.map(row => ({ ...row })),
    defer(revisions: readonly LegacyDataRevision[]) {
      const operation = tail.then(() => scope.update({ deferred: [
        ...scope.get().deferred.filter(row => !revisions.some(next => next.home === row.home)), ...revisions,
      ] }))
      tail = operation.catch(() => undefined)
      return operation
    },
  }
}
