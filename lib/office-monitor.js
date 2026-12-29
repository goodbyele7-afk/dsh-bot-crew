/**
 * office-monitor.js — pure logic for the Bot Crew 3D Office monitor console.
 * Computes per-Bot live health state (working / thinking / waiting approval / stuck / failed / idle),
 * aggregates team overview counters, and produces per-Bot monitor cards.
 * CSP-safe (no eval / new Function). Exposes window.OfficeMonitor and module.exports in Node.
 */
(function (root) {
  'use strict';

  var PHASE_LABELS = {
    working: '工作中',
    thinking: '思考中',
    waiting: '等审批',
    stuck: '可能卡住',
    failed: '失败',
    idle: '空闲',
  };

  var PHASE_COLORS = {
    working: '#22c55e',
    thinking: '#6366f1',
    waiting: '#f59e0b',
    stuck: '#f97316',
    failed: '#ef4444',
    idle: '#94a3b8',
  };

  function isFailedError(m, now, maxAgeMs) {
    if (!m || m.kind !== 'error') return false;
    var ts = Number(m.ts || m.time || 0);
    if (!ts) return false;
    return (now - ts) <= maxAgeMs;
  }

  function hasFreshActivity(d, now, freshMs) {
    var ts = Number(d && d.activity && d.activity.ts || 0);
    if (!ts) return false;
    return (now - ts) <= freshMs;
  }

  function approvalPendingFor(messages, botId) {
    var list = Array.isArray(messages) ? messages : [];
    var out = [];
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m) continue;
      if (m.kind === 'approval' && m.status === 'pending' && String(m.byBotId || m.senderBotId || m.botId || '') === String(botId)) out.push(m);
    }
    return out;
  }

  // ---- per-bot state computation ----
  function computeBotMonitorState(bot, ctx) {
    ctx = ctx || {};
    var now = Number(ctx.now || Date.now());
    var drafts = Array.isArray(ctx.drafts) ? ctx.drafts : [];
    var messages = Array.isArray(ctx.messages) ? ctx.messages : [];
    var tickets = Array.isArray(ctx.tickets) ? ctx.tickets : [];
    var files = Array.isArray(ctx.files) ? ctx.files : [];
    var staleMs = Number(ctx.staleMs || 0);
    var idleStallMs = Number(ctx.idleStallMs || 300000);
    var draft = null;
    for (var i = 0; i < drafts.length; i++) { if (drafts[i] && drafts[i].botId === bot.id) { draft = drafts[i]; break; } }
    var pending = approvalPendingFor(messages, bot.id);
    var myTickets = [];
    for (var j = 0; j < tickets.length; j++) {
      var t = tickets[j];
      if (t && String(t.toBotId || '') === String(bot.id) && (t.status === 'open' || t.status === 'awaiting_review')) myTickets.push(t);
    }
    var myFiles = [];
    for (var k = 0; k < files.length; k++) {
      var f = files[k];
      if (f && (f.lastBotId === bot.id || f.firstBotId === bot.id)) myFiles.push(f);
    }
    // completed work by this bot (last successful completion timestamp)
    var lastDoneTs = 0;
    for (var q = 0; q < tickets.length; q++) {
      var tt = tickets[q];
      if (!tt) continue;
      if (String(tt.toBotId || '') === String(bot.id) && tt.status === 'done' && tt.completedAt) lastDoneTs = Math.max(lastDoneTs, Number(tt.completedAt) || 0);
    }
    // error message from this bot
    var lastError = null; var lastErrorTs = 0;
    for (var r = messages.length - 1; r >= 0; r--) {
      var m = messages[r];
      if (m && m.kind === 'error' && String(m.botId || m.senderBotId || '') === String(bot.id)) { lastError = m; lastErrorTs = Number(m.ts || m.time || 0); break; }
    }
    var lastUserMsgTs = 0, lastBotMsgTs = 0;
    for (var u = messages.length - 1; u >= 0; u--) {
      var mm = messages[u];
      if (!mm) continue;
      var ts = Number(mm.ts || mm.time || 0);
      if (mm.senderType === 'user' && ts > lastUserMsgTs) lastUserMsgTs = ts;
      if ((mm.kind === 'bot' || mm.kind === 'dispatch') && ts > lastBotMsgTs) lastBotMsgTs = ts;
    }
    // A failure only counts while no newer successful bot output exists after it.
    if (lastError && (!isFailedError(lastError, now, 10 * 60 * 1000) || lastErrorTs < lastBotMsgTs)) lastError = null;

    var state = 'idle';
    var label = PHASE_LABELS.idle;
    var detail = '空闲待命';
    var progress = null;
    var ageMs = null;

    if (pending.length > 0) {
      state = 'waiting';
      label = PHASE_LABELS.waiting;
      detail = '等待你批准：' + String(pending[0].toolName || 'tool').slice(0, 20);
    } else if (draft) {
      var act = draft.activity || {};
      var lastActAt = Number(act.ts || 0);
      var activeTs = Math.max(lastActAt, Number(draft.startedAt || 0), Number(draft.updatedAt || 0));
      ageMs = activeTs ? (now - activeTs) : null;
      var toolName = String(act.toolName || '');
      var isShell = /pwsh|bash|shell|run_code|exec/i.test(toolName);
      if (toolName) {
        state = 'working';
        label = PHASE_LABELS.working;
        var fn = String(act.detail || '').split(/[\\/]/).pop() || '';
        detail = isShell ? '执行命令：' + fn.slice(0, 18) : ('调用 ' + toolName + (fn ? '：' + fn.slice(0, 16) : ''));
        if (act.writeStats) progress = '写 ' + String(act.writeStats.currentFile || '').slice(0, 20) + '（' + (act.writeStats.writtenLines || 0) + ' 行）';
      } else if (draft.text) {
        state = 'working';
        label = PHASE_LABELS.working;
        detail = '正在写回复…';
      } else if (draft.thinking) {
        state = 'thinking';
        label = PHASE_LABELS.thinking;
        detail = '思考中…';
      } else {
        state = 'thinking'; label = PHASE_LABELS.thinking; detail = '正在思考…';
      }
      // stall detection: stale draft with no fresh progress becomes stuck
      var age = ageMs === null ? 0 : ageMs;
      var stallLimit = staleMs > 0 ? staleMs : (toolName ? idleStallMs * 2 : idleStallMs);
      if (age > stallLimit) {
        state = 'stuck';
        label = PHASE_LABELS.stuck;
        detail = '已 ' + Math.round(age / 1000) + 's 无新动作，可能卡住';
      }
    } else if (lastError) {
      state = 'failed';
      label = PHASE_LABELS.failed;
      detail = String(lastError.text || '调用失败').replace(/\s+/g, ' ').slice(0, 60);
      ageMs = lastErrorTs ? (now - lastErrorTs) : null;
    }

    return {
      botId: String(bot.id), name: String(bot.name || ''),
      state: state, label: label, color: PHASE_COLORS[state] || PHASE_COLORS.idle,
      detail: detail, progress: progress, ageMs: ageMs,
      isWorking: state === 'working' || state === 'thinking',
      hasPendingApproval: pending.length > 0,
      pendingCount: pending.length,
      pendingApprovals: pending,
      lastError: lastError ? String(lastError.text || '').slice(0, 120) : '',
      openTickets: myTickets,
      files: myFiles,
      lastDoneTs: lastDoneTs,
      lastUserMsgTs: lastUserMsgTs,
      lastBotMsgTs: lastBotMsgTs,
    };
  }

  function computeTeamOverview(botStates, ctx) {
    ctx = ctx || {};
    var list = Array.isArray(botStates) ? botStates : [];
    var counts = { working: 0, thinking: 0, waiting: 0, stuck: 0, failed: 0, idle: 0 };
    var pendingApprovals = 0;
    for (var i = 0; i < list.length; i++) {
      var s = list[i];
      if (!s) continue;
      counts[s.state] = (counts[s.state] || 0) + 1;
      pendingApprovals += Number(s.pendingCount || 0);
    }
    var tickets = Array.isArray(ctx.tickets) ? ctx.tickets : [];
    var openTickets = 0, reviewTickets = 0;
    for (var j = 0; j < tickets.length; j++) {
      if (!tickets[j]) continue;
      if (tickets[j].status === 'open') openTickets++;
      else if (tickets[j].status === 'awaiting_review') reviewTickets++;
    }
    var alerts = counts.waiting + counts.stuck + counts.failed;
    return {
      counts: counts,
      pendingApprovals: pendingApprovals,
      openTickets: openTickets,
      reviewTickets: reviewTickets,
      alerts: alerts,
      busy: counts.working + counts.thinking,
    };
  }

  function shouldRequestDemo(label) { return label === '演示互动'; }

  var API = {
    PHASE_LABELS: PHASE_LABELS,
    PHASE_COLORS: PHASE_COLORS,
    computeBotMonitorState: computeBotMonitorState,
    computeTeamOverview: computeTeamOverview,
    approvalPendingFor: approvalPendingFor,
  };
  if (typeof globalThis !== 'undefined') globalThis.OfficeMonitor = API;
  if (typeof window !== 'undefined') window.OfficeMonitor = API;
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
