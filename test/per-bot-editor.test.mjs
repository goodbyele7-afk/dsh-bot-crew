import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const clientSource = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function loadHelpers() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', clientSource)(fakeWin);
  const fakeReact = { createElement: () => ({}), useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }) };
  return loaded.factory((id) => id === 'react' ? fakeReact : {}).__helpers;
}

test('per-bot editor drafts are stored independently keyed by bot.id (switching bots never mixes edits)', () => {
  const h = loadHelpers();
  assert.equal(typeof h.draftForBot, 'function', 'helper draftForBot exported');
  assert.equal(typeof h.patchDraftForBot, 'function', 'helper patchDraftForBot exported');

  const botA = { id: 'bot-gemini', name: 'Gemini', provider: 'google', model: 'gemini-4', persona: '人设A', brand: 'gemini', preset: 'ptc' };
  const botB = { id: 'bot-claude', name: 'Claude', provider: 'hua', model: 'claude-sonnet', persona: '人设B', brand: 'claude', preset: 'cordis' };

  // Open Gemini editor, change its model only (draftsMap is { [botId]: draft })
  let map = h.ensureBotDraft({}, botA);
  map = h.patchDraftForBot(map, botA.id, { provider: 'openai-codex', model: 'gpt-6.2-sol' });

  // Switch to Claude: Claude draft comes from Claude's own bot object, NOT Gemini's unsaved draft
  map = h.ensureBotDraft(map, botB);
  let draftsB = h.draftForBot(map, botB);
  assert.equal(draftsB.model, 'claude-sonnet', 'Claude draft keeps its own model, never inherits Gemini unsaved model');
  assert.equal(draftsB.name, 'Claude');
  assert.equal(draftsB.persona, '人设B');

  // Claude draft edited separately
  map = h.patchDraftForBot(map, botB.id, { provider: 'openrouter', model: 'anthropic/claude-4' });

  // Switch back to Gemini: Gemini's unsaved edits are still preserved intact and untouched by Claude
  const draftsBackA = h.draftForBot(map, botA);
  assert.equal(draftsBackA.provider, 'openai-codex');
  assert.equal(draftsBackA.model, 'gpt-6.2-sol');
  assert.equal(draftsBackA.name, 'Gemini', 'never cross-mutates other bot name');
});

test('Bot editing uses a dedicated non-overlay side panel (no shared BotModal mask blocking list clicks) and explicit per-row 编辑 button', () => {
  assert.ok(!clientSource.includes('function BotModal('), 'shared modal editor BotModal removed');
  assert.ok(clientSource.includes('BotEditorPanel'), 'dedicated BotEditorPanel component present');
  assert.ok(clientSource.includes('>编辑<') || clientSource.includes(`'编辑'`) || clientSource.includes('editLabel'), 'visible 编辑 button per bot row');
  assert.ok(!clientSource.includes('setBrand(ic.id); if (!name'), 'changing brand icon never mutates bot name');
});
