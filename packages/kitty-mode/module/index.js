return { inject: ['workspace', 'workspaceRegistry', 'settings'], async apply(ctx) {
  const root = ctx.workspace.rootDir;
  const workspace = ctx.workspaceRegistry.list().find(item => item.path === root);
  if (!workspace) throw new Error('The workspace is not registered.');
  const namespace = 'rove-kitty-' + workspace.id;
  const placement = () => ({
    size: Schema.union([24, 32, 40]).default(32),
    intervalSeconds: Schema.number().min(10).max(180).step(1).default(30),
    edge: Schema.union(['top', 'bottom']).default('top'),
  });
  ctx.settings.register(namespace, Schema.object({
    // `cute` is accepted only to migrate saved configurations from the retired cat.
    type: Schema.union(['cyber', 'siamese', 'big-orange', 'cute']).default('cyber'),
    cyber: Schema.object({
      ...placement(),
      coat: Schema.union(['ginger', 'tuxedo', 'cream']).default('tuxedo'),
      glow: Schema.union(['off', 'soft', 'vivid']).default('vivid'),
    }).default({}),
    siamese: Schema.object({
      ...placement(),
      coat: Schema.union(['seal', 'chocolate', 'blue']).default('seal'),
      accessory: Schema.union(['none', 'ribbon']).default('none'),
      pace: Schema.union(['gentle', 'playful']).default('playful'),
    }).default({}),
    orange: Schema.object({
      ...placement(),
      coat: Schema.union(['honey', 'marmalade']).default('honey'),
      expression: Schema.union(['bright', 'curious', 'sleepy']).default('bright'),
      pace: Schema.union(['amble', 'stroll']).default('amble'),
    }).default({}),
    // Compatibility inputs for profiles written before cat types were added.
    // Normal writes use only type and the three independent profile objects.
    cute: Schema.object({
      size: Schema.union([24, 32, 40]),
      intervalSeconds: Schema.number().min(10).max(180).step(1),
      edge: Schema.union(['top', 'bottom']),
      coat: Schema.union(['milk', 'blush', 'mist']),
      accessory: Schema.union(['none', 'ribbon']),
      pace: Schema.union(['gentle', 'playful']),
    }).default(undefined),
    coat: Schema.union(['ginger', 'tuxedo', 'cream', 'cute', 'big-orange']),
    size: Schema.union([24, 32, 40]),
    intervalSeconds: Schema.number().min(10).max(180).step(1),
    edge: Schema.union(['top', 'bottom']),
    glow: Schema.union(['off', 'soft', 'vivid']),
  }));
  const descriptor = () => ctx.settings.describe().find(item => item.ns === namespace);
  const oldFields = ['coat', 'size', 'intervalSeconds', 'edge', 'glow'];
  const flatLegacy = row => row?.user && !row.user.type && oldFields.some(key => row.user[key] !== undefined);
  const needsMigration = row => flatLegacy(row) || row?.user?.type === 'cute' || row?.user?.cute !== undefined || row?.user?.orange?.expression === 'sleepy';
  const row = descriptor();
  if (needsMigration(row) && ctx.settings.writable) {
    const old = row.user;
    const flat = flatLegacy(row);
    const previousType = flat ? (['cute', 'big-orange'].includes(old.coat) ? old.coat : 'cyber') : old.type || 'cyber';
    const type = previousType === 'cute' ? 'siamese' : previousType;
    const ops = [{ op: 'set', path: ['type'], value: type }];
    if (old.orange?.expression === 'sleepy') ops.push({ op: 'set', path: ['orange', 'expression'], value: 'bright' });
    const oldCoats = { milk: 'seal', blush: 'chocolate', mist: 'blue' };
    for (const field of ['size', 'intervalSeconds', 'edge', 'coat', 'accessory', 'pace']) {
      if (old.cute?.[field] !== undefined && old.siamese?.[field] === undefined) {
        ops.push({ op: 'set', path: ['siamese', field], value: field === 'coat' ? oldCoats[old.cute.coat] : old.cute[field] });
      }
    }
    if (flat) for (const profile of ['cyber', 'siamese', 'orange']) {
      for (const field of ['size', 'intervalSeconds', 'edge']) {
        const nested = old[profile]?.[field] ?? (profile === 'siamese' ? old.cute?.[field] : undefined);
        if (old[field] !== undefined && nested === undefined) ops.push({ op: 'set', path: [profile, field], value: old[field] });
      }
    }
    if (flat && ['tuxedo', 'ginger', 'cream'].includes(old.coat) && old.cyber?.coat === undefined) ops.push({ op: 'set', path: ['cyber', 'coat'], value: old.coat });
    if (flat && old.glow !== undefined && old.cyber?.glow === undefined) ops.push({ op: 'set', path: ['cyber', 'glow'], value: old.glow });
    ops.push(...[...oldFields, 'cute'].filter(field => old[field] !== undefined).map(field => ({ op: 'unset', path: [field] })));
    await ctx.settings.mutate(namespace, ops, row.revision);
  }
  // Read-only legacy providers can still display their saved companion.
  ctx.effect(() => harness.handle('info', () => ({ namespace, root, legacy: Boolean(flatLegacy(descriptor())) })));
} };
