// 群聊协作工具与文件写守卫。
// 本模块不 import 宿主包，导出普通工具定义对象，供 engine 传入 defineTool 或直接 register。

const WRITE_TOOL_RE = /^(write|edit|multiedit|multi_edit|apply_patch|file_write|write_file|edit_file|str_replace_editor|str_replace_based_edit_tool|patch|create_file)$/i;

const SELF_ERROR = '不能把活派给你自己。';
const BLOCK_WRITES_MSG = '当前处于派活等待状态：你是本群调度组长，派活后只负责等待成员交差与最终验收汇总，写文件/执行命令已被系统拦截。';
const TERMINATE_MSG = '派活或交差指令已经生效，本轮执行已结束，系统不再允许继续修改文件。';

export function isWriteToolName(name) {
  return WRITE_TOOL_RE.test(String(name || '').trim());
}

const SHELL_TOOL_RE = /^(bash|pwsh|shell|run_shell|execute_command|terminal)$/i;
export function isShellToolName(name) {
  return SHELL_TOOL_RE.test(String(name || '').trim());
}

export function toDefineToolOpts(rawDef) {
  return {
    ...rawDef,
    output: {
      schema: { type: 'object' },
      render: (_a, v) => [{ type: 'text', text: JSON.stringify(v, null, 2) }],
    },
  };
}

function ensureRuntime(runtime) {
  const r = runtime || {};
  if (typeof r.terminateRun !== 'boolean') r.terminateRun = false;
  if (typeof r.blockWrites !== 'boolean') r.blockWrites = false;
  if (!Array.isArray(r.dispatchedTicketIds)) r.dispatchedTicketIds = [];
  if (typeof r.handoffCount !== 'number') r.handoffCount = 0;
  if (!Array.isArray(r.consultTargets)) r.consultTargets = [];
  return r;
}

function formatConflicts(conflicts) {
  if (!Array.isArray(conflicts) || conflicts.length === 0) return '存在文件冲突';
  return conflicts.map((c) => {
    if (typeof c === 'string') return c;
    if (c && typeof c === 'object') {
      const p = c.path || c.file || c.filePath || JSON.stringify(c);
      const who = c.botName || c.name || c.ownerName || c.toBotId;
      return who ? `${p}（${who}）` : String(p);
    }
    return String(c);
  }).join('；');
}

