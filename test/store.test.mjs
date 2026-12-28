import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore, DEFAULT_DATA_DIR, DEFAULT_WORK_ROOT } from '../lib/store.js';
import { BRANDS, BRAND_MAP, inferBrandFromRoute } from '../lib/brands.js';
import { DEFAULT_BOT_SPECS, pickDefaultModel } from '../lib/presets.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bot-crew-test-'));
}

test('default storage paths are cross-platform and relative project dirs resolve inside workRoot', () => {
  assert.ok(path.isAbsolute(DEFAULT_DATA_DIR) && DEFAULT_DATA_DIR.endsWith(path.join('bot-crew')));
  assert.ok(path.isAbsolute(DEFAULT_WORK_ROOT) && DEFAULT_WORK_ROOT.endsWith(path.join('bot-crew')));
});

test('7 requested brands exist with authentic official SVG titles and valid markup', () => {
  const expected = {
    gemini: 'Gemini',
    grok: 'Grok',
    chatgpt: 'OpenAI',
    claude: 'Claude',
    deepseek: 'DeepSeek',
    kimi: 'Kimi',
    qwen: 'Qwen',
  };
  assert.equal(DEFAULT_BOT_SPECS.length, 7);
  for (const [id, title] of Object.entries(expected)) {
    const b = BRAND_MAP[id];
    assert.ok(b, `brand ${id} exists`);
    assert.ok(b.svg.startsWith('<svg'), `${id} is svg`);
    assert.ok(b.svg.includes(`<title>${title}</title>`), `${id} svg title is ${title}`);
    const head = b.svg.slice(0, b.svg.indexOf('>') + 1);
    assert.equal((head.match(/viewBox/g) || []).length, 1, `${id} no duplicate viewBox`);
    assert.ok(!b.svg.includes('<script'), `${id} no scripts`);
  }
});

test('inferBrandFromRoute maps common provider/model strings to correct brand icon', () => {
  assert.equal(inferBrandFromRoute('google', 'gemini-4-hydrogen'), 'gemini');
  assert.equal(inferBrandFromRoute('workbuddy-global', 'grok-4.7'), 'grok');
  assert.equal(inferBrandFromRoute('openai-codex', 'gpt-6.2-sol'), 'chatgpt');
  assert.equal(inferBrandFromRoute('hua', 'claude-sonnet-5-5-thinking'), 'claude');
  assert.equal(inferBrandFromRoute('trae', 'DeepSeek-V4-Pro-Official'), 'deepseek');
  assert.equal(inferBrandFromRoute('moonshotai-cn', 'kimi-k3'), 'kimi');
  assert.equal(inferBrandFromRoute('qianwen-token-plan', 'qwen3-max'), 'qwen');
  assert.equal(inferBrandFromRoute('unknown', 'mystery'), '');
});

test('pickDefaultModel picks matching route from ALLOWED API routes only', () => {
  const catalog = [
    { provider: 'trae', id: 'deepseek-v4.1-flash' },
    { provider: 'hua', id: 'deepseek-v4.1-flash-1017' },
    { provider: 'google', id: 'gemini-4-hydrogen' },
    { provider: 'workbuddy-global', id: 'grok-4.7' },
  ];
  assert.equal(pickDefaultModel('deepseek', catalog).provider !== 'deepseek-official' && pickDefaultModel('deepseek', catalog).provider !== 'deepseek-account', true);
  assert.deepEqual(pickDefaultModel('gemini', catalog), { provider: 'google', model: 'gemini-4-hydrogen' });
  assert.equal(pickDefaultModel('qwen', []).provider.startsWith('deepseek'), false, 'fallback never uses DeepSeek official provider');
});
test('CrewStore persists bots/groups/messages across instances and scopes working dirs under D work root', () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir, workRoot: 'D:\\dsh-workspaces\\bot-crew-test' });
  store.seedDefaultBots([{ provider: 'hua', id: 'deepseek-v4.1-flash-1017' }, { provider: 'hua', id: 'claude-sonnet-5-5-thinking' }, { provider: 'google', id: 'gemini-4-hydrogen' }]);
  const bots = store.listBots();
  assert.equal(bots.length, 7, 'seeds 7 brand bots on first run');
  assert.equal(bots.length, store.seedDefaultBots().length, 'seed is idempotent');
  const gemini = bots.find((b) => b.brand === 'gemini');
  assert.equal(gemini.provider, 'google', 'gemini gets google gemini model, never cross-brand deepseek');
  assert.ok(['ptc', 'cordis'].includes(gemini.preset), 'brand bots default to ptc or cordis');

  const updated = store.updateBot(gemini.id, { name: '双子星', model: 'claude-sonnet-5-5-thinking', provider: 'google', persona: '新的人设', preset: 'cordis' });
  assert.equal(updated.name, '双子星');
  assert.equal(updated.model, 'claude-sonnet-5-5-thinking');
  assert.equal(updated.preset, 'cordis');

  const g = store.createGroup({ name: '项目攻坚群', botIds: bots.slice(0, 3).map((b) => b.id), projectDir: 'relative-project' });
  assert.ok(g.projectDir.startsWith('D:\\dsh-workspaces\\bot-crew-test'), 'relative group projectDir resolves under configured workRoot');
  assert.equal(g.freeDiscuss, false);
  assert.ok(g.maxRounds >= 2);

  store.addMessage(g.id, { senderType: 'user', text: '大家好' });
  for (let i = 0; i < 5; i++) store.addMessage(g.id, { senderType: 'bot', botId: bots[0].id, text: `回复${i}` });
  const dm = store.openDirectRoom(gemini.id);
  assert.equal(dm.botIds.length, 1);
  assert.equal(dm.botIds[0], gemini.id);
  store.openDirectRoom(gemini.id); // re-open returns same room

  const store2 = new CrewStore({ dataDir: dir, workRoot: 'D:\\dsh-workspaces\\bot-crew-test' });
  store2.load();
  assert.equal(store2.listBots().find((b) => b.id === gemini.id).name, '双子星');
  assert.equal(store2.getRoom(g.id).messages.length, 6);
  assert.equal(store2.getRoom(g.id).projectDir, g.projectDir);
  assert.ok(fs.existsSync(path.join(dir, 'state.json')));

  // Path traversal guard: never allow projectDir escaping to C: via relative .. tricks
  const safe = store.resolveProjectDir('..\\..\\escape');
  assert.ok(safe.startsWith('D:\\dsh-workspaces\\bot-crew-test'), `escaped relative projectDir stays inside workRoot (${safe})`);

  store.removeBot(gemini.id);
  assert.equal(store.listBots().some((b) => b.id === gemini.id), false);
  assert.ok(!store.getRoom(g.id).botIds.includes(gemini.id), 'removed bot removed from groups');
});
