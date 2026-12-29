import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('Expanded ToolGroupRow prevents flex-shrink compression and overlapping lines inside flex-column .bc-stream', () => {
  // Global guard: children of .bc-stream must never be squashed vertically
  assert.ok(src.includes('.bc-stream > * { flex-shrink: 0; }'), '.bc-stream direct children have flex-shrink: 0');
  const idx = src.indexOf('const ToolGroupRow = memoFn(');
  const end = src.indexOf('const HistoryMessageList', idx);
  const seg = src.slice(idx, end);
  assert.ok(seg.includes('flexShrink: 0'), 'ToolGroupRow container sets flexShrink: 0');
  assert.ok(seg.includes('lineHeight: 1.6') || seg.includes('lineHeight: 1.5'), 'expanded detail rows specify explicit lineHeight');
  assert.ok(!seg.includes("className: 'bc-tool', 'data-status'"), 'expanded rows do not reuse .bc-tool inline bubble class that has align-self/max-width squeeze');
});
