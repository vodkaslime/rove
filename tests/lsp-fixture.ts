import { fileURLToPath } from 'node:url'
import { join } from 'node:path'

/** Shared real TypeScript program for app-level language-navigation checks. */
export const typescriptSource = [
  'export interface Shape {',
  '  area(): number',
  '}',
  '',
  'export class Circle implements Shape {',
  '  constructor(private r: number) {}',
  '  area(): number { return Math.PI * this.r * this.r }',
  '}',
  '',
  'export function describe(s: Shape): string {',
  '  return `area=${s.area()}`',
  '}',
  '',
  'const c = new Circle(2)',
  'export const text = describe(c)',
  '',
].join('\n')

export const lspQueries = [
  { operation: 'goToDefinition', file_path: 'shapes.ts', line: 15, character: 22 },
  { operation: 'findReferences', file_path: 'shapes.ts', line: 10, character: 17 },
  { operation: 'goToImplementation', file_path: 'shapes.ts', line: 1, character: 18 },
  { operation: 'hover', file_path: 'shapes.ts', line: 14, character: 15 },
]

/** Actual installed server; its TypeScript path is explicit for temporary workspaces. */
export function typescriptServer() {
  return { command: process.execPath, args: [fileURLToPath(new URL('../node_modules/typescript-language-server/lib/cli.mjs', import.meta.url)), '--stdio'],
    extensionToLanguage: { '.ts': 'typescript', '.tsx': 'typescriptreact' },
    initializationOptions: { tsserver: { path: fileURLToPath(new URL('../node_modules/typescript/lib/tsserver.js', import.meta.url)) } },
  }
}

/** A separately launched protocol fixture for failure and lifecycle checks. */
export function controlledServer(root: string) {
  return { command: process.execPath, args: [fileURLToPath(new URL('./fixtures/lsp-server.mjs', import.meta.url))],
    extensionToLanguage: { '.rove-lsp': 'typescript' },
    env: { ROVE_LSP_LOG: join(root, 'lsp.jsonl'), ROVE_LSP_CRASH_MARKER: join(root, 'crashed') },
    shutdownTimeoutMs: 500, killGraceMs: 200,
  }
}