export function buildCollabToolDefs({ ticketApi, members = [], selfBot, projectDir, runtime, onEvent, resolveBot }) {
  const rt = ensureRuntime(runtime);
  const memberName = (id) => members.find((m) => m.id === id)?.name || id;

  return [
    {
      name: 'crew_handoff',
      description: '把任务派给指定队友并附文件范围；成功后立即停止你的本轮执行进入等待，收到汇报后自动唤醒。',
      parameters: {
        to: { type: 'string', required: true, description: '接收任务的队友名字或 id' },
        task: { type: 'string', required: true, description: '具体任务要求与验收标准' },
        summary: { type: 'string', description: '一句话任务摘要（可选）' },
        files: { type: 'array', items: { type: 'string' }, description: '计划修改的文件路径列表（可选）' },
      },
      execute(args = {}) {
        const to = args.to;
        const toBot = resolveBot ? resolveBot(to) : null;
        if (!toBot) return { ok: false, error: `找不到队友「${to}」，请检查队友花名册名字。` };
        if (toBot.id === selfBot.id) return { ok: false, error: SELF_ERROR };

        const files = Array.isArray(args.files) ? args.files : [];
        // Check file locks against ALL open tickets (excluding nobody) so neither recipient's nor sender's open locks get double-assigned
        const avail = ticketApi.assertFilesAvailable(files, projectDir, undefined, memberName);
        if (!avail || !avail.ok) {
          return {
            ok: false,
            error: '部分文件正由其他成员的进行中工单锁定，请先协调或只派未锁定部分：' + formatConflicts(avail && avail.conflicts),
            conflicts: avail ? avail.conflicts : undefined,
          };
        }

        const t = ticketApi.create({
          fromBotId: selfBot.id,
          toBotId: toBot.id,
          kind: 'task',
          instruction: args.task,
          files,
          summary: args.summary || '',
        });
        rt.handoffCount += 1;
        rt.dispatchedTicketIds.push(t.id);
        rt.terminateRun = true;
        onEvent?.({ type: 'handoff', ticket: t, fromName: selfBot.name, toName: toBot.name });
        return {
          ok: true,
          ticketId: t.id,
          message: '派单已生效，已停止你的本轮执行。你已进入等待状态，请不要再调用写文件或命令工具；收到成员汇报后系统会自动唤醒你。',
        };
      },
    },
    {
      name: 'crew_report_done',
      description: '完成你名下的进行中工单并向派单人交差；成功后本轮执行结束。',
      parameters: {
        summary: { type: 'string', required: true, description: '本次交付摘要' },
        result: { type: 'string', required: true, description: '详细交付结果、测试与说明' },
        files_changed: { type: 'array', items: { type: 'string' }, description: '本次修改过的文件（可选）' },
      },
      execute(args = {}, exec) {
        // Narrow completion to ONLY tickets assigned for this turn (runtime.currentTicketIds array).
        // undefined (direct unit-test invocation without turn context) falls back to bot's own open tickets.
        const ids = runtime.currentTicketIds;
        const mine = Array.isArray(ids)
          ? (ticketApi.list({ status: 'open' }) || []).filter((t) => t.toBotId === selfBot.id && ids.includes(t.id))
          : (ticketApi.findOpenByOwner(selfBot.id) || []);
        if (mine.length > 0) {
          ticketApi.complete(mine.map((t) => t.id), { summary: args.summary, result: args.result });
          rt.terminateRun = true;
          onEvent?.({ type: 'report_done', tickets: mine, summary: args.summary, result: args.result, botName: selfBot.name });
          return {
            ok: true,
            completedTicketIds: mine.map((t) => t.id),
            message: '工单已结单并通知派单人。你的本轮执行到此结束，请停止调用其它工具。',
          };
        }
        // No ticket to report: do NOT set terminateRun or fake an event (avoid killing a normal chat turn)
        return {
          ok: true,
          completedTicketIds: [],
          message: '当前没有你名下的进行中工单，无需结单。请直接在回复正文中回答即可。',
        };
      },
    },
    {
      name: 'crew_ask',
      description: '向指定队友发起咨询并结束本轮，收到对方回答后会自动继续。',
      parameters: {
        to: { type: 'string', required: true, description: '被咨询队友的名字或 id' },
        question: { type: 'string', required: true, description: '要咨询的问题与上下文' },
      },
      execute(args = {}) {
        const to = args.to;
        const target = resolveBot ? resolveBot(to) : null;
        if (!target) return { ok: false, error: `找不到队友「${to}」，请检查队友花名册名字。` };
        if (target.id === selfBot.id) return { ok: false, error: SELF_ERROR };

        const t = ticketApi.create({
          fromBotId: selfBot.id,
          toBotId: target.id,
          kind: 'consult',
          instruction: args.question,
          files: [],
          summary: '',
        });
        rt.terminateRun = true;
        rt.consultTargets.push({ ticketId: t.id, toBotId: target.id });
        onEvent?.({ type: 'consult', ticket: t, fromName: selfBot.name, toName: target.name });
        return {
          ok: true,
          ticketId: t.id,
          message: `已向 ${target.name} 发出咨询，本轮先结束；收到回答后会自动继续。`,
        };
      },
    },
    {
      name: 'crew_team_status',
      description: '查看当前团队所有进行中工单、待验收工单和你名下工单 id，以及队友最近交差的成果摘要。',
      parameters: {},
      execute() {
        const all = ticketApi.list({}) || [];
        const recentDeliveries = all.filter((t) => t.status === 'done' && t.kind !== 'consult')
          .sort((a, b) => (b.doneAt || b.updatedAt || 0) - (a.doneAt || a.updatedAt || 0)).slice(0, 8)
          .map((t) => ({ id: t.id, fromName: memberName(t.fromBotId), toName: memberName(t.toBotId), summary: t.summary || '', result: String(t.result || '').slice(0, 1200) }));
        return {
          ok: true,
          openTickets: ticketApi.list({ status: 'open' }).map((t) => ({
            id: t.id,
            toBotId: t.toBotId,
            toName: memberName(t.toBotId),
            kind: t.kind,
            summary: t.summary || String(t.instruction || '').slice(0, 80),
            files: t.files,
          })),
          myOpenTickets: (ticketApi.findOpenByOwner(selfBot.id) || []).map((t) => t.id),
          recentDeliveries,
        };
      },
    },
  ];
}

