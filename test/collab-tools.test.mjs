import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isWriteToolName,
  buildCollabToolDefs,
  toDefineToolOpts,
  createToolGuard,
  toolStateBlock,
} from '../lib/collab-tools.js';

function makeMockTicketApi(options = {}) {
  const tickets = [];
  let nextId = 1;
  const calls = { create: [], complete: [], assertFilesAvailable: [], findFileLock: [], list: [] };
  const locks = options.locks || {};
  const avail = options.avail || { ok: true, conflicts: [] };

  const api = {
    tickets,
    calls,
    create(fields) {
      calls.create.push(fields);
      const t = { id: `T-${nextId++}`, status: 'open', files: [], summary: '', ...fields };
      tickets.push(t);
      return t;
    },
    complete(ids, patch) {
      calls.complete.push({ ids, patch });
      const done = [];
      for (const t of tickets) {
        if (ids.includes(t.id) && t.status === 'open') {
          t.status = 'done';
          Object.assign(t, patch);
          done.push(t);
        }
      }
      return done;
    },
    findOpenByOwner(botId) {
      return tickets.filter((t) => t.toBotId === botId && t.status === 'open');
    },
    assertFilesAvailable(files, projectDir, toBotId, nameOf) {
      calls.assertFilesAvailable.push({ files, projectDir, toBotId, nameOf });
      if (typeof options.onAssert === 'function') return options.onAssert(files, projectDir, toBotId, nameOf);
      return avail;
    },
    findFileLock(p, projectDir, opts) {
      calls.findFileLock.push({ p, projectDir, opts });
      const lock = locks[p] || null;
      if (lock && opts?.excludeBotId && lock.toBotId === opts.excludeBotId) return null;
      return lock;
    },
    list(filter = {}) {
      calls.list.push(filter);
      return tickets.filter((t) => !filter.status || t.status === filter.status);
    },
  };
  return api;
}

function makeMembers() {
  return [
    { id: 'b-lead', name: '组长' },
    { id: 'b-dev', name: '阿码' },
    { id: 'b-qa', name: '小测' },
  ];
}

function makeResolveBot(members) {
  return (target) => {
    const q = String(target ?? '').trim();
    return members.find((m) => m.id === q || m.name === q)
      || members.find((m) => m.name.toLowerCase() === q.toLowerCase())
      || null;
  };
}

function setup(opts = {}) {
  const members = makeMembers();
  const selfBot = members[0];
  const ticketApi = makeMockTicketApi(opts);
  const runtime = opts.runtime || {
    terminateRun: false,
    blockWrites: false,
    dispatchedTicketIds: [],
    handoffCount: 0,
    consultTargets: [],
  };
  const events = [];
  const onEvent = (e) => events.push(e);
  const projectDir = '/proj';
  const defs = buildCollabToolDefs({
    ticketApi,
    members,
    selfBot,
    projectDir,
    runtime,
    onEvent: opts.omitOnEvent ? undefined : onEvent,
    resolveBot: opts.resolveBot || makeResolveBot(members),
    listBusyBotIds: () => [],
  });
  const byName = Object.fromEntries(defs.map((d) => [d.name, d]));
  return { members, selfBot, ticketApi, runtime, events, defs, byName, projectDir };
}

test('isWriteToolName matches known write/edit names case-insensitively and ignores reads', () => {
  const yes = ['write', 'WRITE', ' edit ', 'multiedit', 'multi_edit', 'apply_patch', 'file_write', 'write_file', 'edit_file', 'str_replace_editor', 'str_replace_based_edit_tool', 'patch', 'create_file'];
  for (const n of yes) assert.equal(isWriteToolName(n), true, n);
  for (const n of ['read', 'crew_handoff', 'bash', '', null, undefined]) assert.equal(isWriteToolName(n), false, String(n));
});

