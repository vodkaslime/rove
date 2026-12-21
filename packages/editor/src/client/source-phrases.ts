import type { MessageKey } from '@rove/runtime/i18n'

const phrases = {
  Find: 'Find', Replace: 'Replace', next: 'Next match', previous: 'Previous match', all: 'Select all matches',
  'match case': 'Match case', regexp: 'Regular expression', 'by word': 'Whole word', replace: 'Replace',
  'replace all': 'Replace all', close: 'Close', 'Go to line': 'Go to line', go: 'Go',
  'Fold line': 'Fold line', 'Unfold line': 'Unfold line', 'folded code': 'Folded code', unfold: 'Unfold code',
  'Folded lines': 'Folded lines', 'Unfolded lines': 'Unfolded lines', to: 'to',
  'replaced match on line $': 'Replaced match on line $', 'replaced $ matches': 'Replaced $ matches',
  'current match': 'Current match', 'on line': 'on line', Completions: 'Completions',
  'Control character': 'Control character',
  null: 'null', bell: 'bell', backspace: 'backspace', newline: 'newline', 'vertical tab': 'vertical tab',
  'carriage return': 'carriage return', escape: 'escape', 'zero width space': 'zero width space',
  'zero width non-joiner': 'zero width non-joiner', 'zero width joiner': 'zero width joiner',
  'left-to-right mark': 'left-to-right mark', 'right-to-left mark': 'right-to-left mark',
  'line separator': 'line separator', 'left-to-right override': 'left-to-right override',
  'right-to-left override': 'right-to-left override', 'left-to-right isolate': 'left-to-right isolate',
  'right-to-left isolate': 'right-to-left isolate', 'pop directional isolate': 'pop directional isolate',
  'paragraph separator': 'paragraph separator', 'zero width no-break space': 'zero width no-break space',
  'object replacement': 'object replacement',
} as const satisfies Record<string, MessageKey>

/** Original CodeMirror phrase keys remain separate from shared product copy. */
export function sourcePhrases(t: (key: typeof phrases[keyof typeof phrases]) => string): Record<string, string> {
  return Object.fromEntries(Object.entries(phrases).map(([key, message]) => [key, t(message)]))
}
