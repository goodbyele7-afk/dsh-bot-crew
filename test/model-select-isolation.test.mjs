import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { CrewStore } from '../lib/store.js';
import { createHttpHandlers } from '../lib/http.js';
import os from 'node:os';

const root = path.resolve(import.meta.dirname, '..');
const clientSource = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function loadPureHelpers() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', clientSource)(fakeWin);
  const fakeReact = { createElement: () => ({}), useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) };
  return loaded.factory((id) => id === 'react' ? fakeReact : {}).__helpers;
}

test('buildModelOptions NEVER loses current provider/model even if missing from fetched catalog (prevents browser fallback to item #1)', () => {
  const h = loadPureHelpers();
  assert.equal(typeof h.buildModelOptions, 'function', 'helper buildModelOptions exported');
  const models = [
    { provider: 'trae', id: 'deepseek-v4.1-flash', name: 'DeepSeek Flash', providerName: 'Trae' },
    { provider: 'openai-codex', id: 'gpt-6.2-sol', name: 'GPT-6.2 Sol', providerName: 'OpenAI' },
  ];
  const opts = h.buildModelOptions(models, { provider: 'google', model: 'gemini-4-pro-custom' });
  // The first option must represent the bot's CURRENT model (never silently becomes trae/deepseek!)
  assert.ok(opts.some((o) => o.provider === 'google' && o.model === 'gemini-4-pro-custom'), 'current custom provider/model included as an option');
  // Option values are opaque unique indices, never provider::model string matching!
  const values = opts.map((o) => o.value);
  assert.equal(new Set(values).size, values.length, 'option values are unique');
});

test('updating bot model for ONE bot never touches any other bot (store + HTTP isolation)', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-iso-m-'));
  const store = new CrewStore({ dataDir: dir });
  store.seedDefaultBots([{ provider: 'trae', id: 'deepseek-v4.1-flash', model: 'deepseek-v4.1-flash' }]);
  const engine = { catalog: async () => [] };
  const h = createHttpHandlers({ store, engine, iconDir: path.join(root, 'assets', 'icons') });
  const fakeRes = () => ({ statusCode: 0, headers: {}, chunks: [], setHeader(k, v) { this.headers[k] = v; }, end(c) { if (c) this.chunks.push(c); this.writableEnded = true; }, json() { return JSON.parse(this.chunks.join('')); } });
  const peer = { principal: { kind: 'owner' } };

  // Update Gemini ONLY
  const body = JSON.stringify({ id: 'bot-gemini', provider: 'google', model: 'gemini-4-hydrogen' });
  const req = { async *[Symbol.asyncIterator]() { yield Buffer.from(body); } };
  const res = fakeRes();
  await h.updateBot(req, res, peer);

  const bots = store.listBots();
  assert.deepEqual({ p: bots.find((b) => b.id === 'bot-gemini').provider, m: bots.find((b) => b.id === 'bot-gemini').model }, { p: 'google', m: 'gemini-4-hydrogen' });
  for (const id of ['bot-grok', 'bot-chatgpt', 'bot-claude', 'bot-deepseek', 'bot-kimi', 'bot-qwen']) {
    const b = bots.find((x) => x.id === id);
    assert.notEqual(`${b.provider}/${b.model}`, 'google/gemini-4-hydrogen', `${id} unaffected`);
  }
});

test('engine passes explicit bot provider/model into ctx.agents.create AND re-asserts model.select on every run (not preset/default inheritance)', async () => {
  const { CrewEngine } = await import('../lib/engine.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-engine-m-'));
  const store = new CrewStore({ dataDir: dir });
  let capturedCreate = null;
  const selectCalls = [];
  const fakeCtx = {
    on() { return () => {}; },
    get(name) { return name === 'approval' ? { setPolicy() {} } : undefined; },
    agents: {
      async create(opts) {
        capturedCreate = opts;
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        return {
          agent: {
            id: opts.sessionId,
            model: { select(s) { selectCalls.push(s); } },
            followup() {}, cancel() {}, async whenIdle() {},
          },
          async dispose() {},
        };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  const b1 = store.createBot({ name: 'B1', provider: 'hua', model: 'claude-sonnet-5-5-thinking', preset: 'ptc' });
  await engine.sendUserMessage(store.openDirectRoom(b1.id).id, 'hi', []);
  assert.equal(capturedCreate.agentOptions.provider, 'hua');
  assert.equal(capturedCreate.agentOptions.model, 'claude-sonnet-5-5-thinking');
  assert.ok(selectCalls.some((s) => s.provider === 'hua' && s.model === 'claude-sonnet-5-5-thinking'), 'model.select explicitly called with bot model');
});