export function createToolGuard({ ticketApi, projectDir, runtime, selfBot, resolveMemberName }) {
  return function guard(exec) {
    const name = exec?.name || exec?.definition?.name || '';
    const writeLike = isWriteToolName(name);
    const shellLike = isShellToolName(name);
    if (!writeLike && !shellLike) return undefined;

    // blockWrites (lead in delegated mode) blocks BOTH file writes and shell commands
    if (runtime?.blockWrites) return BLOCK_WRITES_MSG;
    // terminateRun (right after handoff/report_done in this turn) blocks BOTH writes and shell
    if (runtime?.terminateRun) return TERMINATE_MSG;
    if (!writeLike) return undefined;

    // Production DSH ToolInvocation carries parameters on `exec.arguments` (not `exec.args`).
    const rawArgs = exec?.arguments ?? exec?.args;
    const args = (typeof rawArgs === 'string' ? (() => { try { return JSON.parse(rawArgs); } catch { return {}; } })() : rawArgs) || {};
    const p = args.file_path || args.path || args.file || args.target_file || '';
    const pathsToCheck = [];
    if (p) pathsToCheck.push(p);
    if (args.input || args.patch) {
      const text = String(args.input || args.patch);
      const re = /^\*\*\*\s+(?:(?:Add|Update|Delete)\s+File|Move\s+to)\s*:\s*(.+)$/gm;
      let m; while ((m = re.exec(text))) pathsToCheck.push(m[1].trim());
    }
    for (const pItem of pathsToCheck) {
      const lock = ticketApi.findFileLock(pItem, projectDir, { excludeBotId: selfBot.id });
      if (lock) {
        const owner = resolveMemberName ? resolveMemberName(lock.toBotId) : lock.toBotId;
        return `文件「${pItem}」正由队友「${owner}」的工单 ${lock.id} 负责中，你不能直接覆盖。如需调整请调用 crew_ask 询问 TA，或让组长重新协调派单。`;
      }
    }
    return undefined;
  };
}

export function toolStateBlock(ticketApi, selfBot, members = [], _projectDir) {
  const memberName = (id) => members.find((m) => m.id === id)?.name || id;
  const open = ticketApi.list({ status: 'open' }) || [];
  const mine = ticketApi.findOpenByOwner(selfBot.id) || [];

  const lines = ['【团队协作状态】'];
  if (open.length === 0) {
    lines.push('当前没有进行中的工单。');
  } else {
    lines.push(`进行中工单（共 ${open.length} 个）：`);
    for (const t of open.slice(0, 8)) {
      const files = Array.isArray(t.files) && t.files.length ? t.files.join(', ') : '未限定文件';
      lines.push(`- ${t.id} → ${memberName(t.toBotId)}：文件[${files}]`);
    }
    if (open.length > 8) lines.push(`- …另有 ${open.length - 8} 个进行中工单（可用 crew_team_status 查看）`);
  }

  if (mine.length > 0) {
    lines.push(`你当前负责工单 ${mine.map((t) => t.id).join('、')}，完成后必须调用 crew_report_done`);
  }

  lines.push('提醒：在文字里写 @某人 或「等待某人」不会触发系统派活，必须用 crew_handoff / crew_report_done / crew_ask 工具。');

  const text = lines.join('\n');
  return text.length <= 600 ? text : text.slice(0, 597) + '…';
}
