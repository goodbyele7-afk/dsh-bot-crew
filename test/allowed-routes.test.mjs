import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ALLOWED_ROUTE_PROVIDERS, isAllowedRouteProvider, filterCatalogToAllowedRoutes, pickDefaultModel } from '../lib/presets.js';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

test('ONLY DeepSeek official billing providers are forbidden; WorkBuddy/Trae/hua etc are ALL allowed', () => {
  for (const bad of ['deepseek-account', 'deepseek-official', 'deepseek']) {
    assert.equal(isAllowedRouteProvider(bad), false, `${bad} official DeepSeek route must be banned`);
  }
  for (const ok of ['workbuddy', 'workbuddy-global', 'trae', 'qoder', 'google', 'openai-codex', 'hua', 'kele', 'qianwen-token-plan', 'openrouter', 'moonshotai-cn']) {
    assert.equal(isAllowedRouteProvider(ok), true, `${ok} must be allowed`);
  }
});

test('filterCatalogToAllowedRoutes removes ONLY DeepSeek official providers, keeps everything else (even DeepSeek models on workbuddy/hua)', () => {
  const raw = [
    { provider: 'deepseek-account', id: 'deepseek-chat' },
    { provider: 'deepseek-official', id: 'deepseek-flash' },
    { provider: 'workbuddy', id: 'deepseek-v4.1-flash' }, // served by WorkBuddy, NOT DeepSeek official -> allowed!
    { provider: 'hua', id: 'deepseek-v4.1-flash-1017' },   // served by hua -> allowed!
    { provider: 'google', id: 'gemini-4-hydrogen' },
  ];
  const filtered = filterCatalogToAllowedRoutes(raw);
  assert.deepEqual(filtered.map((x) => `${x.provider}/${x.id}`), [
    'workbuddy/deepseek-v4.1-flash',
    'hua/deepseek-v4.1-flash-1017',
    'google/gemini-4-hydrogen',
  ]);
});

test('engine blocks DeepSeek official account route at runtime (never creates agent on it) while allowing workbuddy/trae', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ds-ban-'));
  const store = new CrewStore({ dataDir: dir });
  const calls = [];
  const fakeCtx = {
    on() { return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        calls.push(opts);
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        return { agent: { id: opts.sessionId, model: { select() {} }, followup() {}, cancel() {}, async whenIdle() {} }, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  const badBot = store.createBot({ name: '误配DS官方', provider: 'deepseek-account', model: 'deepseek-chat' });
  await engine.sendUserMessage(store.openDirectRoom(badBot.id).id, 'hello', []);
  assert.equal(calls.length, 0, 'must NOT create an Agent on deepseek-account');
  assert.ok(store.getRoom(store.openDirectRoom(badBot.id).id).messages.some((m) => m.kind === 'error' && m.text.includes('DeepSeek 官方')));

  const okBot = store.createBot({ name: '走WB的DS', provider: 'workbuddy', model: 'deepseek-v4.1-flash' });
  await engine.sendUserMessage(store.openDirectRoom(okBot.id).id, 'hello', []);
  assert.equal(calls.length, 1, 'workbuddy provider IS allowed even for deepseek model');
});

test('pickDefaultModel recommends brand models without picking DeepSeek official providers', () => {
  const catalog = [
    { provider: 'deepseek-account', id: 'deepseek-chat' },
    { provider: 'workbuddy', id: 'deepseek-v4.1-flash' },
    { provider: 'workbuddy-global', id: 'grok-4.7' },
    { provider: 'hua', id: 'claude-sonnet-5-5-thinking' },
    { provider: 'google', id: 'gemini-4-hydrogen' },
  ];
  assert.equal(pickDefaultModel('deepseek', catalog).provider, 'workbuddy');
  assert.equal(pickDefaultModel('claude', catalog).provider, 'hua');
  assert.equal(pickDefaultModel('gemini', catalog).provider, 'google');
  assert.equal(pickDefaultModel('grok', catalog).provider, 'workbuddy-global');
  assert.equal(pickDefaultModel('deepseek', []).provider !== 'deepseek-account', true);
});
