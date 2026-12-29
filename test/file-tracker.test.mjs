import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

test('File tracker records writes from BOTH tool/call and tool/ptc-dispatch, resolving relative paths against room projectDir', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ft-'));
  const store = new CrewStore({ dataDir: dir });
  const listeners = [];
  const fakeCtx = { on(n, fn) { if (n === 'session/event') listeners.push(fn); return () => {}; }, get() { return undefined; }, agents: { async create() { return { agent: {}, async dispose() {} }; } } };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  const b = store.createBot({ name: 'Kimi', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: 'g', botIds: [b.id], projectDir: fs.mkdtempSync(path.join(os.tmpdir(), 'bc-proj-')) });

  engine.activeRuns.set('s1', { roomId: room.id, botId: b.id });

  // 1) PTC inner dispatch event writing a relative path 'index.html'
  engine._onSessionEvent({ id: 's1' }, { type: 'tool/ptc-dispatch', data: { name: 'write', arguments: { file_path: 'index.html', content: '<html>hi</html>' }, subCallId: 'sub1' } });
  // 2) Native tool/call event writing relative 'styles.css'
  engine._onSessionEvent({ id: 's1' }, { type: 'tool/call', data: { name: 'write', arguments: JSON.stringify({ path: 'styles.css', content: 'body{}' }), callId: 'c1' } });

  const files = store.getRoom(room.id).files || [];
  const paths = files.map((f) => f.path.replace(/\\/g, '/'));
  assert.ok(paths.some((p) => p.endsWith('/index.html') && p.startsWith(room.projectDir.replace(/\\/g, '/'))), `PTC inner write index.html recorded under projectDir, got: ${JSON.stringify(paths)}`);
  assert.ok(paths.some((p) => p.endsWith('/styles.css')), `native write styles.css recorded, got: ${JSON.stringify(paths)}`);
});

test('Scan-based fallback picks up files created via shell (bash/pwsh) inside projectDir during tool execution', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-ft2-'));
  const proj = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-proj2-'));
  const store = new CrewStore({ dataDir: dir });
  const fakeCtx = { on() { return () => {}; }, get() { return undefined; }, agents: { async create() { return { agent: {}, async dispose() {} }; } } };
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  engine.init();
  const b = store.createBot({ name: 'Claude', provider: 'workbuddy', model: 'm' });
  const room = store.createGroup({ name: 'g', botIds: [b.id], projectDir: proj });

  // Simulate a bot using pwsh to create timer.js on disk
  fs.writeFileSync(path.join(proj, 'timer.js'), 'console.log("pomodoro");');
  // Engine scans projectDir during/after tool activity -> should discover timer.js
  engine._scanProjectFiles(room.id, b.id, 0);
  const files = store.getRoom(room.id).files || [];
  assert.ok(files.some((f) => f.path.endsWith('timer.js')), 'shell-written timer.js discovered by project scan');
});