test('buildCollabToolDefs returns 4 raw tool defs with DSL parameters and runtime defaults', () => {
  const partialRuntime = {};
  const { defs, ticketApi } = (() => {
    const ticketApi = makeMockTicketApi();
    const members = makeMembers();
    return {
      ticketApi,
      defs: buildCollabToolDefs({
        ticketApi, members, selfBot: members[0], projectDir: '/p', runtime: partialRuntime,
        resolveBot: makeResolveBot(members),
      }),
    };
  })();
  assert.deepEqual(defs.map((d) => d.name), ['crew_handoff', 'crew_report_done', 'crew_ask', 'crew_team_status']);
  for (const d of defs) {
    assert.equal(typeof d.description, 'string');
    assert.ok(d.parameters && typeof d.parameters === 'object');
    assert.equal(typeof d.execute, 'function');
  }
  assert.equal(defs[0].parameters.to.required, true);
  assert.equal(defs[0].parameters.task.required, true);
  assert.equal(defs[0].parameters.summary.required, undefined);
  assert.equal(defs[0].parameters.files.type, 'array');
  assert.deepEqual(defs[0].parameters.files.items, { type: 'string' });
  assert.deepEqual(defs[3].parameters, {});
  assert.equal(partialRuntime.terminateRun, false);
  assert.equal(partialRuntime.blockWrites, false);
  assert.deepEqual(partialRuntime.dispatchedTicketIds, []);
  assert.equal(partialRuntime.handoffCount, 0);
  assert.deepEqual(partialRuntime.consultTargets, []);
});

test('toDefineToolOpts wraps raw def with output schema and render', () => {
  const raw = { name: 'x', description: 'd', parameters: {}, execute: () => ({}) };
  const wrapped = toDefineToolOpts(raw);
  assert.equal(wrapped.name, 'x');
  assert.deepEqual(wrapped.output.schema, { type: 'object' });
  const content = wrapped.output.render(null, { ok: true });
  assert.equal(content[0].type, 'text');
  assert.equal(JSON.parse(content[0].text).ok, true);
});

test('crew_handoff resolves bot, checks files, creates ticket and terminates run', () => {
  const { byName, ticketApi, runtime, events, selfBot } = setup();
  const res = byName.crew_handoff.execute({ to: '阿码', task: '实现登录', summary: '登录模块', files: ['src/a.js'] });
  assert.equal(res.ok, true);
  assert.equal(res.ticketId, 'T-1');
  assert.match(res.message, /派单已生效/);
  assert.match(res.message, /不要再调用写文件或命令工具/);
  assert.equal(ticketApi.calls.create.length, 1);
  assert.deepEqual(ticketApi.calls.create[0], {
    fromBotId: selfBot.id, toBotId: 'b-dev', kind: 'task', instruction: '实现登录', files: ['src/a.js'], summary: '登录模块',
  });
  assert.equal(ticketApi.calls.assertFilesAvailable.length, 1);
  assert.equal(ticketApi.calls.assertFilesAvailable[0].toBotId, undefined, 'availability check excludes no bot so locked files are never double-assigned');
  assert.equal(ticketApi.calls.assertFilesAvailable[0].projectDir, '/proj');
  assert.equal(runtime.handoffCount, 1);
  assert.deepEqual(runtime.dispatchedTicketIds, ['T-1']);
  assert.equal(runtime.terminateRun, true);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'handoff');
  assert.equal(events[0].fromName, '组长');
  assert.equal(events[0].toName, '阿码');
  assert.equal(events[0].ticket.id, 'T-1');
});

test('crew_handoff defaults summary and files when omitted', () => {
  const { byName, ticketApi } = setup();
  const res = byName.crew_handoff.execute({ to: 'b-dev', task: '改一下' });
  assert.equal(res.ok, true);
  assert.deepEqual(ticketApi.calls.create[0].files, []);
  assert.equal(ticketApi.calls.create[0].summary, '');
  assert.deepEqual(ticketApi.calls.assertFilesAvailable[0].files, []);
});

