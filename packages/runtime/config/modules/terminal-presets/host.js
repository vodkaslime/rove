// Presets own their data; applying one writes only its selected Terminal fields.
return {
  inject: ['settings', 'workspace'],
  apply(ctx) {
    const handle = (method, action) => ctx.effect(() => harness.handle(method, async args => {
      try { return { ok: true, value: await action(args) }; }
      catch (error) { return { ok: false, message: String(error.message || error) }; }
    }));
    let hash = 2166136261;
    for (const char of ctx.workspace.rootDir) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
    const namespace = 'rove-presets-' + moduleName + '-' + (hash >>> 0).toString(16);
    const color = () => Schema.union([Schema.string().pattern(/^#(?:[\da-f]{3}|[\da-f]{6})$/i), Schema.const(null)]);
    const fields = {
      fontFamily: Schema.string().pattern(/\S/).max(256),
      fontSize: Schema.number().step(1).min(8).max(32),
      cursorStyle: Schema.union(['block', 'bar', 'underline']),
      cursorBlink: Schema.boolean(),
      background: color(), foreground: color(), cursor: color(),
    };
    ctx.settings.register(namespace, Schema.object({
      presets: Schema.dict(Schema.object({
        name: Schema.string().pattern(/\S/).max(80).required(),
        values: Schema.object(fields).required(),
      })).default({}),
    }));
    const descriptor = ns => ctx.settings.describe({ redactSecrets: true }).find(item => item.ns === ns);
    const read = () => {
      const own = descriptor(namespace), terminal = descriptor('rove-terminal');
      if (!own) throw new Error('Preset settings are unavailable.');
      return { namespace, revision: own.revision, presets: own.value.presets, writable: ctx.settings.writable,
        terminal: terminal ? { revision: terminal.revision, value: terminal.value } : null };
    };
    const id = value => {
      if (typeof value !== 'string' || !/^preset-[a-z0-9-]{1,64}$/.test(value)) throw new Error('Invalid preset identity.');
      return value;
    };
    const revision = value => {
      if (!Number.isSafeInteger(value) || value < 0) throw new Error('Reload settings before writing.');
      return value;
    };
    handle('read', read);
    handle('save', async args => {
      id(args.id);
      if (!args.values || !Object.keys(args.values).length || Object.keys(args.values).some(key => !Object.prototype.hasOwnProperty.call(fields, key))) throw new Error('Select supported Terminal fields.');
      await ctx.settings.mutate(namespace, [{ op: 'set', path: ['presets', args.id], value: { name: args.name, values: args.values } }], revision(args.revision));
      return read();
    });
    handle('remove', async args => {
      await ctx.settings.mutate(namespace, [{ op: 'unset', path: ['presets', id(args.id)] }], revision(args.revision));
      return read();
    });
    handle('apply', async args => {
      const snapshot = read();
      if (snapshot.revision !== args.revision) throw new Error('The preset changed. Reload before applying.');
      const preset = snapshot.presets[id(args.id)];
      if (!preset || !snapshot.terminal) throw new Error('The preset or Terminal settings are unavailable.');
      const ops = Object.entries(preset.values).map(([key, value]) => ({
        op: value === null ? 'unset' : 'set',
        path: ['background', 'foreground', 'cursor'].includes(key) ? ['colors', key] : [key],
        ...(value === null ? {} : { value }),
      }));
      await ctx.settings.mutate('rove-terminal', ops, revision(args.terminalRevision));
      return read();
    });
  },
};
