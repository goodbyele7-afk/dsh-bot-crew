import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createHttpHandlers, ROUTE_PREFIX } from '../lib/http.js';
import { CrewStore } from '../lib/store.js';

function tmpDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'bot-crew-http-'));
}
function mockRes() {
  const chunks = [];
  return {
    statusCode: 200, headers: {}, ended: false, writableEnded: false, _ev: {},
    setHeader(k, v) { this.headers[k.toLowerCase()] = v; },
    write(c) { chunks.push(Buffer.from(String(c))); return true; },
    end(c) { if (c) chunks.push(Buffer.from(String(c))); this.ended = true; this.writableEnded = true; (this._ev.close || []).forEach((f) => f()); },
    on(ev, fn) { (this._ev[ev] = this._ev[ev] || []).push(fn); },
    once(ev, fn) { this.on(ev, fn); },
    json() { return JSON.parse(Buffer.concat(chunks).toString('utf8')); },
    body() { return Buffer.concat(chunks).toString('utf8'); },
  };
}
const ownerPeer = { principal: { kind: 'owner' } };

test('HTTP handlers enforce owner-only auth on every endpoint including icon files', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  store.seedDefaultBots([{ provider: 'p', model: 'm' }]);
  const calls = { send: [], stop: [], answer: [], createBot: [] };
  const engine = {
    catalog: async () => [{ provider: 'p', id: 'm', name: 'M' }],
    sendUserMessage: async (rid, text, mentions) => { calls.send.push([rid, text]); },
    stopRoom: (rid) => { calls.stop.push(rid); },
    answerApproval: (id, outcome) => { calls.answer.push([id, outcome]); return true; },
    updateRoomFlags: (rid, patch) => store.updateGroup(rid, patch),
    startRoom: async (rid) => ({ id: rid }),
    modelsCache: [],
  };
  const h = createHttpHandlers({ store, engine, iconDir: path.resolve('assets/icons') });
  const badPeer = { principal: { kind: 'anonymous' } };

  for (const fn of ['snapshot', 'models', 'createBot', 'updateBot', 'deleteBot', 'createGroup', 'updateGroup', 'deleteGroup', 'sendMessage', 'stopRoom', 'answerApproval', 'icon']) {
    const res = mockRes();
    await h[fn]({ method: 'GET', url: '/', on() {} }, res, badPeer);
    assert.ok(res.statusCode === 403 || res.statusCode === 401, `${fn} rejects non-owner (got ${res.statusCode})`);
  }

  // Icon happy path
  const resIcon = mockRes();
  await h.icon({ method: 'GET', url: `${ROUTE_PREFIX}/icon/gemini.svg` }, resIcon, ownerPeer);
  assert.equal(resIcon.statusCode, 200);
  assert.match(resIcon.headers['content-type'], /image\/svg\+xml/);
  assert.ok(resIcon.body().includes('<title>Gemini</title>'));

  const resBadIcon = mockRes();
  await h.icon({ method: 'GET', url: `${ROUTE_PREFIX}/icon/..%2f..%2findex.js` }, resBadIcon, ownerPeer);
  assert.equal(resBadIcon.statusCode, 404, 'path traversal blocked');

  // Snapshot returns bots + groups with messages
  const resSnap = mockRes();
  await h.snapshot({ method: 'GET', url: `${ROUTE_PREFIX}/snapshot` }, resSnap, ownerPeer);
  assert.equal(resSnap.json().bots.length, 7);

  // Create/update bot
  const resNew = mockRes();
  await h.createBot({ method: 'POST', url: `${ROUTE_PREFIX}/bot`, async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ name: '测试Bot', provider: 'p', model: 'm' })); } }, resNew, ownerPeer);
  assert.equal(resNew.statusCode, 200);
  assert.ok(resNew.json().bot.id);

  // SSE stream opens for owner and closes cleanly via closeAllStreams
  const sres = mockRes();
  const gForSse = store.createGroup({ name: 'SSE测试群', botIds: [] });
  const p = h.events({ method: 'GET', url: `${ROUTE_PREFIX}/events`, on() {}, headers: {} }, sres, ownerPeer);
  assert.equal(sres.ended, false);
  store.addMessage(gForSse.id, { senderType: 'system', text: 'hi' });
  await new Promise((r) => setTimeout(r, 40));
  assert.ok(sres.body().includes('event: update') || sres.body().includes('event: snapshot'));
  h.closeAllStreams();
  await p;
  assert.equal(sres.ended, true);
});

test('client.js follows safe plugin rules and registers official sidebar/main slots', () => {
  const src = fs.readFileSync(path.resolve('client.js'), 'utf8');
  assert.ok(!src.includes('MutationObserver'), 'no MutationObserver');
  assert.ok(!src.includes('document.body.appendChild'), 'no manual DOM injection');
  assert.ok(!src.includes('C:\\\\Users\\\\Administrator'), 'never hardcode C:\\Users data dir');
  assert.ok(src.includes('sidebar.panellist') && src.includes("key: 'bot-crew'") || src.includes("key: \"bot-crew\""), 'registers sidebar icon and main panel key bot-crew');
  assert.ok(src.includes('useDocumentPortal'), 'uses official document portal for modals');
  assert.ok(src.includes('/icon/'), 'renders brand icons via HTTP icon URL');
});
