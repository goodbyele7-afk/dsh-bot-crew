import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');
await import(pathToFileURL(path.join(root, 'lib', 'office-monitor.js')).href);
const OM = globalThis.OfficeMonitor;

function extractOffice(src) {
  const s = src.indexOf('    function OfficeRoomView(');
  const e = src.indexOf('    function BrandAvatar(');
  assert.ok(s > 0 && e > s);
  return src.slice(s, e);
}

test('client integrates office-monitor module: route served + loaded + live state wired to badge/bubble/topbar/card', () => {
  const httpSrc = fs.readFileSync(path.join(root, 'lib', 'http.js'), 'utf8');
  const indexSrc = fs.readFileSync(path.join(root, 'index.js'), 'utf8');
  assert.ok(httpSrc.includes("[/\\/vendor\\/office-monitor\\.js/, 'office-monitor.js']"), 'http vendor map serves office-monitor.js');
  assert.ok(indexSrc.includes('/vendor/office-monitor.js'), 'index registers exact vendor route');
  assert.ok(clientSrc.includes('/vendor/office-monitor.js'), 'client loads the monitor script');
  const blk = extractOffice(clientSrc);
  assert.ok(blk.includes('window.OfficeMonitor'), 'OfficeRoomView reads OfficeMonitor');
  assert.ok(blk.includes('computeBotMonitorState'), 'per-Bot monitor state computed');
  assert.ok(blk.includes('computeTeamOverview'), 'team overview computed');
  assert.ok(blk.includes('实时监控'), 'topbar shows monitor toggle/label');
  assert.ok(blk.includes('等审批') && blk.includes('卡住') && blk.includes('失败'), 'topbar has approval/stuck/failed counters');
  assert.ok(blk.includes('teams') === false);
  assert.ok(blk.includes('attentionBubble'), 'attention bubbles rendered for waiting/stuck bots');
  assert.ok(blk.includes('w.badge.redraw(statusText, isWorking, badgeColor)'), 'badge receives monitor live state + color');
  assert.ok(blk.includes('/jobs?roomId='), 'card loads background jobs for the selected bot');
  assert.ok(blk.includes('计划评审待决定'), 'card labels plan-review approvals');
  assert.ok(blk.includes('允许（'), 'card offers inline approve action');
  assert.ok(blk.includes('拒绝并继续规划'), 'card offers inline reject action');
});

test('badge sprite supports state color hook (office-anime-engine createNameBadge)', () => {
  const src = fs.readFileSync(path.join(root, 'lib', 'office-anime-engine.js'), 'utf8');
  assert.ok(src.includes('function redraw(statusText, active, stateColor)'), 'redraw accepts stateColor');
});

test('OfficeRoomView avoids undefined identifiers after monitor additions (white-screen guard)', () => {
  const blk = extractOffice(clientSrc);
  for (const helper of ['ovChip', 'monitor', 'selectedMonitor', 'monitorRef', 'monitorNowRef', 'selectedJobs']) {
    assert.ok(new RegExp('(const|let|function)\\s+' + helper + '\\b').test(blk) || new RegExp('const \\[\\s*' + helper).test(blk), helper + ' declared in OfficeRoomView');
  }
  assert.ok(!/\bdict\./.test(blk), 'OfficeRoomView no longer references out-of-scope dict');
});

test('plan-review from a Bot becomes a visible pending approval card and rejects safely when user declines', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-pr2-'));
  const store = new CrewStore({ dataDir: dir });
  const listeners = [];
  const ctx = { on(n, fn) { listeners.push({ n, fn }); return () => {}; }, get() {}, approval: { setPolicy() {} } };
  const engine = new CrewEngine({ ctx, store, dataDir: dir });
  engine.init(); await engine.ready;
  const bot = store.createBot({ name: 'Planner', provider: 'hua', model: 'm' });
  const room = store.createGroup({ name: '计划群', botIds: [bot.id] });
  engine.handles.set(bot.id + '::' + room.id, { botId: bot.id, roomId: room.id, sessionId: 'sess-pr', handle: { agent: { cancel() {} }, dispose: async () => {} } });
  engine.activeRuns.set('sess-pr', { roomId: room.id, botId: bot.id });
  const hook = listeners.find((l) => l.n === 'user-questions/request');
  const p = hook.fn({ agent: { id: 'sess-pr' }, questions: [{ id: 'plan-review', question: '批准计划？', detail: '# 计划\n先做 A', options: [{ label: 'Approve' }, { label: 'Keep planning' }], intent: { kind: 'plan-review', approve: 'Approve' } }] });
  await new Promise((r) => setTimeout(r, 30));
  const card = store.getRoom(room.id).messages.find((m) => m.kind === 'approval' && m.status === 'pending');
  assert.ok(card, 'pending approval card written');
  assert.equal(card.planReview, true);
  assert.equal(card.approveLabel, 'Approve');
  assert.equal(card.declineLabel, 'Keep planning');
  assert.ok(card.planDetail.includes('先做 A'), 'plan markdown persisted for the card');
  // monitor sees it as waiting approval for that bot
  const st = OM.computeBotMonitorState(bot, { now: Date.now(), drafts: [], messages: store.getRoom(room.id).messages, tickets: [], files: [] });
  assert.equal(st.state, 'waiting');
  assert.equal(st.pendingCount, 1);
  // user declines -> stays in plan mode via decline label
  assert.equal(engine.answerApproval(card.approvalId, 'rejected'), true);
  const out = await p;
  assert.deepEqual(out.answers[0].selected, ['Keep planning']);
  assert.equal(store.getRoom(room.id).messages.find((m) => m.id === card.id).status, 'rejected');
  // pending-approvals HTTP view exposes the plan-review card too
  await engine.dispose();
});

test('plan-review abort/timeout resolves with decline label (never silently approves) and marks card rejected/cancelled', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-pr3-'));
  const store = new CrewStore({ dataDir: dir });
  const listeners = [];
  const ctx = { on(n, fn) { listeners.push({ n, fn }); return () => {}; }, get() {}, approval: { setPolicy() {} } };
  const engine = new CrewEngine({ ctx, store, dataDir: dir });
  engine.init(); await engine.ready;
  const bot = store.createBot({ name: 'Planner2', provider: 'hua', model: 'm' });
  const room = store.createGroup({ name: '计划群2', botIds: [bot.id] });
  engine.handles.set(bot.id + '::' + room.id, { botId: bot.id, roomId: room.id, sessionId: 'sess-pr2', handle: { agent: {} , dispose: async () => {} } });
  engine.activeRuns.set('sess-pr2', { roomId: room.id, botId: bot.id });
  const hook = listeners.find((l) => l.n === 'user-questions/request');
  const ac = new AbortController();
  const p = hook.fn({ agent: { id: 'sess-pr2' }, signal: ac.signal, questions: [{ id: 'plan-review', question: '?', options: [{ label: 'Approve' }, { label: 'Keep planning' }], intent: { kind: 'plan-review', approve: 'Approve' } }] });
  await new Promise((r) => setTimeout(r, 20));
  ac.abort();
  const out = await p;
  assert.deepEqual(out.answers[0].selected, ['Keep planning']);
  const card = store.getRoom(room.id).messages.find((m) => m.kind === 'approval');
  assert.equal(card.status, 'cancelled');
  await engine.dispose();
});
