import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

function loadHelpers() {
  let loaded = null;
  const fakeWin = { __ModuleLoader__: { load(d) { loaded = d; } }, addEventListener() {}, removeEventListener() {} };
  const fakeReact = { Fragment: 'F', memo: (fn) => fn, createElement: () => ({}), useState: () => [null, () => {}], useEffect: () => {}, useMemo: (f) => f(), useRef: (x) => ({ current: x }), useCallback: (f) => f };
  new Function('window', src)(fakeWin);
  return loaded.factory((id) => (id === 'react' ? fakeReact : {})).__helpers;
}

test('Inline parser supports angle-bracket links [label](<path>) and file paths cleanly (no raw [..](<..>) leak)', () => {
  const h = loadHelpers();
  const toks = h.splitInlineTokens('成品给你：[pelican-bike-ride.svg](<D:\\dsh-workspaces\\bot-crew\\grp-1\\pelican-bike-ride.svg>)，单文件动画。');
  assert.ok(!toks.some((t) => t.kind === 'text' && t.text.includes('](')), 'no raw markdown link syntax leaked into text tokens');
  const fileOrLink = toks.find((t) => t.kind === 'link' || t.kind === 'file');
  assert.ok(fileOrLink, 'produces link or file token');
  assert.ok(fileOrLink.text.includes('pelican-bike-ride.svg'), 'label is clean filename');
});

test('MessageBubble renders ReasoningBox OUTSIDE the bubble container (no nested double-card)', () => {
  const bStart = src.indexOf('const MessageBubble = memoFn(');
  const bEnd = src.indexOf('const DraftBubbles = memoFn(');
  const seg = src.slice(bStart, bEnd);
  // Structure: outer div (bc-msg-outer) contains avatar + inner column with ReasoningBox and bubble sibling
  assert.ok(seg.includes('bc-msg-body-col'), 'has sibling column wrapping reasoning + bubble');
  const bubbleIdx = seg.indexOf("className: 'bc-bubble'");
  const reasoningIdx = seg.indexOf('!isUser && m.reasoning && h(ReasoningBox');
  const colIdx = seg.indexOf("className: 'bc-msg-body-col'");
  assert.ok(colIdx > 0 && reasoningIdx > colIdx && bubbleIdx > reasoningIdx, 'reasoning and bubble are siblings inside bc-msg-body-col (reasoning before bubble, outside bubble card)');
});

test('Hover-only row action buttons (.bc-row-actions) and segmented view tabs (群聊 / 任务与文件) in header right', () => {
  assert.ok(src.includes('bc-row-actions'), 'row edit/delete buttons grouped in hover-revealed container');
  assert.ok(src.includes('.bc-row:hover .bc-row-actions') || src.includes('.bc-row:hover .bc-edit-btn'), 'CSS reveals action buttons on row hover');
  assert.ok(src.includes('bc-seg-tabs'), 'segmented view tabs class exists');
});
