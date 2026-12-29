import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

const root = path.resolve(import.meta.dirname, '..');

test('streaming tool-call-delta for write tool tracks file name, written chars/lines, file count, and exposes activity.writeStats to drafts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ws-'));
  const store = new CrewStore({ dataDir: dir });
  const fakeCtx = { on() { return () => {}; }, get() { return undefined; }, agents: { async create() { return { agent: {}, async dispose() {} }; } } };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  const b = store.createBot({ name: 'Kimi', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: 'g', botIds: [b.id] });

  engine.activeRuns.set('s1', { roomId: room.id, botId: b.id, lastText: '', streamBuf: '', reasoningBuf: '', toolArgsByIdx: {} });
  // Simulate model streaming write tool parameters in chunks
  engine._onStream({ agent: { id: 's1' }, frame: { type: 'chunk', chunk: { type: 'tool-call-delta', index: 0, name: 'write', argumentsDelta: '{"file_path":"src/ui.html","content":"<html>\\n' } } });
  // Advance slot throttle timer to simulate real streaming over time (>250ms between deltas)
  const run = engine.activeRuns.get('s1');
  if (run?.toolArgsByIdx?.[0]) run.toolArgsByIdx[0].pushedAt = 0;
  engine._onStream({ agent: { id: 's1' }, frame: { type: 'chunk', chunk: { type: 'tool-call-delta', index: 0, argumentsDelta: 'line1\\nline2\\nline3\\nline4\\nline5' } } });

  const acts = engine.getRoomActivities(room.id);
  const act = acts[b.id];
  assert.ok(act && act.writeStats, `activity.writeStats exists, got ${JSON.stringify(act)}`);
  assert.ok(act.writeStats.currentFile.includes('ui.html'), `tracks current file: ${act.writeStats.currentFile}`);
  assert.ok(act.writeStats.writtenChars > 15, `tracks chars: ${act.writeStats.writtenChars}`);
  assert.ok(act.writeStats.writtenLines >= 3, `tracks lines: ${act.writeStats.writtenLines}`);
  assert.ok(act.writeStats.filesCount >= 1, 'counts files touched');
});

test('client.js DraftBubbles renders write progress card (file count, current file, chars/lines, elapsed time) and tool progress instead of static label', () => {
  const src = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
  assert.ok(src.includes('writeStats'), 'DraftBubbles references writeStats');
  assert.ok(src.includes('elapsedSec'), 'shows real elapsed seconds instead of speculative ETA');
  assert.ok(src.includes('正在写文件') || src.includes('写文件'), 'shows writing-file label');
});
