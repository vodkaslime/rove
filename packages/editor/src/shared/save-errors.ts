/** Recognize provider errors without mistaking a filename for a revision conflict. */
export function saveFailureMessage(detail: string) {
  if (/^(?:Error:\s*)?(?:EACCES|EPERM|FS_PERMISSION_DENIED)(?=[:\s]|$)/i.test(detail)
    || /^cannot (?:write|list|open) .+: permission denied\.?$/i.test(detail))
    return 'Cannot save here. Check write permissions and retry.' as const
  if (/^(?:Error:\s*)?(?:ENOSPC|EDQUOT)(?=[:\s]|$)/i.test(detail) || /^No space left on device\.?$/i.test(detail))
    return 'Storage is full. Free up space and retry saving.' as const
  if (/^(?:Error:\s*)?EROFS(?=[:\s]|$)/i.test(detail))
    return 'This location is read-only. Make it writable before saving.' as const
}

export function isSaveConflict(detail: string) {
  if (saveFailureMessage(detail)) return false
  return /\b(?:FS_STALE_VERSION|FS_NOT_OBSERVED|FS_ALREADY_EXISTS)\b|^(?:Error:\s*)?EEXIST(?=[:\s]|$)/.test(detail)
    || /^(?:Error:\s*)?(?:The )?(?:disk )?(?:file|document)\b[^\n]*\bchanged\b/i.test(detail)
    || /^cannot (?:write|edit) .+: file (?:changed since it was read|no longer exists)\.?$/i.test(detail)
    || /^cannot overwrite existing .+ without reading it first\.?$/i.test(detail)
}
