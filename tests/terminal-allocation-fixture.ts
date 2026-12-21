import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Ordinary Host plugin gates existing provider calls without replacing process allocation. */
export async function terminalAllocationFixture(root: string) {
  const source = join(root, 'terminal-allocation.mjs'), config = join(root, 'terminal-allocation.yml')
  const allocation = join(root, 'hold-allocation'), snapshot = join(root, 'hold-snapshot')
  await writeFile(source, `import { existsSync } from 'node:fs';
    import { writeFile } from 'node:fs/promises';
    import { setTimeout as delay } from 'node:timers/promises';
    export const inject = ['subprocess', 'terminal'];
    export function apply(ctx) {
      const subprocess = ctx.subprocess, terminal = ctx.terminal;
      const originalResolve = subprocess.resolveExecutable, originalSnapshot = terminal.connectSession;
      const lifetime = new AbortController();
      async function wait(path, signal) {
        if (!existsSync(path)) return;
        await writeFile(path + '.entered', 'entered');
        while (existsSync(path)) await delay(10, undefined, { signal });
      }
      subprocess.resolveExecutable = async function (executable, options, signal) {
        await wait(${JSON.stringify(allocation)}, signal ? AbortSignal.any([signal, lifetime.signal]) : lifetime.signal);
        return originalResolve.call(this, executable, options, signal);
      };
      terminal.connectSession = async function (id) {
        const output = await originalSnapshot.call(this, id);
        await wait(${JSON.stringify(snapshot)}, lifetime.signal);
        return output;
      };
      ctx.effect(() => () => {
        lifetime.abort(); subprocess.resolveExecutable = originalResolve; terminal.connectSession = originalSnapshot;
      });
    }\n`)
  await writeFile(config, JSON.stringify([{ id: 'terminal-allocation', name: source }]))
  return { config, allocation, snapshot }
}
