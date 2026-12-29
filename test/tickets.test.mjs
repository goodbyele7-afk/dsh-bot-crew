import test from 'node:test';
import assert from 'node:assert/strict';
import { createTicketStore } from '../lib/tickets.js';

function setup(initial = {}) {
  const room = { id: 'room-1', tasks: [], tickets: [], ...initial };
  const saved = [];
  const notified = [];
  const store = createTicketStore(room, {
    saveFn: () => saved.push(Date.now()),
    notifyFn: (what) => notified.push(what),
  });
  return { room, store, saved, notified };
}

test('create assigns sequential T-ids, defaults, and persists/notifies', () => {
  const { room, store, saved, notified } = setup();
  const t1 = store.create({ fromBotId: 'a', toBotId: 'b', instruction: 12345, files: ['src/a.js'], summary: '' });
  assert.equal(t1.id, 'T1');
  assert.equal(t1.roomId, 'room-1');
  assert.equal(t1.kind, 'task');
  assert.equal(t1.instruction, '12345');
  assert.deepEqual(t1.files, ['src/a.js']);
  assert.equal(t1.status, 'open');
  assert.equal(t1.summary, '');
  assert.equal(t1.result, '');
  assert.equal(t1.doneAt, null);
  assert.equal(typeof t1.createdAt, 'number');

  const t2 = store.create({ fromBotId: 'a', toBotId: 'c', kind: 'consult', instruction: ' advise ', summary: 'hi' });
  assert.equal(t2.id, 'T2');
  assert.equal(room.nextTicketSeq, 3);
  assert.equal(room.tickets.length, 2);
  // task pushes a kanban card; consult does not
  assert.equal(room.tasks.length, 1);
  const card = room.tasks[0];
  assert.match(card.id, /^task-[0-9a-f]{8}$/);
  assert.equal(card.title, '12345');
  assert.equal(card.detail, 12345);
  assert.equal(card.assigneeBotId, 'b');
  assert.equal(card.status, 'doing');
  assert.equal(card.ticketId, 'T1');
  assert.ok(saved.length >= 2);
  assert.deepEqual(notified, ['workbench', 'workbench']);
});

test('create respects existing nextTicketSeq and summary/title and status', () => {
  const { room, store } = setup({ nextTicketSeq: 7 });
  const t = store.create({ fromBotId: 'a', toBotId: 'b', instruction: 'do x', summary: 'Title X' });
  assert.equal(t.id, 'T7');
  assert.equal(room.tasks[0].title, 'Title X');
  const longInstr = 'x'.repeat(120);
  const t2 = store.create({ fromBotId: 'a', toBotId: 'b', instruction: longInstr });
  assert.equal(store.get(t2.id).status, 'open');
  assert.equal(room.tasks[1].title, longInstr.slice(0, 80));
});

test('get, list and filters return expected tickets and array copies', () => {
  const { store } = setup();
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: '1' });
  store.create({ fromBotId: 'a', toBotId: 'b', kind: 'consult', instruction: '2' });
  const t3 = store.create({ fromBotId: 'a', toBotId: 'c', instruction: '3' });
  assert.equal(store.get('nope'), null);
  assert.equal(store.get(t3.id).instruction, '3');
  const all = store.list();
  assert.equal(all.length, 3);
  all.pop();
  assert.equal(store.list().length, 3);
  assert.deepEqual(store.list({ toBotId: 'b' }).map((t) => t.id), ['T1', 'T2']);
  assert.deepEqual(store.list({ kind: 'consult' }).map((t) => t.id), ['T2']);
  assert.deepEqual(store.list({ status: 'open', kind: 'task' }).map((t) => t.id), ['T1', 'T3']);
});

test('listOpenNonConsult and findOpenByOwner exclude consult and done/cancelled', () => {
  const { store } = setup();
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: 'task1' });
  store.create({ fromBotId: 'a', toBotId: 'b', kind: 'consult', instruction: 'consult1' });
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: 'task2' });
  store.create({ fromBotId: 'a', toBotId: 'c', instruction: 'task3' });
  store.complete('T3', { summary: 'done' });
  store.cancel('T4', 'not needed');
  assert.deepEqual(store.listOpenNonConsult().map((t) => t.id), ['T1']);
  assert.deepEqual(store.findOpenByOwner('b').map((t) => t.id), ['T1']);
  assert.deepEqual(store.findOpenByOwner('c'), []);
});

test('complete supports id, array, and filter; updates kanban and releases locks', () => {
  const { room, store } = setup();
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: '1', files: ['src/a.js'] });
  store.create({ fromBotId: 'a', toBotId: 'b', kind: 'consult', instruction: '2' });
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: '3', files: ['src/b.js'] });
  store.create({ fromBotId: 'a', toBotId: 'c', instruction: '4', files: ['src/c.js'] });

  const doneOne = store.complete('T1', { summary: 'finished 1', result: 42 });
  assert.equal(doneOne.length, 1);
  assert.equal(doneOne[0].status, 'done');
  assert.equal(doneOne[0].summary, 'finished 1');
  assert.equal(doneOne[0].result, '42');
  assert.equal(typeof doneOne[0].doneAt, 'number');
  assert.equal(room.tasks.find((c) => c.ticketId === 'T1').status, 'done');
  // lock released for T1
  assert.equal(store.findFileLock('src/a.js', 'D:\\proj'), null);

  const doneArr = store.complete(['T3', 'T99']);
  assert.deepEqual(doneArr.map((t) => t.id), ['T3']);
  assert.equal(store.findFileLock('src/b.js', 'D:\\proj'), null);

  // complete by filter only completes matching open tickets
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: '5' });
  const byFilter = store.complete({ toBotId: 'b' });
  assert.deepEqual(byFilter.map((t) => t.id), ['T2', 'T5']);
  assert.equal(store.get('T4').status, 'open');
});

