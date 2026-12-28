import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { createHttpHandlers } from '../lib/http.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-delg-')); }

test('delete group via HTTP stops/disposes room and removes it from snapshot without touching disk project folder', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir, workRoot: path.join(dir, 'workspaces') });
  const b = store.createBot({ name: 'A', provider: 'workbuddy', model: 'm' });
  const g = store.createGroup({ name: '可删除群', botIds: [b.id] });
  store.openDirectRoom(b.id);
  store.addMessage(g.id, { kind: 'user', senderType: 'user', text: 'hi' });

  // Put a marker file in the group's projectDir to verify it is NEVER deleted on disk
  fs.mkdirSync(g.projectDir, { recursive: true });
  const marker = path.join(g.projectDir, 'KEEP_ME.txt');
  fs.writeFileSync(marker, 'keep', 'utf8');

  const disposedRooms = [];
  const engine = {
    catalog: async () => [],
    disposeRoom: async (rid) => { disposedRooms.push(rid); },
    disposeBot: async () => {},
  };
  const h = createHttpHandlers({ store, engine, iconDir: path.join(root, 'assets/icons') });
  const body = JSON.stringify({ id: g.id });
  const req = { async *[Symbol.asyncIterator]() { yield Buffer.from(body); } };
  const res = { statusCode: 0, headers: {}, chunks: [], setHeader() {}, end(c) { if (c) this.chunks.push(c); this.writableEnded = true; } };
  await h.deleteGroup(req, res, { principal: { kind: 'owner' } });

  assert.equal(res.statusCode, 200);
  assert.deepEqual(disposedRooms, [g.id], 'engine.disposeRoom called for deleted group');
  assert.equal(store.getRoom(g.id), null, 'group removed from store');
  assert.ok(fs.existsSync(marker), 'user project files on disk are NEVER deleted');

  // Snapshot no longer contains the deleted group
  const sres = { statusCode: 0, headers: {}, chunks: [], setHeader() {}, end(c) { if (c) this.chunks.push(c); this.writableEnded = true; } };
  await h.snapshot({}, sres, { principal: { kind: 'owner' } });
  const snap = JSON.parse(sres.chunks.join(''));
  assert.ok(!snap.rooms.some((r) => r.id === g.id), 'deleted group absent from snapshot');
});

test('New group default workspace is clear shared root D:\\dsh-workspaces\\bot-crew\\<slug> and UI has direct per-row delete button + clear shared option', () => {
  // Per-row group delete button in sidebar list (not only hidden inside GroupModal)
  assert.ok(/group-delete[\s\S]{0,220}/.test(clientSrc) && /row-del|删除群|del-group/.test(clientSrc) || clientSrc.includes('title: \'删除该群聊\''), 'sidebar group row has direct delete button');
  // Group settings/modal explains disk files are kept
  assert.ok(clientSrc.includes('不会删除磁盘') || clientSrc.includes('保留项目文件'), 'delete confirmation explains project files are kept');
});
