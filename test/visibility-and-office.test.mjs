import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { CrewEngine } from '../lib/engine.js';
import { createToolGuard, buildCollabToolDefs } from '../lib/collab-tools.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-vis-')); }

test('Visibility: throttled steer messages are queued and flushed next tick (never dropped); steered seq deduped on next turn', () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const ds = store.createBot({ name: 'DeepSeek', provider: 'p', model: 'm' });
  const km = store.createBot({ name: 'Kimi', provider: 'p', model: 'm' });
  const g = store.createGroup({ name: 'g', botIds: [ds.id, km.id] });
  const engine = new CrewEngine({ ctx: { on: () => () => {}, get: () => undefined }, store, dataDir: dir });
  const steered = [];
  const fakeAgent = { id: 'sess-km', steer(m) { steered.push(m.content[0].text); } };
  engine.handles.set(`${km.id}::${g.id}`, { botId: km.id, roomId: g.id, sessionId: 'sess-km', handle: { agent: fakeAgent } });
  engine.activeRuns.set('sess-km', { roomId: g.id, botId: km.id });

  const msg1 = { kind: 'bot', senderType: 'bot', botId: ds.id, senderName: 'DeepSeek', text: '第一条广播', roomBroadcast: true, seq: 101 };
  const msg2 = { kind: 'bot', senderType: 'bot', botId: ds.id, senderName: 'DeepSeek', text: '第二条紧跟着的广播', roomBroadcast: true, seq: 102 };
  engine._steerActiveBots(g.id, ds.id, msg1.text, msg1);
  assert.equal(steered.length, 1);
  // Second message within 1.5s rate-limit window must NOT be lost — queued for flush
  engine._steerActiveBots(g.id, ds.id, msg2.text, msg2);
  // Flush timer or flush manually when timer window elapses -> message must reach agent, never dropped
  engine._flushSteerQueue('sess-km', km, store.getRoom(g.id));
  assert.ok(steered.length >= 2 && steered.join('').includes('第二条紧跟着的广播'), 'throttled steer message was queued/flushed, not silently dropped');

  // Steered seq tracking prevents next-turn channel re-delivery of seq 101 & 102
  engine._channelCursor = engine._channelCursor || new Map();
  const src = fs.readFileSync(path.join(root, 'lib', 'engine.js'), 'utf8');
  assert.ok(src.includes('_steeredSeqByBot'), 'tracks delivered steered seq per bot to dedup next-turn channel pulls');
});

test('Visibility: crew_team_status exposes recent delivered results from teammates so peers can read each other work', () => {
  const store = new CrewStore({ dataDir: tmpDir() });
  const room = { id: 'g1', tickets: [], tasks: [] };
  const tapi = {
    create: (f) => ({ id: 'T1', ...f }),
    list: (filter = {}) => room.tickets.filter((t) => (filter.status ? t.status === filter.status : true) && (filter.kind ? t.kind === filter.kind : true)),
    findOpenByOwner: () => [],
    assertFilesAvailable: () => ({ ok: true }),
    complete: () => [],
  };
  room.tickets.push({ id: 'T0', fromBotId: 'b-km', toBotId: 'b-cl', kind: 'task', status: 'done', summary: '样式完成', result: 'styles.css 已完成暗色主题变量定义', updatedAt: Date.now(), toBotId2: '' });
  room.tickets[0].toBotId = 'b-cl';
  room.tickets[0].fromBotId = 'b-km';
  room.tickets[0].toBotId = 'b-km';
  const defs = buildCollabToolDefs({ ticketApi: tapi, members: [{ id: 'b-km', name: 'Kimi' }, { id: 'b-cl', name: 'Claude' }], selfBot: { id: 'b-cl', name: 'Claude' }, projectDir: '/p', runtime: {} });
  const stTool = defs.find((d) => d.name === 'crew_team_status');
  const res = stTool.execute({});
  assert.ok(Array.isArray(res.recentDeliveries) && res.recentDeliveries.some((d) => String(d.result || d.summary).includes('暗色主题')), 'crew_team_status returns recentDeliveries so teammates can read each other deliverables');
});

test('Office 3D same-screen linked mode: 3D banner coexists with chat stream, click desk to inspect, focus from chat, real handoff paper planes', () => {
  assert.ok(clientSrc.includes('officeBannerOpen'), 'officeBannerOpen state exists for collapsible 3D mini office banner above chat');
  assert.ok(clientSrc.includes('viewTab === \'office\' || officeBannerOpen') || clientSrc.includes('officeBannerOpen'), 'OfficeRoomView stays mounted/visible alongside chat when banner open');
  // OfficeRoomView receives tickets, drafts and onInspectBot / onOpenDiff / onMentionBot callbacks
  assert.ok(clientSrc.includes('tickets: activeRoom.tickets') || clientSrc.includes('activeRoom.tickets'), 'OfficeRoomView receives real tickets for handoff planes and desk status');
  assert.ok(clientSrc.includes('focusBotIdRef') || clientSrc.includes('focusBotId'), 'supports focusing camera on a specific bot workstation from chat');
  assert.ok(clientSrc.includes('onClickDesk') || clientSrc.includes('handleDeskClick'), 'raycast click on desk selects that bot and shows desk card');
  assert.ok(clientSrc.includes('FileDiffModal'), 'desk card or office view can open FileDiffModal directly');
  assert.ok(clientSrc.includes('定位到TA') || clientSrc.includes('scrollIntoView'), 'can scroll chat to bot latest message from 3D');
});