test('complete preserves existing summary when summary omitted or empty', () => {
  const { store } = setup();
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: '1', summary: 'orig' });
  store.complete('T1', { result: 'r' });
  assert.equal(store.get('T1').summary, 'orig');
});

test('cancel sets cancelled status and removes linked kanban card so it never resurfaces in todo', () => {
  const { room, store, saved, notified } = setup();
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: '1', files: ['src/a.js'] });
  const sBefore = saved.length;
  const nBefore = notified.length;
  const c = store.cancel('T1', 'duplicate');
  assert.equal(c.status, 'cancelled');
  assert.equal(store.get('T1').status, 'cancelled');
  assert.ok(!room.tasks.some((t) => t.ticketId === 'T1'), 'cancelled ticket card removed from active board (not reset to todo)');
  assert.equal(store.findFileLock('src/a.js', 'D:\\proj'), null);
  assert.ok(saved.length > sBefore);
  assert.ok(notified.length > nBefore);
  assert.equal(store.cancel('missing'), null);
});

test('findFileLock handles case-insensitive Windows paths, directory prefix locks, and excludeBotId', () => {
  const { store } = setup();
  const proj = 'D:\\Work\\Project';
  store.create({ fromBotId: 'a', toBotId: 'botB', instruction: 'dir lock', files: ['src/Shared/'] });
  store.create({ fromBotId: 'a', toBotId: 'botC', instruction: 'file lock', files: ['LIB/Index.js'] });
  store.create({ fromBotId: 'a', toBotId: 'botD', kind: 'consult', instruction: 'consult no lock', files: ['src/other.js'] });

  // case-insensitive exact match
  assert.equal(store.findFileLock('d:\\work\\project\\lib\\INDEX.js', proj).id, 'T2');
  // directory prefix lock (case-insensitive, slash/backslash mix)
  assert.equal(store.findFileLock('D:\\WORK\\PROJECT\\SRC\\shared\\deep\\file.ts', proj).id, 'T1');
  // sibling with common string prefix is NOT locked
  assert.equal(store.findFileLock('D:\\Work\\Project\\src\\Shared2\\a.js', proj), null);
  // consult tickets never lock
  assert.equal(store.findFileLock('D:\\Work\\Project\\src\\other.js', proj), null);
  // excludeBotId excludes owner's own tickets
  assert.equal(store.findFileLock('D:\\Work\\Project\\lib\\index.js', proj, { excludeBotId: 'botC' }), null);
  assert.equal(store.findFileLock('D:\\Work\\Project\\lib\\index.js', proj, { excludeBotId: 'botB' }).id, 'T2');
});

test('assertFilesAvailable reports conflicts with ownerName via resolveNameFn and fallback', () => {
  const { store } = setup();
  const proj = 'D:\\proj';
  store.create({ fromBotId: 'a', toBotId: 'botB', instruction: '1', files: ['src/a.js'] });
  const free = store.assertFilesAvailable(['src/b.js'], proj, 'botA', (id) => 'Name-' + id);
  assert.deepEqual(free, { ok: true, conflicts: [] });

  const busy = store.assertFilesAvailable(['SRC/A.js', 'src/b.js'], proj, 'botA', (id) => 'Name-' + id);
  assert.equal(busy.ok, false);
  assert.deepEqual(busy.conflicts, [
    { file: 'SRC/A.js', ownerBotId: 'botB', ownerName: 'Name-botB', ticketId: 'T1' },
  ]);

  // exclude self
  const selfUse = store.assertFilesAvailable(['src/a.js'], proj, 'botB');
  assert.equal(selfUse.ok, true);
  // fallback ownerName = botId when resolveNameFn omitted
  const fallback = store.assertFilesAvailable(['src/a.js'], proj, 'botZ');
  assert.equal(fallback.conflicts[0].ownerName, 'botB');
});

test('syncFromTaskUpdate completes on done and reopens (relocking) on todo/doing', () => {
  const { room, store } = setup();
  store.create({ fromBotId: 'a', toBotId: 'b', instruction: '1', files: ['src/a.js'] });
  const card = room.tasks[0];

  const done = store.syncFromTaskUpdate(card.id, { status: 'done' });
  assert.equal(done.status, 'done');
  assert.equal(done.doneAt !== null, true);
  assert.equal(store.findFileLock('src/a.js', 'D:\\p'), null);

  const reopened = store.syncFromTaskUpdate(card.id, { status: 'todo' });
  assert.equal(reopened.status, 'open');
  assert.equal(reopened.doneAt, null);
  assert.notEqual(store.findFileLock('src/a.js', 'D:\\p'), null);

  // doing also reopens a done ticket
  store.syncFromTaskUpdate(card.id, { status: 'done' });
  const reopenedDoing = store.syncFromTaskUpdate(card.id, { status: 'doing' });
  assert.equal(reopenedDoing.status, 'open');

  // unknown task returns null
  assert.equal(store.syncFromTaskUpdate('task-missing', { status: 'done' }), null);
});

test('works without saveFn/notifyFn and on bare room object', () => {
  const room = { id: 'r2' };
  const store = createTicketStore(room);
  const t = store.create({ fromBotId: 'a', toBotId: 'b', instruction: 'hi' });
  assert.equal(t.id, 'T1');
  assert.ok(Array.isArray(room.tickets));
  assert.ok(Array.isArray(room.tasks));
  store.complete(t.id);
  store.cancel(store.create({ fromBotId: 'a', toBotId: 'b', instruction: '2' }).id);
  store.syncFromTaskUpdate(room.tasks[0].id, { status: 'todo' });
});
