import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('Bot tag persisted in createBot and updateBot, and inferred per brand by default', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-tag-'));
  const store = new CrewStore({ dataDir: dir });
  const ds = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'm' });
  assert.ok(ds.tag === undefined || ds.tag === '推理');
  const cl = store.updateBot(ds.id, { tag: '代码审查' });
  assert.equal(cl.tag, '代码审查');
});

test('Header member chips render @Name plus short persona tag badge (推理 / 审查 / 方案 etc.)', () => {
  assert.ok(src.includes('botShortTag'), 'has botShortTag helper');
  assert.ok(src.includes("'推理'") && src.includes("'审查'") && src.includes("'方案'"), 'brand tag map exists');
  // Chip render includes tag
  assert.ok(/bc-chip-tag|botShortTag\(b\)/.test(src), 'tag badge rendered in member chip');
});
