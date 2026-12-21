import type { Cue } from './types.js'

const stamp = (input: string) => {
  const match = /^(?:(\d{1,4}):)?(\d{2}):(\d{2})[.,](\d{3})$/.exec(input)
  if (!match || +match[2]! > 59 || +match[3]! > 59) throw new Error('Invalid subtitle timestamp.')
  return +(match[1] ?? 0) * 3600 + +match[2]! * 60 + +match[3]! + +match[4]! / 1000
}
/** Read only cue text, never execute subtitle markup or fetch external resources. */
export function parseSubtitles(source: string): Cue[] {
  if (source.length > 4 * 1024 * 1024) throw new Error('Subtitles are limited to 4 MiB.')
  const cues: Cue[] = []
  for (const block of source.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n[ \t]*\n/)) {
    const lines = block.trim().split('\n')
    if (/^(WEBVTT|NOTE|STYLE|REGION)(\s|$)/.test(lines[0] ?? '')) continue
    const index = lines.findIndex(line => line.includes('-->'))
    if (index < 0) continue
    const match = /^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines[index]!)
    if (!match) throw new Error('Invalid subtitle cue.')
    const start = stamp(match[1]!), end = stamp(match[2]!)
    if (end <= start) throw new Error('Subtitle end must follow its start.')
    const text = lines.slice(index + 1).join('\n').replace(/<[^>]*>/g, '')
      .replace(/&(amp|lt|gt|nbsp|quot|apos);/g, (_, key: string) => ({ amp: '&', lt: '<', gt: '>', nbsp: ' ', quot: '"', apos: "'" }[key]!)).trim()
    if (text) cues.push({ start, end, text })
    if (cues.length > 20000) throw new Error('Subtitles are limited to 20,000 cues.')
  }
  if (!cues.length) throw new Error('Choose an SRT or WebVTT file with timed subtitles.')
  return cues.sort((a, b) => a.start - b.start || a.end - b.end)
}
export function activeCues(cues: readonly Cue[], time: number) {
  let lo = 0, hi = cues.length
  while (lo < hi) { const mid = (lo + hi) >>> 1; if (cues[mid]!.start <= time) lo = mid + 1; else hi = mid }
  // Bound rendering even for pathological overlapping tracks.
  return cues.slice(Math.max(0, lo - 32), lo).filter(cue => cue.end > time)
}
