import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function loadHelpers() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  new Function('window', src)(fakeWin);
  const fakeReact = {
    createElement: (t, p, ...c) => ({ type: t, props: { ...(p || {}), children: c.length === 1 ? c[0] : c } }),
    memo: (f) => f, Fragment: 'F', useState: (x) => [x, () => {}], useEffect() {}, useMemo: (f) => f(), useCallback: (f) => f, useRef: (x) => ({ current: x }),
  };
  return loaded.factory((id) => id === 'react' ? fakeReact : {});
}

test('foldConsecutiveTools collapses runs of tool messages into a compact group with count, so tool spam never floods chat', () => {
  const mod = loadHelpers();
  const h = mod.__helpers;
  assert.equal(typeof h.foldConsecutiveTools, 'function');
  const msgs = [
    { id: 'u1', kind: 'user', text: '你好' },
    { id: 't1', kind: 'tool', toolName: 'glob', text: '调用工具 glob *' },
    { id: 't2', kind: 'tool', toolName: 'read', text: '调用工具 read a.txt' },
    { id: 't3', kind: 'tool', toolName: 'pwsh', text: '调用工具 pwsh node -v' },
    { id: 'b1', kind: 'bot', text: '我查完了' },
  ];
  const folded = h.foldConsecutiveTools(msgs);
  assert.equal(folded.length, 3, '3 tool messages folded into 1 compact group row');
  assert.equal(folded[1]._toolGroup, true);
  assert.equal(folded[1].count, 3);
  assert.equal(folded[1].items.length, 3);
  assert.equal(folded[0].id, 'u1');
  assert.equal(folded[2].id, 'b1');
});

test('Draft bubble does NOT render an empty "正在思考…" body bubble when only reasoning is streaming (reasoning box is enough)', () => {
  const mod = loadHelpers();
  const drafts = [{ botId: 'b-gemini', text: '', reasoning: 'let me read the file first...' }];
  const botMeta = { 'b-gemini': { brand: 'gemini', name: 'Gemini' } };
  const fakeReact = {
    createElement: (t, p, ...c) => ({ type: t, props: { ...(p || {}), children: c } }),
    Fragment: 'FRAGMENT',
  };
  const DraftBubbles = mod.__components?.DraftBubbles;
  assert.ok(DraftBubbles, '__components.DraftBubbles exported for testing');
  const tree = DraftBubbles({ drafts, botMeta, iconUrl: '/api', typingLabel: '正在思考', Portal: null });
  const str = JSON.stringify(tree, (k, v) => typeof v === 'function' ? undefined : v);
  // Should contain ReasoningBox, but NOT an empty bubble text '正在思考' body row
  assert.ok(!str.includes('正在思考…'), `no redundant '正在思考…' empty bubble when reasoning box is shown: got ${str.slice(0, 500)}`);
});

test('CSS: .bc-tool does NOT run opacity fade animation (prevents pale horizontal bar ghosts)', () => {
  assert.ok(!src.includes('.bc-msg, .bc-tool, .bc-approval { animation:'), 'tool bars excluded from fade-in animation');
});
