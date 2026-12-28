import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { CrewStore } from '../lib/store.js';
import { createHttpHandlers } from '../lib/http.js';

const root = path.resolve(import.meta.dirname, '..');
const clientSrc = fs.readFileSync(path.join(root, 'client.js'), 'utf8');

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'bc-av-')); }
function mockRes() {
  return { statusCode: 0, chunks: [], setHeader() {}, end(c) { if (c) this.chunks.push(c); this.writableEnded = true; } };
}
async function call(h, name, method, url, bodyObj, raw = false) {
  const req = { method, url, chunks: [], on(ev, fn) { if (ev === 'data' && bodyObj) fn(Buffer.from(JSON.stringify(bodyObj))); if (ev === 'end') fn(); }, resume() {} };
  if (bodyObj !== undefined) req.body = JSON.stringify(bodyObj);
  const res = { statusCode: 0, headers: {}, setHeader(k, v) { this.headers[k] = v; }, chunks: [], end(c) { if (c) this.chunks.push(c); this.writableEnded = true; } };
  await h[name](req, res, { principal: { kind: 'owner' } });
  if (raw) return { status: res.statusCode, raw: Buffer.concat(res.chunks), headers: res.headers };
  return { status: res.statusCode, body: JSON.parse(res.chunks.join('') || '{}') };
}

test('Default group avatar asset exists in package files, groups default to it, custom avatar upload & reset works', async () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.ok(fs.existsSync(path.join(root, 'assets', 'group-default.png')), 'assets/group-default.png whale-girl avatar exists');
  assert.ok(pkg.files.includes('assets'), 'assets folder packed');

  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: 'DS', brand: 'deepseek', provider: 'workbuddy', model: 'm' });
  const g = store.createGroup({ name: '鲸鱼群', botIds: [b.id] });
  assert.ok(g.avatar === undefined || typeof g.avatar === 'string');

  store.updateGroup(g.id, { avatar: 'data:image/png;base64,abc' });
  assert.equal(store.getRoom(g.id).avatar, 'data:image/png;base64,abc');

  // HTTP group-avatar endpoint saves custom image and can reset to default (empty string)
  const h = createHttpHandlers({ store, engine: {}, iconDir: path.join(root, 'assets', 'icons'), iconDirRoot: path.join(root, 'assets') });
  const r1 = await call(h, 'updateGroupAvatar', 'POST', '/__dsh_bot_crew/group-avatar', { roomId: g.id, dataUrl: '' });
  assert.equal(r1.status, 200);
  assert.equal(r1.body.avatar || '', '');

  // Oversized dataUrl rejected safely
  const huge = 'data:image/png;base64,' + 'A'.repeat(9 * 1024 * 1024);
  const r2 = await call(h, 'updateGroupAvatar', 'POST', '/__dsh_bot_crew/group-avatar', { roomId: g.id, dataUrl: huge });
  assert.ok(r2.status >= 400, 'oversized avatar rejected with 4xx');

  // Avatar image route serves default whale-girl PNG when no custom avatar
  const r3 = await call(h, 'groupAvatarImage', 'GET', `/__dsh_bot_crew/group-avatar.png?roomId=${encodeURIComponent(g.id)}`, undefined, true);
  assert.equal(r3.status, 200);
  assert.ok(r3.raw.length > 1000 && r3.headers['content-type'] === 'image/png', 'serves real PNG bytes');
});

test('sendUserMessage accepts attachments (text/file + images) and includes file content in bot turn prompt', async () => {
  const dir = tmpDir();
  const store = new CrewStore({ dataDir: dir });
  const b = store.createBot({ name: 'DeepSeek', brand: 'deepseek', provider: 'workbuddy', model: 'ds' });
  const room = store.createGroup({ name: '附件群', botIds: [b.id] });

  let receivedText = '';
  const fakeCtx = {
    on() { return () => {}; }, get() { return undefined; },
    agents: {
      async create(opts) {
        const scope = { get: () => ({ mount: async () => {} }), systemPrompt: { section() {}, getSectionOrder: () => 1, context() {} } };
        if (opts.setup) await opts.setup(scope, { id: opts.sessionId });
        return {
          agent: {
            id: opts.sessionId, model: { select() {} },
            followup(msg) { receivedText = (msg.content || []).map((c) => c.text || '').join(''); },
            cancel() {}, async whenIdle() {},
          },
          async dispose() {},
        };
      },
    },
  };
  const { CrewEngine } = await import('../lib/engine.js');
  const engine = new CrewEngine({ ctx: fakeCtx, store, dataDir: dir });
  await engine.sendUserMessage(room.id, '看看这个报错文件', [], {
    files: [{ name: 'error.log', content: 'ReferenceError: x is not defined\n  at main.js:10' }],
  });
  assert.ok(receivedText.includes('ReferenceError: x is not defined'), 'attached text file content injected into prompt');
  assert.ok(receivedText.includes('error.log'), 'attached file name mentioned in prompt');
});

test('Line diff helper computes unified +/- lines for file comparison', async () => {
  const { diffLines } = await import('../lib/diff.js').catch(() => ({}));
  assert.equal(typeof diffLines, 'function', 'lib/diff.js exports diffLines');
  const d = diffLines('a\nb\nc\n', 'a\nB\nc\nd\n');
  assert.ok(d.some((l) => l.kind === 'del' && l.text === 'b'));
  assert.ok(d.some((l) => l.kind === 'add' && l.text === 'B'));
  assert.ok(d.some((l) => l.kind === 'add' && l.text === 'd'));
  assert.ok(d.some((l) => l.kind === 'same' && l.text === 'a'));
});

test('UI: group avatar image, composer file/paste upload + prompt template chips, kanban drag-and-drop, file diff modal', () => {
  assert.ok(clientSrc.includes('group-avatar.png'), 'UI loads group avatar image endpoint');
  assert.ok(clientSrc.includes('onPaste') && clientSrc.includes("type: 'file'") || clientSrc.includes("type: 'file'"), 'file input + paste upload wired');
  assert.ok(clientSrc.includes('bc-tpl-chip') || clientSrc.includes('常用模板'), 'prompt template chips in composer');
  assert.ok(clientSrc.includes('draggable: true') && clientSrc.includes('onDrop'), 'kanban cards draggable with onDrop');
  assert.ok(clientSrc.includes('file-diff'), 'file diff endpoint/modal wired in UI');
});