test('crew_handoff rejects self, unknown target and locked files without side effects', () => {
  const conflictApi = setup({
    avail: { ok: false, conflicts: [{ path: 'src/a.js', botName: '小测' }] },
  });
  // self
  const selfRes = conflictApi.byName.crew_handoff.execute({ to: '组长', task: 'x' });
  assert.deepEqual(selfRes, { ok: false, error: '不能把活派给你自己。' });
  assert.equal(conflictApi.ticketApi.calls.assertFilesAvailable.length, 0);
  // unknown
  const unknown = conflictApi.byName.crew_handoff.execute({ to: '不存在', task: 'x' });
  assert.deepEqual(unknown, { ok: false, error: '找不到队友「不存在」，请检查队友花名册名字。' });
  assert.equal(conflictApi.ticketApi.calls.assertFilesAvailable.length, 0);
  // locked files
  const locked = conflictApi.byName.crew_handoff.execute({ to: '阿码', task: '改 a', files: ['src/a.js'] });
  assert.equal(locked.ok, false);
  assert.match(locked.error, /^部分文件正由其他成员的进行中工单锁定，请先协调或只派未锁定部分：/);
  assert.deepEqual(locked.conflicts, [{ path: 'src/a.js', botName: '小测' }]);
  assert.equal(conflictApi.ticketApi.calls.create.length, 0);
  assert.equal(conflictApi.runtime.terminateRun, false);
  assert.equal(conflictApi.runtime.handoffCount, 0);
  assert.equal(conflictApi.events.length, 0);

  // name resolver callback given to assertFilesAvailable resolves member names and falls back to id
  const cb = conflictApi.ticketApi.calls.assertFilesAvailable[0].nameOf;
  assert.equal(cb('b-qa'), '小测');
  assert.equal(cb('ghost'), 'ghost');
});

test('crew_handoff formats string conflicts and works without onEvent', () => {
  const { byName, runtime } = setup({
    avail: { ok: false, conflicts: ['src/a.js 被占用'] },
    omitOnEvent: true,
  });
  const locked = byName.crew_handoff.execute({ to: '阿码', task: '改' });
  assert.match(locked.error, /src\/a\.js 被占用/);
  assert.equal(runtime.terminateRun, false);

  const okRun = setup({ omitOnEvent: true });
  const res = okRun.byName.crew_handoff.execute({ to: '阿码', task: '改' });
  assert.equal(res.ok, true);
});

test('crew_report_done completes my open tickets and emits event', () => {
  const { byName, ticketApi, runtime, events } = setup();
  const t1 = ticketApi.create({ fromBotId: 'b-dev', toBotId: 'b-lead', kind: 'task', instruction: '一' });
  const t2 = ticketApi.create({ fromBotId: 'b-dev', toBotId: 'b-lead', kind: 'task', instruction: '二' });
  ticketApi.create({ fromBotId: 'b-lead', toBotId: 'b-dev', kind: 'task', instruction: '别人的' });
  const res = byName.crew_report_done.execute({ summary: '完成', result: '已测过', files_changed: ['a.js'] });
  assert.equal(res.ok, true);
  assert.deepEqual(res.completedTicketIds, [t1.id, t2.id]);
  assert.equal(res.message, '工单已结单并通知派单人。你的本轮执行到此结束，请停止调用其它工具。');
  assert.deepEqual(ticketApi.calls.complete[0], { ids: [t1.id, t2.id], patch: { summary: '完成', result: '已测过' } });
  assert.equal(runtime.terminateRun, true);
  assert.equal(events.at(-1).type, 'report_done');
  assert.deepEqual(events.at(-1).tickets.map((t) => t.id), [t1.id, t2.id]);
  assert.equal(events.at(-1).summary, '完成');
  assert.equal(events.at(-1).botName, '组长');
});

test('crew_report_done with no open tickets still returns ok and terminates cleanly', () => {
  const { byName, ticketApi, runtime } = setup();
  const res = byName.crew_report_done.execute({ summary: '无', result: '无单' });
  assert.equal(res.ok, true);
  assert.deepEqual(res.completedTicketIds, []);
  assert.equal(typeof res.message, 'string');
  assert.ok(res.message.length > 0);
  assert.equal(ticketApi.calls.complete.length, 0);
  assert.equal(runtime.terminateRun, false, 'no-ticket report_done must NOT terminate the turn (prevents killing normal summary turns)');
});

