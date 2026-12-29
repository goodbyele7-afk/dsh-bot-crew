import crypto from 'node:crypto';
import path from 'node:path';

const norm = (p) => String(p || '').replace(/\\/g, '/').toLowerCase();

export function createTicketStore(room, { saveFn, notifyFn } = {}) {
  if (!Array.isArray(room.tickets)) room.tickets = [];
  if (!Array.isArray(room.tasks)) room.tasks = [];
  if (typeof room.nextTicketSeq !== 'number' || room.nextTicketSeq < 1) room.nextTicketSeq = 1;

  const persist = () => {
    saveFn?.();
    notifyFn?.('workbench');
  };

  const syncCard = (t, status) => {
    for (const c of room.tasks) {
      if (c.ticketId === t.id) c.status = status;
    }
  };

  function create({ fromBotId, toBotId, kind = 'task', instruction, files = [], summary = '', status = 'open' }) {
    const seq = room.nextTicketSeq++;
    const st = status === 'done' ? 'done' : 'open';
    const t = {
      id: 'T' + seq,
      roomId: room.id,
      fromBotId,
      toBotId,
      kind,
      instruction: String(instruction),
      files: [...(files || [])],
      status: st,
      summary: String(summary || ''),
      result: '',
      createdAt: Date.now(),
      updatedAt: Date.now(),
      doneAt: null,
    };
    room.tickets.push(t);
    if (kind === 'task') {
      room.tasks.push({
        id: 'task-' + crypto.randomUUID().slice(0, 8),
        title: summary || t.instruction.slice(0, 80),
        detail: instruction,
        assigneeBotId: toBotId,
        status: st === 'open' ? 'doing' : 'done',
        ticketId: t.id,
        createdAt: Date.now(),
      });
    }
    persist();
    return t;
  }

  function get(ticketId) {
    return room.tickets.find((t) => t.id === ticketId) || null;
  }

  function list(filter = {}) {
    return room.tickets.filter((t) =>
      (filter.status === undefined || t.status === filter.status) &&
      (filter.toBotId === undefined || t.toBotId === filter.toBotId) &&
      (filter.kind === undefined || t.kind === filter.kind)
    );
  }

  function listOpenNonConsult() {
    return room.tickets.filter((t) => t.status === 'open' && t.kind !== 'consult');
  }

  function findOpenByOwner(botId) {
    return room.tickets.filter((t) => t.toBotId === botId && t.kind !== 'consult' && t.status === 'open');
  }

  function complete(idsOrFilter, { summary = '', result = '' } = {}) {
    let matched;
    if (typeof idsOrFilter === 'string') {
      matched = [idsOrFilter];
    } else if (Array.isArray(idsOrFilter)) {
      matched = idsOrFilter;
    } else if (idsOrFilter && typeof idsOrFilter === 'object') {
      matched = list({ toBotId: idsOrFilter.toBotId, kind: idsOrFilter.kind }).map((t) => t.id);
    } else {
      matched = [];
    }
    const idSet = new Set(matched);
    const doneTickets = [];
    for (const t of room.tickets) {
      if (idSet.has(t.id) && t.status === 'open') {
        t.status = 'done';
        t.doneAt = Date.now();
        t.updatedAt = t.doneAt;
        if (summary) t.summary = String(summary);
        t.result = String(result);
        syncCard(t, 'done');
        doneTickets.push(t);
      }
    }
    if (doneTickets.length) persist();
    return doneTickets;
  }

  function cancel(ticketId, reason = '') {
    const t = get(ticketId);
    if (!t) return null;
    t.status = 'cancelled';
    t.doneAt = t.doneAt || Date.now();
    t.updatedAt = t.doneAt;
    if (reason) t.cancelReason = String(reason);
    syncCard(t, 'todo');
    persist();
    return t;
  }

  function findFileLock(absPath, projectDir, { excludeBotId } = {}) {
    const target = norm(path.resolve(projectDir, absPath));
    const now = Date.now();
    const LOCK_TTL_MS = 15 * 60 * 1000;
    for (const t of listOpenNonConsult()) {
      if (excludeBotId !== undefined && t.toBotId === excludeBotId) continue;
      // Stale tickets whose runtime was lost (or hung >15min) no longer hold file locks
      if (now - Number(t.updatedAt || t.createdAt || 0) > LOCK_TTL_MS) continue;
      for (const f of t.files || []) {
        let fp = norm(path.resolve(projectDir, f));
        if (/[\\/]$/.test(String(f)) && !fp.endsWith('/')) fp += '/';
        if (target === fp || (fp.endsWith('/') && target.startsWith(fp))) return t;
      }
    }
    return null;
  }

  function assertFilesAvailable(files, projectDir, ownerBotId, resolveNameFn) {
    const conflicts = [];
    for (const f of files || []) {
      const conflict = findFileLock(f, projectDir, { excludeBotId: ownerBotId });
      if (conflict) {
        conflicts.push({
          file: f,
          ownerBotId: conflict.toBotId,
          ownerName: resolveNameFn ? resolveNameFn(conflict.toBotId) : conflict.toBotId,
          ticketId: conflict.id,
        });
      }
    }
    return { ok: conflicts.length === 0, conflicts };
  }

  function syncFromTaskUpdate(taskId, patch = {}) {
    const card = room.tasks.find((c) => c.id === taskId);
    if (!card || !card.ticketId) return null;
    const t = get(card.ticketId);
    if (!t) return null;
    if (patch.status === 'done') {
      const done = complete(t.id, { summary: card.title || '' });
      return done[0] || t;
    }
    if ((patch.status === 'todo' || patch.status === 'doing') && t.status === 'done') {
      t.status = 'open';
      t.doneAt = null;
      syncCard(t, patch.status);
      persist();
    }
    return t;
  }

  return {
    create,
    get,
    list,
    listOpenNonConsult,
    findOpenByOwner,
    complete,
    cancel,
    findFileLock,
    assertFilesAvailable,
    syncFromTaskUpdate,
  };
}
