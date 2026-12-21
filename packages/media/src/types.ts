import type { FileAttachmentRef } from '@deepseek-ai/dsh-attachment/types'

export type MediaSource = { kind: 'file'; path: string } | { kind: 'url'; url: string } | { kind: 'attachment'; file: { attachmentId: FileAttachmentRef['attachmentId']; name: string; bytes: number } }
export type Cue = { start: number; end: number; text: string }
export type Subtitle = { id: string; name: string; cues: Cue[] }
export type MediaBookmark = { id: string; name: string; start: number; end: number | null }
export type MediaItem = {
  id: string; name: string; kind: 'audio' | 'video'; mediaType: string; source: MediaSource;
  position: number; duration: number | null; addedAt: string; subtitles: Subtitle[]; bookmarks: MediaBookmark[];
}
export type MediaLibrary = { revision: number; items: MediaItem[]; queue: string[]; selected: string | null }
export type MediaPreferences = {
  volume: number; muted: boolean; rate: number; repeat: 'off' | 'one' | 'all'; shuffle: boolean;
  backgroundAudio: boolean; fit: 'contain' | 'cover'; skipSeconds: number; subtitleSize: number;
}
export type MediaReference = { root: string; mediaId: string; title: string; start: number; end: number | null }
export type PlaybackState = {
  mediaId: string | null; status: 'idle' | 'loading' | 'paused' | 'playing' | 'ended' | 'error';
  position: number; duration: number | null; buffered: number; volume: number; muted: boolean; rate: number;
  loop: { start: number; end: number } | null; subtitleId: string | null; subtitleOffset: number; error?: string;
}
export type MediaCommand =
  | { type: 'select'; mediaId: string; position?: number; play?: boolean }
  | { type: 'play' | 'pause' | 'next' | 'previous' }
  | { type: 'seek'; position: number }
  | { type: 'loop'; start: number; end: number }
  | { type: 'clearLoop' }
  | { type: 'subtitle'; id: string | null; offset?: number }
export type PlayerInfo = { id: string; name: string; state: PlaybackState; updatedAt: number }
export type MediaSnapshot = {
  generation: string; revision: number; library: MediaLibrary;
  preferences: MediaPreferences; settingsRevision: number; players: PlayerInfo[];
}
export type MediaInfo = { lease: string; root: string; namespace: string; viewId: string; snapshot: MediaSnapshot; sessionId?: string; workspaceId?: string }
export type PendingCommand = { id: string; command: MediaCommand }
export type MediaPoll = { snapshot: MediaSnapshot; commands: PendingCommand[] }
export type MediaRequest = <T>(method: string, args?: unknown) => Promise<T>
export const defaultPreferences: MediaPreferences = { volume: 0.8, muted: false, rate: 1, repeat: 'off', shuffle: false, backgroundAudio: true, fit: 'contain', skipSeconds: 10, subtitleSize: 20 }
export const idlePlayback = (): PlaybackState => ({ mediaId: null, status: 'idle', position: 0, duration: null, buffered: 0, volume: .8, muted: false, rate: 1, loop: null, subtitleId: null, subtitleOffset: 0 })
export const emptyLibrary = (): MediaLibrary => ({ revision: 0, items: [], queue: [], selected: null })
export function mediaTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds), h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = total % 60
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(s).padStart(2, '0')
}
export const referenceText = (ref: MediaReference) => `${ref.title} · ${mediaTime(ref.start)}${ref.end === null ? '' : '–' + mediaTime(ref.end)}`
export const mediaExtensions = 'mp3,wav,flac,m4a,aac,ogg,opus,mp4,m4v,mov,webm,mkv,avi'.split(',')
export function mediaType(name: string, hint = ''): { mediaType: string; kind: 'audio' | 'video' } {
  const extension = name.split(/[?#]/)[0]!.split('.').at(-1)?.toLowerCase() ?? ''
  const types: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav', flac: 'audio/flac', m4a: 'audio/mp4', aac: 'audio/aac', ogg: 'audio/ogg', opus: 'audio/ogg', mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo' }
  const type = /^(audio|video)\/[a-z0-9.+-]+$/i.test(hint) ? hint : types[extension] ?? 'video/mp4'
  return { mediaType: type, kind: type.startsWith('audio/') ? 'audio' : 'video' }
}

/** Persisted blocks and links are untrusted module content. */
export function parseMediaReference(value: unknown): MediaReference | undefined {
  if (!value || typeof value !== 'object') return
  const ref = value as Partial<MediaReference>
  if (typeof ref.root !== 'string' || !ref.root || typeof ref.mediaId !== 'string' || !/^[0-9a-f-]{36}$/i.test(ref.mediaId) || typeof ref.title !== 'string'
    || typeof ref.start !== 'number' || !Number.isFinite(ref.start) || ref.start < 0 || ref.start > 31536000
    || ref.end !== null && (typeof ref.end !== 'number' || !Number.isFinite(ref.end) || ref.end <= ref.start || ref.end > 31536000)) return
  return { root: ref.root, mediaId: ref.mediaId, title: ref.title, start: ref.start, end: ref.end }
}
