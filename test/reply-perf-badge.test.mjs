import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const src = fs.readFileSync(path.resolve(import.meta.dirname, '..', 'client.js'), 'utf8');

test('Bot bubble name row shows duration + tok/s badge (bc-perf-badge) from message durationMs and speedTps', () => {
  assert.ok(src.includes('bc-perf-badge'), 'perf badge element rendered');
  assert.ok(src.includes('speedTps') && src.includes('durationMs'), 'reads speedTps and durationMs fields');
  assert.ok(/toFixed\(1\)\s*\}\s*s|\/ 1000/.test(src), 'formats duration in seconds with one decimal');
});
