import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(import.meta.dirname, '..');
const modPath = path.join(root, 'lib', 'office-monitor.js');
await import(pathToFileURL(modPath).href);
const M = globalThis.OfficeMonitor;
const NOW = 1_800_000_000_000;

function stateForOverrides(overrides = {}) {
  return M.computeBotMonitorState({ id: 'b1', name: 'DeepSeek' }, {
    now: NOW, drafts: [], messages: [], tickets: [], files: [], ...overrides,
  });
}

test('office-monitor module exists and is CSP-safe (no eval / new Function)', () => {
  assert.ok(fs.existsSync(modPath));
  const src = fs.readFileSync(modPath, 'utf8');
  assert.ok(!src.includes('eval(') && !src.includes('new Function('));
  assert.equal(typeof M.computeBotMonitorState, 'function');
  assert.equal(typeof M.computeTeamOverview, 'function');
});

test('idle bot reports idle with gray color', () => {
  const s = stateForOverrides();
  assert.equal(s.state, 'idle');
  assert.equal(s.label, '空闲');
  assert.equal(s.isWorking, false);
});

test('draft with a running tool is working and surfaces tool + short file name', () => {
  const s = stateForOverrides({
    drafts: [{ botId: 'b1', thinking: true, activity: { toolName: 'edit', detail: 'D:\\proj\\src\\app.js', ts: NOW - 500 } }],
  });
  assert.equal(s.state, 'working');
  assert.equal(s.isWorking, true);
  assert.ok(s.detail.includes('edit'));
  assert.ok(s.detail.includes('app.js'));
});

test('draft writing a reply (text, no tool) is working', () => {
  const s = stateForOverrides({ drafts: [{ botId: 'b1', text: '我正在写答案', thinking: true }] });
  assert.equal(s.state, 'working');
  assert.ok(s.detail.includes('写回复'));
});

test('thinking draft with no text/tool is thinking', () => {
  const s = stateForOverrides({ drafts: [{ botId: 'b1', thinking: true }] });
  assert.equal(s.state, 'thinking');
});

test('pending approval takes priority over draft and yields waiting state', () => {
  const s = stateForOverrides({
    drafts: [{ botId: 'b1', thinking: true, activity: { toolName: 'pwsh', ts: NOW - 100 } }],
    messages: [{ id: 'm1', approvalId: 'a1', kind: 'approval', status: 'pending', botId: 'b1', toolName: 'pwsh', text: '需要批准' }],
  });
  assert.equal(s.state, 'waiting');
  assert.equal(s.hasPendingApproval, true);
  assert.equal(s.pendingCount, 1);
  assert.equal(s.pendingApprovals.length, 1);
  assert.equal(s.pendingApprovals[0].approvalId, 'a1');
  assert.ok(s.detail.includes('pwsh'));
});

test('resolved approval is ignored', () => {
  const s = stateForOverrides({
    messages: [{ id: 'm1', kind: 'approval', status: 'allowed-once', botId: 'b1', toolName: 'pwsh', text: '已批准' }],
  });
  assert.equal(s.state, 'idle');
});

test('pending plan-review card is detected as waiting approval (not auto-approved)', () => {
  const s = stateForOverrides({
    messages: [{ id: 'm1', kind: 'approval', status: 'pending', botId: 'b1', toolName: '计划评审', planReview: true, approveLabel: 'Approve', text: '请审阅计划' }],
  });
  assert.equal(s.state, 'waiting');
  assert.ok(s.detail.includes('计划评审'));
});

test('stale draft beyond stall window is flagged stuck; fresh draft is not; tool calls get a 2x grace window', () => {
  const stuck = stateForOverrides({
    drafts: [{ botId: 'b1', thinking: true, activity: { toolName: 'write', ts: NOW - 200_000 } }],
    idleStallMs: 60_000,
  });
  assert.equal(stuck.state, 'stuck');
  const fresh = stateForOverrides({
    drafts: [{ botId: 'b1', thinking: true, activity: { toolName: 'write', ts: NOW - 5_000 } }],
    idleStallMs: 60_000,
  });
  assert.equal(fresh.state, 'working');
  // 90s stale tool call is still within 2x grace (120s), but a thinking draft would already be stuck at 60s
  const inGrace = stateForOverrides({
    drafts: [{ botId: 'b1', thinking: true, activity: { toolName: 'pwsh', ts: NOW - 90_000 } }],
    idleStallMs: 60_000,
  });
  assert.equal(inGrace.state, 'working');
  const thinkingStale = stateForOverrides({
    drafts: [{ botId: 'b1', thinking: true, startedAt: NOW - 400_000 }],
    idleStallMs: 60_000,
  });
  assert.equal(thinkingStale.state, 'stuck');
});

