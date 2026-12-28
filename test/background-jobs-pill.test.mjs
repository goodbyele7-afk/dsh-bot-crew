import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHttpHandlers } from '../lib/http.js';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-jobs-')); }

function mockRes() {
  return { statusCode: 0, headers: {}, chunks: [], setHeader() {}, end(c) { if (c) this.chunks.push(c); this.writableEnded = true; }, json() { return JSON.parse(this.chunks.join('')); } };
}

test('Backend job listing returns ONLY jobs belonging to the current group bots, with non-consuming output tails and owner-bot names', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const b1 = store.createBot({ name: 'DeepSeek', provider: 'workbuddy', model: 'm1' });
  const b2 = store.createBot({ name: 'Claude', provider: 'workbuddy', model: 'm2' });
  const group = store.createGroup({ name: '后台群', botIds: [b1.id, b2.id] });

  const engine = new CrewEngine({ ctx: {}, store, dataDir: dir });
  // Simulate two live bot handles (sessionId sess-1, sess-2) and one job from unrelated session
  engine.handles.set(`${b1.id}::${group.id}`, { botId: b1.id, roomId: group.id, sessionId: 'sess-ds', handle: { agent: { id: 'sess-ds' } } });
  engine.handles.set(`${b2.id}::${group.id}`, { botId: b2.id, roomId: group.id, sessionId: 'sess-cl', handle: { agent: { id: 'sess-cl' } } });

  const allJobs = [
    { id: 'j1', owner: 'sess-ds', label: 'npm run dev', status: 'running', startedAt: Date.now() - 5000, command: 'npm run dev' },
    { id: 'j2', owner: 'sess-cl', label: 'pytest watch', status: 'running', startedAt: Date.now() - 2000 },
    { id: 'j3', owner: 'human-main-session', label: 'OTHER SESSION JOB', status: 'running' },
  ];
  const killed = [];
  const fakeJobs = {
    list(caller) { return allJobs.filter((j) => !caller || j.owner === caller); },
    get(id) { return allJobs.find((j) => j.id === id); },
    readAt(id, from, caller) {
      const j = allJobs.find((x) => x.id === id && x.owner === caller);
      return j ? { chunks: [{ text: `输出尾部来自 ${id}` }], next: 10 } : { chunks: [] };
    },
    kill(id, caller, reason) { killed.push({ id, caller }); return 'requested'; },
  };

  const h = createHttpHandlers({ store, engine, jobs: fakeJobs, iconDir: path.join(root, 'assets/icons') });
  assert.equal(typeof h.jobsList, 'function', 'jobsList handler exists');
  assert.equal(typeof h.jobsKill, 'function', 'jobsKill handler exists');

  const peer = { principal: { kind: 'owner' } };
  let res = mockRes();
  await h.jobsList({ method: 'GET', url: `/__dsh_bot_crew/jobs?roomId=${encodeURIComponent(group.id)}` }, res, peer);
  const body = res.json();
  assert.equal(body.jobs.length, 2, 'only current group bots jobs returned');
  assert.ok(!body.jobs.some((j) => j.id === 'j3'), 'other session jobs excluded');
  const j1 = body.jobs.find((j) => j.id === 'j1');
  assert.equal(j1.botName, 'DeepSeek');
  assert.ok(j1.outputTail.includes('j1'), 'non-consuming tail read included');

  // Kill job j2 -> passes caller sessionId of its owner bot (sess-cl) so ownership is enforced
  res = mockRes();
  const kbody = JSON.stringify({ roomId: group.id, jobId: 'j2' });
  await h.jobsKill({ method: 'POST', async *[Symbol.asyncIterator]() { yield Buffer.from(kbody); } }, res, peer);
  assert.equal(res.json().ok, true);
  assert.deepEqual(killed, [{ id: 'j2', caller: 'sess-cl' }], 'kill fenced by owning bot sessionId');
});

test('UI: top-right background jobs pill capsule exists in group header with popover and polling-on-open', () => {
  assert.ok(clientSrc.includes('JobsPill') || clientSrc.includes('后台任务'), 'background jobs capsule component in UI');
  assert.ok(srcMatches(clientSrc, /jobs\?roomId=/), 'fetches /jobs?roomId= from backend');
});

function srcMatches(src, re) { return re.test(src); }
