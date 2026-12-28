import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';

const root = path.resolve(import.meta.dirname, '..');
const src = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

// Load client pure helpers via sandboxed window loader
function loadHelpers() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  const fakeReact = { Fragment: 'F', memo: (fn) => fn, createElement: () => ({}), useState: () => [null, () => {}], useEffect: () => {}, useMemo: (f) => f(), useRef: (x) => ({ current: x }), useCallback: (f) => f };
  new Function('window', src)(fakeWin);
  const mod = loaded.factory((id) => (id === 'react' ? fakeReact : {}));
  return mod.__helpers;
}

test('Markdown parser: splitMarkdownBlocks handles fenced code blocks, lists, headings, quotes, tables, paragraphs', () => {
  const h = loadHelpers();
  assert.equal(typeof h.splitMarkdownBlocks, 'function', 'splitMarkdownBlocks helper exists');
  const md = '# 标题\n\n一段 **加粗** 和 `code`。\n\n```js\nconst a = 1;\nconsole.log(a);\n```\n\n- 第一项\n- 第二项\n\n> 引用说明';
  const blocks = h.splitMarkdownBlocks(md);
  assert.equal(blocks[0].type, 'heading');
  assert.equal(blocks[0].level, 1);
  assert.equal(blocks[0].text, '标题');
  assert.ok(blocks.some((b) => b.type === 'code' && b.lang === 'js' && b.text.includes('console.log(a)')));
  assert.ok(blocks.some((b) => b.type === 'list' && b.items.length === 2 && b.items[0] === '第一项'));
  assert.ok(blocks.some((b) => b.type === 'quote' && b.text.includes('引用说明')));

  // Unclosed code fence during streaming must still render as code block (not swallowed)
  const streaming = '前面文字\n```python\ndef hello():';
  const sb = h.splitMarkdownBlocks(streaming);
  assert.ok(sb.some((b) => b.type === 'code' && b.lang === 'python' && b.text.includes('def hello()')));
});

test('Markdown parser: splitInlineTokens parses bold, inline code and safe links without XSS', () => {
  const h = loadHelpers();
  assert.equal(typeof h.splitInlineTokens, 'function');
  const toks = h.splitInlineTokens('使用 **粗体** 和 `npm run dev` 以及 [文档](https://example.com) 就行');
  assert.ok(toks.some((t) => t.kind === 'bold' && t.text === '粗体'));
  assert.ok(toks.some((t) => t.kind === 'code' && t.text === 'npm run dev'));
  assert.ok(toks.some((t) => t.kind === 'link' && t.href === 'https://example.com'));

  // Reject javascript: protocol links
  const evil = h.splitInlineTokens('[点我](javascript:alert(1))');
  assert.ok(!evil.some((t) => t.kind === 'link'), 'javascript: links never rendered as anchor');
});

test('MessageBubble uses RichText (not plain m.text) and hover copy action; model editor has search filter; @ popup supports keyboard', () => {
  assert.ok(src.includes('function RichText(') || src.includes('const RichText'), 'RichText component exists');
  assert.ok(src.includes('RichText, { text:') || src.includes("h(RichText, { text:"), 'MessageBubble and DraftBubbles render RichText');
  assert.ok(src.includes('bc-msg-copy'), 'message copy button class exists');
  assert.ok(!src.includes('dangerouslySetInnerHTML'), 'never uses dangerouslySetInnerHTML (XSS safe)');
  assert.ok(src.includes('bc-model-search'), 'model search input class exists');
  assert.ok(/mentionHighlight|mentionIdx|mentionSel/i.test(src), 'mention keyboard selection state tracked');
});

test('Tool result status marks tool message toolStatus=error/success and persists + dirty-updates it for delta sync', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-toolst-'));
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: 'DS', brand: 'deepseek', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: 'g', botIds: [b.id] });
  store.addMessage(room.id, { id: 'tool-call123', kind: 'tool', senderType: 'tool', botId: b.id, senderName: 'DS', text: '调用工具 read', toolName: 'read' });

  assert.equal(typeof store.updateToolStatus, 'function', 'store.updateToolStatus exists');
  const updated = store.updateToolStatus(room.id, 'call123', 'read', true);
  assert.ok(updated, 'tool status updated by callId');
  assert.equal(store.getRoom(room.id).messages[0].toolStatus, 'error');
  assert.ok(store.dirtyUpdatedMsgIds.has('tool-call123'), 'tool update included in dirtyUpdatedMsgIds for SSE delta');

  // Also mark failure for ptc- dispatch
  store.addMessage(room.id, { id: 'ptc-sub99', kind: 'tool', senderType: 'tool', botId: b.id, senderName: 'DS', text: '调用工具 bash · 运行测试', toolName: 'bash' });
  const u2 = store.updateToolStatus(room.id, 'sub99', 'bash', true);
  assert.ok(u2, 'ptc tool updated');
  assert.equal(store.getRoom(room.id).messages[1].toolStatus, 'error');
});