test('crew_ask creates consult ticket, records target and terminates run', () => {
  const { byName, ticketApi, runtime, events } = setup();
  const res = byName.crew_ask.execute({ to: '小测', question: '这个接口怎么测？' });
  assert.equal(res.ok, true);
  assert.equal(res.ticketId, 'T-1');
  assert.equal(res.message, '已向 小测 发出咨询，本轮先结束；收到回答后会自动继续。');
  assert.equal(ticketApi.calls.create[0].kind, 'consult');
  assert.equal(ticketApi.calls.create[0].instruction, '这个接口怎么测？');
  assert.equal(ticketApi.calls.create[0].toBotId, 'b-qa');
  assert.deepEqual(runtime.consultTargets, [{ ticketId: 'T-1', toBotId: 'b-qa' }]);
  assert.equal(runtime.terminateRun, true);
  assert.equal(events[0].type, 'consult');
  assert.equal(events[0].toName, '小测');

  // self and unknown rejection
  const selfRes = byName.crew_ask.execute({ to: '组长', question: '问我自己' });
  assert.equal(selfRes.ok, false);
  const unknown = byName.crew_ask.execute({ to: '路人', question: '在吗' });
  assert.deepEqual(unknown, { ok: false, error: '找不到队友「路人」，请检查队友花名册名字。' });
  assert.equal(ticketApi.calls.create.length, 1);

  const quiet = setup({ omitOnEvent: true });
  assert.equal(quiet.byName.crew_ask.execute({ to: '阿码', question: 'q' }).ok, true);
});

test('crew_team_status lists open tickets and my open ids', () => {
  const { byName, ticketApi, members } = setup();
  const t1 = ticketApi.create({ fromBotId: 'b-lead', toBotId: 'b-dev', kind: 'task', instruction: '实现一个很长的功能'.repeat(20), summary: '简短摘要', files: ['a.js'] });
  const t2 = ticketApi.create({ fromBotId: 'b-dev', toBotId: 'b-lead', kind: 'consult', instruction: '怎么做？' });
  ticketApi.create({ fromBotId: 'b-lead', toBotId: 'ghost', kind: 'task', instruction: '无主名字' });
  const closed = ticketApi.create({ fromBotId: 'b-lead', toBotId: 'b-dev', kind: 'task', instruction: '已完成' });
  closed.status = 'done';

  const res = byName.crew_team_status.execute({});
  assert.equal(res.ok, true);
  assert.deepEqual(ticketApi.calls.list.at(-1), { status: 'open' });
  assert.equal(res.openTickets.length, 3);
  assert.deepEqual(res.openTickets[0], {
    id: t1.id, toBotId: 'b-dev', toName: '阿码', kind: 'task', summary: '简短摘要', files: ['a.js'],
  });
  assert.equal(res.openTickets[1].summary, '怎么做？');
  assert.equal(res.openTickets[1].toName, '组长');
  assert.equal(res.openTickets[2].toName, 'ghost');
  assert.deepEqual(res.myOpenTickets, [t2.id]);
  assert.equal(members.length, 3);
});

test('createToolGuard returns synchronous decisions in priority order', async () => {
  const locks = { 'src/locked.js': { id: 'T-9', toBotId: 'b-dev' } };
  const ticketApi = makeMockTicketApi({ locks });
  const selfBot = { id: 'b-lead', name: '组长' };
  const runtime = { blockWrites: false, terminateRun: false };
  const guard = createToolGuard({
    ticketApi, projectDir: '/proj', runtime, selfBot,
    resolveMemberName: (id) => (id === 'b-dev' ? '阿码' : id),
  });

  // non-write passes even when blocked / terminating
  runtime.blockWrites = true;
  runtime.terminateRun = true;
  assert.equal(guard({ name: 'read', args: { file_path: 'src/locked.js' } }), undefined);
  assert.equal(guard(null), undefined);
  assert.equal(guard({ name: 'crew_handoff', args: {} }), undefined);

  // blockWrites priority over terminateRun and lock
  const blocked = guard({ name: 'write', args: { file_path: 'src/locked.js' } });
  assert.equal(typeof blocked, 'string');
  assert.equal(blocked, '当前处于派活等待状态：你是本群调度组长，派活后只负责等待成员交差与最终验收汇总，写文件/执行命令已被系统拦截。');

  // terminateRun priority over lock
  runtime.blockWrites = false;
  const term = guard({ name: 'edit', args: { file_path: 'src/locked.js' } });
  assert.equal(term, '派活或交差指令已经生效，本轮执行已结束，系统不再允许继续修改文件。');
  assert.equal(ticketApi.calls.findFileLock.length, 0);

  // lock check on various arg keys and exec.definition.name fallback
  runtime.terminateRun = false;
  const locked = guard({ definition: { name: 'write' }, args: { path: 'src/locked.js' } });
  assert.equal(locked, '文件「src/locked.js」正由队友「阿码」的工单 T-9 负责中，你不能直接覆盖。如需调整请调用 crew_ask 询问 TA，或让组长重新协调派单。');
  for (const key of ['file', 'target_file']) {
    assert.ok(guard({ name: 'apply_patch', args: { [key]: 'src/locked.js' } }).includes('T-9'));
  }
  assert.equal(ticketApi.calls.findFileLock[0].opts.excludeBotId, 'b-lead');
  assert.equal(ticketApi.calls.findFileLock[0].projectDir, '/proj');

  // unlocked write or missing path passes
  assert.equal(guard({ name: 'write', args: { file_path: 'src/free.js' } }), undefined);
  assert.equal(guard({ name: 'write', args: {} }), undefined);
  assert.equal(ticketApi.calls.findFileLock.at(-1).p, 'src/free.js');

  // Production exec.arguments field & shell blocking under blockWrites
  runtime.blockWrites = true; runtime.terminateRun = false;
  assert.equal(typeof guard({ name: 'bash', arguments: { command: 'echo hi > a.txt' } }), 'string');
  assert.equal(typeof guard({ name: 'pwsh', arguments: { command: 'Set-Content a.txt x' } }), 'string');
});