test('draft with startedAt/updatedAt fallback detects stall even without activity.ts', () => {
  const s = stateForOverrides({
    drafts: [{ botId: 'b1', thinking: true, startedAt: NOW - 400_000 }],
    idleStallMs: 200_000,
  });
  assert.equal(s.state, 'stuck');
});

test('recent error message surfaces failed state when bot is idle; old error expires', () => {
  const failed = stateForOverrides({
    messages: [{ kind: 'error', botId: 'b1', text: '调用失败（provider/m）：HTTP 401', ts: NOW - 1_000 }],
  });
  assert.equal(failed.state, 'failed');
  assert.ok(failed.detail.includes('401'));
  const old = stateForOverrides({
    messages: [{ kind: 'error', botId: 'b1', text: '调用失败', ts: NOW - 20 * 60 * 1000 }],
  });
  assert.equal(old.state, 'idle');
});

test('a newer successful bot message clears an earlier error state', () => {
  const s = stateForOverrides({
    messages: [
      { kind: 'error', botId: 'b1', text: '调用失败 HTTP 401', ts: NOW - 5000 },
      { kind: 'bot', senderType: 'bot', botId: 'b1', senderName: 'DeepSeek', text: '恢复后的回复', ts: NOW - 1000 },
    ],
  });
  assert.equal(s.state, 'idle');
});

test('stuck detection without any activity timestamp does not false-positive a brand new draft', () => {
  const s = stateForOverrides({ drafts: [{ botId: 'b1', thinking: true }], idleStallMs: 1000 });
  assert.equal(s.state, 'thinking');
});

test('team overview aggregates states, pending approvals and tickets', () => {
  const a = stateForOverrides({ drafts: [{ botId: 'b1', thinking: true, activity: { toolName: 'read', ts: NOW - 100 } }] });
  const b = M.computeBotMonitorState({ id: 'b2', name: 'Kimi' }, {
    now: NOW, drafts: [], messages: [{ kind: 'approval', status: 'pending', botId: 'b2', toolName: 'edit', text: 'x' }], tickets: [], files: [],
  });
  const c = stateForOverrides({
    drafts: [{ botId: 'b1', thinking: true, activity: { toolName: 'write', ts: NOW - 500_000 } }], idleStallMs: 200_000,
  });
  const ov = M.computeTeamOverview([a, b, c], { tickets: [{ status: 'open' }, { status: 'awaiting_review' }, { status: 'done' }] });
  assert.equal(ov.counts.working, 1);
  assert.equal(ov.counts.waiting, 1);
  assert.equal(ov.counts.stuck, 1);
  assert.equal(ov.pendingApprovals, 1);
  assert.equal(ov.openTickets, 1);
  assert.equal(ov.reviewTickets, 1);
  assert.equal(ov.alerts, 2);
  assert.equal(ov.busy, 1);
});

test('open tickets and files per bot are listed for the floating card', () => {
  const s = stateForOverrides({
    tickets: [
      { id: 't1', toBotId: 'b1', status: 'open', summary: '实现监控台' },
      { id: 't2', toBotId: 'b1', status: 'done', summary: '历史工单' },
      { id: 't3', toBotId: 'b2', status: 'open', summary: '别人的工单' },
    ],
    files: [
      { path: 'a.js', lastBotId: 'b1' },
      { path: 'b.js', lastBotId: 'b2' },
    ],
  });
  assert.equal(s.openTickets.length, 1);
  assert.equal(s.openTickets[0].id, 't1');
  assert.equal(s.files.length, 1);
  assert.equal(s.files[0].path, 'a.js');
});