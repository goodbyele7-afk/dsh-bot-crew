import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';
import { BotMemoryStore, extractSearchText } from '../lib/bot-tools.js';

test('BotMemoryStore: profile scope is shared across groups, project scope is isolated per room', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-mem-'));
  const store = new BotMemoryStore(path.join(dir, 'bot-memory.json'));
  store.remember('bot-claude', 'profile', '老板喜欢简洁直接的回复，讨厌花哨 emoji', '偏好');
  store.remember('bot-claude', 'room:grpA', 'grpA 的项目用 React 框架，接口在 /api/v1', 'grpA 技术栈');
  store.remember('bot-claude', 'room:grpB', 'grpB 的项目是纯 Python 脚本', 'grpB 技术栈');

  const inA = store.listFor('bot-claude', 'grpA');
  const inB = store.listFor('bot-claude', 'grpB');

  assert.ok(inA.some((m) => m.content.includes('简洁直接')), 'profile memory visible in room A');
  assert.ok(inB.some((m) => m.content.includes('简洁直接')), 'profile memory visible in room B');
  assert.ok(inA.some((m) => m.content.includes('React')), 'room A sees its own project memory');
  assert.ok(!inA.some((m) => m.content.includes('Python')), 'room A does NOT see room B project memory');

  // Forget works
  store.forget('bot-claude', inA.find((m) => m.content.includes('React')).id);
  assert.ok(!store.listFor('bot-claude', 'grpA').some((m) => m.content.includes('React')), 'forgotten memory removed');
});

test('extractSearchText reads ctx.web source items cleanly', () => {
  const out = extractSearchText({ items: [{ title: 'Example', url: 'https://example.com', snippet: 'Some snippet' }] });
  assert.ok(out.includes('Example') && out.includes('https://example.com') && out.includes('Some snippet'));
});

test('Engine mounts ONLY prefixed bot_* and crew_* tools in bot session scope, never polluting global tools', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ut-'));
  const store = new CrewStore({ dataDir: dir });
  let globalRegisteredCount = 0;
  const scopeRegistered = new Map();
  const fakeCtx = {
    on() { return () => {}; },
    get(name) {
      if (name === 'approval') return { setPolicy() {} };
      if (name === 'tools') return { register() { globalRegisteredCount++; }, guard() {} };
      if (name === 'web') return {
        search: async (req) => ({ items: [{ title: `结果:${req.query}`, url: 'https://ddg.example', snippet: '免费搜索内容' }] }),
        fetch: async (req) => ({ content: `页面正文：${req.url}` }),
      };
      return undefined;
    },
    agents: {
      async create(opts) {
        const tmap = new Map();
        const scope = {
          get: (n) => n === 'agentPresets' ? { mount: async () => {} } : (n === 'tools' ? { register(t) { tmap.set(t.name, t); }, guard() {}, restrict() {} } : undefined),
          tools: { register(t) { tmap.set(t.name, t); }, guard() {}, restrict() {} },
          systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} },
        };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        scopeRegistered.set(opts.sessionId, tmap);
        return { agent: { id: opts.sessionId, model: { select() {} }, followup() {}, cancel() {}, async whenIdle() {} }, async dispose() {} };
      },
    },
  };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  const b = store.createBot({ name: 'Kimi', provider: 'workbuddy', model: 'm' });
  const grp = store.createGroup({ name: 'g', botIds: [b.id] });
  const pdir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-proj-test-'));
  store.updateGroup(grp.id, { projectDir: pdir });
  await engine._ensureBotAgent(b, grp.id, pdir);

  assert.equal(globalRegisteredCount, 0, 'MUST NOT register anything on global ctx.tools (avoids overlapping main interface)');
  const tmap = [...scopeRegistered.values()][0];
  for (const expected of ['bot_search_web', 'bot_fetch_url', 'bot_search_files', 'bot_find_files', 'crew_memory']) {
    assert.ok(tmap.has(expected), `bot scope has ${expected}`);
  }

  // Test bot_search_web actually calls ctx.web.search and returns results
  const searchRes = await tmap.get('bot_search_web').execute({ query: '番茄钟' });
  assert.ok(JSON.stringify(searchRes).includes('免费搜索内容'), `bot_search_web returns real search results: ${JSON.stringify(searchRes)}`);

  // Test bot_search_files and bot_find_files on real projectDir with Chinese regex/keyword
  fs.writeFileSync(path.join(pdir, 'app.js'), 'function startTimer() { return 25; }\n');
  fs.mkdirSync(path.join(pdir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(pdir, 'src', 'util.js'), 'const helper = 1;\n');

  const grepRes = await tmap.get('bot_search_files').execute({ pattern: 'startTimer' });
  assert.ok(JSON.stringify(grepRes).includes('app.js'), `bot_search_files finds startTimer in app.js: ${JSON.stringify(grepRes)}`);
  const globRes = await tmap.get('bot_find_files').execute({ pattern: '**/*.js' });
  assert.ok(JSON.stringify(globRes).includes('util.js') && JSON.stringify(globRes).includes('app.js'), `bot_find_files finds js files: ${JSON.stringify(globRes)}`);
});