test('createToolGuard without resolveMemberName falls back to bot id', () => {
  const ticketApi = makeMockTicketApi({ locks: { 'a.js': { id: 'T-2', toBotId: 'b-qa' } } });
  const guard = createToolGuard({ ticketApi, projectDir: '/p', runtime: {}, selfBot: { id: 'b-lead' } });
  const msg = guard({ name: 'write_file', args: { file_path: 'a.js' } });
  assert.ok(msg.includes('队友「b-qa」'));

  // own lock excluded via findFileLock excludeBotId mock behavior
  const ownApi = makeMockTicketApi({ locks: { 'own.js': { id: 'T-3', toBotId: 'b-lead' } } });
  const ownGuard = createToolGuard({ ticketApi: ownApi, projectDir: '/p', runtime: {}, selfBot: { id: 'b-lead' } });
  assert.equal(ownGuard({ name: 'edit_file', args: { path: 'own.js' } }), undefined);
});

test('toolStateBlock summarizes open tickets, mine, reminder and stays under 600 chars', () => {
  const { ticketApi, members } = setup();
  ticketApi.create({ fromBotId: 'b-lead', toBotId: 'b-dev', kind: 'task', instruction: '写接口', summary: '写接口', files: ['src/a.js'] });
  const mine = ticketApi.create({ fromBotId: 'b-dev', toBotId: 'b-lead', kind: 'task', instruction: '做验收', files: ['test/a.test.js'] });

  const block = toolStateBlock(ticketApi, members[0], members, '/proj');
  assert.equal(typeof block, 'string');
  assert.ok(block.length <= 600, `length=${block.length}`);
  assert.ok(block.includes('T-1'));
  assert.ok(block.includes('阿码'));
  assert.ok(block.includes('src/a.js'));
  assert.ok(block.includes('test/a.test.js'));
  assert.ok(block.includes(`你当前负责工单 ${mine.id}，完成后必须调用 crew_report_done`));
  assert.ok(block.includes('crew_handoff / crew_report_done / crew_ask'));
  assert.ok(block.includes('不会触发系统派活'));

  // without own tickets does not include the imperative own-ticket line
  const noMineApi = makeMockTicketApi();
  noMineApi.create({ fromBotId: 'b-lead', toBotId: 'b-dev', kind: 'task', instruction: '干活', files: [] });
  const block2 = toolStateBlock(noMineApi, members[0], members, '/p');
  assert.ok(!block2.includes('完成后必须调用 crew_report_done'));
  assert.ok(block2.includes('阿码'));

  // large number of tickets stays bounded
  for (let i = 0; i < 60; i++) noMineApi.create({ fromBotId: 'b-lead', toBotId: 'b-dev', kind: 'task', instruction: '非常长的一段任务描述'.repeat(5), files: ['dir/file-' + i + '.js'] });
  const block3 = toolStateBlock(noMineApi, members[0], members, '/p');
  assert.ok(block3.length <= 600, `large length=${block3.length}`);
});

