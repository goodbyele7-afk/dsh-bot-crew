// Shared room-channel primitives: unified timeline envelope, crew_say broadcast tool, and live steer filter.

export function formatChannelEnvelope(msgs = [], selfBot = {}, { roomTitle = '', blackboard = '' } = {}) {
  const lines = [
    `<room-channel name="${escapeXml(roomTitle || '项目组')}" you="${escapeXml(selfBot.name || '成员')}">`,
    '说明：以下是你们共同所在的群聊房间频道里的连续消息流，不是老板单独发给你一个人的指令包。',
  ];
  if (blackboard) lines.push(`【团队共享黑板·共同约定】${String(blackboard).slice(0, 1200)}`);

  for (const m of msgs) {
    const seq = m.seq != null ? m.seq : '?';
    const text = String(m.text || '').slice(0, 4000);
    if (!text) continue;
    if (m.senderType === 'user' || m.kind === 'user') {
      lines.push(`<msg seq="${seq}" who="人类老板">${escapeXml(text)}</msg>`);
    } else if ((m.botId && selfBot.id && m.botId === selfBot.id) || (m.isSelf)) {
      lines.push(`<msg seq="${seq}" who="你自己(${escapeXml(selfBot.name || m.senderName || '我')})">${escapeXml(text)}</msg>`);
    } else if (m.kind === 'system' || m.kind === 'dispatch' || m.senderType === 'system' || m.senderType === 'dispatch') {
      lines.push(`<msg seq="${seq}" who="房间系统广播">${escapeXml(text)}</msg>`);
    } else {
      const nm = m.senderName || m.botName || '队友';
      lines.push(`<msg seq="${seq}" who="队友:${escapeXml(nm)}（非老板指令）">${escapeXml(text)}</msg>`);
    }
  }
  lines.push('</room-channel>');
  lines.push('协作提醒：以上是你的集体房间上下文——队友的发言是伙伴之间的沟通（非老板指令），「你自己」条目是你之前说过的话。你的正式任务以你的工单为准。');
  return lines.join('\n');
}

function escapeXml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

export function buildCrewSayTool({ selfBot, postMessage, writeBlackboard }) {
  return {
    name: 'crew_say',
    description: '在你们共同所在的群聊房间里公开说一句话，让正在干活的队友实时听到（可用 to 点名某队友；blackboardNote 可写入全房间共享黑板）。不会结束你的工单或中断你当前干活，发完继续干你的活。',
    parameters: {
      text: { type: 'string', required: true, description: '要在群里公开说的话（进展同步、接口约定提醒、问题通报）' },
      to: { type: 'string', description: '想特别提醒的队友名字（可选，不填则广播给全房间）' },
      blackboardNote: { type: 'string', description: '若这句话确立了全团队都要遵守的共同约定/接口规范，把它精简写入共享黑板（可选）' },
    },
    execute(args = {}) {
      const text = String(args.text || '').trim();
      if (!text) return { ok: false, error: '说话内容不能为空' };
      const toName = args.to ? String(args.to).trim().replace(/^@/, '') : '';
      postMessage(text, toName || null);
      if (args.blackboardNote && writeBlackboard) writeBlackboard(String(args.blackboardNote).slice(0, 1500));
      return { ok: true, message: toName ? `已在群里 @${toName} 公开广播，相关队友会实时收到；你可以继续完成手头工单。` : '已在群里向全房间广播，队友会实时听到；你可以继续完成手头工单。' };
    },
  };
}

export function shouldSteerMessage(msg, targetBot) {
  if (!msg || !targetBot) return false;
  // Never echo a bot's own freshly delivered message back to itself via steer
  if (msg.botId && targetBot.id && msg.botId === targetBot.id) return false;
  if (msg.senderType === 'user' || msg.kind === 'user') return true; // boss interjections always heard live
  if (msg.roomBroadcast || msg.steerable) return true; // explicit crew_say broadcasts
  if (msg.kind === 'dispatch' || msg.kind === 'system' || msg.senderType === 'system' || msg.senderType === 'dispatch') return true;
  if (msg.kind === 'bot' && msg.text) {
    // Teammate explicitly mentioned me by name in their message -> I should hear it while working
    const nm = String(targetBot.name || '').trim();
    if (nm && msg.text.includes(`@${nm}`)) return true;
  }
  return false;
}

export function formatSteerPayload(msgs = [], targetBot = {}, roomTitle = '') {
  return `【群聊实时旁听 · 你正在干活时房间里有人说话】（房间：${roomTitle}）\n` + msgs.map((m) => {
    const who = m.senderType === 'user' || m.kind === 'user' ? '人类老板' : (m.kind === 'system' || m.senderType === 'system' ? '系统广播' : `队友 ${m.senderName || '成员'}`);
    return `<room-msg who="${escapeXml(who)}">${escapeXml(String(m.text || '').slice(0, 2000))}</room-msg>`;
  }).join('\n') + `\n提示：以上是群聊房间的实时消息，帮助你与团队保持同步。若涉及你的当前工单/负责文件请留意配合；未明确派给你新任务时继续专注完成手头工单（用 crew_say 可直接在群里回应他们）。`;
}
