import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { ALLOWED_ROUTE_PROVIDERS, isAllowedRouteProvider, filterCatalogToAllowedRoutes, pickDefaultModel, isOfficialDeepSeekProvider } from '../lib/presets.js';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

test('DeepSeek official providers are allowed by default (user can pick them) and can be blocked via allowOfficialDeepSeek=false', () => {
  for (const off of ['deepseek-account', 'deepseek-official', 'deepseek']) {
    assert.equal(isOfficialDeepSeekProvider(off), true);
    assert.equal(isAllowedRouteProvider(off), true, `${off} allowed when allowOfficialDeepSeek defaults true`);
    assert.equal(isAllowedRouteProvider(off, false), false, `${off} rejected when allowOfficialDeepSeek=false`);
  }
  for (const ok of ['workbuddy', 'workbuddy-global', 'trae', 'qoder', 'google', 'openai-codex', 'hua', 'kele', 'qianwen-token-plan']) {
    assert.equal(isAllowedRouteProvider(ok), true);
    assert.equal(isAllowedRouteProvider(ok, false), true, 'non-official providers unaffected by allowOfficialDeepSeek flag');
  }
});

test('filterCatalogToAllowedRoutes keeps official DeepSeek in dropdown by default and filters them when allowOfficial=false', () => {
  const raw = [
    { provider: 'deepseek-account', id: 'deepseek-chat' },
    { provider: 'deepseek-official', id: 'deepseek-flash' },
    { provider: 'workbuddy', id: 'deepseek-v4.1-flash' },
  ];
  assert.deepEqual(filterCatalogToAllowedRoutes(raw, true).map((x) => `${x.provider}/${x.id}`), [
    'deepseek-account/deepseek-chat', 'deepseek-official/deepseek-flash', 'workbuddy/deepseek-v4.1-flash',
  ]);
  assert.deepEqual(filterCatalogToAllowedRoutes(raw, false).map((x) => `${x.provider}/${x.id}`), [
    'workbuddy/deepseek-v4.1-flash',
  ]);
});

function makeMiniCtx(calls) {
  return {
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
}

test('engine allows deepseek-account when allowOfficialDeepSeek=true (default), blocks when false', async () => {
  const dir1 = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ds-allow-'));
  const s1 = new CrewStore({ dataDir: dir1 });
  const c1 = [];
  const e1 = new CrewEngine({ ctx: makeMiniCtx(c1), store: s1, dataDir: dir1, allowOfficialDeepSeek: true });
  const b1 = s1.createBot({ name: '官方DS', provider: 'deepseek-account', model: 'deepseek-chat' });
  await e1.sendUserMessage(s1.openDirectRoom(b1.id).id, 'hi', []);
  assert.equal(c1.length, 1, 'official deepseek-account agent IS created when allowOfficialDeepSeek=true');

  const dir2 = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ds-deny-'));
  const s2 = new CrewStore({ dataDir: dir2 });
  const c2 = [];
  const e2 = new CrewEngine({ ctx: makeMiniCtx(c2), store: s2, dataDir: dir2, allowOfficialDeepSeek: false });
  const b2 = s2.createBot({ name: '误配DS官方', provider: 'deepseek-account', model: 'deepseek-chat' });
  await e2.sendUserMessage(s2.openDirectRoom(b2.id).id, 'hi', []);
  assert.equal(c2.length, 0, 'must NOT create Agent on deepseek-account when allowOfficialDeepSeek=false');
});

test('pickDefaultModel NEVER auto-picks DeepSeek official wallet for recommendations even when allowOfficial is true', () => {
  const catalog = [
    { provider: 'deepseek-account', id: 'deepseek-chat' },
    { provider: 'workbuddy', id: 'deepseek-v4.1-flash' },
    { provider: 'workbuddy-global', id: 'grok-4.7' },
    { provider: 'hua', id: 'claude-sonnet-5-5-thinking' },
    { provider: 'google', id: 'gemini-4-hydrogen' },
  ];
  assert.equal(pickDefaultModel('deepseek', catalog).provider, 'workbuddy', 'auto-pick still prefers WorkBuddy over official wallet');
  assert.equal(pickDefaultModel('deepseek', [{ provider: 'deepseek-account', id: 'deepseek-chat' }]).provider !== 'deepseek-account', true, 'never fall back auto-pick to official wallet');
});
