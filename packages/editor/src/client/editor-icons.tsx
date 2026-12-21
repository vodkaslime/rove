const paths = {
  files: 'M3 6h6l2 2h10v12H3z M3 6V4h7l2 2h9v2',
  library: 'M4 4h16v16H4z M9 4v16',
  search: 'M21 21l-5-5 M18 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0',
  settings: 'M4 6h16 M4 12h16 M4 18h16 M8 3v6 M16 9v6 M10 15v6',
  more: 'M5 11v2 M12 11v2 M19 11v2',
  back: 'm14 5-7 7 7 7',
  plus: 'M12 5v14 M5 12h14',
  undo: 'M8 5 3 10l5 5 M3 10h10a6 6 0 0 1 0 12',
  redo: 'm16 5 5 5-5 5 M21 10H11a6 6 0 0 0 0 12',
}
export function EditorIcon({ name }: { name: keyof typeof paths }) {
  return <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d={paths[name]} /></svg>
}
