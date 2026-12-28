import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewEngine } from '../lib/engine.js';
import { CrewStore } from '../lib/store.js';

test('bots mount ONLY ptc or cordis presets (never chat), with complete:true custom persona override', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-p-'));
  const store = new CrewStore({ dataDir: dir });
  const presetsMounted = [];
  const sections = [];
  const fakeCtx = {
    on() { return () => {}; },
    approval: { setPolicy() {} },
    agents: {
      async create(opts) {
        const scope = {
          get(name) {
            if (name === 'agentPresets') return { mount: async (_c, id) => { presetsMounted.push(id); } };
            return undefined;
          },
          systemPrompt: {
            section(s) { sections.push(s); },
            getSectionOrder() { return 10; },
            context() {},
          },
        };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        return { agent: { id: opts.sessionId, followup() {}, async whenIdle() {} } };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  await engine.ready;

  const ptcBot = store.createBot({ name: 'PTC工', provider: 'hua', model: 'claude-sonnet-5-5-thinking', persona: '我是 PTC 专员', preset: 'ptc' });
  await engine.sendUserMessage(store.openDirectRoom(ptcBot.id).id, 'hi', []);

  const corBot = store.createBot({ name: '创造手', provider: 'hua', model: 'claude-sonnet-5-5-thinking', persona: '我是创造专员', preset: 'cordis' });
  await engine.sendUserMessage(store.openDirectRoom(corBot.id).id, 'hi', []);

  assert.deepEqual(presetsMounted, ['ptc', 'cordis'], 'only ptc and cordis presets are mounted');
  assert.ok(!presetsMounted.includes('chat'), 'chat preset is NEVER used');
  assert.equal(sections.filter((s) => s.name === 'deployment:persona-prefix').length, 2, 'both bots override preset persona prefix via same-name section');
  assert.ok(sections.every((s) => s.name !== 'deployment:persona-prefix' || s.complete !== true), 'complete is not true so tool instructions & runtime context stay available');
});
