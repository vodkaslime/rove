import { Temporal } from '@js-temporal/polyfill'
import type { MemoFields } from './types.js'

export const calendarAt = (instant: string, zone: string) => Temporal.Instant.from(instant).toZonedDateTimeISO(zone).toPlainDate().toString()
export const localTimeAt = (instant: string, zone: string) => Temporal.Instant.from(instant).toZonedDateTimeISO(zone).toPlainTime().toString({ smallestUnit: 'minute' })
export function localInstant(date: string, time: string, zone: string) {
  return Temporal.PlainDateTime.from(`${date}T${time || '09:00'}`).toZonedDateTime(zone, { disambiguation: 'reject' }).toInstant().toString()
}
/** Advance from the original calendar anchor, preserving month ends and wall time through DST. */
export function nextReminder(fields: Pick<MemoFields, 'repeat' | 'repeatAnchor' | 'remindAt' | 'timeZone'>, after: number) {
  if (!fields.repeat || !fields.remindAt) return null
  const origin = Temporal.Instant.from(fields.repeatAnchor ?? fields.remindAt).toZonedDateTimeISO(fields.timeZone)
  const now = Temporal.Instant.fromEpochMilliseconds(after).toZonedDateTimeISO(fields.timeZone)
  if (Temporal.ZonedDateTime.compare(origin, now) > 0) return origin.toInstant().toString()
  const unit = { daily: 'days', weekly: 'weeks', monthly: 'months', yearly: 'years' }[fields.repeat] as 'days' | 'weeks' | 'months' | 'years'
  let count = Math.max(1, origin.until(now, { largestUnit: unit })[unit])
  let next = origin.add({ [unit]: count })
  while (Temporal.ZonedDateTime.compare(next, now) <= 0) next = origin.add({ [unit]: ++count })
  return next.toInstant().toString()
}
