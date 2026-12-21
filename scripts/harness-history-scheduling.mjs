/** Keep the original frame decoder responsive during large cold-history reads. */
export function adaptHistoryScheduling(source, local) {
  const previous = 'const ZSTD_DECODE_YIELD_INTERVAL_MS = 500'
  if (source.split(previous).length !== 2) throw new Error(`Missing original history scheduling interval in ${local}`)
  return source.replace(previous, 'const ZSTD_DECODE_YIELD_INTERVAL_MS = 16')
}
