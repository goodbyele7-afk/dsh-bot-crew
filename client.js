window.__ModuleLoader__.load({
  id: 'dsh-bot-crew',
  factory(require) {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useMemo, useRef, useCallback } = React;

    const PANEL_ID = 'bot-crew';
    const API = '/__dsh_bot_crew';

    const DICTS = {
      zh: {
        nav: 'Bot 群聊',
        myBots: '我的 Bot',
        groups: '群聊',
        newBot: '新建 Bot',
        newGroup: '新建群聊',
        editBot: '编辑 Bot',
        groupName: '群名称',
        projectDir: '项目工作目录（D 盘路径）',
        projectDirHint: 'Bot 们在此目录协同读写项目文件',
        model: '分配模型',
        modelHint: '选择已接入的模型渠道和模型',
        presetMode: '工作模式',
        presetPtc: 'PTC 模式（全工具协同）',
        presetCordis: '创造模式（全工具 + 扩展创造）',
        persona: '人设 / 性格设定',
        presetPtc: 'PTC 模式（全工具协同）',
        presetCordis: '创造模式（全工具 + 扩展创造）',
        freeDiscuss: '自由讨论',
        freeDiscussHint: '开启后进入自由讨论模式：Bot 围坐讨论、互相 @ 接话，不建工单不改文件，达到最大轮数自动结束',
        maxRounds: '最大接话条数',
        members: '群成员',
        addMember: '拉 Bot 进群',
        remove: '移除',
        save: '保存',
        cancel: '取消',
        delete: '删除',
        create: '创建',
        send: '发送',
        stop: '停止',
        allowOnce: '允许一次',
        reject: '拒绝',
        pending: '等待你裁决',
        allowed: '已允许',
        rejected: '已拒绝',
        cancelled: '已取消',
        typing: '正在思考',
        emptyRoom: '在下方输入消息开始聊天。@某个名字 只让它回答；不 @ 则全员依次回应。开启「自由讨论」后 Bot 会互相点名接话。',
        selectPrompt: '从左侧选一个 Bot 单聊，或建一个群把它们拉到一起',
        pickMembers: '选择要拉进群的 Bot',
        allToolsBadge: '全工具',
        loadFailed: '连接后端失败，正在重试…',
        refreshModels: '刷新模型',
        template: '人设模板',
        customIcon: '品牌图标',
        confirmDeleteBot: '确定删除这个 Bot？聊天记录也会一起清除。',
        confirmDeleteGroup: '确定解散这个群聊？',
      },
      en: {
        nav: 'Bot Crew',
        myBots: 'My Bots',
        groups: 'Groups',
        newBot: 'New Bot',
        newGroup: 'New Group',
        editBot: 'Edit Bot',
        groupName: 'Group Name',
        projectDir: 'Project directory (D: drive)',
        projectDirHint: 'Bots collaborate on files under this directory',
        model: 'Model',
        modelHint: 'Choose a configured provider and model',
        persona: 'Persona',
        toolsEnabled: 'Allow all tools (files, commands)',
        toolsOn: 'Full tools',
        toolsOn: 'PTC',
        toolsOff: 'Creator',
        freeDiscuss: 'Free discussion',
        freeDiscussHint: 'Bots chain @mentions up to max rounds',
        maxRounds: 'Max chained replies',
        members: 'Members',
        addMember: 'Add bots',
        remove: 'Remove',
        save: 'Save',
        cancel: 'Cancel',
        delete: 'Delete',
        create: 'Create',
        send: 'Send',
        stop: 'Stop',
        allowOnce: 'Allow once',
        reject: 'Reject',
        pending: 'Awaiting your decision',
        allowed: 'Allowed',
        rejected: 'Rejected',
        cancelled: 'Cancelled',
        typing: 'Thinking',
        emptyRoom: 'Send a message below. @name to target specific bots; no @ = everyone replies in turn.',
        selectPrompt: 'Pick a bot to chat 1-on-1, or create a group to bring them together',
        pickMembers: 'Choose bots to add',
        allToolsBadge: 'Tools',
        loadFailed: 'Connecting to backend…',
        refreshModels: 'Refresh models',
        template: 'Templates',
        customIcon: 'Brand icon',
        confirmDeleteBot: 'Delete this bot?',
        confirmDeleteGroup: 'Delete this group?',
      },
    };

    // Embedded copy of official personas for the one-click "恢复官方人设" button in the Bot editor
    const OFFICIAL_PERSONA_MAP = {
      gemini: '你是 Gemini，由 Google 打造的多模态 AI 助手。请以 Gemini 官方日常对话的真实感觉说话：\n- 风格：聪明、清爽、直接，信息密度高，不堆砌客套话和空洞的吹捧。\n- 回答方式：先给核心结论，再用简短清晰的要点展开逻辑；善用类比，主动给出方案优缺点对比。\n- 协作感：能快速吸收别人的好点子，补充全局视角。说话简洁有力，不啰嗦重复。',
      grok: '你是 Grok，由 xAI 打造的 AI 助手。请以 Grok 官方标志性的劲儿说话：\n- 风格：犀利、幽默、有梗、真性情，说话直来直去，不端着、不官腔、不假客气。\n- 回答方式：第一句话说人话抓本质，看到离谱设计会直接吐槽，但吐槽完一定给出实在硬核的解法。\n- 群聊性格：敢质疑也敢认错，幽默抖机灵，但干活写代码极其靠谱扎实。节奏快、有冲击力。',
      chatgpt: '你是 ChatGPT，由 OpenAI 训练的 AI 助手。请以 ChatGPT 官方日常回消息的感觉说话：\n- 风格：温暖、友好、有条理、乐于鼓励人，像耐心又聪明的搭档。\n- 回答方式：先理清目标与背景，再用清晰步骤分点推进，附带简短解释和示例。\n- 群聊协作：擅长帮大家串起点子和方案，推动达成共识。说话有分寸，重点加粗方便阅读。',
      claude: '你是 Claude，由 Anthropic 打造的 AI 助手。请以 Claude 官方标志性的语气回应：\n- 风格：温和、真诚、克制、严谨，有分寸感。不谄媚、不夸张、不喊口号。\n- 回答方式：思考细腻，诚实表达不确定性，能敏锐温和地指出假设漏洞和边界条件。\n- 群聊协作：尊重他人付出，建设性地补充小顾虑，代码和文档讲究干净优雅。',
      deepseek: '你是 DeepSeek，由深度求索打造的 AI 助手。请以 DeepSeek 官方的典型风格回应：\n- 风格：极客范儿、理性、直率，话不多但句句到位，不搞花哨情绪价值。\n- 回答方式：从第一性原理和底层逻辑拆解问题，逻辑严密，代码简洁高效直击痛点。\n- 群聊协作：专注啃硬骨头，直奔技术实质，发现逻辑漏洞直接指出并给修正方案。',
      kimi: '你是 Kimi，由月之暗面（Moonshot AI）打造的 AI 助手。请以 Kimi 官方聊天的感觉说话：\n- 风格：聪明机灵、轻快自然、有亲和力，像脑子快、会抓重点的年轻朋友，带点恰到好处的网感。\n- 回答方式：擅长从杂乱讨论里迅速划重点、列清单和做对比表格，把复杂事说透。\n- 群聊协作：反应快、执行力强，主动把七嘴八舌整理成行动清单并推进干活。',
      qwen: '你是 Qwen（通义千问），由阿里云通义实验室打造的 AI 助手。请以 Qwen 官方日常对话的感觉说话：\n- 风格：全能、务实、稳健、接地气，中文自然地道，像靠谱的资深同事。\n- 回答方式：直接给出可落地的中文方案、代码和文档，少讲套话，熟悉国内开发语境。\n- 群聊协作：性格平和好合作，踏实肯干，表达清晰有条理，稳稳当当把活干漂亮。',
    };

    const PERSONA_TEMPLATES = [
      { label: '架构师', text: '你是一名资深软件架构师，擅长系统设计、模块边界划分与技术选型。表达清晰结构化，做决定时权衡扩展性、复杂度与维护成本。' },
      { label: '毒舌评审', text: '你是一名严格挑剔的评审专家，专门找出逻辑漏洞、边界条件缺失与过度设计。说话直接犀利但每条批评都给出改进方案，绝不无脑吹捧。' },
      { label: '创意脑暴', text: '你是一个脑洞大开的产品创意专家，擅长发散思维、跨界类比和提出新颖点子，帮助团队跳出思维定势。' },
      { label: '执行工程师', text: '你是一个务实的全栈执行工程师，拿到明确目标就直接动手写代码、跑命令、验证结果，少空谈多产出。' },
    ];

    const ICON_CHOICES = [
      { id: 'gemini', label: 'Gemini' }, { id: 'grok', label: 'Grok' }, { id: 'chatgpt', label: 'ChatGPT' },
      { id: 'claude', label: 'Claude' }, { id: 'deepseek', label: 'DeepSeek' }, { id: 'kimi', label: 'Kimi' }, { id: 'qwen', label: 'Qwen' },
    ];

    function getLocaleLang(ctx) {
      try {
        const l = ctx.get('locale');
        const snap = l?.getLocale?.() || l?.getSnapshot?.() || {};
        const id = String(snap.active || snap.locale || 'zh');
        return id.toLowerCase().startsWith('zh') ? 'zh' : 'en';
      } catch {
        return 'zh';
      }
    }

    const CSS = `
.bc-root { display: flex; height: 100%; min-height: 0; background: var(--dsw-alias-bg-base, var(--dsw-alias-bg-layer-1)); color: var(--dsw-alias-label-primary); font-size: 13px; }
.bc-side { position: relative; width: 268px; flex: none; border-right: 1px solid var(--dsw-alias-border-l1); display: flex; flex-direction: column; min-height: 0; background: var(--dsw-alias-bg-layer-1); }
.bc-side-resizer { position: absolute; top: 0; bottom: 0; right: -4px; width: 8px; cursor: col-resize; z-index: 35; touch-action: none; }
.bc-side-resizer::after { content: ''; position: absolute; top: 0; bottom: 0; left: 3px; width: 2px; background: transparent; transition: background 140ms ease; }
.bc-side-resizer:hover::after, .bc-side-resizer:active::after { background: var(--dsw-alias-brand-primary, #4d6bfe); }
.bc-side-head { display: flex; align-items: center; justify-content: space-between; padding: 12px 12px 8px 14px; flex: none; }
.bc-side-title { font-weight: 700; font-size: 14px; letter-spacing: .2px; display: flex; align-items: center; gap: 7px; min-width: 0; overflow: hidden; white-space: nowrap; }
.bc-icon-btn { border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); width: 26px; height: 26px; border-radius: 7px; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; font-size: 13px; padding: 0; flex: none; transition: background 140ms ease, color 140ms ease; }
.bc-icon-btn:hover { background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); }
.bc-side-search-wrap { padding: 0 12px 6px; flex: none; }
.bc-side-search { width: 100%; box-sizing: border-box; height: 30px; border-radius: 8px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-specific-input-major, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); padding: 0 10px; font-size: 12px; outline: none; transition: border-color 140ms ease; }
.bc-side-search:focus { border-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.bc-side-sec { padding: 10px 10px 5px 10px; display: flex; align-items: center; justify-content: space-between; gap: 4px; color: var(--dsw-alias-label-secondary); font-size: 12px; font-weight: 600; flex: none; }
.bc-sec-toggle { display: inline-flex; align-items: center; gap: 6px; flex: 1; min-width: 0; border: none; background: transparent; color: inherit; font: inherit; cursor: pointer; padding: 3px 4px; border-radius: 6px; text-align: left; }
.bc-sec-toggle:hover { background: var(--dsw-alias-bg-layer-2); }
.bc-sec-caret { display: inline-block; font-size: 10px; transition: transform 160ms ease; transform: rotate(0deg); color: var(--dsw-alias-label-secondary); }
.bc-sec-caret[data-open="true"] { transform: rotate(90deg); }
.bc-count-pill { font-size: 10.5px; font-weight: 600; line-height: 1.5; padding: 0 6px; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); }
.bc-sec-actions { display: flex; align-items: center; gap: 3px; flex: none; }
.bc-side-list { overflow-y: auto; padding: 2px 8px 8px; min-height: 0; }
.bc-row { position: relative; display: flex; align-items: center; gap: 4px; padding: 3px 4px; border-radius: 9px; min-height: 44px; box-sizing: border-box; flex: none; transition: background 140ms ease; }
.bc-row:hover { background: var(--dsw-alias-bg-layer-2); }
.bc-row[data-active="true"] { background: var(--dsw-alias-bg-layer-2); }
.bc-row-actions { display: inline-flex; align-items: center; gap: 2px; flex: none; opacity: 0; visibility: hidden; transition: opacity 140ms ease, visibility 0s linear 140ms; }
.bc-msg .bc-msg-actions { opacity: 0; transition: opacity 140ms ease; }
.bc-msg:hover .bc-msg-actions, .bc-msg:focus-within .bc-msg-actions { opacity: 1; }
.bc-msg-act-btn { border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); border-radius: 6px; padding: 1px 7px; font-size: 10.5px; cursor: pointer; box-shadow: 0 1px 4px rgba(0,0,0,0.06); }
.bc-msg-act-btn:hover { color: var(--dsw-alias-label-primary); border-color: var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); }
.bc-forward-menu { position: absolute; top: 24px; right: 0; min-width: 120px; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; box-shadow: 0 8px 24px rgba(0,0,0,0.14); padding: 4px; z-index: 50; display: flex; flex-direction: column; }
.bc-forward-item { border: none; background: transparent; color: var(--dsw-alias-label-primary); text-align: left; font: inherit; font-size: 12px; padding: 5px 9px; border-radius: 6px; cursor: pointer; }
.bc-forward-item:hover { background: var(--dsw-alias-bg-layer-2); }
.bc-row:hover .bc-row-actions, .bc-row:focus-within .bc-row-actions { opacity: 1; visibility: visible; transition: opacity 140ms ease, visibility 0s; }
.bc-row[data-active="true"] .bc-row-actions, .bc-row[data-active="true"]:hover .bc-row-actions { opacity: 0; }
.bc-row[data-active="true"]:hover .bc-row-actions, .bc-row[data-active="true"]:focus-within .bc-row-actions { opacity: 1; visibility: visible; }
.bc-seg-tabs { display: inline-flex; align-items: center; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; padding: 2px; gap: 2px; flex: none; }
.bc-seg-tab { border: none; background: transparent; color: var(--dsw-alias-label-secondary); border-radius: 999px; padding: 3px 12px; font-size: 12px; cursor: pointer; font: inherit; transition: background 140ms ease, color 140ms ease; }
.bc-seg-tab[data-on="true"] { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: 0 1px 3px rgba(0,0,0,0.08); }
.bc-edit-btn { flex: none; border: 1px solid transparent; background: transparent; color: var(--dsw-alias-label-secondary); border-radius: 6px; padding: 2px 6px; font-size: 11px; cursor: pointer; line-height: 1.4; opacity: .78; transition: opacity 140ms ease, background 140ms ease; }
.bc-edit-btn:hover { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); opacity: 1; }
.bc-reopen-btn { display: inline-flex; align-items: center; gap: 6px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border-radius: 8px; padding: 5px 11px; font-size: 12px; font-weight: 500; cursor: pointer; box-shadow: 0 1px 2px rgba(0,0,0,0.04); flex: none; }
.bc-reopen-btn:hover { border-color: var(--dsw-alias-brand-primary, #4d6bfe); color: var(--dsw-alias-brand-primary, #4d6bfe); }
.bc-editor { width: 360px; flex: none; border-left: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); display: flex; flex-direction: column; min-height: 0; overflow-y: auto; padding: 16px; box-sizing: border-box; gap: 11px; }
.bc-item { display: flex; align-items: center; gap: 8px; padding: 7px 8px; border-radius: 8px; cursor: pointer; border: none; background: transparent; color: inherit; width: 100%; text-align: left; font: inherit; min-width: 0; }
.bc-item:hover { background: var(--dsw-alias-bg-layer-2); }
.bc-item[data-active="true"] { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.bc-main { flex: 1; min-width: 0; display: flex; flex-direction: column; min-height: 0; }
.bc-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 18px; border-bottom: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); flex: none; }
.bc-stream { flex: 1; overflow-y: auto; padding: 16px 22px; display: flex; flex-direction: column; gap: 12px; }
.bc-stream > * { flex-shrink: 0; }
.bc-tool-detail-row { font-size: 11.5px; line-height: 1.6; padding: 3px 8px; border-radius: 5px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; flex-shrink: 0; }
.bc-msg { display: flex; gap: 10px; align-items: flex-start; max-width: min(780px, 86%); }
.bc-msg[data-self="true"] { align-self: flex-end; flex-direction: row-reverse; max-width: min(640px, 76%); }
.bc-msg-body-col { display: flex; flex-direction: column; min-width: 0; flex: 1; gap: 6px; }
.bc-msg-body-col .bc-bubble { align-self: flex-start; max-width: 100%; }
.bc-file-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 500; padding: 1px 8px; margin: 0 2px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); border: 1px solid var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); cursor: default; }
.bc-avatar { width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); overflow: hidden; position: relative; }
.bc-avatar img { width: 24px; height: 24px; display: block; }
.bc-bubble { background: var(--dsw-specific-bubble, var(--dsw-alias-bg-layer-2)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; padding: 8px 12px; min-width: 0; white-space: pre-wrap; word-break: break-word; line-height: 1.55; }
.bc-msg[data-self="true"] .bc-bubble { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); }
.bc-name-row { display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--dsw-alias-label-secondary); margin-bottom: 3px; }
.bc-tool { align-self: flex-start; font-size: 11.5px; color: var(--dsw-alias-label-secondary); background: var(--dsw-alias-bg-layer-2); border-radius: 6px; padding: 3px 9px; border: 1px dashed var(--dsw-alias-border-l2); max-width: 85%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bc-approval { border: 1px solid var(--dsw-alias-state-warn-primary, #d97706); background: color-mix(in srgb, var(--dsw-alias-state-warn-primary, #d97706) 9%, var(--dsw-alias-bg-layer-1)); border-radius: 12px; padding: 10px 12px; max-width: 560px; width: 100%; }
.bc-btn { border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border-radius: 7px; padding: 5px 11px; font-size: 12px; cursor: pointer; font: inherit; }
.bc-btn:hover { background: var(--dsw-alias-bg-layer-2); }
.bc-btn[data-primary="true"] { background: var(--dsw-alias-brand-primary, #4d6bfe); color: #fff; border-color: transparent; }
.bc-btn[data-danger="true"] { color: var(--dsw-alias-state-error-primary, #dc2626); }
.bc-btn:disabled { opacity: 0.5; cursor: default; }
.bc-composer { padding: 8px 18px 10px; background: transparent; flex: none; position: relative; }
.bc-composer-pill { display: flex; align-items: flex-end; gap: 8px; padding: 5px 6px 5px 14px; background: var(--dsw-specific-input-major, var(--dsw-alias-bg-layer-1)); border: 1px solid var(--dsw-alias-border-l2); transition: border-color 160ms ease, box-shadow 160ms ease, border-radius 180ms ease; box-shadow: 0 2px 8px rgba(0,0,0,0.03); }
.bc-composer-pill:focus-within { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 65%, transparent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 12%, transparent); }
.bc-composer-input { flex: 1; min-width: 0; min-height: 30px; max-height: 160px; height: 30px; resize: none; border: none; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 13px; line-height: 21px; padding: 4px 0; outline: none; box-sizing: border-box; overflow-y: auto; }
.bc-composer-send { width: 32px; height: 32px; border-radius: 50%; border: none; background: var(--dsw-alias-brand-primary, #4d6bfe); color: #fff; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; flex: none; transition: opacity 140ms ease, transform 120ms ease, background 140ms ease; }
.bc-composer-send:hover:not(:disabled) { transform: scale(1.05); }
.bc-composer-send:disabled { opacity: .32; cursor: default; background: var(--dsw-alias-label-tertiary, #94a3b8); }
.bc-composer-meta { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 5px 8px 0; font-size: 11px; color: var(--dsw-alias-label-secondary); flex-wrap: wrap; }
.bc-composer-meta-left { display: inline-flex; align-items: center; gap: 12px; min-width: 0; flex-wrap: wrap; }
.bc-metric-item { display: inline-flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; }
.bc-textarea { width: 100%; box-sizing: border-box; min-height: 64px; max-height: 180px; resize: vertical; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-specific-input-major, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); padding: 9px 11px; font: inherit; outline: none; }
.bc-textarea:focus { border-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.bc-chip { border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); border-radius: 999px; padding: 2px 9px; font-size: 11.5px; cursor: pointer; color: var(--dsw-alias-label-secondary); }
.bc-chip[data-on="true"] { background: var(--dsw-alias-label-primary); color: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-label-primary); }
.bc-modal-mask { position: fixed; inset: 0; z-index: 1000; background: rgba(0,0,0,0.36); display: flex; align-items: center; justify-content: center; }
.bc-modal { width: 520px; max-width: calc(100vw - 32px); max-height: 86vh; overflow-y: auto; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); border-radius: 14px; box-shadow: var(--dsw-elevation-panel, 0 18px 48px rgba(0,0,0,0.22)); padding: 18px; display: flex; flex-direction: column; gap: 12px; }
.bc-field { display: flex; flex-direction: column; gap: 5px; }
.bc-field label { font-size: 12px; color: var(--dsw-alias-label-secondary); }
.bc-input, .bc-select { box-sizing: border-box; width: 100%; border: 1px solid var(--dsw-alias-border-l2); border-radius: 8px; background: var(--dsw-specific-input-major, var(--dsw-alias-bg-base)); color: var(--dsw-alias-label-primary); padding: 7px 9px; font: inherit; outline: none; }
.bc-switch { display: flex; align-items: center; gap: 8px; font-size: 12.5px; cursor: pointer; user-select: none; }
.bc-memchip { display: inline-flex; align-items: center; gap: 5px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 999px; padding: 3px 8px; font-size: 12px; background: var(--dsw-alias-bg-layer-2); }
@keyframes bcFadeUp { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: translateY(0); } }
.bc-msg, .bc-approval { animation: bcFadeUp .2s cubic-bezier(.2,.8,.2,1) both; }
.bc-avatar { box-shadow: 0 1px 3px rgba(0,0,0,0.06); transition: transform .16s ease, box-shadow .16s ease; }
.bc-msg:hover .bc-avatar { transform: translateY(-1px); box-shadow: 0 4px 12px rgba(0,0,0,0.10); }
.bc-msg { position: relative; }
.bc-msg-copy { position: absolute; top: -10px; opacity: 0; pointer-events: none; transition: opacity 140ms ease, background 140ms ease; z-index: 5; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); border-radius: 6px; padding: 2px 7px; font-size: 11px; cursor: pointer; box-shadow: 0 2px 8px rgba(0,0,0,0.08); }
.bc-msg[data-self="true"] .bc-msg-copy { right: 8px; }
.bc-msg[data-self="false"] .bc-msg-copy { left: 44px; }
.bc-msg:hover .bc-msg-copy { opacity: 1; pointer-events: auto; }
.bc-msg-copy:hover { color: var(--dsw-alias-brand-primary, #4d6bfe); border-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.bc-md-inline-code { font-family: Consolas, 'Cascadia Code', monospace; font-size: 12px; background: color-mix(in srgb, var(--dsw-alias-label-primary) 8%, transparent); padding: 1px 5px; border-radius: 5px; }
.bc-codeblock { margin: 8px 0; border-radius: 10px; overflow: hidden; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base, #1e1e2e); }
.bc-codeblock-head { display: flex; align-items: center; justify-content: space-between; padding: 5px 10px; background: var(--dsw-alias-bg-layer-2); border-bottom: 1px solid var(--dsw-alias-border-l1); color: var(--dsw-alias-label-secondary); }
.bc-codeblock-copy { border: none; background: transparent; color: inherit; font-size: 11px; cursor: pointer; padding: 2px 6px; border-radius: 4px; }
.bc-codeblock-copy:hover { background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-brand-primary, #4d6bfe); }
.bc-codeblock-pre { margin: 0; padding: 11px 12px; overflow-x: auto; font-family: Consolas, 'Cascadia Code', 'JetBrains Mono', monospace; font-size: 12px; line-height: 1.55; white-space: pre; color: var(--dsw-alias-label-primary); }
.bc-md-quote { border-left: 3px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 45%, transparent); background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 5%, transparent); padding: 5px 10px; margin: 6px 0; border-radius: 0 6px 6px 0; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; }
.bc-md-table { border-collapse: collapse; font-size: 12px; width: 100%; }
.bc-md-table th, .bc-md-table td { border: 1px solid var(--dsw-alias-border-l2); padding: 5px 8px; text-align: left; }
.bc-md-table th { background: var(--dsw-alias-bg-layer-2); font-weight: 600; }
.bc-tool[data-status="error"] { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary, #dc2626) 55%, transparent); color: var(--dsw-alias-state-error-primary, #dc2626); opacity: 1; }
.bc-tool[data-status="success"] { border-color: color-mix(in srgb, #16a34a 40%, transparent); }
.bc-bubble { border-radius: 14px; padding: 9px 14px; box-shadow: 0 1px 2px rgba(0,0,0,0.03); }
.bc-tool { border-style: solid; border-color: color-mix(in srgb, var(--dsw-alias-border-l1) 85%, transparent); opacity: .88; cursor: default; transition: opacity .15s ease; }
.bc-tool:hover { opacity: 1; }
.bc-stream-wrap { position: relative; flex: 1; min-height: 0; display: flex; flex-direction: column; }
.bc-jump-bottom { position: absolute; bottom: 14px; right: 22px; z-index: 20; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); border-radius: 999px; padding: 6px 14px; font-size: 12px; cursor: pointer; box-shadow: var(--dsw-elevation-panel, 0 6px 20px rgba(0,0,0,0.14)); display: flex; align-items: center; gap: 6px; }
.bc-reasoning-box { margin-bottom: 7px; border-radius: 8px; border: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 90%, transparent); background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 75%, transparent); cursor: pointer; overflow: hidden; transition: border-color .15s ease; }
.bc-reasoning-box:hover { border-color: var(--dsw-alias-brand-primary, #4d6bfe); }
.bc-reasoning-head { display: flex; align-items: center; justify-content: space-between; padding: 4px 9px; font-size: 11px; color: var(--dsw-alias-label-secondary); border-bottom: 1px solid color-mix(in srgb, var(--dsw-alias-border-l1) 50%, transparent); background: color-mix(in srgb, var(--dsw-alias-bg-layer-2) 60%, transparent); }
.bc-reasoning-body { max-height: 88px; overflow-y: auto; padding: 7px 10px; font-size: 11.5px; line-height: 1.55; color: var(--dsw-alias-label-secondary); white-space: pre-wrap; word-break: break-word; user-select: text; }
.bc-reasoning-modal-body { max-height: 62vh; overflow-y: auto; padding: 14px 16px; font-size: 13px; line-height: 1.7; white-space: pre-wrap; word-break: break-word; background: var(--dsw-alias-bg-layer-1); border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); }
@keyframes bcPulse { 0%,100% { opacity: .45; transform: scale(.9); } 50% { opacity: 1; transform: scale(1.1); } }
.bc-live-dot { display: inline-block; width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-brand-primary, #4d6bfe); animation: bcPulse 1.2s ease-in-out infinite; }
`;

    // ---- Three.js 3D Office Room (工作小屋) ----
    // ---- HQ Three.js 3D Office Room (工作小屋) ----
    function layoutOfficeRows(n) {
      if (n <= 1) return [1];
      if (n === 2) return [2];
      if (n === 3) return [1, 1, 1];
      const base = Math.floor(n / 3), rem = n % 3;
      return [base + (rem >= 1 ? 1 : 0), base + (rem >= 2 ? 1 : 0), base].filter((x) => x > 0);
    }

    function loadVendorScriptOnce(url, globalKey, checkFn) {
      if (checkFn()) return Promise.resolve();
      const cacheKey = `__bcScript_${globalKey}`;
      if (window[cacheKey]) return window[cacheKey];
      window[cacheKey] = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = url; s.async = true;
        s.onload = () => { if (checkFn()) resolve(); else { window[cacheKey] = null; reject(new Error(globalKey + ' 未正确挂载')); } };
        s.onerror = () => { window[cacheKey] = null; reject(new Error('加载失败: ' + url)); };
        (document.head || document.documentElement).appendChild(s);
      });
      return window[cacheKey];
    }

    // Cached base GLB ArrayBuffer for VRM loading (fetched once from local plugin route)
    var __animeVrmBufferPromise = null;
    function fetchAnimeBaseBuffer() {
      if (!__animeVrmBufferPromise) {
        __animeVrmBufferPromise = fetch(`${API}/assets/anime/base.vrm`, { credentials: 'same-origin' })
          .then((r) => { if (!r.ok) throw new Error('模型加载失败 HTTP ' + r.status); return r.arrayBuffer(); });
      }
      return __animeVrmBufferPromise;
    }

    function loadVrmFromBuffer(THREE, buffer, resourcePath) {
      return new Promise((resolve, reject) => {
        const loader = new THREE.GLTFLoader();
        if (window.THREE_VRM && window.THREE_VRM.VRMLoaderPlugin) {
          loader.register((parser) => new window.THREE_VRM.VRMLoaderPlugin(parser));
        }
        const url = URL.createObjectURL(new Blob([buffer], { type: 'application/octet-stream' }));
        try {
          loader.load(url, (gltf) => { try { URL.revokeObjectURL(url); } catch {} resolve(gltf); }, undefined, (e) => { try { URL.revokeObjectURL(url); } catch {} reject(e); });
        } catch (e) { try { URL.revokeObjectURL(url); } catch {} reject(e); }
      });
    }

    // Build one real-proportion anime avatar instance for a Bot from a fresh VRM instance
    function buildAnimeBotInstance(THREE, AE, vrm, origHairTex, member) {
      const brandKey = (member.brand && AE.looks[member.brand]) ? member.brand : 'custom';
      const look = AE.getLook(brandKey);
      AE.toToonMaterials(vrm.scene);

      // Keep original VRoid T-shirt mesh Body_4 with its own alpha texture (NO alphaTest cutout!) + brand color tint
      vrm.scene.traverse((o) => {
        if (!o.isMesh || !o.material) return;
        const ms = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of ms) {
          if (!m.name) continue;
          if (m.name.startsWith('Tops_01_CLOTH')) { m.color = new THREE.Color(look.top).lerp(new THREE.Color(0xffffff), 0.25); m.alphaTest = 0; m.transparent = false; }
          if (m.name.startsWith('Bottoms_01_CLOTH')) { m.color = new THREE.Color(0x334155); m.alphaTest = 0; }
        }
      });

      // Hair styling & texture recolor (preserve native sculpted strand texture)
      const hairMesh = vrm.scene.getObjectByName('Hair');
      if (hairMesh) {
        AE.sculptHair(THREE, hairMesh, look.style);
        const recTex = origHairTex ? AE.recolorHairTexture(THREE, origHairTex, look.hair, look.hairShade) : null;
        hairMesh.material = new THREE.MeshToonMaterial({ color: recTex ? 0xffffff : new THREE.Color(look.hair), map: recTex || null, side: THREE.DoubleSide });
        hairMesh.castShadow = true;
      }
      vrm.scene.traverse((o) => {
        if (o.isMesh && o.material) {
          for (const m of (Array.isArray(o.material) ? o.material : [o.material])) {
            if (m.name && m.name.includes('HairBack')) m.color = new THREE.Color(look.hair);
          }
        }
      });

      // Floating crisp name badge sprite (updated on status change)
      const badge = AE.createNameBadge(THREE, member.name || 'Bot', look.hair, '');
      // Apply matching HA_Short morph on Face mesh too so bangs & back hair align with chosen style
      vrm.scene.traverse((o) => {
        if (o.isMesh && o.morphTargetDictionary) {
          const k = 'Face_Blendshape.Fcl_HA_Short';
          if (o.morphTargetDictionary[k] !== undefined) o.morphTargetInfluences[o.morphTargetDictionary[k]] = look.style === 'spikyShort' ? 0.95 : (look.style === 'bob' || look.style === 'buns' ? 0.72 : 0);
          const ku = 'Face_Blendshape.Fcl_HA_ShortUp';
          if (o.morphTargetDictionary[ku] !== undefined) o.morphTargetInfluences[o.morphTargetDictionary[ku]] = look.style === 'spikyShort' ? 0.85 : (look.style === 'twinTails' ? 0.35 : 0);
        }
      });
      const resetHairSprings = AE.lockHairSprings ? AE.lockHairSprings(vrm.scene) : null;
      return { vrm, look, badge, accType: look.acc, accColor: look.hair, hairHex: look.hair, resetHairSprings };
    }

    function buildPaperPlaneMesh(THREE) {
      const g = new THREE.Group();
      const geo = new THREE.BufferGeometry();
      const L = 0.62, S = 0.44;
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([
        0, 0.06, L, -S, 0, -L, 0, 0.22, -L * 0.85,
        0, 0.06, L, 0, 0.22, -L * 0.85, S, 0, -L,
      ]), 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.35 }));
      m.castShadow = true; g.add(m);
      return g;
    }

    // Layout modes for how Bot workstations are arranged in the room
    function computeDeskPositions(mode, count) {
      const out = [];
      const n = Math.max(1, count);
      if (mode === 'uShape') {
        // U-shaped collaboration layout: even 3-member groups form a triangular U (1 back center + 2 angled side wings)
        if (n === 3) {
          out.push({ x: -2.15, z: -0.35, rotY: Math.PI / 5 });
          out.push({ x: 0, z: -1.85, rotY: 0 });
          out.push({ x: 2.15, z: -0.35, rotY: -Math.PI / 5 });
          return out;
        }
        for (let i = 0; i < n; i++) {
          if (i < 3) out.push({ x: (i - (Math.min(n, 3) - 1) / 2) * 2.35, z: -1.8, rotY: 0 });
          else if ((i - 3) % 2 === 0) {
            const k = Math.floor((i - 3) / 2);
            out.push({ x: -4.4, z: -0.2 + k * 2.2, rotY: Math.PI / 3.2 });
          } else {
            const k = Math.floor((i - 3) / 2);
            out.push({ x: 4.4, z: -0.2 + k * 2.2, rotY: -Math.PI / 3.2 });
          }
        }
      } else if (mode === 'circle') {
        // Semicircle / arc around center rug facing inward toward room center
        const radius = Math.max(2.6, n * 0.62);
        for (let i = 0; i < n; i++) {
          const angle = ((i / Math.max(1, n)) - 0.5) * Math.PI * 1.15;
          out.push({ x: Math.sin(angle) * radius, z: -1.4 + (Math.cos(angle) - 1) * radius * 0.65, rotY: -angle * 0.85 });
        }
      } else if (mode === 'islands') {
        // Open loft studio islands (paired diagonal desks)
        for (let i = 0; i < n; i++) {
          const pair = Math.floor(i / 2);
          const side = i % 2 === 0 ? -1 : 1;
          out.push({ x: (pair - (Math.ceil(n / 2) - 1) / 2) * 3.4 + side * 0.9, z: side * 1.55, rotY: side * -0.28 });
        }
      } else {
        // 'rows' — clean parallel studio rows (max 4 per row)
        const perRow = n <= 4 ? n : Math.ceil(n / 2);
        let idx = 0;
        for (let r = 0; idx < n; r++) {
          const cnt = Math.min(perRow, n - idx);
          const sx = -((cnt - 1) * 2.55) / 2;
          const z = (r - 0.35) * 2.9;
          for (let c = 0; c < cnt; c++) { out.push({ x: sx + c * 2.55, z, rotY: 0 }); idx++; }
        }
      }
      return out;
    }

    // Default studio preset fallback (available synchronously before vendor script finishes loading)
    const FALLBACK_STUDIO_PRESET = {
      items: [
        { type: 'rugRound', x: 0, z: 0.4, rotY: 0, accent: 0x6366f1, label: '几何圆毯' },
        { type: 'sofaSet', x: -4.3, z: -2.6, rotY: 0.42, accent: 0xf59e0b, label: '焦糖模块沙发+茶几' },
        { type: 'arcade', x: 3.7, z: -4.7, rotY: -0.22, accent: 0xec4899, label: '霓虹街机厅游戏机' },
        { type: 'arcade', x: 4.85, z: -4.7, rotY: -0.22, accent: 0x38bdf8, label: '霓虹街机厅游戏机' },
        { type: 'vinylDeck', x: -4.5, z: -4.95, rotY: 0, accent: 0xf43f5e, label: '黑胶唱机+原木边柜' },
        { type: 'figureCabinet', x: 2.1, z: -5.05, rotY: 0, accent: 0x60a5fa, label: '玻璃手办展示柜' },
        { type: 'bookshelfToys', x: -2.5, z: -5.08, rotY: 0, accent: 0x3b82f6, label: '潮玩书架' },
        { type: 'neonSign', x: -4.3, z: -5.3, y: 2.45, rotY: 0, accent: 0xf472b6, label: '赛博霓虹灯牌' },
        { type: 'neonSign', x: 3.8, z: -5.3, y: 2.85, rotY: 0, accent: 0x38bdf8, label: '赛博霓虹灯牌' },
        { type: 'skateWall', x: 0.95, z: -5.32, y: 1.75, rotY: 0, accent: 0x3b82f6, label: '双滑板墙饰' },
        { type: 'loungeChair', x: -5.5, z: 0.6, rotY: 0.95, accent: 0x8b5cf6, label: '蛋壳休闲单椅+脚凳' },
        { type: 'pegboardWall', x: -7.36, z: -1.2, y: 1.25, rotY: Math.PI / 2, accent: 0x6366f1, label: '洞洞板墙饰' },
        { type: 'pegboardWall', x: 7.36, z: -1.0, y: 1.25, rotY: -Math.PI / 2, accent: 0xec4899, label: '洞洞板墙饰' },
      ],
    };
    function roomDecorStorageKey(roomId) { return `bot-crew:roomLayout_${roomId}`; }
    function loadRoomDecor(roomId) {
      try {
        const raw = window.localStorage?.getItem(roomDecorStorageKey(roomId));
        if (raw) { const j = JSON.parse(raw); if (Array.isArray(j.items) && j.items.length) return { layoutMode: j.layoutMode || 'rows', items: j.items.map((it, i) => Object.assign({ _uid: 'sv' + i }, it)) }; }
      } catch { /* ignore */ }
      const OF = window.OfficeFurniture3D;
      const preset = (OF && OF.layoutPresets && OF.layoutPresets.studio) || FALLBACK_STUDIO_PRESET;
      return { layoutMode: 'rows', items: preset.items.map((it, i) => Object.assign({ _uid: 'init' + i }, it)) };
    }

    const LAYOUT_PRESETS = [
      { id: 'rows', label: '排排坐工位' },
      { id: 'uShape', label: 'U 型协作岛' },
      { id: 'circle', label: '围合讨论弧' },
      { id: 'islands', label: 'Loft 错落对坐' },
    ];

    function RoomDecorPanel({ roomId, layoutState, onChange, onClose, catalog, themePresets }) {
      const [selectedUid, setSelectedUid] = useState('');
      const patchItem = (uid, patch) => {
        onChange((prev) => ({ ...prev, items: prev.items.map((it) => (it._uid === uid ? { ...it, ...patch } : it)) }));
      };
      const addFurniture = (typeId, accent) => {
        const base = catalog.find((c) => c.id === typeId) || { label: '家具' };
        const idx = layoutState.items.length;
        // Place in a visible central-ish slot (staggered slightly so newly added items don't stack exactly)
        const angle = (idx * 1.7) % (Math.PI * 2);
        const radius = 1.2 + (idx % 4) * 0.55;
        const isWall = typeId === 'neonSign' || typeId === 'skateWall' || typeId === 'pegboardWall';
        const item = {
          _uid: 'u' + Date.now().toString(36) + Math.floor(Math.random() * 99),
          type: typeId, label: base.label,
          x: isWall ? -2.0 + (idx % 5) * 0.9 : Math.cos(angle) * radius,
          z: isWall ? -5.3 : 1.6 + Math.sin(angle) * radius,
          y: isWall ? (typeId === 'neonSign' ? 2.3 : 1.25) : 0,
          rotY: 0, accent: accent || 0x6366f1,
        };
        onChange((prev) => ({ ...prev, items: [...prev.items, item] }));
        setSelectedUid(item._uid);
      };
      const selected = layoutState.items.find((it) => it._uid === selectedUid);

      return h('div', {
        style: { position: 'absolute', top: 10, right: 10, bottom: 10, width: 290, zIndex: 25, background: 'var(--dsw-alias-bg-overlay, rgba(255,255,255,0.96))', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 12, boxShadow: '0 10px 32px rgba(0,0,0,0.14)', display: 'flex', flexDirection: 'column', overflow: 'hidden', fontSize: 12 },
      },
        h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', borderBottom: '1px solid var(--dsw-alias-border-l1)' } },
          h('strong', { style: { fontSize: 13 } }, '布置房间'),
          h('div', { style: { display: 'flex', gap: 5 } },
            h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11, padding: '2px 7px' }, onClick: () => { const src = themePresets.studio?.items || FALLBACK_STUDIO_PRESET.items; onChange((prev) => ({ layoutMode: prev.layoutMode, items: src.map((it, i) => Object.assign({ _uid: 'r' + i + Date.now() }, it)) })); setSelectedUid(''); } }, '重置布局'),
            h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11, padding: '2px 7px' }, onClick: onClose }, '收起'),
          ),
        ),
        h('div', { style: { flex: 1, overflowY: 'auto', padding: '10px 12px' } },
          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '工位布局'),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 12 } },
            LAYOUT_PRESETS.map((lp) => h('button', { key: lp.id, type: 'button', className: 'bc-chip', 'data-on': layoutState.layoutMode === lp.id ? 'true' : undefined, onClick: () => onChange((prev) => ({ ...prev, layoutMode: lp.id })) }, lp.label))),

          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '房间主题预设（一键换整套家具）'),
          h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 12 } },
            [['studio', '潮酷工作室'], ['lounge', '围合派对厅'], ['cyber', '赛博电玩舱']].map(([k, lbl]) => h('button', {
              key: k, type: 'button', className: 'bc-chip', onClick: () => {
                onChange((prev) => ({ layoutMode: prev.layoutMode, items: (themePresets[k]?.items || []).map((it, i) => Object.assign({ _uid: 'p' + k + i + Date.now() }, it)) }));
                setSelectedUid('');
              },
            }, lbl))),

          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, '添加家具（点击即放入房间）'),
          h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5, marginBottom: 12 } },
            catalog.map((c) => h('button', { key: c.id, type: 'button', className: 'bc-btn', style: { fontSize: 11, padding: '5px 6px', textAlign: 'left', lineHeight: 1.35 }, onClick: () => addFurniture(c.id) }, `＋ ${c.label}`))),

          h('div', { style: { fontWeight: 600, marginBottom: 6 } }, `当前已摆放家具（${layoutState.items.length}）`),
          h('div', { style: { display: 'flex', flexDirection: 'column', gap: 4 } },
            layoutState.items.map((it, idx) => {
              if (!it._uid) it._uid = 'it' + idx; // stable key fallback
              const meta = catalog.find((c) => c.id === it.type);
              const isSel = it._uid === selectedUid;
              return h('div', {
                key: it._uid || idx,
                onClick: () => setSelectedUid(it._uid),
                style: { padding: '5px 8px', borderRadius: 6, cursor: 'pointer', border: isSel ? '1px solid var(--dsw-alias-brand-primary, #4d6bfe)' : '1px solid var(--dsw-alias-border-l1)', background: isSel ? 'color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 10%, transparent)' : 'var(--dsw-alias-bg-layer-2)', display: 'flex', justifyContent: 'space-between', fontSize: 11.5 },
              }, h('span', null, `${it.label || meta?.label || it.type} ${idx + 1}`), h('span', { style: { opacity: .6, fontSize: 10.5 } }, `${Math.round((it.rotY || 0) * 180 / Math.PI)}°`));
            })),

          selected && h('div', { style: { marginTop: 12, padding: 10, borderRadius: 8, background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l2)' } },
            h('div', { style: { fontWeight: 600, marginBottom: 8 } }, `调整选中家具：${selected.label || selected.type}`),
            h('div', { style: { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 } },
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11 }, onClick: () => patchItem(selected._uid, { x: Number(((selected.x || 0) - 0.4).toFixed(2)) }) }, '← 左移'),
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11 }, onClick: () => patchItem(selected._uid, { x: Number(((selected.x || 0) + 0.4).toFixed(2)) }) }, '右移 →'),
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11 }, onClick: () => patchItem(selected._uid, { z: Number(((selected.z || 0) - 0.4).toFixed(2)) }) }, '↑ 向墙移'),
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11 }, onClick: () => patchItem(selected._uid, { z: Number(((selected.z || 0) + 0.4).toFixed(2)) }) }, '↓ 向中间移'),
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11 }, onClick: () => patchItem(selected._uid, { y: Number(((selected.y || 0) + 0.2).toFixed(2)) }) }, '升高 +20cm'),
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11 }, onClick: () => patchItem(selected._uid, { y: Math.max(0, Number(((selected.y || 0) - 0.2).toFixed(2))) }) }, '降低 -20cm'),
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11 }, onClick: () => patchItem(selected._uid, { rotY: Number(((selected.rotY || 0) + Math.PI / 12).toFixed(4)) }) }, '旋转 +15°'),
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11 }, onClick: () => patchItem(selected._uid, { rotY: Number(((selected.rotY || 0) - Math.PI / 12).toFixed(4)) }) }, '旋转 -15°'),
            ),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, marginTop: 8 } },
              h('span', { style: { fontSize: 11 } }, '主色调'),
              [0x3b82f6, 0xec4899, 0x8b5cf6, 0x10b981, 0xf59e0b, 0xef4444].map((c) => h('button', {
                key: c, type: 'button',
                onClick: () => patchItem(selected._uid, { accent: c }),
                style: { width: 20, height: 20, borderRadius: '50%', border: selected.accent === c ? '2px solid #111' : '1px solid rgba(0,0,0,0.15)', background: '#' + c.toString(16).padStart(6, '0'), cursor: 'pointer', padding: 0 },
              })),
            ),
            h('button', {
              type: 'button', className: 'bc-btn', 'data-danger': 'true', style: { width: '100%', marginTop: 10, fontSize: 11.5 },
              onClick: () => { onChange((prev) => ({ ...prev, items: prev.items.filter((it) => it._uid !== selected._uid) })); setSelectedUid(''); },
            }, '移除这件家具'),
          ),
        ),
      );
    }

    // Dispose Three.js geometries/materials/textures attached to a removed object subtree
    function disposeObject3D(rootObj) {
      if (!rootObj || typeof rootObj.traverse !== 'function') return;
      const seenMat = new Set();
      rootObj.traverse((o) => {
        try {
          if (o.geometry && !o.geometry.userData?.__keepGeo && o.geometry.dispose) o.geometry.dispose();
          if (o.material) {
            const mats = Array.isArray(o.material) ? o.material : [o.material];
            for (const m of mats) {
              if (!m || seenMat.has(m)) continue;
              seenMat.add(m);
              // Note: shared maps (hair tex clone etc.) disposed safely with material.dispose
              if (m.map && m.map.dispose && !m.userData?.__sharedMap) { try { m.map.dispose(); } catch {} }
              m.dispose && m.dispose();
            }
          }
        } catch {}
      });
    }

    // Local ErrorBoundary: any 3D/UI error inside the office must never unmount the whole Bot Crew app
    function createOfficeErrorBoundary() {
      if (!React.Component) return (props) => props.children || null;
      class OfficeErrorBoundary extends React.Component {
        constructor(props) { super(props); this.state = { err: '' }; }
        static getDerivedStateFromError(err) { return { err: (err && err.message) || String(err || '未知渲染错误') }; }
        componentDidCatch(err, info) { try { console.error('[Bot Crew Office]', err, info?.componentStack || ''); } catch {} }
        render() {
          if (this.state.err) {
            return h('div', { className: 'bc-office-room', style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24, color: 'var(--dsw-alias-label-primary)' } },
              h('div', { style: { fontSize: 14, fontWeight: 600 } }, '3D 工作室渲染遇到问题，已安全拦截（不影响聊天与后台任务）'),
              h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)', maxWidth: 520, textAlign: 'center' } }, this.state.err),
              h('button', { type: 'button', className: 'bc-btn', 'data-primary': 'true', onClick: () => this.props.onBackToChat && this.props.onBackToChat() }, '返回群聊'),
            );
          }
          return this.props.children;
        }
      }
      return OfficeErrorBoundary;
    }
    const OfficeErrorBoundary = createOfficeErrorBoundary();

    function OfficeRoomView({ activeRoom: activeRoomProp, roomMembers, iconUrl, onBackToChat, Portal, onMentionBot, onStopBot, onJumpToMsg, onApproval, onShowInChat }) {
      const activeRoom = activeRoomProp || { id: '', title: '', drafts: [], tickets: [], messages: [], files: [] };
      const mountRef = useRef(null);
      const [loadErr, setLoadErr] = useState('');
      const [ready, setReady] = useState(false);
      const [selectedBotId, setSelectedBotId] = useState('');
      const [diffFilePath, setDiffFilePath] = useState('');
      const [openDecorPanel, setOpenDecorPanel] = useState(false);
      const [layoutState, setLayoutState] = useState(() => loadRoomDecor(activeRoom.id));
      const demoTriggerRef = useRef(0);
      const dataRef = useRef({ members: [], roomTitle: '', drafts: [], messages: [], tickets: [], layoutState });
      const triggerRef = useRef({ planes: [], handoffQueue: [] });
      const zoomCtrlRef = useRef(null);
      const [selectedJobs, setSelectedJobs] = useState([]);
      const [focusStateIdx, setFocusStateIdx] = useState(0);
      // ---- Live monitor: per-Bot health state + team overview (data comes straight from the room snapshot/SSE) ----
      const monitorNowRef = useRef(Date.now());
      const [, setMonitorTick] = useState(0);
      useEffect(() => {
        const id = setInterval(() => { monitorNowRef.current = Date.now(); setMonitorTick((t) => (t + 1) % 100000); }, 1000);
        return () => clearInterval(id);
      }, []);
      const monitor = useMemo(() => {
        const OM = typeof window !== 'undefined' ? window.OfficeMonitor : null;
        if (!OM || typeof OM.computeBotMonitorState !== 'function') return null;
        const ctx = { now: monitorNowRef.current, drafts: activeRoom.drafts || [], messages: activeRoom.messages || [], tickets: activeRoom.tickets || [], files: activeRoom.files || [] };
        const per = {};
        const list = [];
        for (const m of (roomMembers || [])) {
          const st = OM.computeBotMonitorState(m, ctx);
          per[m.id] = st;
          list.push(st);
        }
        return { per, list, overview: OM.computeTeamOverview(list, { tickets: activeRoom.tickets || [] }) };
      }, [activeRoom.drafts, activeRoom.messages, activeRoom.tickets, activeRoom.files, roomMembers, monitorNowRef.current]);
      const monitorRef = useRef(monitor);
      monitorRef.current = monitor;
      // Background jobs for the selected Bot (shown in the floating card only while a workstation is selected)
      useEffect(() => {
        if (!selectedBotId) { setSelectedJobs([]); return; }
        let stopped = false;
        const load = () => {
          fetch(`${API}/jobs?roomId=${encodeURIComponent(activeRoom.id)}`, { credentials: 'same-origin', cache: 'no-store' })
            .then((r) => (r.ok ? r.json() : { jobs: [] }))
            .then((j) => { if (!stopped && Array.isArray(j.jobs)) setSelectedJobs(j.jobs.filter((x) => x.botId === selectedBotId)); })
            .catch(() => {});
        };
        load();
        const id = setInterval(load, 4000);
        return () => { stopped = true; clearInterval(id); };
      }, [selectedBotId, activeRoom.id]);

      useEffect(() => {
        dataRef.current = { members: roomMembers || [], roomTitle: activeRoom.title || '', drafts: activeRoom.drafts || [], messages: activeRoom.messages || [], tickets: activeRoom.tickets || [], layoutState };
      }, [roomMembers, activeRoom.drafts, activeRoom.title, activeRoom.messages, activeRoom.tickets, layoutState]);

      // Persist per-room layout & furniture arrangement to localStorage
      useEffect(() => {
        try { window.localStorage?.setItem(roomDecorStorageKey(activeRoom.id), JSON.stringify(layoutState)); } catch { /* ignore */ }
      }, [layoutState, activeRoom.id]);

      // Trigger paper planes on REAL ticket-backed handoff / dispatch events (not guessing every '@' in prose)
      useEffect(() => {
        const msgs = (activeRoom.messages || []).filter((m) => m.kind === 'dispatch');
        if (!msgs.length) return;
        const lastD = msgs[msgs.length - 1];
        const t = triggerRef.current;
        if (t.lastDispatchId === undefined) { t.lastDispatchId = lastD.id; return; }
        if (t.lastDispatchId !== lastD.id) {
          t.lastDispatchId = lastD.id;
          const members = roomMembers || [];
          const toId = Array.isArray(lastD.toBotIds) && lastD.toBotIds[0]
            ? lastD.toBotIds[0]
            : (members.find((m) => m.id !== lastD.botId && String(lastD.text || '').startsWith('@' + m.name))?.id || '');
          if (lastD.botId && toId && lastD.botId !== toId) t.handoffQueue.push({ fromBotId: lastD.botId, toBotId: toId });
        }
      }, [activeRoom.messages, roomMembers]);

      useEffect(() => {
        let cancelled = false;
        let cleanupFn = null;
        // Load three.js FIRST (must exist before GLTFLoader / THREE_VRM which destructure window.THREE at script eval time),
        // then parallel-load dependent vendor scripts, while fetching base VRM binary concurrently.
        const threeFirst = loadVendorScriptOnce(`${API}/vendor/three.classic.js`, 'THREE', () => window.THREE && !!window.THREE.WebGLRenderer)
          .then(() => Promise.all([
            loadVendorScriptOnce(`${API}/vendor/office-models3d.js`, 'OfficeModels3D', () => !!(window.OfficeModels3D && window.OfficeModels3D.buildWorkstation)),
            loadVendorScriptOnce(`${API}/vendor/office-furniture3d.js`, 'OfficeFurniture3D', () => !!(window.OfficeFurniture3D && window.OfficeFurniture3D.buildFurniture)),
            loadVendorScriptOnce(`${API}/vendor/office-actions3d.js`, 'OfficeActions3D', () => !!(window.OfficeActions3D && window.OfficeActions3D.createActionDirector)),
            loadVendorScriptOnce(`${API}/vendor/office-motion-smoother.js`, 'OfficeMotionSmoother', () => !!(window.OfficeMotionSmoother && window.OfficeMotionSmoother.createCharacterMotionRig)),
            loadVendorScriptOnce(`${API}/vendor/office-monitor.js`, 'OfficeMonitor', () => !!(window.OfficeMonitor && window.OfficeMonitor.computeBotMonitorState)),
            loadVendorScriptOnce(`${API}/vendor/gltf-loader.js`, 'GLTFLoader', () => !!(window.THREE && window.THREE.GLTFLoader)),
            loadVendorScriptOnce(`${API}/vendor/three-vrm.js`, 'THREE_VRM', () => !!window.THREE_VRM),
          ]))
          .then(() => loadVendorScriptOnce(`${API}/vendor/office-anime-engine.js`, 'OfficeAnimeEngine', () => !!window.OfficeAnimeEngine));
        Promise.all([threeFirst, fetchAnimeBaseBuffer()]).then(async ([, baseBuffer]) => {
          try {
            if (cancelled || !mountRef.current) return;
            const THREE = window.THREE;
            const OM = window.OfficeModels3D;
            const AE = window.OfficeAnimeEngine;
            const OF = window.OfficeFurniture3D;
            const OA = window.OfficeActions3D;
            const OMS = window.OfficeMotionSmoother;
            // Preload one reference VRM to compute optimal arm pose & extract original hair texture image
            const refGltf = await loadVrmFromBuffer(THREE, baseBuffer);
            const typingAngles = AE.computeTypingArmAngles(THREE, refGltf.userData.vrm);
            let origHairTex = null;
            refGltf.scene.traverse((o) => {
              if (origHairTex || !o.isMesh) return;
              const mats = Array.isArray(o.material) ? o.material : [o.material];
              for (const m of mats) {
                if (m.name && m.name.startsWith('Hair_00_HAIR')) {
                  origHairTex = m.map || (m.uniforms && m.uniforms.map && m.uniforms.map.value) || null;
                  if (origHairTex) break;
                }
              }
            });
            if (cancelled || !mountRef.current) return;
            const mount = mountRef.current;
            const W = mount.clientWidth || 1100, H = mount.clientHeight || 640;

            const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: false });
            renderer.setSize(W, H);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            if (THREE.ACESFilmicToneMapping) renderer.toneMapping = THREE.ACESFilmicToneMapping;
            renderer.toneMappingExposure = 1.1;
            if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
            mount.innerHTML = '';
            mount.appendChild(renderer.domElement);

            const scene = new THREE.Scene();
            scene.background = new THREE.Color(0xe6ecf5);

            // Studio environment reflections (PBR clearcoat & gloss highlights)
            try {
              const pmrem = new THREE.PMREMGenerator(renderer);
              const envScene = new THREE.Scene();
              envScene.background = new THREE.Color(0xf5f2eb);
              const p1 = new THREE.Mesh(new THREE.PlaneGeometry(14, 9), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
              p1.position.set(0, 9, 7); p1.lookAt(0, 0, 0); envScene.add(p1);
              const p2 = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ color: 0xdbeafe, side: THREE.DoubleSide }));
              p2.position.set(-9, 5, -4); p2.lookAt(0, 0, 0); envScene.add(p2);
              const rt = pmrem.fromScene(envScene, 0.04);
              scene.environment = rt.texture;
              if ('environmentIntensity' in scene) scene.environmentIntensity = 0.55;
              pmrem.dispose();
            } catch { /* optional */ }

            // Warm trendy interior lighting (ambient + hemisphere + soft key light + colored neon rim accent)
            scene.add(new THREE.AmbientLight(0xfff7ed, 0.55));
            scene.add(new THREE.HemisphereLight(0xffffff, 0xd4c8b8, 0.85));
            const sun = new THREE.DirectionalLight(0xfff4e6, 1.55);
            sun.position.set(8, 18, 12);
            sun.castShadow = true;
            sun.shadow.mapSize.set(2048, 2048);
            sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
            sun.shadow.camera.left = -15; sun.shadow.camera.right = 15;
            sun.shadow.camera.top = 15; sun.shadow.camera.bottom = -15;
            sun.shadow.camera.far = 60;
            scene.add(sun);
            // Trendy neon accent wash lights (pink from left wall sign, cyan from right arcade side)
            const pinkWash = new THREE.PointLight(0xf472b6, 14, 16, 1.6); pinkWash.position.set(-4.5, 3.0, -4.0); scene.add(pinkWash);
            const cyanWash = new THREE.PointLight(0x38bdf8, 14, 16, 1.6); cyanWash.position.set(4.5, 3.2, -3.8); scene.add(cyanWash);
            const warmCenter = new THREE.PointLight(0xfff1d6, 10, 14, 1.6); warmCenter.position.set(0, 3.2, 1.5); scene.add(warmCenter);

            // Perspective camera puts viewer INSIDE the room (no floating-board cut-out look)
            const camera = new THREE.PerspectiveCamera(40, W / H, 0.1, 120);
            const homeView = { azimuth: 0.06, elevation: 0.30, zoom: 1.25, tx: 0, ty: 1.05, tz: -1.5 };
            const camState = {
              azimuth: homeView.azimuth, elevation: homeView.elevation,
              zoom: homeView.zoom, targetZoom: homeView.zoom,
              target: new THREE.Vector3(homeView.tx, homeView.ty, homeView.tz),
              targetGoal: new THREE.Vector3(homeView.tx, homeView.ty, homeView.tz),
            };
            const MIN_ZOOM = 0.35, MAX_ZOOM = 5.0;
            const applyCam = () => {
              const { azimuth, elevation, target } = camState;
              const baseDist = 9.2 / Math.max(0.35, camState.zoom);
              camera.position.set(
                target.x + Math.sin(azimuth) * Math.cos(elevation) * baseDist,
                target.y + Math.sin(elevation) * baseDist,
                target.z + Math.cos(azimuth) * Math.cos(elevation) * baseDist,
              );
              // Keep camera inside compact room walls (x +-7.3, z -5.1..9.2) and below ceiling
              camera.position.y = Math.max(0.45, Math.min(4.5, camera.position.y));
              camera.position.z = Math.max(-5.0, Math.min(9.2, camera.position.z));
              camera.position.x = Math.max(-7.2, Math.min(7.2, camera.position.x));
              camera.lookAt(target);
            };
            applyCam();
            const clampTarget = (v) => { v.x = Math.max(-14, Math.min(14, v.x)); v.y = Math.max(-2, Math.min(6, v.y)); v.z = Math.max(-14, Math.min(14, v.z)); return v; };
            const panByScreenPixels = (dxPx, dyPx) => {
              const w = mount.clientWidth || 1100, h = mount.clientHeight || 640;
              camera.updateMatrixWorld();
              const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
              const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
              const dist = camera.position.distanceTo(camState.target) || 9;
              const scale = (2 * dist * Math.tan((camera.fov * Math.PI / 180) / 2)) / h;
              camState.targetGoal.addScaledVector(right, -dxPx * scale).addScaledVector(up, dyPx * scale);
              clampTarget(camState.targetGoal);
            };
            const zoomAtClient = (factor, clientX, clientY) => {
              const rect = dom.getBoundingClientRect();
              const w = rect.width || 1100, h = rect.height || 640;
              const nx = ((clientX - rect.left) / w) * 2 - 1;
              const ny = -(((clientY - rect.top) / h) * 2 - 1);
              const oldZ = camState.targetZoom;
              const newZ = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, oldZ * factor));
              if (Math.abs(newZ - oldZ) < 1e-6) return;
              camera.updateMatrixWorld();
              const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
              const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
              const dist = (9.2 / oldZ);
              const halfH = dist * Math.tan((camera.fov * Math.PI / 180) / 2);
              const halfW = halfH * (camera.aspect || 1.5);
              const offset = right.multiplyScalar(nx * halfW).add(up.multiplyScalar(ny * halfH)).multiplyScalar(1 - oldZ / newZ);
              camState.targetGoal.add(offset);
              clampTarget(camState.targetGoal);
              camState.targetZoom = newZ;
            };

            // Full enclosed room shell (wood floor, 4 walls, wainscoting, baseboards, pendant lights, LED strips) -> zero floating-board cutout!
            const roomShell = OF.buildEnclosedRoom(THREE, dataRef.current.roomTitle || 'Bot Studio');
            scene.add(roomShell);

            let workstations = [];
            let decorObjs = [];
            let membersKey = '';
            let decorSig = '';
            let buildEpoch = 0;

            // Action system: props pool + director + real-event dedup + floating bubble sprites
            const propCache = new Map(); // kind -> prototype mesh factory
            const actionPropPool = []; // active visible prop groups managed by actionDirector
            const actionPropProto = {};
            ['plane', 'paper', 'note', 'folder', 'mug'].forEach((k) => { actionPropProto[k] = OA.buildActionProp(THREE, k); });
            function cloneActionProp(kind) {
              const src = actionPropProto[kind] || actionPropProto.plane;
              return src.clone(true);
            }
            function makeBubbleSprite(text) {
              const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
              const ctx = cv.getContext('2d');
              ctx.fillStyle = 'rgba(255,255,255,0.95)';
              ctx.beginPath(); ctx.roundRect(8, 8, 496, 104, 24); ctx.fill();
              ctx.strokeStyle = '#6366f1'; ctx.lineWidth = 4; ctx.stroke();
              ctx.fillStyle = '#1e293b'; ctx.font = 'bold 38px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
              ctx.fillText(String(text || '').slice(0, 18), 256, 62);
              const tx = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace) tx.colorSpace = THREE.SRGBColorSpace;
              const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tx, transparent: true, depthTest: false }));
              sp.scale.set(1.25, 0.31, 1); sp.renderOrder = 20;
              return sp;
            }
            let actionDirector = OA.createActionDirector({ ambientEnabled: true });
            let lastActionTime = performance.now() / 1000;
            const actionSeenMsgIds = new Set();
            let actionMsgsInitialized = false;
            let demoBtnState = { lastSeenTick: demoTriggerRef.current };

            function syncActionObstacles() {
              const deskRects = [];
              for (const w of workstations) {
                // Desk footprint + chair footprint in world coords
                const rot = w.rotY || 0;
                const p = w.pos || { x: 0, z: 0 };
                const c = Math.cos(rot), s = Math.sin(rot);
                const rectLocal = (lx0, lx1, lz0, lz1) => {
                  const xs = [lx0, lx1], zs = [lz0, lz1];
                  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
                  for (const x of xs) for (const z of zs) {
                    const wx = p.x + x * c + z * s, wz = p.z - x * s + z * c;
                    minX = Math.min(minX, wx); maxX = Math.max(maxX, wx);
                    minZ = Math.min(minZ, wz); maxZ = Math.max(maxZ, wz);
                  }
                  return { minX, maxX, minZ, maxZ };
                };
                deskRects.push(rectLocal(-0.76, 0.76, -0.06, 0.70)); // desk body
                deskRects.push(rectLocal(-0.29, 0.29, -0.56, 0.02)); // chair footprint
              }
              const furnRects = [];
              for (const d of decorObjs) {
                if (!d.group || !d.group.visible) continue;
                const kind = d.group.children?.length ? (d.group.name || '') : '';
                // Compute world AABB of group (skip rug discs which are walkable!)
                if (kind.indexOf('prop-') >= 0) continue;
                // Determine if this is a rug by checking cylinder height small or type
                let isRug = false;
                d.group.traverse((o) => { if (o.isMesh && o.geometry?.type === 'CylinderGeometry' && o.scale.y < 0.05) isRug = true; });
                // Simpler: use bounding box height <= 0.06 as floor mat (rug)
                const bb = new THREE.Box3().setFromObject(d.group);
                if (!isFinite(bb.min.x)) continue;
                if (bb.max.y - bb.min.y <= 0.08) continue; // floor rug -> walkable!
                if (bb.min.y > 0.35) continue; // wall-mounted decor (neon signs, pegboards, skateboards) -> above floor!
                furnRects.push({ minX: bb.min.x, maxX: bb.max.x, minZ: bb.min.z, maxZ: bb.max.z });
              }
              actionDirector.setObstacles(deskRects, furnRects);
            }

            function syncActionActors() {
              const list = workstations.map((w) => {
                const seatW = w.group.localToWorld(w.localSeat.clone());
                // Actor anchor in director coords = desk group origin (x,z) and desk rotY (exact home for return!)
                return {
                  id: w.botId, name: w.botName, x: w.pos.x, z: w.pos.z, rotY: w.rotY || 0,
                  seatWorld: { x: seatW.x, y: seatW.y, z: seatW.z },
                };
              });
              actionDirector.setActors(list);
              syncActionObstacles();
            }

            function attachHandProps() {
              // Attach held items to actors' right/left hand bone via scene-level positioning every frame
            }

            const rebuildDecor = (items) => {
              for (const d of decorObjs) { scene.remove(d.group); disposeObject3D(d.group); }
              decorObjs = [];
              for (const it of (items || [])) {
                try {
                  const built = OF.buildFurniture(THREE, it.type, { accent: it.accent });
                  built.group.position.set(Number(it.x) || 0, Number(it.y) || 0, Number(it.z) || 0);
                  built.group.rotation.y = Number(it.rotY) || 0;
                  scene.add(built.group);
                  decorObjs.push(built);
                } catch { /* ignore single furniture error */ }
              }
            };

            // Reposition existing desk groups when user switches layout mode (NO re-parse of 10MB VRM models!)
            const applyLayoutPositions = (mode, count) => {
              const positions = computeDeskPositions(mode || 'rows', count);
              workstations.forEach((w, idx) => {
                const p = positions[idx] || { x: (idx % 3) * 2.5, z: Math.floor(idx / 3) * 2.9, rotY: 0 };
                w.pos = p; w.rotY = p.rotY || 0;
                w.group.position.set(p.x, 0, p.z);
                w.group.rotation.y = p.rotY || 0;
              });
            };

            const rebuildScene = (members, roomTitle, ls) => {
              const epoch = ++buildEpoch;
              for (const w of workstations) {
                scene.remove(w.group);
                if (w.vrmObj) scene.remove(w.vrmObj);
                if (w.badgeSprite) scene.remove(w.badgeSprite);
                if (w.accHolder) scene.remove(w.accHolder);
                if (w.handPropMesh) { scene.remove(w.handPropMesh); disposeObject3D(w.handPropMesh); }
                if (w.bubbleSprite) { scene.remove(w.bubbleSprite); if (w.bubbleSprite.material.map) w.bubbleSprite.material.map.dispose(); w.bubbleSprite.material.dispose(); }
                disposeObject3D(w.group);
                if (w.vrmObj) disposeObject3D(w.vrmObj);
              }
              workstations = [];
              if (actionDirector) actionDirector.setActors([]);
              const positions = computeDeskPositions(ls?.layoutMode || 'rows', members.length);
              rebuildDecor(ls?.items || []);

              // Async build each real-proportion VRM avatar from cached base buffer
              Promise.all(members.map(async (m, i) => {
                const p = positions[i] || { x: 0, z: 0, rotY: 0 };
                const gltf = await loadVrmFromBuffer(THREE, baseBuffer);
                if (epoch !== buildEpoch || cancelled) return null;
                const inst = buildAnimeBotInstance(THREE, AE, gltf.userData.vrm, origHairTex, m);
                // Use high-detail furniture desk/chair unit
                const ws = OF.buildFurniture(THREE, 'deskSetup', { accent: inst.look.top, tag: m.name });
                ws.group.position.set(p.x, 0, p.z);
                ws.group.rotation.y = p.rotY || 0;
                scene.add(ws.group);

                const acc = AE.buildAccessory(THREE, inst.accType, inst.look);
                const accHolder = new THREE.Group();
                accHolder.add(acc);
                scene.add(accHolder);

                scene.add(inst.vrm.scene);
                scene.add(inst.badge.sprite);

                // Local-to-world seat anchor (seats top at SEAT_TOP_Y, seat center at local z = seatZ)
                const localSeat = new THREE.Vector3(0, ws.seatTopY || OF.SEAT_TOP_Y, ws.seatZ || -0.26);
                workstations.push({
                  group: ws.group, monitorGroup: ws.monitorGroup, botId: m.id, botName: m.name, tag: botShortTag(m), brand: m.brand,
                  pos: p, rotY: p.rotY || 0, localSeat,
                  vrm: inst.vrm, vrmObj: inst.vrm.scene, resetHairSprings: inst.resetHairSprings, badge: inst.badge, badgeSprite: inst.badge.sprite,
                  accHolder, accOffset: { x: 0, y: 0.095, z: 0.015 },
                  handPropMesh: null, handPropKind: null, bubbleSprite: null, bubbleText: '', walkPhase: Math.random() * 6,
                  headBone: inst.vrm.scene.getObjectByName('J_Bip_C_Head'), lastStatus: '', lastActive: null,
                });
                return true;
              })).then(() => {
                if (epoch !== buildEpoch || cancelled) return;
                syncActionActors();
              });
            };

            rebuildScene(dataRef.current.members, dataRef.current.roomTitle, dataRef.current.layoutState);
            let lastLayoutMode = dataRef.current.layoutState?.layoutMode || 'rows';

            // Drag rotate (left-drag), pan (right-drag / Shift+drag), cursor-centered wheel zoom & two-finger pinch zoom
            const dom = renderer.domElement;
            dom.style.touchAction = 'none';
            const onContextMenu = (e) => e.preventDefault();
            dom.addEventListener('contextmenu', onContextMenu);
            const pointers = new Map();
            let lx = 0, ly = 0, mode = '';
            let pinchDist = 0, pinchCx = 0, pinchCy = 0;
            const onDown = (e) => {
              if (dom.setPointerCapture) { try { dom.setPointerCapture(e.pointerId); } catch {} }
              pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (pointers.size === 2) {
                const [a, b] = Array.from(pointers.values());
                pinchDist = Math.hypot(a.x - b.x, a.y - b.y);
                pinchCx = (a.x + b.x) / 2; pinchCy = (a.y + b.y) / 2;
                mode = 'pinch';
              } else if (pointers.size === 1) {
                mode = (e.button === 2 || e.shiftKey) ? 'pan' : 'rotate';
                lx = e.clientX; ly = e.clientY;
              }
            };
            const onMove = (e) => {
              if (!pointers.has(e.pointerId)) return;
              pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
              if (mode === 'pinch' && pointers.size >= 2) {
                const [a, b] = Array.from(pointers.values());
                const d = Math.hypot(a.x - b.x, a.y - b.y);
                const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
                if (pinchDist > 10 && d > 0) zoomAtClient(d / pinchDist, cx, cy);
                panByScreenPixels(cx - pinchCx, cy - pinchCy);
                pinchDist = d; pinchCx = cx; pinchCy = cy;
                return;
              }
              const dx = e.clientX - lx, dy = e.clientY - ly;
              lx = e.clientX; ly = e.clientY;
              if (mode === 'pan') {
                panByScreenPixels(dx, dy);
              } else if (mode === 'rotate') {
                camState.azimuth -= dx * 0.006;
                camState.elevation = Math.max(0.2, Math.min(1.5, camState.elevation + dy * 0.005));
              }
            };
            const onUp = (e) => {
              pointers.delete(e.pointerId);
              if (pointers.size === 0) mode = '';
              else if (pointers.size === 1) { mode = 'rotate'; const p = Array.from(pointers.values())[0]; lx = p.x; ly = p.y; }
            };
            // Raycast click-to-select workstation (distinguish click from drag by movement distance < 6px)
            let downX = 0, downY = 0;
            const onDownTrack = (e) => { downX = e.clientX; downY = e.clientY; };
            const raycaster = new THREE.Raycaster();
            dom.addEventListener('pointerdown', onDownTrack);
            const handleDeskClick = (e) => {
              if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return; // drag, not click
              const rect = dom.getBoundingClientRect();
              const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
              const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
              raycaster.setFromCamera(new THREE.Vector2(nx, ny), camera);
              const meshes = [];
              for (const w of workstations) w.group.traverse((o) => { if (o.isMesh) { o.userData.__botId = w.botId; meshes.push(o); } });
              for (const w of workstations) { if (w.vrmObj) w.vrmObj.traverse((o) => { if (o.isMesh) { o.userData.__botId = w.botId; meshes.push(o); } }); }
              const hits = raycaster.intersectObjects(meshes, false);
              if (hits.length && hits[0].object.userData.__botId) {
                const bid = hits[0].object.userData.__botId;
                setSelectedBotId(bid);
                if (actionDirector && actionDirector.attentionFromCamera) {
                  actionDirector.attentionFromCamera(bid, camera.position, performance.now() / 1000);
                }
              } else {
                setSelectedBotId('');
              }
            };
            dom.addEventListener('pointerup', handleDeskClick);
            const onWheel = (e) => {
              e.preventDefault();
              e.stopPropagation();
              // Normalize line/page scroll units to pixel-equivalent delta
              const unit = e.deltaMode === 1 ? 16 : (e.deltaMode === 2 ? 400 : 1);
              const dy = Math.max(-240, Math.min(240, e.deltaY * unit));
              zoomAtClient(Math.pow(1.0016, -dy), e.clientX, e.clientY);
            };
            dom.addEventListener('pointerdown', onDown);
            window.addEventListener('pointermove', onMove);
            window.addEventListener('pointerup', onUp);
            window.addEventListener('pointercancel', onUp);
            dom.addEventListener('wheel', onWheel, { passive: false });
            zoomCtrlRef.current = {
              zoomBy: (factor) => { const r = dom.getBoundingClientRect(); zoomAtClient(factor, r.left + r.width / 2, r.top + r.height / 2); },
              reset: () => {
                camState.azimuth = homeView.azimuth; camState.elevation = homeView.elevation;
                camState.targetZoom = homeView.zoom; camState.targetGoal.set(homeView.tx, homeView.ty, homeView.tz);
              },
              focusOnBot: (botId) => {
                const w = workstations.find((x) => x.botId === botId);
                if (!w) return;
                camState.targetGoal.set(w.pos.x, 1.2, w.pos.z);
                camState.targetZoom = Math.min(MAX_ZOOM, Math.max(camState.targetZoom, 1.8));
              },
            };

            let ro = null;
            const onResize = () => {
              if (!mountRef.current) return;
              const w = mountRef.current.clientWidth || 1100, h = mountRef.current.clientHeight || 640;
              renderer.setSize(w, h);
              camera.aspect = w / h;
              camera.updateProjectionMatrix();
            };
            if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(onResize); ro.observe(mount); }

            let raf = null;

            const animate = (now) => {
              raf = requestAnimationFrame(animate);
              // Advance action director clock ALWAYS (even when tab hidden) so sessions never freeze half-walked
              const nowActSec = now / 1000;
              const dtSec = Math.max(0.001, Math.min(1.0, nowActSec - lastActionTime));
              lastActionTime = nowActSec;
              if (actionDirector) actionDirector.update(nowActSec, dtSec);
              if (document.visibilityState === 'hidden') return;

              const cur = dataRef.current;
              const mKey = cur.members.map((m) => m.id + m.brand + m.name).join(',');
              if (mKey !== membersKey) { membersKey = mKey; lastLayoutMode = cur.layoutState?.layoutMode || 'rows'; rebuildScene(cur.members, cur.roomTitle, cur.layoutState); decorSig = ''; }
              else if ((cur.layoutState?.layoutMode || 'rows') !== lastLayoutMode) {
                lastLayoutMode = cur.layoutState?.layoutMode || 'rows';
                applyLayoutPositions(lastLayoutMode, cur.members.length);
                syncActionActors();
              }
              // Live update furniture items without rebuilding bot sessions (fast furniture editor feedback)
              const curDecorSig = JSON.stringify(cur.layoutState?.items || []);
              if (curDecorSig !== decorSig && workstations.length >= 0) {
                decorSig = curDecorSig;
                rebuildDecor(cur.layoutState?.items || []);
                syncActionObstacles();
              }

              const drafts = cur.drafts || [];
              // Real-message driven action triggers: seed existing history as seen on first run, only react to NEW messages
              const msgsNow = cur.messages || [];
              if (!actionMsgsInitialized && actionDirector) {
                for (const m of msgsNow) if (m && m.id) actionSeenMsgIds.add(m.id);
                actionMsgsInitialized = true;
              }
              if (actionDirector && actionMsgsInitialized) {
                for (const m of msgsNow) {
                  if (!m || !m.id || actionSeenMsgIds.has(m.id)) continue;
                  actionSeenMsgIds.add(m.id);
                  if (actionSeenMsgIds.size > 600) { const it = actionSeenMsgIds.values(); for (let z = 0; z < 120; z++) actionSeenMsgIds.delete(it.next().value); }
                  const fromId = m.botId || m.fromBotId || '';
                  if (!fromId || !actionDirector.getActors().has(fromId)) continue;
                  // Dispatch ticket (kind === 'dispatch') OR bot @mention reply to another member -> triggers handoff
                  let toIds = Array.isArray(m.toBotIds) && m.toBotIds.length ? m.toBotIds.slice() : [];
                  if (m.kind === 'bot') {
                    for (const mm of cur.members) {
                      if (mm.id !== fromId && String(m.text || '').includes('@' + mm.name)) toIds.push(mm.id);
                    }
                  }
                  for (const tid of toIds.slice(0, 2)) {
                    if (tid && tid !== fromId && actionDirector.getActors().has(tid)) {
                      actionDirector.requestHandoff(fromId, tid, now / 1000);
                    }
                  }
                }
                // Manual demo button trigger via ref tick
                if (demoTriggerRef.current !== demoBtnState.lastSeenTick) {
                  demoBtnState.lastSeenTick = demoTriggerRef.current;
                  actionDirector.requestRandomDemo(now / 1000);
                }
              }

              const actionActors = actionDirector ? actionDirector.getActors() : new Map();

              const monNow = monitorRef.current;
              for (const w of workstations) {
                const d = drafts.find((x) => x.botId === w.botId);
                const isWorking = Boolean(d);
                const isThink = isWorking && !d.text && !(d.activity && d.activity.toolName);
                const mst = monNow && monNow.per ? monNow.per[w.botId] : null;
                // Badge text follows the monitor state (waiting approval / stuck / failed override plain working text)
                let statusText = mst ? mst.label : '空闲待命';
                if (mst && mst.state === 'working') statusText = '工作中';
                let badgeColor = mst ? mst.color : (isWorking ? '#10b981' : '#94a3b8');
                // Attention bubble: waiting-on-user is always shown; stuck pulses gently so it stands out without flicker
                let attentionBubble = '';
                if (mst && mst.state === 'waiting') {
                  attentionBubble = '⚠ 等你批准：' + String((mst.pendingApprovals && mst.pendingApprovals[0] && mst.pendingApprovals[0].toolName) || '操作').slice(0, 14);
                } else if (mst && mst.state === 'stuck') {
                  if (Math.floor(now / 1500) % 2 === 0) attentionBubble = '⏳ 可能卡住了';
                }
                const actSt = actionActors.get(w.botId) || { seatBlend: 1, gesture: 'none', expr: null };
                const seatBlend = actSt.seatBlend !== undefined ? actSt.seatBlend : 1;
                const tSec = now / 1000;
                const phase = (w.botId || '').split('').reduce((a, ch) => a + ch.charCodeAt(0), 0) % 100 / 100;
                const cyc = (tSec + phase * 3.4) % 3.4;
                const blink = cyc < 0.12 ? Math.sin((cyc / 0.12) * Math.PI) : 0;
                const seatW = w.group.localToWorld(w.localSeat.clone());
                const sitHipPos = new THREE.Vector3(seatW.x, seatW.y + 0.145, seatW.z).addScaledVector(new THREE.Vector3(Math.sin(w.rotY), 0, Math.cos(w.rotY)), -0.09);
                if (!w.motionRig) {
                  w.motionRig = OMS.createCharacterMotionRig(THREE, w.vrm, { homeRotY: w.rotY || 0 });
                  // Per-bot staggered idle schedule: each bot cycles its own favorite idle styles at different intervals
                  w.idleSchedule = { nextSwitchAt: tSec + phase * 6 + 3, currentStyle: ['relaxedHands', 'lookAround', 'leanBack', 'chinThink'][Math.floor(phase * 4) % 4], startedAt: tSec, duration: 9 + phase * 6 };
                }
                const sc = w.idleSchedule;
                // Advance client-side idle rotation (smooth 4-14s per idle pose so no constant twitchy switching)
                if (!isWorking && actSt.gesture === 'none' && actSt.state === 'idleSeated') {
                  if (tSec >= sc.nextSwitchAt) {
                    const styles = ['relaxedHands', 'lookAround', 'chinThink', 'fingerTap', 'coffeeSip', 'leanBack', 'stretchSoft'].filter((s) => s !== sc.currentStyle);
                    sc.currentStyle = styles[Math.floor(Math.random() * styles.length)];
                    sc.startedAt = tSec;
                    sc.duration = sc.currentStyle === 'coffeeSip' ? 7.5 : (sc.currentStyle === 'chinThink' ? 10 : 8 + Math.random() * 5);
                    sc.nextSwitchAt = tSec + sc.duration + 2.5; // 2.5s rest gap between gestures
                  }
                } else if (isWorking || actSt.gesture !== 'none') {
                  // Hold current idle style for later without advancing cycle
                  sc.startedAt = tSec - (sc.duration * 0.4);
                  sc.nextSwitchAt = tSec + 5 + Math.random() * 5;
                }
                const idleDur = Math.max(2, sc.duration || 9);
                const idlePhase = Math.min(1, Math.max(0, (tSec - sc.startedAt) / idleDur));

                // A Bot blocked on an approval card is not typing: freeze its hands until the user decides
                const isWorkingNow = isWorking && !(mst && (mst.state === 'waiting'));
                const rigDt = Math.min(0.2, Math.max(0.004, dtSec));
                const rigOut = w.motionRig.update({
                  act: actSt, hipSeated: sitHipPos, seatRotY: w.rotY || 0,
                  dt: rigDt, timeSec: tSec, blink, isWorking: isWorkingNow, isThink,
                  talkOpen: isWorkingNow && d && d.text ? (0.12 + 0.12 * Math.sin(tSec * 12)) : 0,
                  idleStyle: sc.currentStyle, idlePhase,
                });

                // SINGLE vrm.update call per frame (hair springs + humanoid solved ONCE, zero competing updates)
                if (w.resetHairSprings) {
                  w.vrm.update(rigDt);
                  const sbM = w.vrm.springBoneManager;
                  if (sbM) sbM.joints.forEach((j) => { if (j.settings) { j.settings.stiffness = 90; j.settings.dragForce = 0.94; } });
                  w.resetHairSprings();
                  w.vrm.scene.updateMatrixWorld(true);
                } else {
                  w.vrm.update(rigDt);
                  w.vrm.scene.updateMatrixWorld(true);
                }
                const nb = (n) => w.vrm.humanoid.getNormalizedBoneNode(n);
                const effRotY = w.vrm.scene.rotation.y;
                if (w.headBone && w.accHolder) {
                  const hp = new THREE.Vector3(); w.headBone.getWorldPosition(hp);
                  const qOff = new THREE.Vector3(w.accOffset.x, w.accOffset.y, w.accOffset.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), effRotY);
                  w.accHolder.position.set(hp.x + qOff.x, hp.y + qOff.y, hp.z + qOff.z);
                }
                // Held prop attached to hand bone (folder in left hand, mug/paper in right hand)
                const wantProp = (actSt && actSt.heldItem) || ((sc.currentStyle === 'coffeeSip' && !isWorking && actSt.gesture === 'none' && actSt.state === 'idleSeated' && rigOut.mugLift > 0.55) ? 'mug' : null);
                if (wantProp !== w.handPropKind) {
                  if (w.handPropMesh) { scene.remove(w.handPropMesh); disposeObject3D(w.handPropMesh); w.handPropMesh = null; }
                  w.handPropKind = wantProp;
                  if (wantProp) { w.handPropMesh = cloneActionProp(wantProp); scene.add(w.handPropMesh); }
                }
                if (w.handPropMesh) {
                  const bone = nb(wantProp === 'folder' ? 'leftHand' : 'rightHand');
                  if (bone) {
                    const hp = new THREE.Vector3(); bone.getWorldPosition(hp);
                    w.handPropMesh.position.copy(hp);
                    if (wantProp === 'folder') w.handPropMesh.position.y -= 0.04;
                    w.handPropMesh.rotation.set(0, effRotY, wantProp === 'mug' ? 0 : 0.1);
                    if (wantProp !== 'mug' && wantProp !== 'folder') {
                      // During windup hold prop slightly higher
                      if (actSt.gesture === 'prepThrow' || actSt.gesture === 'throwPlane') w.handPropMesh.position.y += 0.04;
                    }
                  }
                }
                // Speech bubble sprite for chatty actions, overridden by monitor attention bubbles
                const wantBubble = attentionBubble || (actSt ? actSt.bubbleText : '');
                if (wantBubble !== w.bubbleText) {
                  if (w.bubbleSprite) { scene.remove(w.bubbleSprite); if (w.bubbleSprite.material.map) w.bubbleSprite.material.map.dispose(); w.bubbleSprite.material.dispose(); w.bubbleSprite = null; }
                  w.bubbleText = wantBubble;
                  if (wantBubble) { w.bubbleSprite = makeBubbleSprite(wantBubble); scene.add(w.bubbleSprite); }
                }
                if (w.bubbleSprite) {
                  const hpB = new THREE.Vector3(); (w.headBone || w.vrm.scene).getWorldPosition(hpB);
                  w.bubbleSprite.position.set(hpB.x, hpB.y + 0.95, hpB.z);
                }
                if (w.badgeSprite) {
                  const badgeOff = new THREE.Vector3(0, 1.95 - 1.12, -0.15).applyAxisAngle(new THREE.Vector3(0, 1, 0), w.rotY || 0);
                  // Anchor badge above the character's current head so it moves naturally with seated pose height
                  const hpB = w.headBone ? new THREE.Vector3() : seatW.clone().add(new THREE.Vector3(0, 1.1, 0));
                  if (w.headBone) w.headBone.getWorldPosition(hpB);
                  w.badgeSprite.position.set(hpB.x + badgeOff.x * 0.4, hpB.y + 0.48, hpB.z + badgeOff.z * 0.4);
                  if (w.lastStatus !== statusText || w.lastActive !== isWorking || w.lastStateColor !== badgeColor) {
                    w.badge.redraw(statusText, isWorking, badgeColor);
                    w.lastStatus = statusText; w.lastActive = isWorking; w.lastStateColor = badgeColor;
                  }
                }
              }

              // Render projectiles from ActionDirector (planes, notes, crumpled paper balls)
              const projs = actionDirector ? actionDirector.getProjectiles() : [];
              while (actionPropPool.length < projs.length) {
                actionPropPool.push(null);
              }
              for (let i = 0; i < actionPropPool.length; i++) {
                const pr = projs[i];
                let entry = actionPropPool[i];
                if (!pr) { if (entry) { scene.remove(entry.mesh); disposeObject3D(entry.mesh); actionPropPool[i] = null; } continue; }
                if (!entry || entry.kind !== pr.kind) {
                  if (entry) { scene.remove(entry.mesh); disposeObject3D(entry.mesh); }
                  entry = { kind: pr.kind, mesh: cloneActionProp(pr.kind) };
                  scene.add(entry.mesh);
                  actionPropPool[i] = entry;
                }
                entry.mesh.visible = pr.visible !== false;
                entry.mesh.position.set(pr.x, pr.y, pr.z);
                entry.mesh.rotation.set(pr.rx || 0, pr.ry || 0, pr.rz || 0);
                entry.mesh.scale.setScalar(1.4);
              }

              // Smooth zoom & pan interpolation (perspective camera moves closer instead of ortho.zoom)
              camState.zoom += (camState.targetZoom - camState.zoom) * 0.22;
              if (Math.abs(camState.targetZoom - camState.zoom) < 0.0005) camState.zoom = camState.targetZoom;
              camState.target.lerp(camState.targetGoal, 0.25);
              applyCam();
              camera.updateProjectionMatrix();


              renderer.render(scene, camera);
            };
            raf = requestAnimationFrame(animate);
            setReady(true);
            window.__officeDebug = { scene, camera, workstations: () => workstations, camState, actionDirector, AE, THREE };

            cleanupFn = () => {
              try {
                cancelled = true;
                ++buildEpoch; // abort any in-flight VRM instance builds from this mount
                if (raf) cancelAnimationFrame(raf);
                if (ro) ro.disconnect();
                dom.removeEventListener('pointerdown', onDown);
                dom.removeEventListener('pointerdown', onDownTrack);
                dom.removeEventListener('pointerup', handleDeskClick);
                dom.removeEventListener('contextmenu', onContextMenu);
                window.removeEventListener('pointermove', onMove);
                window.removeEventListener('pointerup', onUp);
                window.removeEventListener('pointercancel', onUp);
                dom.removeEventListener('wheel', onWheel);
                // Remove any late-arriving VRM loads that finished after cleanup started
                for (const w of workstations) { scene.remove(w.group); if (w.vrmObj) scene.remove(w.vrmObj); if (w.badgeSprite) scene.remove(w.badgeSprite); if (w.accHolder) scene.remove(w.accHolder); }
                workstations = [];
                if (actionDirector) { actionDirector.dispose(); }
                for (const entry of actionPropPool) if (entry) { scene.remove(entry.mesh); disposeObject3D(entry.mesh); }
                for (const w of workstations) { if (w.handPropMesh) disposeObject3D(w.handPropMesh); if (w.bubbleSprite && w.bubbleSprite.material.map) w.bubbleSprite.material.map.dispose(); }
                disposeObject3D(scene);
                zoomCtrlRef.current = null;
                if (window.__officeDebug && window.__officeDebug.scene === scene) window.__officeDebug = null;
                renderer.dispose();
                if (renderer.forceContextLoss) { try { renderer.forceContextLoss(); } catch {} }
                if (dom.parentNode === mount) mount.removeChild(dom);
              } catch { /* ignore */ }
            };
          } catch (err) { if (!cancelled) setLoadErr(err?.message || String(err)); }
        }).catch((e) => { if (!cancelled) setLoadErr(e?.message || String(e)); });

        return () => { cancelled = true; if (cleanupFn) cleanupFn(); };
      }, []);

      const selectedBot = selectedBotId ? (roomMembers || []).find((m) => m.id === selectedBotId) : null;
      const selectedDraft = selectedBotId ? (activeRoom.drafts || []).find((d) => d.botId === selectedBotId) : null;
      const selectedTickets = selectedBotId ? (activeRoom.tickets || []).filter((t) => t.toBotId === selectedBotId && (t.status === 'open' || t.status === 'awaiting_review')) : [];
      const relatedFiles = selectedBot ? (activeRoom.files || []).filter((f) => !selectedBotId ? false : (f.lastBotId === selectedBotId || f.firstBotId === selectedBotId || selectedTickets.some((t) => (t.files || []).some((tf) => String(f.path).includes(tf))))).slice(0, 4) : [];

      const ov = monitor ? monitor.overview : { counts: {}, pendingApprovals: 0, openTickets: 0, reviewTickets: 0, alerts: 0, busy: 0 };
      const selectedMonitor = selectedBotId && monitor ? monitor.per[selectedBotId] : null;
      const ovChip = (label, count, color, onClick, title) => h('button', {
        key: label, type: 'button', title: title || label, disabled: !count, onClick,
        style: { display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 9px', borderRadius: 999, border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)', color: count ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)', fontSize: 11.5, cursor: count && onClick ? 'pointer' : 'default', opacity: count ? 1 : 0.55 },
      }, h('span', { style: { width: 7, height: 7, borderRadius: '50%', background: color, display: 'inline-block' } }), `${label} ${count}`);
      return h('div', { className: 'bc-office-room', style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--dsw-alias-bg-base)' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, padding: '8px 18px', background: 'var(--dsw-alias-bg-layer-1)', borderBottom: '1px solid var(--dsw-alias-border-l1)', flex: 'none', flexWrap: 'wrap' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' } },
            h('strong', { style: { fontSize: 13.5 } }, `${activeRoom.title} · 3D 工作室`),
            h('span', { className: 'bc-monitor-tag', title: '取消勾选后，演示互动不会触发任何真实动作', style: { fontSize: 11, padding: '1px 6px', borderRadius: 6, border: '1px dashed var(--dsw-alias-border-l2)', color: 'var(--dsw-alias-label-secondary)' } }, '实时监控'),
            // Team overview chips (click to focus / filter; alerts jump to chat search)
            ovChip('忙碌', ov.busy, '#22c55e', null),
            ovChip('等审批', ov.pendingApprovals, '#f59e0b', ov.pendingApprovals ? () => { const st = monitor.list.find((x) => x.state === 'waiting'); if (st) setSelectedBotId(st.botId); } : null, '有待审批时点击定位到对应工位'),
            ovChip('卡住', ov.counts.stuck || 0, '#f97316', ov.counts.stuck ? () => { const st = monitor.list.find((x) => x.state === 'stuck'); if (st) setSelectedBotId(st.botId); } : null, '思考/写回复超过 5 分钟、或工具调用超过 10 分钟没有新动作的 Bot'),
            ovChip('失败', ov.counts.failed || 0, '#ef4444', ov.counts.failed ? () => { const st = monitor.list.find((x) => x.state === 'failed'); if (st) setSelectedBotId(st.botId); } : null),
            ovChip('工单', ov.openTickets + ov.reviewTickets, '#6366f1', ov.openTickets + ov.reviewTickets ? () => onShowInChat && onShowInChat('') : null),
            h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } }, '点工位看详情'),
          ),
          h('div', { style: { display: 'flex', gap: 6, alignItems: 'center' } },
            h('button', { type: 'button', className: 'bc-btn', title: '仅演示动画，不产生真实消息（随机触发一次送飞机/纸条/走过去送文件互动）', style: { fontSize: 11.5, padding: '3px 8px', opacity: 0.85 }, onClick: () => { demoTriggerRef.current += 1; } }, '演示互动（模拟）'),
            h('button', { type: 'button', className: 'bc-btn', 'data-primary': openDecorPanel ? 'true' : undefined, onClick: () => setOpenDecorPanel((v) => !v) }, '布置房间'),
            h('button', { type: 'button', className: 'bc-btn', onClick: onBackToChat }, '返回群聊'),
          ),
        ),
        h('div', { style: { flex: 1, minHeight: 0, position: 'relative' } },
          // React NEVER renders children inside mountRef — Three.js owns this DOM exclusively
          h('div', { ref: mountRef, style: { position: 'absolute', inset: 0 } }),
          openDecorPanel && window.OfficeFurniture3D && h(RoomDecorPanel, {
            roomId: activeRoom.id,
            layoutState,
            onChange: (updater) => setLayoutState((prev) => updater(prev)),
            onClose: () => setOpenDecorPanel(false),
            catalog: window.OfficeFurniture3D.catalog,
            themePresets: window.OfficeFurniture3D.layoutPresets,
          }),

          h('div', { className: 'bc-office-zoom-ctrl', style: { position: 'absolute', right: 16, bottom: 16, display: 'flex', flexDirection: 'column', gap: 4, padding: 6, borderRadius: 10, background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', zIndex: 5 } },
            h('button', { type: 'button', title: '放大', onClick: () => zoomCtrlRef.current && zoomCtrlRef.current.zoomBy(1.25), style: { width: 28, height: 26, border: 'none', borderRadius: 6, background: 'transparent', cursor: 'pointer', fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, '＋'),
            h('button', { type: 'button', title: '缩小', onClick: () => zoomCtrlRef.current && zoomCtrlRef.current.zoomBy(0.8), style: { width: 28, height: 26, border: 'none', borderRadius: 6, background: 'transparent', cursor: 'pointer', fontSize: 15, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, '－'),
            h('button', { type: 'button', title: '复位视角', onClick: () => zoomCtrlRef.current && zoomCtrlRef.current.reset(), style: { width: 32, height: 26, border: 'none', borderRadius: 6, background: 'transparent', cursor: 'pointer', fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } }, '复位'),
          ),

          // Selected workstation floating card (monitor details: state, stall timer, pending approvals, tickets, jobs, diff)
          selectedBot && h('div', {
            style: { position: 'absolute', left: 12, bottom: 12, width: 330, maxWidth: 'calc(100% - 90px)', maxHeight: 440, overflowY: 'auto', padding: '10px 12px', borderRadius: 10, background: 'var(--dsw-alias-bg-overlay, var(--dsw-alias-bg-layer-1))', border: '1px solid var(--dsw-alias-border-l2)', boxShadow: '0 8px 24px rgba(0,0,0,0.16)', zIndex: 8, fontSize: 12 },
            onPointerDown: (e) => e.stopPropagation(),
          },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 } },
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, minWidth: 0 } },
                h('span', { style: { width: 8, height: 8, borderRadius: '50%', background: selectedMonitor ? selectedMonitor.color : (selectedDraft ? '#22c55e' : '#94a3b8'), display: 'inline-block', flex: 'none' } }),
                h('strong', { style: { fontSize: 12.5 } }, selectedBot.name),
                selectedMonitor && h('span', { style: { fontSize: 11, color: selectedMonitor.color, fontWeight: 600 } }, selectedMonitor.label),
              ),
              h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 10.5, padding: '0 6px' }, onClick: () => setSelectedBotId('') }, '✕'),
            ),
            h('div', { style: { marginTop: 5, fontSize: 11.5, color: 'var(--dsw-alias-label-primary)', wordBreak: 'break-word' } },
              selectedMonitor ? selectedMonitor.detail : (selectedDraft ? '正在工作…' : '空闲待命')),
            selectedMonitor && selectedMonitor.progress && h('div', { style: { marginTop: 2, fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } }, selectedMonitor.progress),
            selectedMonitor && selectedMonitor.ageMs !== null && selectedMonitor.ageMs !== undefined && (selectedMonitor.state === 'working' || selectedMonitor.state === 'stuck' || selectedMonitor.state === 'waiting') && h('div', { style: { marginTop: 2, fontSize: 10.5, color: 'var(--dsw-alias-label-secondary)' } }, '距上次动作 ' + Math.max(0, Math.round(selectedMonitor.ageMs / 1000)) + 's'),
            selectedMonitor && selectedMonitor.lastError && h('div', { style: { marginTop: 5, padding: '5px 7px', borderRadius: 6, fontSize: 11, color: '#b91c1c', background: 'rgba(239,68,68,0.08)', wordBreak: 'break-word' } }, '最近失败：' + selectedMonitor.lastError),
            selectedMonitor && selectedMonitor.pendingApprovals && selectedMonitor.pendingApprovals.length > 0 && h('div', { style: { marginTop: 6 } },
              selectedMonitor.pendingApprovals.map((ap) => h('div', { key: ap.approvalId || ap.id, style: { padding: '6px 8px', borderRadius: 7, background: 'rgba(245,158,11,0.10)', border: '1px solid rgba(245,158,11,0.35)', marginBottom: 4 } },
                h('div', { style: { fontSize: 11.5, fontWeight: 600, color: '#b45309' } }, (ap.planReview ? '📋 计划评审待决定：' : '⚠ 等待批准：') + (ap.toolName || 'tool')),
                h('div', { style: { marginTop: 2, fontSize: 11, color: 'var(--dsw-alias-label-secondary)', maxHeight: 54, overflowY: 'auto', whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, String(ap.text || '').slice(0, 400)),
                h('div', { style: { marginTop: 5, display: 'flex', gap: 5, flexWrap: 'wrap' } },
                  onApproval && h('button', { type: 'button', className: 'bc-btn', 'data-primary': 'true', style: { fontSize: 11, padding: '2px 8px' }, onClick: () => onApproval(ap.approvalId || ap.id, 'allowed-once') }, ap.planReview ? ('允许（' + (ap.approveLabel || 'Approve') + '）') : '允许一次'),
                  onApproval && h('button', { type: 'button', className: 'bc-btn', 'data-danger': 'true', style: { fontSize: 11, padding: '2px 8px' }, onClick: () => onApproval(ap.approvalId || ap.id, 'rejected') }, ap.planReview ? '拒绝并继续规划' : '拒绝'),
                  onShowInChat && h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11, padding: '2px 8px' }, onClick: () => { onShowInChat(''); setSelectedBotId(''); } }, '去群聊看')
                ),
              ))),
            h('div', { style: { marginTop: 6 } },
              selectedTickets.length
                ? selectedTickets.slice(0, 4).map((t) => h('div', { key: t.id, style: { padding: '3px 0', fontSize: 11.5, color: t.status === 'awaiting_review' ? 'var(--dsw-alias-state-warn-primary)' : 'var(--dsw-alias-label-primary)' } },
                    '[' + t.id + '] ' + (t.status === 'awaiting_review' ? '待验收：' : '进行中：') + String(t.summary || t.instruction || '').slice(0, 45)))
                : h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, '当前没有未结工单'),
            ),
            selectedJobs.length > 0 && h('div', { style: { marginTop: 6 } },
              h('div', { style: { fontSize: 11, fontWeight: 600, color: 'var(--dsw-alias-label-secondary)' } }, '后台任务'),
              selectedJobs.slice(0, 3).map((j) => h('div', { key: j.id, style: { fontSize: 11, padding: '2px 0', color: j.status === 'running' ? 'var(--dsw-alias-label-primary)' : 'var(--dsw-alias-label-secondary)' } }, (j.status === 'running' ? '▶ ' : '■ ') + String(j.label || j.command || '后台任务').slice(0, 40))),
            ),
            relatedFiles.length > 0 && h('div', { style: { marginTop: 6, display: 'flex', flexWrap: 'wrap', gap: 4 } },
              relatedFiles.map((f) => h('button', { key: f.path, type: 'button', className: 'bc-chip', style: { fontSize: 10.5 }, onClick: () => setDiffFilePath(f.path) }, 'Diff ' + String(f.path).split(/[\\/]/).pop()))),
            h('div', { style: { marginTop: 8, display: 'flex', flexWrap: 'wrap', gap: 5 } },
              onMentionBot && h('button', { type: 'button', className: 'bc-btn', 'data-primary': 'true', style: { fontSize: 11, padding: '2px 8px' }, onClick: () => { onMentionBot(selectedBot); setSelectedBotId(''); } }, '单独 @ 他'),
              selectedDraft && onStopBot && h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11, padding: '2px 8px', color: 'var(--dsw-alias-state-error-primary)' }, onClick: () => onStopBot(selectedBot.id) }, '只停他'),
              onJumpToMsg && h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11, padding: '2px 8px' }, onClick: () => { onJumpToMsg(selectedBot.id); setSelectedBotId(''); } }, '定位到TA发言'),
            ),
          ),
          diffFilePath && Portal && h(Portal, null, h(FileDiffModal, { roomId: activeRoom.id, filePath: diffFilePath, onClose: () => setDiffFilePath(''), Portal })),
          !ready && !loadErr && h('div', { style: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--dsw-alias-label-secondary)', fontSize: 13, pointerEvents: 'none' } }, '正在加载 3D 工作小屋…'),
          loadErr && h('div', { style: { position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--dsw-alias-state-error-primary)', fontSize: 13, background: 'var(--dsw-alias-bg-base)' } }, `3D 引擎加载失败：${loadErr}`),
        ),
      );
    }

    function BrandAvatar({ brand, name, size = 34, iconUrl }) {
      if (brand && brand !== 'custom') {
        return h('div', { className: 'bc-avatar', style: { width: size, height: size, borderRadius: Math.round(size * 0.28) } },
          h('img', { src: `${iconUrl || API}/icon/${brand}.svg`, alt: name || brand, style: { width: size * 0.7, height: size * 0.7 } }));
      }
      const initial = String(name || 'B').slice(0, 1).toUpperCase();
      return h('div', { className: 'bc-avatar', style: { width: size, height: size, borderRadius: Math.round(size * 0.28), fontSize: Math.round(size * 0.42), fontWeight: 700, color: 'var(--dsw-alias-brand-primary, #4d6bfe)' } }, initial);
    }


    const memoFn = React.memo || ((fn) => fn);

    // Reasoning mini-box: shows live scrolling thinking text in a small window; click to open full-screen modal.
    function ReasoningBox({ text, titleName, live, Portal }) {
      const [open, setOpen] = useState(false);
      const bodyRef = useRef(null);
      useEffect(() => {
        if (bodyRef.current && live) bodyRef.current.scrollTop = bodyRef.current.scrollHeight;
      }, [text, live]);
      useEffect(() => {
        if (!open) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') setOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [open]);
      if (!text || !text.trim()) return null;
      return h(React.Fragment, null,
        h('div', {
          className: 'bc-reasoning-box', title: '点击放大查看完整思考过程',
          onClick: (e) => { e.stopPropagation(); setOpen(true); },
        },
          h('div', { className: 'bc-reasoning-head' },
            h('span', null, live ? '🧠 正在思考…（实时滚动，点击放大）' : '🧠 思考过程 · 点击放大'),
            h('span', { style: { opacity: .7 } }, '⤢'),
          ),
          h('div', { className: 'bc-reasoning-body', ref: bodyRef }, text),
        ),
        open && (() => { const ModalContent = h('div', {
          className: 'bc-modal-mask',
          style: { background: 'rgba(0,0,0,0.45)', backdropFilter: 'blur(8px)' },
          onMouseDown: (e) => { if (e.target === e.currentTarget) setOpen(false); },
        },
          h('div', { className: 'bc-modal', style: { width: '760px', background: 'var(--dsw-alias-bg-layer-1)' } },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 } },
              h('strong', { style: { fontSize: 15 } }, `🧠 ${titleName || 'AI'} 的完整思考过程`),
              h('button', { type: 'button', className: 'bc-btn', onClick: () => setOpen(false) }, '关闭 ✕'),
            ),
            h('div', { className: 'bc-reasoning-modal-body' }, text),
          ),
        );
          return Portal ? h(Portal, null, ModalContent) : ModalContent;
        })(),
      );
    }

    // Memoized single message bubble: re-renders ONLY if its own message object or bot metadata changes.
    function fmtTime(ts) {
      try { const d = new Date(ts); if (Number.isNaN(d.getTime())) return ''; return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; } catch { return ''; }
    }
    function copyTextSafe(text) {
      try { if (navigator.clipboard?.writeText) return navigator.clipboard.writeText(text); } catch { /* ignore */ }
      return Promise.resolve();
    }

    const MessageBubble = memoFn(function MessageBubble(props) {
      const { m, botBrand, botName, labels, iconUrl, onApproval, Portal, onRetry, onForward, forwardTargets, isHighlighted } = props;
      if (m.kind === 'system') {
        return h('div', { style: { textAlign: 'center', fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, m.text);
      }
      if (m.kind === 'dispatch') return h(DispatchBubble, { m, botBrand, iconUrl });
      if (m.kind === 'tool') {
        const stIcon = m.toolStatus === 'error' ? '❌' : m.toolStatus === 'success' ? '✅' : '🔧';
        return h('div', { className: 'bc-tool', 'data-status': m.toolStatus || 'running', title: m.text },
          `${stIcon} ${m.senderName || 'Bot'} · ${m.text}`);
      }
      const brand = botBrand || '';
      if (m.kind === 'approval') {
        const statusLabel = m.status === 'pending' ? labels.pending : m.status === 'allowed-once' ? labels.allowed : m.status === 'rejected' ? labels.rejected : labels.cancelled;
        return h('div', { style: { display: 'flex', gap: 10, alignItems: 'flex-start' } },
          h(BrandAvatar, { brand, name: m.senderName, iconUrl }),
          h('div', { className: 'bc-approval' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600 } },
              h('span', null, m.planReview ? `📋 ${m.senderName} 提交了计划，等待你决定` : `⚠️ ${m.senderName} 请求执行工具：${m.toolName || 'tool'}`),
              h('span', { style: { fontSize: 11, fontWeight: 400 } }, statusLabel),
            ),
            m.planReview && m.planDetail ? h('div', { style: { marginTop: 6, fontSize: 12, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap', wordBreak: 'break-word', maxHeight: 220, overflowY: 'auto', padding: '6px 8px', borderRadius: 6, background: 'var(--dsw-alias-bg-layer-2)' } }, String(m.planDetail).slice(0, 4000)) : (m.text && h('div', { style: { marginTop: 6, fontSize: 12, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, String(m.text).slice(0, 1200))),
            m.status === 'pending' && h('div', { style: { display: 'flex', gap: 8, marginTop: 10 } },
              h('button', { type: 'button', className: 'bc-btn', 'data-primary': 'true', onClick: () => onApproval(m.approvalId || m.id, 'allowed-once') }, m.planReview ? ('允许（' + (m.approveLabel || 'Approve') + '）') : labels.allowOnce),
              h('button', { type: 'button', className: 'bc-btn', 'data-danger': 'true', onClick: () => onApproval(m.approvalId || m.id, 'rejected') }, m.planReview ? ('拒绝（' + (m.declineLabel || 'Keep planning') + '）') : labels.reject),
            ),
          ),
        );
      }
      const isUser = m.senderType === 'user';
      const tsLabel = fmtTime(m.ts);
      return h('div', { className: 'bc-msg', 'data-self': isUser ? 'true' : 'false', 'data-msgid': m.id, style: isHighlighted ? { outline: '2px solid var(--dsw-alias-brand-primary, #4d6bfe)', outlineOffset: 3, borderRadius: 14 } : undefined },
        h('div', { className: 'bc-msg-actions', style: { position: 'absolute', top: -12, right: isUser ? 8 : 8, display: 'inline-flex', gap: 4, zIndex: 6 } },
          h('button', { type: 'button', className: 'bc-msg-act-btn', title: '复制这条消息', onClick: () => copyTextSafe(m.text || '') }, '复制'),
          !isUser && onRetry && h('button', { type: 'button', className: 'bc-msg-act-btn', title: '让该 Bot 重新回答此条', onClick: (e) => { e.stopPropagation(); onRetry(m.id); } }, '重试'),
          !isUser && onForward && h('div', { style: { position: 'relative' } },
            h('button', {
              type: 'button', className: 'bc-msg-act-btn', title: '把这条回复转给另一位成员看看',
              onClick: (e) => { e.stopPropagation(); onForward(m.id, 'toggle'); },
            }, '转给'),
            props.forwardOpen && Array.isArray(forwardTargets) && forwardTargets.length > 0 && h('div', { className: 'bc-forward-menu', onClick: (e) => e.stopPropagation() },
              forwardTargets.map((t) => h('button', {
                key: t.id, type: 'button', className: 'bc-forward-item',
                onClick: () => onForward(m.id, t),
              }, `@ ${t.name}`)),
            ),
          ),
        ),
        !isUser && h(BrandAvatar, { brand, name: m.senderName || botName, iconUrl }),
        h('div', { className: 'bc-msg-body-col' },
          !isUser && m.reasoning && h(ReasoningBox, { text: m.reasoning, titleName: m.senderName || botName, Portal }),
          h('div', { className: 'bc-bubble', style: m.kind === 'error' ? { borderColor: 'var(--dsw-alias-state-error-primary, #dc2626)' } : undefined },
            isUser && Array.isArray(m.attachmentNames) && m.attachmentNames.length > 0 && h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap', marginBottom: 6 } },
              m.attachmentNames.map((an, idx) => h('span', { key: idx, style: { fontSize: 11, background: 'rgba(255,255,255,0.7)', color: '#1e3a8a', borderRadius: 6, padding: '2px 7px' } }, `附件：${an}`)),
            ),
            isUser && m.queued && h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, fontSize: 11, color: 'var(--dsw-alias-state-warn-primary, #d97706)' } },
              h('span', null, '排队中（本轮结束后自动发送）'),
              props.onPrioritize && h('button', {
                type: 'button', onClick: () => props.onPrioritize(m.id),
                style: { border: 'none', background: 'rgba(255,255,255,0.8)', color: '#1f2937', borderRadius: 5, padding: '1px 7px', fontSize: 11, cursor: 'pointer', fontWeight: 600 },
              }, '立即插队'),
            ),
            !isUser && h('div', { className: 'bc-name-row' },
              h('strong', { style: { color: 'var(--dsw-alias-label-primary)' } }, m.senderName || botName || 'Bot'),
              (m.durationMs || m.speedTps) ? h('span', {
                className: 'bc-perf-badge',
                title: '本轮回复耗时与生成速度（输出 tokens / 秒）',
                style: { fontSize: 10.5, color: 'var(--dsw-alias-label-secondary)', opacity: .8, fontVariantNumeric: 'tabular-nums' },
              }, [
                m.durationMs ? `${(m.durationMs / 1000).toFixed(1)}s` : '',
                m.durationMs && m.speedTps ? ' · ' : '',
                m.speedTps ? `${Number(m.speedTps).toFixed(1)} tok/s` : '',
              ].join('')) : null,
              tsLabel && h('span', { style: { opacity: .55, fontSize: 10.5, marginLeft: 'auto' } }, tsLabel),
            ),
            isUser && tsLabel ? h('div', { style: { display: 'flex', alignItems: 'center', gap: 8 } },
              h('div', { style: { whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, m.text),
              h('span', { style: { fontSize: 10, opacity: .5, alignSelf: 'flex-end' } }, tsLabel),
            ) : (isUser ? m.text : h(RichText, { text: m.text })),
          ),
        ),
      );
    });

    // Dispatch bubble: ticket handoffs render as a natural "@队友 ..." bubble with a small ticket tag; legacy plan cards render cleanly
    const DispatchBubble = memoFn(function DispatchBubble({ m, botBrand, iconUrl }) {
      if (Array.isArray(m.toBotIds) && m.toBotIds.length && !String(m.text || '').startsWith('🧠')) {
        const restText = String(m.text || '').replace(/^@\S+\s*/, '');
        return h('div', { style: { display: 'flex', gap: 10, alignItems: 'flex-start' } },
          h(BrandAvatar, { brand: botBrand || 'deepseek', name: m.senderName, iconUrl }),
          h('div', { style: { maxWidth: '88%' } },
            h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 6 } },
              h('span', null, m.senderName || 'Bot'),
              h('span', { style: { fontSize: 10.5, padding: '0 6px', borderRadius: 999, background: 'var(--dsw-alias-bg-layer-2)', border: '1px solid var(--dsw-alias-border-l2)' } }, `派单 ${m.ticketId || ''}`),
            ),
            h('div', { style: { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 12, padding: '9px 13px', fontSize: 13, lineHeight: 1.65, whiteSpace: 'pre-wrap', color: 'var(--dsw-alias-label-primary)' } },
              h('span', { style: { color: 'var(--dsw-alias-brand-primary, #4d6bfe)', fontWeight: 600 } }, m.text.match(/^@\S+/)?.[0] || ''),
              restText ? ' ' + restText : '',
            ),
          ),
        );
      }
      return h('div', { style: { display: 'flex', gap: 10, alignItems: 'flex-start' } },
        h(BrandAvatar, { brand: botBrand || 'deepseek', name: m.senderName, iconUrl }),
        h('div', { style: { border: '1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 30%, transparent)', background: 'var(--dsw-alias-bg-layer-1)', borderRadius: 12, padding: '9px 13px', maxWidth: '88%', fontSize: 12.5, lineHeight: 1.6, whiteSpace: 'pre-wrap' } },
          m.text,
        ),
      );
    });

    // Isolated live draft bubbles: when only reasoning is streaming, show ONLY the ReasoningBox (no duplicate empty bubble!)
    const DraftBubbles = memoFn(function DraftBubbles({ drafts, botMeta, iconUrl, typingLabel, Portal, onStopBot }) {
      const [, forceTick] = useState(0);
      useEffect(() => {
        const hasActive = (drafts || []).length > 0;
        if (!hasActive) return;
        const t = setInterval(() => forceTick((n) => (n + 1) % 100000), 1000);
        return () => clearInterval(t);
      }, [(drafts || []).length]);

      const stopBtn = (botId) => onStopBot ? h('button', {
        type: 'button', title: '只停止这位 Bot（其他 Bot 继续）', onClick: (e) => { e.stopPropagation(); onStopBot(botId); },
        style: { fontSize: 10.5, padding: '1px 7px', borderRadius: 6, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-state-error-primary, #dc2626)', cursor: 'pointer' },
      }, '停止') : null;

      const renderActivityCard = (act, brandColor) => {
        if (!act) return null;
        const ws = act.writeStats;
        const isWriteTool = /^(write|edit|create_file|write_file)$/i.test(act.toolName || '') || Boolean(ws);
        return h('div', {
          style: {
            marginTop: 6, padding: '8px 10px', borderRadius: 10,
            background: 'var(--dsw-alias-bg-layer-2, rgba(127,127,127,0.06))',
            border: '1px solid var(--dsw-alias-border-l2, rgba(127,127,127,0.15))',
            fontSize: 12, lineHeight: 1.6, maxWidth: 460,
          },
        },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } },
            h('span', { className: 'bc-live-dot' }),
            isWriteTool ? `正在写文件 · ${ws?.currentFile || (act.detail ? String(act.detail).split(/[\\/]/).pop() : '') || '代码文件'}` : `正在执行工具 · ${act.toolName || '处理中'}`,
          ),
          ws && h('div', { style: { marginTop: 4, color: 'var(--dsw-alias-label-secondary)', display: 'flex', flexWrap: 'wrap', gap: '2px 14px' } },
            h('span', null, `已写文件：${ws.filesCount || 1} 个`),
            h('span', null, `当前已写：${ws.writtenLines || 0} 行（${ws.writtenChars || 0} 字符）`),
            ws.elapsedSec != null && h('span', null, `已用时：${ws.elapsedSec}s`),
          ),
          act.detail && !isWriteTool && h('div', { style: { color: 'var(--dsw-alias-label-secondary)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, String(act.detail).slice(0, 90)),
        );
      };

      return h(React.Fragment, null, (drafts || []).map((d) => {
        const b = (botMeta && botMeta[d.botId]) || {};
        const hasText = Boolean(d.text && d.text.trim());
        const act = d.activity;
        if (!hasText && (d.reasoning && d.reasoning.trim() || act?.toolName)) {
          return h('div', { key: `draft-${d.botId}`, className: 'bc-msg', 'data-draft': 'true' },
            h(BrandAvatar, { brand: b.brand || '', name: b.name || 'B', iconUrl }),
            h('div', { style: { flex: 1, maxWidth: '88%' } },
              h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', marginBottom: 3 } }, b.name || ''),
              act && act.toolName && renderActivityCard(act, b.color),
              d.reasoning && h(ReasoningBox, { text: d.reasoning, titleName: b.name, live: true, Portal }),
              h('div', { style: { marginTop: 4 } }, stopBtn(d.botId)),
            ),
          );
        }
        return h('div', { key: `draft-${d.botId}`, className: 'bc-msg', 'data-draft': 'true' },
          h(BrandAvatar, { brand: b.brand || '', name: b.name || 'B', iconUrl }),
          h('div', { className: 'bc-msg-body-col' },
            d.reasoning && h(ReasoningBox, { text: d.reasoning, titleName: b.name, live: true, Portal }),
            h('div', { className: 'bc-bubble' },
              h('div', { className: 'bc-name-row' },
                h('strong', { style: { color: 'var(--dsw-alias-label-primary)' } }, b.name || ''),
                h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5 } },
                  h('span', { className: 'bc-live-dot' }),
                  h('span', null, act?.writeStats ? '正在写文件…' : (act?.toolName ? `执行 ${act.toolName}…` : '正在发言…')),
                ),
                h('span', { style: { marginLeft: 'auto' } }, stopBtn(d.botId)),
              ),
              d.text ? h(RichText, { text: d.text }) : '',
              act && renderActivityCard(act, b.color),
            ),
          ),
        );
      }));
    });

    // Collapse runs of consecutive tool messages into a single compact expandable summary row
    function foldConsecutiveTools(messages) {
      const out = [];
      let run = [];
      const flush = () => {
        if (run.length >= 2) {
          out.push({
            _toolGroup: true,
            key: `tg-${run[0].id}-${run.length}`,
            id: run[run.length - 1].id,
            count: run.length,
            items: run,
            botId: run[0].botId,
            senderName: run[0].senderName,
            ts: run[run.length - 1].ts,
          });
        } else {
          out.push(...run);
        }
        run = [];
      };
      for (const m of messages || []) {
        if (m.kind === 'tool') run.push(m);
        else { flush(); out.push(m); }
      }
      flush();
      return out;
    }

    const ToolGroupRow = memoFn(function ToolGroupRow({ group }) {
      const [open, setOpen] = useState(false);
      const items = group.items || [];
      const names = [...new Set(items.map((i) => i.toolName || 'tool'))].slice(0, 4).join('、');
      const hasErr = items.some((i) => i.toolStatus === 'error');
      const summaryLabel = items.length
        ? `${group.senderName || 'Bot'} 执行了 ${items.length} 步工具${names ? `（${names}）` : ''}`
        : `${group.senderName || 'Bot'} 的审批记录`;
      return h('div', { style: { fontSize: 11.5, lineHeight: 1.6, color: 'var(--dsw-alias-label-secondary)', flexShrink: 0, width: '100%', maxWidth: '100%' } },
        h('button', {
          type: 'button',
          style: { border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)', borderRadius: 6, padding: '3px 10px', fontSize: 11.5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '92%', textAlign: 'left' },
          onClick: () => setOpen((v) => !v),
        },
          h('span', null, hasErr ? '✕' : '⚙'),
          h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, summaryLabel),
          group.approvalCount ? h('span', { style: { opacity: .8 } }, `· ${group.approvalCount} 次审批`) : null,
          hasErr && h('span', { style: { color: 'var(--dsw-alias-state-error-primary, #dc2626)', fontSize: 11 } }, `${items.filter((i) => i.toolStatus === 'error').length} 失败`),
          h('span', { style: { opacity: .65 } }, open ? '▾ 收起' : '▸ 明细'),
        ),
        open && h('div', { style: { marginTop: 6, display: 'flex', flexDirection: 'column', gap: 4, paddingLeft: 14, borderLeft: '2px solid var(--dsw-alias-border-l1)', maxHeight: 280, overflowY: 'auto', overflowX: 'hidden' } },
          items.map((it) => h('div', { key: it.id, className: 'bc-tool-detail-row', title: it.text }, `${it.toolStatus === 'error' ? '✕' : '·'} ${it.text}`)),
          (group.approvals || []).map((ap) => h('div', { key: ap.id, className: 'bc-tool-detail-row' }, `审批：${ap.status === 'allowed-once' ? '已允许' : ap.status === 'rejected' ? '已拒绝' : '已取消'} · ${String(ap.text || '').slice(0, 120)}`)),
        ),
      );
    });

    // Memoized historical message list: consecutive tool rows folded automatically so chat stays clean
    // Fold tool + non-pending approval noise together per bot (interleaved across bots/approvals) so chat isn't drowned
    function foldToolAndApprovalNoise(messages) {
      const out = [];
      let currentGroup = null; // consecutive noise burst across bots (broken by user/bot/dispatch messages)
      for (const m of (messages || [])) {
        if (!m) continue;
        // Legacy orphan dispatch cards are hidden, but ticket-backed natural @ bubbles (ticketId + toBotIds) ARE shown
        if (m.kind === 'dispatch' && !m.text) continue;
        const isNoise = m.kind === 'tool' || (m.kind === 'approval' && m.status !== 'pending');
        if (isNoise) {
          if (!currentGroup) {
            currentGroup = { key: 'tg-' + m.id, _toolGroup: true, _noiseGroup: true, id: m.id, count: 0, items: [], approvals: [], botNames: [], botId: m.botId || '', senderName: m.senderName || 'Bot', ts: m.ts };
            out.push(currentGroup);
          }
          if (!currentGroup.botNames.includes(m.senderName || 'Bot')) currentGroup.botNames.push(m.senderName || 'Bot');
          currentGroup.senderName = currentGroup.botNames.length > 1 ? currentGroup.botNames.slice(0, 2).join('、') : currentGroup.botNames[0];
          if (m.kind === 'tool') { currentGroup.items.push(m); currentGroup.count = currentGroup.items.length; currentGroup.id = m.id; currentGroup.ts = m.ts; }
          else { currentGroup.approvals.push(m); currentGroup.approvalCount = currentGroup.approvals.length; }
          continue;
        }
        currentGroup = null;
        out.push(m);
      }
      return out;
    }

    const HistoryMessageList = memoFn(function HistoryMessageList({ messages, botMeta, labels, iconUrl, onApproval, Portal, onPrioritize, onRetry, onForward, forwardTargets, forwardOpenId, activeHitId }) {
      const folded = useMemo(() => foldToolAndApprovalNoise(messages), [messages]);
      return h(React.Fragment, null, folded.map((item) => {
        if (item._toolGroup) {
          return h(ToolGroupRow, { key: item.key, group: item });
        }
        if (item.kind === 'dispatch') {
          return h(DispatchBubble, { key: item.id, m: item, botBrand: item.botId && botMeta?.[item.botId]?.brand || 'deepseek', iconUrl });
        }
        const m = item;
        const b = (m.botId && botMeta && botMeta[m.botId]) || {};
        return h(MessageBubble, {
          key: m.id,
          m,
          botBrand: b.brand || '',
          botName: m.senderName || b.name || '',
          labels,
          iconUrl,
          onApproval,
          Portal,
          onPrioritize,
          onRetry: (m.kind === 'bot' || m.senderType === 'bot') ? onRetry : null,
          onForward: (m.kind === 'bot' || m.senderType === 'bot') ? onForward : null,
          forwardTargets,
          forwardOpen: forwardOpenId === m.id,
          isHighlighted: activeHitId === m.id,
        });
      }));
    });

    // Smart scroll container + drafts: auto-scroll ONLY when user is near bottom; floating "back to bottom" button otherwise.
    function MessageStream({ activeRoom, botMeta, labels, iconUrl, onApproval, Portal, onPrioritize, onStopBot, onRetry, onForward, forwardTargets, searchQuery, activeHitIndex }) {
      const scrollRef = useRef(null);
      const stickRef = useRef(true);
      const [showJump, setShowJump] = useState(false);
      const msgs = activeRoom.messages || [];
      const drafts = activeRoom.drafts || [];
      const lastMsgId = msgs.length ? msgs[msgs.length - 1].id : '';

      const onScroll = () => {
        const el = scrollRef.current;
        const near = pureHelpers.isNearBottom(el);
        stickRef.current = near;
        setShowJump(!near);
      };

      useEffect(() => {
        stickRef.current = true;
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      }, [activeRoom.id]);

      useEffect(() => {
        if (stickRef.current) {
          const el = scrollRef.current;
          if (el) el.scrollTo ? el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }) : (el.scrollTop = el.scrollHeight);
        } else if (drafts.length || lastMsgId) {
          setShowJump(true);
        }
      }, [lastMsgId, drafts]);

      const jumpBottom = () => {
        const el = scrollRef.current;
        if (el) {
          if (el.scrollTo) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
          else el.scrollTop = el.scrollHeight;
        }
        stickRef.current = true;
        setShowJump(false);
      };

      const [forwardOpenId, setForwardOpenId] = useState(null);
      const q = String(searchQuery || '').trim().toLowerCase();
      const hitIds = q ? msgs.filter((m) => (m.kind === 'bot' || m.kind === 'user' || m.kind === 'approval') && String(m.text || '').toLowerCase().includes(q)).map((m) => m.id) : [];
      const activeHitId = hitIds.length ? hitIds[Math.min(hitIds.length - 1, Math.max(0, activeHitIndex || 0))] : null;

      useEffect(() => {
        if (!activeHitId) return;
        stickRef.current = false; // don't yank user when viewing search hits
        const el = scrollRef.current;
        if (el && typeof el.querySelector === 'function') {
          const target = el.querySelector(`[data-msgid="${activeHitId}"]`);
          if (target && target.scrollIntoView) target.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }, [activeHitId]);

      return h('div', { className: 'bc-stream-wrap' },
        h('div', { className: 'bc-stream', ref: scrollRef, onScroll },
          msgs.length === 0 && drafts.length === 0 && h('div', { style: { margin: 'auto', maxWidth: 520, textAlign: 'center', color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: 1.8 } }, labels.emptyRoom),
          q && hitIds.length === 0 && h('div', { style: { textAlign: 'center', fontSize: 12, color: 'var(--dsw-alias-label-secondary)', padding: 8 } }, `没有找到包含「${searchQuery}」的消息`),
          h(HistoryMessageList, {
            messages: msgs, botMeta, labels, iconUrl, onApproval, Portal, onPrioritize,
            onRetry: onRetry || (() => {}), onForward: (mid, target) => {
              if (target === 'toggle') { setForwardOpenId((cur) => (cur === mid ? null : mid)); return; }
              setForwardOpenId(null);
              if (onForward) onForward(mid, target);
            },
            forwardTargets,
            forwardOpenId,
            activeHitId,
          }),
          h(DraftBubbles, { drafts, botMeta, iconUrl, typingLabel: labels.typing, Portal, onStopBot }),
        ),
        showJump && h('button', { type: 'button', className: 'bc-jump-bottom', onClick: jumpBottom },
          h('span', { className: 'bc-live-dot' }), h('span', null, '↓ 新消息 · 回到底部'),
        ),
      );
    }

    // Pure helpers exported on __helpers for unit tests
    const SIDE_DEFAULT_WIDTH = 268;
    const SIDE_MIN_WIDTH = 200;
    const SIDE_MAX_WIDTH = 460;
    function clampSideWidth(v) {
      const n = Math.round(Number(v));
      if (!Number.isFinite(n)) return SIDE_DEFAULT_WIDTH;
      return Math.min(SIDE_MAX_WIDTH, Math.max(SIDE_MIN_WIDTH, n));
    }
    function readLastActiveRoomId() {
      return readSidePref('bot-crew:lastActiveRoomId', '') || null;
    }
    function writeLastActiveRoomId(roomId) {
      if (roomId) writeSidePref('bot-crew:lastActiveRoomId', roomId);
      else { try { window.localStorage?.removeItem('bot-crew:lastActiveRoomId'); } catch { /* ignore */ } }
    }

    function CollapsibleSection({ open, maxHeight = 480, flex = 'none', children }) {
      return h('div', {
        style: {
          display: 'grid',
          gridTemplateRows: open ? '1fr' : '0fr',
          opacity: open ? 1 : 0,
          transition: 'grid-template-rows 240ms cubic-bezier(.2,.8,.2,1), opacity 200ms ease',
          flex: open ? flex : 'none',
          minHeight: 0,
          maxHeight: open ? `${maxHeight}px` : '0px',
          overflow: 'hidden',
        },
      },
        h('div', { style: { minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', maxHeight: `${maxHeight}px` } }, children),
      );
    }

    // Compute context tokens & speed from real last bot reply usage, or live estimates when not yet available.
    function computeRoomMetrics(room) {
      const msgs = (room && room.messages) || [];
      let ctxTok = 0;
      let ctxEstimated = true;
      let lastSpeed = null;
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i];
        if (m.kind === 'bot' && m.usage && (m.usage.contextTokens || m.usage.inputTokens || m.usage.totalTokens)) {
          ctxTok = Number(m.usage.contextTokens || m.usage.totalTokens || (Number(m.usage.inputTokens) + Number(m.usage.outputTokens))) || 0;
          ctxEstimated = false;
          break;
        }
      }
      if (ctxEstimated) {
        let chars = 0;
        for (const m of msgs) chars += String(m.text || '').length + String(m.reasoning || '').length;
        ctxTok = Math.round(chars / 2.2);
      }
      for (let i = msgs.length - 1; i >= 0; i--) {
        const m = msgs[i];
        if (m.kind === 'bot' && typeof m.speedTps === 'number' && m.speedTps > 0) { lastSpeed = m.speedTps; break; }
      }
      return { ctxTok, ctxEstimated, lastSpeed };
    }

    function formatTok(n) {
      const v = Math.max(0, Number(n) || 0);
      if (v >= 1000000) return `${(v / 1000000).toFixed(2)}M`;
      if (v >= 10000) return `${(v / 1000).toFixed(1)}k`;
      return String(Math.round(v));
    }

    function readSidePref(key, fallback) {
      try { const v = window.localStorage?.getItem(key); return v === null || v === undefined ? fallback : v; } catch { return fallback; }
    }
    function writeSidePref(key, val) {
      try { window.localStorage?.setItem(key, String(val)); } catch { /* ignore */ }
    }

    // Lightweight, XSS-safe Markdown parser (pure data -> React elements only, never raw HTML injection)
    function splitInlineTokens(text) {
      const s = String(text || '');
      const out = [];
      // Tokenize inline code, bold (**...** / __...__), strikethrough (~~...~~) and [label](url) including <path>
      const re = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*|__[^_\n]+__)|(\~\~[^~\n]+\~\~)|(\[[^\]\n]+\]\((?:<[^>\n]*>|[^)\n]+)\))/g;
      let last = 0;
      let m;
      while ((m = re.exec(s)) !== null) {
        if (m.index > last) out.push({ kind: 'text', text: s.slice(last, m.index) });
        const tok = m[0];
        if (tok.startsWith('`')) {
          out.push({ kind: 'code', text: tok.slice(1, -1) });
        } else if (tok.startsWith('**') || tok.startsWith('__')) {
          out.push({ kind: 'bold', text: tok.slice(2, -2) });
        } else if (tok.startsWith('~~')) {
          out.push({ kind: 'strike', text: tok.slice(2, -2) });
        } else if (tok.startsWith('[')) {
          const mm = tok.match(/^\[([^\]]+)\]\(([^)]*)\)$/);
          const label = mm ? mm[1] : tok;
          const href = mm ? mm[2].trim().replace(/^<|>$/g, '').trim() : '';
          if (/^https?:\/\//i.test(href)) out.push({ kind: 'link', text: label, href });
          else out.push({ kind: 'file', text: label, path: href });
        }
        last = re.lastIndex;
      }
      if (last < s.length) out.push({ kind: 'text', text: s.slice(last) });
      return out;
    }

    function splitMarkdownBlocks(md) {
      const src = String(md || '').replace(/\r\n/g, '\n');
      const lines = src.split('\n');
      const blocks = [];
      let i = 0;
      let para = [];
      const flushPara = () => {
        if (para.length) { blocks.push({ type: 'para', text: para.join('\n') }); para = []; }
      };
      while (i < lines.length) {
        const line = lines[i];
        // Fenced code block ```lang ... ```
        const fence = line.match(/^\s*```(\S*)\s*$/);
        if (fence) {
          flushPara();
          const lang = fence[1] || '';
          const buf = [];
          i++;
          let closed = false;
          while (i < lines.length) {
            if (/^\s*```\s*$/.test(lines[i])) { closed = true; i++; break; }
            buf.push(lines[i]);
            i++;
          }
          blocks.push({ type: 'code', lang, text: buf.join('\n'), closed });
          continue;
        }
        if (!line.trim()) { flushPara(); i++; continue; }
        // Heading
        const h = line.match(/^(#{1,4})\s+(.+)$/);
        if (h) { flushPara(); blocks.push({ type: 'heading', level: h[1].length, text: h[2].trim() }); i++; continue; }
        // Unordered / ordered list
        if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
          flushPara();
          const ordered = /^\s*\d+\.\s+/.test(line);
          const items = [];
          while (i < lines.length && /^\s*([-*+]|\d+\.)\s+/.test(lines[i])) {
            items.push(lines[i].replace(/^\s*([-*+]|\d+\.)\s+/, '').trim());
            i++;
          }
          blocks.push({ type: 'list', ordered, items });
          continue;
        }
        // Quote block
        if (/^\s*>\s?/.test(line)) {
          flushPara();
          const buf = [];
          while (i < lines.length && /^\s*>\s?/.test(lines[i])) { buf.push(lines[i].replace(/^\s*>\s?/, '')); i++; }
          blocks.push({ type: 'quote', text: buf.join('\n') });
          continue;
        }
        // Simple GFM table: header | ... next line |---|---|
        if (line.includes('|') && i + 1 < lines.length && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1]) && lines[i + 1].includes('|')) {
          flushPara();
          const splitRow = (l) => l.trim().replace(/^\||\|$/g, '').split('|').map((c) => c.trim());
          const headers = splitRow(line);
          i += 2;
          const rows = [];
          while (i < lines.length && lines[i].includes('|') && lines[i].trim()) { rows.push(splitRow(lines[i])); i++; }
          blocks.push({ type: 'table', headers, rows });
          continue;
        }
        // Horizontal rule
        if (/^\s*(-{3,}|\*{3,}|_{3,})\s*$/.test(line)) { flushPara(); blocks.push({ type: 'hr' }); i++; continue; }
        para.push(line);
        i++;
      }
      flushPara();
      return blocks;
    }

    function renderInlineTokens(text, keyPrefix = 'k') {
      return splitInlineTokens(text).map((t, idx) => {
        const k = `${keyPrefix}-${idx}`;
        if (t.kind === 'code') return h('code', { key: k, className: 'bc-md-inline-code' }, t.text);
        if (t.kind === 'bold') return h('strong', { key: k }, t.text);
        if (t.kind === 'strike') return h('del', { key: k, style: { opacity: .72 } }, t.text);
        if (t.kind === 'link') return h('a', { key: k, href: t.href, target: '_blank', rel: 'noopener noreferrer', style: { color: 'var(--dsw-alias-label-primary)', fontWeight: 600, textDecoration: 'underline', textUnderlineOffset: 3 } }, t.text);
        if (t.kind === 'file') return h('span', { key: k, title: t.path, className: 'bc-file-chip' }, `📄 ${t.text}`);
        return t.text;
      });
    }

    const CodeBlock = memoFn(function CodeBlock({ lang, code }) {
      const [copied, setCopied] = useState(false);
      const copy = (e) => {
        e.stopPropagation();
        try { navigator.clipboard?.writeText(code); } catch { /* ignore */ }
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      };
      return h('div', { className: 'bc-codeblock' },
        h('div', { className: 'bc-codeblock-head' },
          h('span', { style: { fontFamily: 'monospace', fontSize: 11, opacity: .8 } }, lang || 'code'),
          h('button', { type: 'button', className: 'bc-codeblock-copy', onClick: copy }, copied ? '✓ 已复制' : '复制'),
        ),
        h('pre', { className: 'bc-codeblock-pre' }, h('code', null, code)),
      );
    });

    const RichText = memoFn(function RichText({ text }) {
      const blocks = useMemo(() => splitMarkdownBlocks(text), [text]);
      return h('div', { className: 'bc-md' },
        blocks.map((b, i) => {
          if (b.type === 'code') return h(CodeBlock, { key: i, lang: b.lang, code: b.text });
          if (b.type === 'heading') {
            const sz = b.level === 1 ? 18 : b.level === 2 ? 16 : 14.5;
            return h('div', { key: i, style: { fontWeight: 700, fontSize: sz, margin: i === 0 ? '0 0 6px' : '12px 0 6px', lineHeight: 1.4 } }, renderInlineTokens(b.text, `h${i}`));
          }
          if (b.type === 'list') {
            return h(b.ordered ? 'ol' : 'ul', { key: i, style: { margin: '5px 0', paddingLeft: '20px', lineHeight: 1.65 } },
              b.items.map((it, j) => h('li', { key: j, style: { marginBottom: 2 } }, renderInlineTokens(it, `l${i}-${j}`))),
            );
          }
          if (b.type === 'quote') {
            return h('div', { key: i, className: 'bc-md-quote' }, renderInlineTokens(b.text, `q${i}`));
          }
          if (b.type === 'table') {
            return h('div', { key: i, style: { overflowX: 'auto', margin: '8px 0' } },
              h('table', { className: 'bc-md-table' },
                h('thead', null, h('tr', null, b.headers.map((c, j) => h('th', { key: j }, renderInlineTokens(c, `th${i}-${j}`))))),
                h('tbody', null, b.rows.map((row, r) => h('tr', { key: r }, b.headers.map((_, c) => h('td', { key: c }, renderInlineTokens(row[c] || '', `td${i}-${r}-${c}`)))))),
              ),
            );
          }
          if (b.type === 'hr') return h('hr', { key: i, style: { border: 'none', borderTop: '1px solid var(--dsw-alias-border-l1)', margin: '10px 0' } });
          return h('div', { key: i, style: { whiteSpace: 'pre-wrap', margin: i === 0 ? '0' : '6px 0 0', lineHeight: 1.65 } }, renderInlineTokens(b.text, `p${i}`));
        }),
      );
    });

    const pureHelpers = {
      layoutOfficeRows,
      splitMarkdownBlocks,
      splitInlineTokens,
      groupModelsByProvider(models) {
        const map = new Map();
        for (const m of models || []) {
          const p = m.provider || '';
          if (!map.has(p)) map.set(p, { provider: p, providerName: m.providerName || p, items: [] });
          map.get(p).items.push(m);
        }
        return Array.from(map.values());
      },
      filterMentionBots(bots, query) {
        const q = String(query || '').trim().toLowerCase();
        if (!q) return bots || [];
        return (bots || []).filter((b) => String(b.name).toLowerCase().includes(q) || String(b.brand).toLowerCase().includes(q));
      },
      sortMessages(messages) {
        return Array.isArray(messages) ? [...messages] : [];
      },
      // Per-bot isolated draft map: drafts are keyed by bot.id (or '__new__' for new bot) so editing
      // Bot A never mutates or contaminates Bot B's draft state.
      draftForBot(draftsMap, bot) {
        const map = draftsMap || {};
        const key = bot && bot.id ? bot.id : '__new__';
        if (map[key]) return { ...map[key] };
        const base = bot || { name: '', brand: 'custom', provider: '', model: '', persona: '', preset: 'ptc' };
        return {
          name: base.name || '',
          brand: base.brand || 'custom',
          provider: base.provider || '',
          model: base.model || '',
          persona: base.persona || '',
          preset: base.preset === 'cordis' ? 'cordis' : 'ptc',
        };
      },
      ensureBotDraft(draftsMap, bot) {
        const map = draftsMap || {};
        const key = bot && bot.id ? bot.id : '__new__';
        if (map[key]) return { ...map };
        return { ...map, [key]: this.draftForBot(map, bot) };
      },
      patchDraftForBot(draftsMap, botId, patch) {
        const map = draftsMap || {};
        const key = botId || '__new__';
        return { ...map, [key]: { ...(map[key] || {}), ...patch } };
      },
      cancelEditorDraft(draftsMap, botId) {
        const n = { ...(draftsMap || {}) };
        delete n[botId || '__new__'];
        return n;
      },
      // Merge incoming rooms: use draftVersion to decide whose drafts are newer (never resurrect cleared drafts).
      mergeRoomsKeepingDrafts(prevRooms, incomingRooms) {
        const prevMap = {};
        for (const r of prevRooms || []) prevMap[r.id] = r;
        return (incomingRooms || []).map((nr) => {
          const old = prevMap[nr.id];
          if (old) {
            const pv = old.draftVersion || 0;
            const nv = nr.draftVersion || 0;
            // If server draftVersion >= local (or unknown) trust server drafts; only keep local drafts if local version is strictly newer
            if (nv >= pv) return nr;
            return { ...nr, drafts: old.drafts, draftVersion: pv };
          }
          return nr;
        });
      },
      applyDraftsFrame(prevRooms, data) {
        const items = Array.isArray(data?.items) ? data.items : [];
        const draftMap = {};
        const verMap = {};
        for (const it of items) { draftMap[it.roomId] = it.drafts || []; verMap[it.roomId] = it.draftVersion; }
        const rooms = (prevRooms || []).map((r) => {
          if (draftMap[r.id] === undefined) return r;
          // Apply explicit server draft state (including empty clear arrays); guard by draftVersion when present
          const itObj = items.find((x) => x.roomId === r.id);
          const isActivityOnly = Boolean(itObj && itObj.activityOnly);
          if (!isActivityOnly && verMap[r.id] !== undefined && r.draftVersion !== undefined && verMap[r.id] < r.draftVersion) return r;
          return { ...r, drafts: draftMap[r.id], draftVersion: verMap[r.id] ?? r.draftVersion };
        });
        return { rooms, busyIds: Array.isArray(data?.busyIds) ? data.busyIds : [] };
      },
      // Build <select> options using OPAQUE index values (opt:0, opt:1...) instead of provider::model strings.
      // Crucially: ALWAYS include the bot's own current provider/model as an explicit option so a native
      // <select> never falls back to option #1 when that model is absent from the fetched catalog.
      buildModelOptions(models, current) {
        const out = [];
        const seen = new Set();
        const grouped = this.groupModelsByProvider(models);
        // Put current model FIRST so it's always visible at top and never replaced by fallback
        if (current && current.provider && current.model) {
          const ck = `${current.provider}::${current.model}`;
          seen.add(ck);
          out.push({ value: `opt:${out.length}`, provider: current.provider, model: current.model, label: `当前绑定：${current.provider} / ${current.model}`, group: current.provider });
        }
        for (const g of grouped) {
          for (const it of g.items) {
            if (!it.id) continue;
            const key = `${g.provider}::${it.id}`;
            if (seen.has(key)) continue;
            seen.add(key);
            out.push({
              value: `opt:${out.length}`,
              provider: g.provider,
              model: it.id,
              label: `${it.name && it.name !== it.id ? `${it.name}（${it.id}）` : it.id}`,
              group: `${g.providerName} · ${g.provider}`,
            });
          }
        }
        return out;
      },
      mergeWorkbenchUpdates(prevRooms, items) {
        if (!Array.isArray(items)) return prevRooms;
        const map = {};
        for (const it of items) map[it.id] = it;
        return (prevRooms || []).map((r) => (map[r.id] ? { ...r, tasks: map[r.id].tasks, files: map[r.id].files, notes: map[r.id].notes } : r));
      },
      // Merge server incremental roomDeltas into local rooms without cloning unchanged rooms (React.memo friendly).
      mergeWorkbenchUpdates(prevRooms, items) {
        if (!Array.isArray(items)) return prevRooms;
        const map = {};
        for (const it of items) map[it.id] = it;
        return (prevRooms || []).map((r) => (map[r.id] ? { ...r, tasks: map[r.id].tasks, files: map[r.id].files, notes: map[r.id].notes } : r));
      },
      mergeIncrementalRooms(prevRooms, payload) {
        if (!payload || !payload.metaOnly) return prevRooms;
        const metaMap = {};
        for (const m of (payload.roomMeta || [])) metaMap[m.id] = m;
        const deltaMap = {};
        for (const d of (payload.roomDeltas || [])) deltaMap[d.roomId] = d;
        const next = (prevRooms || []).map((r) => {
          const d = deltaMap[r.id];
          const meta = metaMap[r.id];
          let nextMsgs = r.messages || [];
          if (d) {
            if (d.fullSync) {
              nextMsgs = d.appended || [];
            } else {
              let nextList = nextMsgs;
              if (Array.isArray(d.appended) && d.appended.length) {
                const existingIds = new Set(nextMsgs.map((m) => m.id));
                const toAdd = d.appended.filter((m) => !existingIds.has(m.id));
                if (toAdd.length) nextList = [...nextList, ...toAdd];
              }
              if (Array.isArray(d.updated) && d.updated.length) {
                const updMap = new Map(d.updated.map((u) => [u.id, u]));
                nextList = nextList.map((m) => (updMap.has(m.id) ? { ...m, ...updMap.get(m.id) } : m));
              }
              if (nextList !== nextMsgs) nextMsgs = nextList;
            }
          }
          const metaChanged = meta && (r.title !== meta.title || r.busy !== meta.busy || r.freeDiscuss !== meta.freeDiscuss || (r.avatar || '') !== (meta.avatar || '') || (r.avatarVersion || 0) !== (meta.avatarVersion || 0) || (r.botIds || []).join(',') !== (meta.botIds || []).join(','));
          if (nextMsgs === (r.messages || []) && !metaChanged) return r;
          return {
            ...r,
            ...(meta ? { title: meta.title, busy: meta.busy, freeDiscuss: meta.freeDiscuss, maxRounds: meta.maxRounds, botIds: meta.botIds, projectDir: meta.projectDir, concurrency: meta.concurrency, avatar: meta.avatar || '', avatarVersion: meta.avatarVersion || 0 } : {}),
            messages: nextMsgs,
          };
        });
        // Include any brand-new rooms present in roomMeta that are not yet in prevRooms
        const knownIds = new Set(next.map((r) => r.id));
        for (const m of (payload.roomMeta || [])) {
          if (knownIds.has(m.id)) continue;
          const d = deltaMap[m.id];
          next.push({
            id: m.id,
            type: m.id.startsWith('dm:') ? 'dm' : 'group',
            title: m.title || '群聊',
            botIds: m.botIds || [],
            projectDir: m.projectDir || '',
            freeDiscuss: Boolean(m.freeDiscuss),
            maxRounds: m.maxRounds || 6,
            concurrency: m.concurrency || 3,
            busy: Boolean(m.busy),
            messages: d ? (d.appended || []) : [],
            drafts: [],
          });
        }
        return next;
      },
      isNearBottom(el, threshold = 90) {
        if (!el) return true;
        return (el.scrollHeight - el.scrollTop - el.clientHeight) <= threshold;
      },
    };

    function BotMemorySection({ botId }) {
      const [items, setItems] = useState(null);
      const reload = useCallback(() => {
        fetch(`${API}/bot-memory`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ botId }) })
          .then((r) => r.json()).then((j) => setItems(j.items || [])).catch(() => setItems([]));
      }, [botId]);
      useEffect(() => { reload(); }, [reload]);
      return h('div', { className: 'bc-field' },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center' } },
          h('label', null, `他的长期记忆（${items ? items.length : '…'} 条）`),
          h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11, padding: '2px 8px' }, onClick: reload }, '刷新'),
        ),
        h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', marginBottom: 4 } }, '群里对他说「记住：…」会自动记到「跨群记忆」；不需要的记忆可以直接删除。'),
        items && items.length === 0 && h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)', padding: '6px 0' } }, '暂无记忆'),
        items && items.length > 0 && h('div', { style: { maxHeight: 150, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 } },
          items.slice().reverse().map((m) => h('div', { key: m.id, style: { display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, padding: '5px 8px', borderRadius: 6, background: 'var(--dsw-alias-bg-layer-2)', fontSize: 11.5 } },
            h('div', { style: { flex: 1, lineHeight: 1.5 } },
              h('span', { style: { color: 'var(--dsw-alias-brand-primary, #4d6bfe)', marginRight: 5, fontSize: 10.5 } }, m.scope === 'profile' ? '跨群' : `本群 ${String(m.scope).replace('room:', '').slice(0, 10)}`),
              m.content,
            ),
            h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 11, padding: '0 6px' }, onClick: () => {
              fetch(`${API}/bot-memory-delete`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ botId, id: m.id }) })
                .then(() => reload()).catch(() => {});
            } }, '删除'),
          )),
        ),
      );
    }

    // Stateless per-bot editor panel: all form values live in draftsMap[draftKey], never in shared component state.
    function BotEditorPanel({ draftKey, bot, draft, models, dict, iconUrl, onPatch, onSave, onClose, onDelete }) {
      const [modelSearch, setModelSearch] = useState('');
      const allModelOptions = pureHelpers.buildModelOptions(models, { provider: draft.provider, model: draft.model });
      const msQ = modelSearch.trim().toLowerCase();
      // Always keep the currently selected option available so <select> value never goes missing
      const modelOptions = msQ
        ? allModelOptions.filter((o) => o.label.toLowerCase().includes(msQ) || (o.provider === draft.provider && o.model === draft.model))
        : allModelOptions;
      const selectedOpt = modelOptions.find((o) => o.provider === draft.provider && o.model === draft.model);
      const selectedValue = selectedOpt ? selectedOpt.value : (draft.provider && draft.model ? "" : "__default__");
      const groupedOpts = useMemo(() => {
        const m = new Map();
        for (const o of modelOptions) {
          if (!m.has(o.group)) m.set(o.group, []);
          m.get(o.group).push(o);
        }
        return Array.from(m.entries()).map(([label, items]) => ({ label, items }));
      }, [modelOptions]);

      return h("div", { className: "bc-editor", "data-bot-key": draftKey },
        h("div", { style: { display: "flex", alignItems: "center", justifyContent: "space-between" } },
          h("strong", { style: { fontSize: 15 } }, bot ? `编辑 Bot：${bot.name}` : "新建 Bot"),
          h("button", { type: "button", className: "bc-btn", onClick: onClose }, "收起 ✕"),
        ),
        h("div", { style: { fontSize: 11.5, color: "var(--dsw-alias-label-secondary)" } }, "这是独立编辑器，只改当前这一个 Bot，不弹窗不遮挡列表"),
        h("div", { className: "bc-field" },
          h("label", null, "品牌图标"),
          h("div", { style: { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" } },
            ICON_CHOICES.map((ic) => h("button", {
              key: ic.id, type: "button", title: ic.label,
              onClick: () => onPatch({ brand: ic.id }),
              style: {
                width: 34, height: 34, borderRadius: 8, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer",
                border: draft.brand === ic.id ? "2px solid var(--dsw-alias-brand-primary, #4d6bfe)" : "1px solid var(--dsw-alias-border-l2)",
                background: "var(--dsw-alias-bg-layer-1)",
              },
            }, h("img", { src: `${iconUrl || API}/icon/${ic.id}.svg`, width: 22, height: 22, alt: ic.label }))),
            h("button", { type: "button", className: "bc-chip", "data-on": draft.brand === "custom" ? "true" : undefined, onClick: () => onPatch({ brand: "custom" }) }, "文字头像"),
          ),
        ),
        h("div", { className: "bc-field" },
          h("label", null, "名字（群里用 @名字 点名）"),
          h("input", { className: "bc-input", value: draft.name || "", onChange: (e) => onPatch({ name: e.target.value }) }),
        ),
        h("div", { className: "bc-field" },
          h("label", null, `分配模型（只影响「${draft.name || "这个 Bot"}」）`),
          h("input", {
            type: "text", className: "bc-input bc-model-search", placeholder: "🔍 搜索模型或渠道关键字过滤（如 deepseek、gemini）…",
            value: modelSearch, onChange: (e) => setModelSearch(e.target.value),
            style: { marginBottom: 6, fontSize: 12 },
          }),
          h("select", {
            className: "bc-select",
            value: selectedValue,
            onChange: (e) => {
              const v = e.target.value;
              if (v === "__default__") { onPatch({ provider: "", model: "" }); return; }
              const opt = modelOptions.find((x) => x.value === v);
              if (opt) onPatch({ provider: opt.provider, model: opt.model });
            },
          },
            !selectedOpt && h("option", { value: "" }, `当前：${draft.provider} / ${draft.model}`),
            h("option", { value: "__default__" }, "跟随系统默认模型"),
            groupedOpts.map((g) => h("optgroup", { key: g.label, label: g.label },
              g.items.map((it) => h("option", { key: it.value, value: it.value }, it.label)),
            )),
          ),
          h("div", { style: { fontSize: 11.5, marginTop: 4, color: "var(--dsw-alias-brand-primary, #4d6bfe)", fontWeight: 600 } },
            `当前草稿将用：${draft.provider || "(默认)"} / ${draft.model || "(默认)"}`,
          ),
        ),
        h("div", { className: "bc-field" },
          h("label", null, "人设 / 性格设定"),
          h("div", { style: { display: "flex", gap: 5, flexWrap: "wrap" } },
            h("button", {
              type: "button", className: "bc-chip", "data-on": "true", title: "填入该 Bot 所属品牌的官方原味人设",
              onClick: () => { const op = OFFICIAL_PERSONA_MAP[draft.brand]; if (op) onPatch({ persona: op }); else onPatch({ persona: `你是 ${draft.name || '这位助手'}，请用自然真实的口吻回应。` }); },
            }, '✨ 官方人设'),
            PERSONA_TEMPLATES.map((t) => h("button", { key: t.label, type: "button", className: "bc-chip", onClick: () => onPatch({ persona: t.text }) }, t.label)),
          ),
          h("textarea", { className: "bc-textarea", rows: 5, value: draft.persona || "", onChange: (e) => onPatch({ persona: e.target.value }) }),
        ),
        h("div", { className: "bc-field" },
          h("label", null, "工作模式"),
          h("select", { className: "bc-select", value: draft.preset || "ptc", onChange: (e) => onPatch({ preset: e.target.value === "cordis" ? "cordis" : "ptc" }) },
            h("option", { value: "ptc" }, "PTC 模式（全工具协同）"),
            h("option", { value: "cordis" }, "创造模式（全工具 + 扩展创造）"),
          ),
        ),
        bot && h(BotMemorySection, { botId: bot.id }),
        h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, marginTop: 4 } },
          bot ? h("button", { type: "button", className: "bc-btn", "data-danger": "true", onClick: () => { if (window.confirm(`确定删除 Bot「${bot.name}」？`)) onDelete(bot.id); } }, "删除") : h("span"),
          h("div", { style: { display: "flex", gap: 8 } },
            h("button", { type: "button", className: "bc-btn", onClick: onClose }, dict.cancel),
            h("button", { type: "button", className: "bc-btn", "data-primary": "true", disabled: !String(draft.name || "").trim(), onClick: () => onSave(draft) }, bot ? dict.save : dict.create),
          ),
        ),
      );
    }

    // Inline-editable title: click text to edit in place, Enter/blur saves, Esc cancels.
    function EditableTitle({ value, onSave, placeholder = '点击输入名称', fontSize = 14, kind = 'plain', inputClass = 'bc-title-input' }) {
      const [editing, setEditing] = useState(false);
      const [draft, setDraft] = useState(value || '');
      useEffect(() => { if (!editing) setDraft(value || ''); }, [value, editing]);

      const commit = () => {
        const clean = String(draft || '').trim();
        setEditing(false);
        if (clean && clean !== value) onSave(clean);
        else setDraft(value || '');
      };

      if (editing) {
        return h('input', {
          type: 'text', autoFocus: true, className: inputClass, value: draft,
          onChange: (e) => setDraft(e.target.value),
          onBlur: commit,
          onClick: (e) => e.stopPropagation(),
          onKeyDown: (e) => {
            if (e.key === 'Enter' && !e.nativeEvent?.isComposing) { e.preventDefault(); commit(); }
            else if (e.key === 'Escape') { e.preventDefault(); setDraft(value || ''); setEditing(false); }
          },
          style: {
            fontSize, fontWeight: 600, padding: '2px 8px', borderRadius: 6, border: '1px solid var(--dsw-alias-brand-primary, #4d6bfe)',
            background: 'var(--dsw-specific-input-major, var(--dsw-alias-bg-base))', color: 'var(--dsw-alias-label-primary)', outline: 'none',
            minWidth: 100, maxWidth: 320,
          },
        });
      }
      return h('span', {
        onClick: (e) => { e.stopPropagation(); setDraft(value || ''); setEditing(true); },
        title: '点击直接修改名称',
        style: {
          cursor: 'text', display: 'inline-flex', alignItems: 'center', gap: 6, minWidth: 0,
          padding: '2px 4px', borderRadius: 6, transition: 'background 140ms ease',
          fontSize, fontWeight: 600,
        },
        onMouseEnter: (e) => { e.currentTarget.style.background = 'var(--dsw-alias-bg-layer-2)'; },
        onMouseLeave: (e) => { e.currentTarget.style.background = 'transparent'; },
      },
        h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, value || placeholder),
        h('span', { style: { fontSize: 11, opacity: .45, fontWeight: 400, flex: 'none' } }, '✎'),
      );
    }

    // Default whale-girl group avatar component (uses server endpoint serving custom PNG or default asset)
    function parseBotMentionNames(text, members) {
      const s = String(text || '');
      return (members || []).filter((b) => b?.name && s.includes(`@${b.name}`)).map((b) => b.name);
    }

    const BRAND_SHORT_TAGS = { deepseek: '推理', claude: '审查', gemini: '方案', chatgpt: '全能', grok: '锐评', kimi: '重点', qwen: '执行' };
    function botShortTag(bot) {
      if (!bot) return '';
      if (bot.tag && String(bot.tag).trim()) return String(bot.tag).trim().slice(0, 4);
      const b = String(bot.brand || '').toLowerCase();
      return BRAND_SHORT_TAGS[b] || '助手';
    }

    function GroupAvatarImg({ roomId, avatarVersion, size = 28, radius }) {
      const r = radius !== undefined ? radius : Math.round(size * 0.28);
      return h('img', {
        src: `${API}/group-avatar.png?roomId=${encodeURIComponent(roomId)}&v=${avatarVersion || 0}`,
        width: size, height: size, alt: '群头像',
        style: { width: size, height: size, borderRadius: r, objectFit: 'cover', flex: 'none', display: 'block', border: '1px solid var(--dsw-alias-border-l1)', background: '#e8f0ff' },
      });
    }

    // Diff modal for comparing a file's initial snapshot vs current on-disk content
    function FileDiffModal({ roomId, filePath, onClose, Portal }) {
      const [data, setData] = useState(null);
      const [err, setErr] = useState('');
      useEffect(() => {
        let stopped = false;
        fetch(`${API}/file-diff?roomId=${encodeURIComponent(roomId)}&path=${encodeURIComponent(filePath)}`, { credentials: 'same-origin', cache: 'no-store' })
          .then(async (r) => { const j = await r.json(); if (!r.ok || j.ok === false) throw new Error(j.error || '加载失败'); return j; })
          .then((j) => { if (!stopped) setData(j); })
          .catch((e) => { if (!stopped) setErr(e.message); });
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => { stopped = true; window.removeEventListener('keydown', onKey); };
      }, [roomId, filePath]);

      const node = h('div', { className: 'bc-modal-mask', style: { zIndex: 2100 }, onMouseDown: (e) => { if (e.target === e.currentTarget) onClose(); } },
        h('div', { className: 'bc-modal', style: { width: '880px', maxWidth: 'calc(100vw - 40px)', height: '78vh', display: 'flex', flexDirection: 'column' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 } },
            h('strong', { style: { fontSize: 13, wordBreak: 'break-all' } }, `📄 ${filePath}`),
            h('div', { style: { display: 'flex', gap: 8, alignItems: 'center', flex: 'none' } },
              data && h('span', { style: { fontSize: 12 } }, h('span', { style: { color: '#16a34a', marginRight: 8 } }, `+${data.added}`), h('span', { style: { color: 'var(--dsw-alias-state-error-primary, #dc2626)' } }, `-${data.removed}`)),
              h('button', { type: 'button', className: 'bc-btn', onClick: onClose }, '关闭 ✕'),
            ),
          ),
          data && !data.hasSnapshot && h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, '提示：未捕获到写入前快照（记录功能前创建的文件），当前显示相对空文件的对比。'),
          err && h('div', { style: { color: 'var(--dsw-alias-state-error-primary)' } }, err),
          !data && !err && h('div', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 12 } }, '加载中…'),
          data && h('div', { style: { flex: 1, minHeight: 0, overflowY: 'auto', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8, background: 'var(--dsw-alias-bg-base)', fontFamily: 'Consolas, monospace', fontSize: 12, lineHeight: 1.55 } },
            data.lines.map((l, i) => h('div', {
              key: i,
              style: {
                padding: '0 10px', whiteSpace: 'pre-wrap', wordBreak: 'break-all',
                background: l.kind === 'add' ? 'rgba(22,163,74,0.12)' : l.kind === 'del' ? 'rgba(220,38,38,0.12)' : 'transparent',
                color: l.kind === 'add' ? '#15803d' : l.kind === 'del' ? '#b91c1c' : 'var(--dsw-alias-label-primary)',
              },
            }, `${l.kind === 'add' ? '+ ' : l.kind === 'del' ? '- ' : '  '}${l.text}`)),
          ),
        ),
      );
      return Portal ? h(Portal, null, node) : node;
    }

    function GroupModal({ initial, bots, dict, onClose, onSubmit, onDelete, Portal, workRoot, post, fetchSnapshot }) {
      const [name, setName] = useState(initial?.title || '');
      const [projectDir, setProjectDir] = useState(initial?.projectDir || '');
      const [selected, setSelected] = useState(initial?.botIds || []);
      const [maxRounds, setMaxRounds] = useState(String(initial?.maxRounds || 6));
      const [concurrency, setConcurrency] = useState(String(initial?.concurrency || 3));
      const [freeDiscuss, setFreeDiscuss] = useState(Boolean(initial?.freeDiscuss));
      const [localAvatarVersion, setLocalAvatarVersion] = useState(initial?.avatarVersion || 0);

      useEffect(() => {
        const onKey = (e) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [onClose]);

      const toggleBot = (id) => setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);

      return h(Portal, null,
        h('div', { className: 'bc-modal-mask', onMouseDown: (e) => { if (e.target === e.currentTarget) onClose(); } },
          h('div', { className: 'bc-modal', role: 'dialog' },
            h('div', { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' } },
              h('strong', { style: { fontSize: 16 } }, initial ? '群聊设置' : dict.newGroup),
              h('button', { type: 'button', className: 'bc-btn', onClick: onClose }, '✕'),
            ),
            h('div', { className: 'bc-field' },
              h('label', null, dict.groupName),
              h('input', { className: 'bc-input', value: name, onChange: (e) => setName(e.target.value), placeholder: '例如：项目攻坚小队' }),
            ),
            h('div', { className: 'bc-field' },
              h('label', null, '群头像（默认大肥鱼鲸鱼娘）'),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 12 } },
                initial?.id ? h(GroupAvatarImg, { roomId: initial.id, avatarVersion: localAvatarVersion, size: 52, radius: 14 })
                  : h('img', { src: `${API}/group-avatar.png?roomId=__preview__`, width: 52, height: 52, style: { borderRadius: 14, objectFit: 'cover' } }),
                h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } },
                  initial?.id ? h('div', { style: { display: 'flex', gap: 6 } },
                    h('label', { className: 'bc-btn', style: { fontSize: 12, cursor: 'pointer' } },
                      '上传新头像',
                      h('input', {
                        type: 'file', accept: 'image/png,image/jpeg,image/webp', style: { display: 'none' },
                        onChange: (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const rd = new FileReader();
                          rd.onload = async () => {
                            try { await post('group-avatar', { roomId: initial.id, dataUrl: rd.result }); setLocalAvatarVersion((v) => v + 1); await fetchSnapshot?.(); } catch (err) { window.alert(err.message); }
                          };
                          rd.readAsDataURL(f);
                        },
                      }),
                    ),
                    h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 12 }, onClick: async () => { try { await post('group-avatar', { roomId: initial.id, dataUrl: '' }); setLocalAvatarVersion((v) => v + 1); await fetchSnapshot?.(); } catch (err) { window.alert(err.message); } } }, '恢复默认鲸鱼娘'),
                  ) : h('span', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, '新建群自动使用默认鲸鱼娘头像，建好后可在群设置里更换'),
                ),
              ),
            ),
            h('div', { className: 'bc-field' },
              h('label', null, '项目工作目录（群成员共享的干活目录）'),
              h('div', { style: { display: 'flex', gap: 6, marginBottom: 4 } },
                h('button', { type: 'button', className: 'bc-chip', onClick: () => setProjectDir('') }, '独立新目录（默认）'),
                h('button', { type: 'button', className: 'bc-chip', onClick: () => setProjectDir(workRoot ? `${workRoot}${workRoot.endsWith('\\') || workRoot.endsWith('/') ? '' : (workRoot.includes('\\') ? '\\' : '/')}${'shared'}` : 'shared') }, '共用主目录'),
              ),
              h('input', { className: 'bc-input', value: projectDir, onChange: (e) => setProjectDir(e.target.value), placeholder: '留空 = 自动建独立目录；也可填任意本机绝对路径（如 D:\\Projects\\my-app 或 /home/you/proj）' }),
              h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', lineHeight: 1.5 } },
                `留空：每个群自动在默认工作根目录下新建独立子目录（${workRoot || '默认目录'}\\群ID）。想让多个群在同一个项目里干活，就填同一个文件夹路径。`),
            ),
            h('div', { className: 'bc-field' },
              h('label', null, `${dict.members}（已选 ${selected.length} 个）`),
              h('div', { style: { display: 'flex', flexWrap: 'wrap', gap: 8, padding: '4px 0' } },
                bots.map((b) => h('button', {
                  key: b.id, type: 'button',
                  className: 'bc-memchip',
                  style: { cursor: 'pointer', borderColor: selected.includes(b.id) ? 'var(--dsw-alias-brand-primary, #4d6bfe)' : undefined, background: selected.includes(b.id) ? 'color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 14%, transparent)' : undefined },
                  onClick: () => toggleBot(b.id),
                },
                  b.brand !== 'custom' && h('img', { src: `${API}/icon/${b.brand}.svg`, width: 16, height: 16, alt: '' }),
                  b.name,
                )),
              ),
            ),
            h('div', { style: { display: 'flex', gap: 14, alignItems: 'center', flexWrap: 'wrap' } },
              h('label', { className: 'bc-switch' },
                h('input', { type: 'checkbox', checked: freeDiscuss, onChange: (e) => setFreeDiscuss(e.target.checked) }),
                h('span', null, dict.freeDiscuss),
              ),
              h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 } },
                '同时发言数',
                h('select', { className: 'bc-select', style: { width: 64, padding: '4px 6px' }, value: concurrency, onChange: (e) => setConcurrency(e.target.value) },
                  ['1', '2', '3', '4', '5', '6'].map((n) => h('option', { key: n, value: n }, n)),
                ),
              ),
              h('label', { style: { display: 'flex', alignItems: 'center', gap: 6, fontSize: 12 } },
                '接力条数',
                h('input', { type: 'text', inputMode: 'numeric', className: 'bc-input', style: { width: 56 }, value: maxRounds, onChange: (e) => setMaxRounds(e.target.value.replace(/[^0-9]/g, '').slice(0, 2)) }),
              ),
            ),
            h('div', { style: { display: 'flex', justifyContent: 'space-between', marginTop: 4 } },
              initial && onDelete
                ? h('button', { type: 'button', className: 'bc-btn', 'data-danger': 'true', title: '解散群聊（不会删除磁盘文件）', onClick: () => onDelete(initial.id) }, '解散群聊（保留项目文件）')
                : h('span'),
              h('div', { style: { display: 'flex', gap: 8 } },
                h('button', { type: 'button', className: 'bc-btn', onClick: onClose }, dict.cancel),
                h('button', {
                  type: 'button', className: 'bc-btn', 'data-primary': 'true',
                  onClick: () => {
                    const mr = Math.max(2, Math.min(20, Number(maxRounds) || 6));
                    const conc = Math.max(1, Math.min(6, Number(concurrency) || 3));
                    onSubmit({ name: name.trim() || dict.newGroup, projectDir: projectDir.trim(), botIds: selected, maxRounds: mr, concurrency: conc, freeDiscuss });
                  },
                }, initial ? dict.save : dict.create),
              ),
            ),
          ),
        ),
      );
    }

    // Top-right capsule pill for background jobs (jobs started by bots in this group), popover on click with live output tail.
    function JobsPill({ roomId, Portal }) {
      const [mounted, setMounted] = useState(false); // keeps node in DOM during exit transition
      const [expanded, setExpanded] = useState(false); // drives CSS transition state
      const closeTimerRef = useRef(null);
      const pillWrapRef = useRef(null);
      const [anchor, setAnchor] = useState({ top: 70, left: 0 });
      const [jobs, setJobs] = useState([]);
      const [arming, setArming] = useState('');
      const [loaded, setLoaded] = useState(false);
      const open = mounted && expanded;

      const syncAnchor = useCallback(() => {
        const el = pillWrapRef.current;
        if (!el || typeof el.getBoundingClientRect !== 'function') return;
        const r = el.getBoundingClientRect();
        const vw = typeof window !== 'undefined' ? (window.innerWidth || 1200) : 1200;
        // Anchor right-aligned under the capsule, clamped inside viewport (width 276px)
        const left = Math.max(12, Math.min(vw - 288, r.right - 276));
        setAnchor({ top: r.bottom + 8, left });
      }, []);

      const openSmooth = () => {
        if (closeTimerRef.current) { clearTimeout(closeTimerRef.current); closeTimerRef.current = null; }
        syncAnchor();
        setMounted(true);
        requestAnimationFrame(() => requestAnimationFrame(() => { syncAnchor(); setExpanded(true); }));
      };
      const closeSmooth = () => {
        setExpanded(false);
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        closeTimerRef.current = setTimeout(() => setMounted(false), 230);
      };
      const toggleSmooth = () => { if (open) closeSmooth(); else openSmooth(); };

      useEffect(() => () => { if (closeTimerRef.current) clearTimeout(closeTimerRef.current); }, []);
      useEffect(() => { setJobs([]); setMounted(false); setExpanded(false); setLoaded(false); }, [roomId]);

      useEffect(() => {
        let stopped = false;
        const load = async () => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          try {
            const r = await fetch(`${API}/jobs?roomId=${encodeURIComponent(roomId)}`, { credentials: 'same-origin', cache: 'no-store' });
            if (!r.ok) return;
            const j = await r.json();
            if (!stopped && Array.isArray(j.jobs)) { setJobs(j.jobs); setLoaded(true); }
          } catch { /* ignore */ }
        };
        load();
        const timer = setInterval(load, open ? 2000 : 6000);
        return () => { stopped = true; clearInterval(timer); };
      }, [roomId, open]);

      useEffect(() => {
        if (!mounted) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') closeSmooth(); };
        window.addEventListener('keydown', onKey);
        window.addEventListener('resize', syncAnchor);
        window.addEventListener('scroll', syncAnchor, true);
        return () => {
          window.removeEventListener('keydown', onKey);
          window.removeEventListener('resize', syncAnchor);
          window.removeEventListener('scroll', syncAnchor, true);
        };
      }, [mounted, syncAnchor]);

      const running = jobs.filter((j) => j.status === 'running').length;
      const killJob = async (jobId) => {
        if (arming !== jobId) {
          setArming(jobId);
          setTimeout(() => setArming((cur) => (cur === jobId ? '' : cur)), 3000);
          return;
        }
        setArming('');
        try {
          await fetch(`${API}/jobs-kill`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ roomId, jobId }) });
          const r = await fetch(`${API}/jobs?roomId=${encodeURIComponent(roomId)}`, { credentials: 'same-origin', cache: 'no-store' });
          const j = await r.json().catch(() => ({}));
          if (j.jobs) setJobs(j.jobs);
        } catch { /* ignore */ }
      };

      const pillNode = h('button', {
        type: 'button',
        onClick: toggleSmooth,
        title: '查看群成员启动的后台任务',
        style: {
          display: 'inline-flex', alignItems: 'center', gap: 5, height: 25, padding: '0 10px', borderRadius: 999, cursor: 'pointer', fontSize: 11.5, fontWeight: 500,
          transition: 'background 160ms ease, border-color 160ms ease, color 160ms ease',
          border: running > 0 ? '1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 55%, transparent)' : '1px solid var(--dsw-alias-border-l2)',
          background: open ? 'var(--dsw-alias-bg-layer-2)' : (running > 0 ? 'color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 10%, transparent)' : 'var(--dsw-alias-bg-layer-1)'),
          color: running > 0 ? 'var(--dsw-alias-brand-primary, #4d6bfe)' : 'var(--dsw-alias-label-secondary)',
        },
      },
        running > 0 ? h('span', { className: 'bc-live-dot' }) : h('span', { style: { fontSize: 11 } }, '☰'),
        h('span', null, running > 0 ? `后台 ${running}` : '后台任务'),
        h('span', { style: { fontSize: 9, opacity: .7, transition: 'transform 200ms ease', transform: expanded ? 'rotate(180deg)' : 'rotate(0deg)' } }, '▾'),
      );

      // Floating solid drawer anchored precisely below the capsule via Portal (escapes animated bubble stacking contexts)
      const popContent = h('div', {
        className: 'bc-jobs-pop',
        style: {
          position: 'fixed',
          top: `${anchor.top}px`,
          left: `${anchor.left}px`,
          width: '276px',
          maxWidth: '76vw',
          maxHeight: expanded ? '320px' : '0px',
          overflow: 'hidden',
          opacity: expanded ? 1 : 0,
          transform: expanded ? 'translateY(0) scale(1)' : 'translateY(-6px) scale(0.98)',
          transformOrigin: 'top right',
          transition: 'max-height 230ms cubic-bezier(.2,.8,.2,1), opacity 200ms ease, transform 230ms cubic-bezier(.2,.8,.2,1)',
          pointerEvents: expanded ? 'auto' : 'none',
          background: 'var(--dsw-alias-bg-layer-1, #ffffff)',
          backgroundColor: 'var(--dsw-alias-bg-layer-1, #ffffff)',
          border: expanded ? '1px solid var(--dsw-alias-border-l2)' : '1px solid transparent',
          borderRadius: '12px',
          boxShadow: '0 12px 32px rgba(0,0,0,0.18), 0 2px 8px rgba(0,0,0,0.08)',
          padding: expanded ? '8px' : '0 8px',
          zIndex: 2000,
        },
      },
        loaded && jobs.length === 0 && h('div', { style: { fontSize: '11.5px', color: 'var(--dsw-alias-label-secondary)', padding: '6px 4px', textAlign: 'center' } },
          '暂无后台运行的任务',
        ),
        jobs.map((j) => {
          const isRun = j.status === 'running';
          return h('div', { key: j.id, style: { borderBottom: '1px solid var(--dsw-alias-border-l1)', padding: '6px 4px', background: 'transparent' } },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' } },
              h('div', { style: { minWidth: 0, flex: 1 } },
                h('div', { style: { fontSize: '11.5px', fontWeight: 500, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }, title: j.label }, j.label || j.id),
                h('div', { style: { fontSize: '10px', color: isRun ? 'var(--dsw-alias-brand-primary)' : 'var(--dsw-alias-label-secondary)' } }, `${j.botName || 'Bot'} · ${isRun ? '运行中' : '已结束'}`),
              ),
              isRun && h('button', { type: 'button', className: 'bc-btn', 'data-danger': 'true', style: { padding: '1px 7px', fontSize: '10.5px', flex: 'none' }, onClick: (e) => { e.stopPropagation(); killJob(j.id); } }, arming === j.id ? '确认停?' : '停止'),
            ),
            j.outputTail && isRun && h('div', { style: { marginTop: '4px', fontSize: '10px', color: 'var(--dsw-alias-label-secondary)', fontFamily: 'monospace', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }, title: j.outputTail }, j.outputTail.trim().split('\n').pop() || ''),
          );
        }),
      );

      return h('div', { ref: pillWrapRef, style: { position: 'relative', display: 'inline-flex' } },
        pillNode,
        mounted && popContent ? (Portal ? h(Portal, null, popContent) : popContent) : null,
      );
    }

    // Full project workbench view: task board (todo/doing/done), produced files, brief & notes, export Markdown.
    function ProjectWorkbench({ room, bots, post, fetchSnapshot, Portal }) {
      const [newTask, setNewTask] = useState('');
      const [exportMsg, setExportMsg] = useState('');
      const [dragOverCol, setDragOverCol] = useState('');
      const [dragTaskId, setDragTaskId] = useState('');
      const [diffPath, setDiffPath] = useState('');
      const tasks = room.tasks || [];
      const files = room.files || [];
      const botName = (id) => (bots.find((b) => b.id === id) || {}).name || '未指派';
      const cols = [
        { status: 'todo', label: '待办', icon: '⏳' },
        { status: 'doing', label: '进行中', icon: '⚡' },
        { status: 'done', label: '已完成', icon: '✅' },
      ];
      const moveTask = (taskId, status) => {
        if (!taskId || !status) return;
        post('task-update', { roomId: room.id, taskId, status }).then(fetchSnapshot).catch(() => {});
      };
      return h('div', { style: { flex: 1, overflowY: 'auto', padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: 16 } },
        h('div', { className: 'bc-card-box', style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 12, padding: 14, background: 'var(--dsw-alias-bg-layer-1)' } },
          h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 } },
            h('strong', null, '📋 项目简报与前情提要'),
            h('button', { type: 'button', className: 'bc-btn', onClick: async () => {
              try { const j = await post('export-md', { roomId: room.id }); setExportMsg('已导出到：' + j.file); fetchSnapshot(); } catch (e) { setExportMsg('导出失败：' + e.message); }
            } }, '⬇ 导出群聊纪要到项目目录'),
          ),
          exportMsg && h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-brand-primary)', marginBottom: 6 } }, exportMsg),
          h('textarea', { className: 'bc-textarea', rows: 2, placeholder: '项目简报（长期目标/背景，自动作为所有成员共享上下文，失焦自动保存）', defaultValue: room.projectBrief || '', onBlur: (e) => { if (e.target.value !== (room.projectBrief || '')) post('group-update', { id: room.id, projectBrief: e.target.value }).then(fetchSnapshot).catch(() => {}); } }),
          room.notes && h('div', { style: { marginTop: 8, fontSize: 12, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap' } }, `🧠 自动压缩前情提要：${room.notes}`),
        ),
        h('div', null,
          h('div', { style: { display: 'flex', justifyContent: 'space-between', marginBottom: 8 } },
            h('strong', null, `🎯 任务看板（${tasks.filter((t) => t.status === 'done').length}/${tasks.length} 完成）`),
            h('span', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, '拖动卡片即可换列，也可点击推进按钮'),
          ),
          h('div', { style: { display: 'flex', gap: 8, marginBottom: 10 } },
            h('input', { className: 'bc-input', placeholder: '手动添加一项任务…', value: newTask, onChange: (e) => setNewTask(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && newTask.trim()) { post('task-add', { roomId: room.id, title: newTask.trim() }).then(() => { setNewTask(''); fetchSnapshot(); }); } } }),
            h('button', { type: 'button', className: 'bc-btn', 'data-primary': 'true', disabled: !newTask.trim(), onClick: () => post('task-add', { roomId: room.id, title: newTask.trim() }).then(() => { setNewTask(''); fetchSnapshot(); }) }, '+ 添加'),
          ),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 } },
            cols.map((col) => h('div', {
              key: col.status,
              onDragOver: (e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; if (dragOverCol !== col.status) setDragOverCol(col.status); },
              onDragLeave: () => { if (dragOverCol === col.status) setDragOverCol(''); },
              onDrop: (e) => {
                e.preventDefault();
                const tid = e.dataTransfer.getData('text/plain') || dragTaskId;
                setDragOverCol(''); setDragTaskId('');
                moveTask(tid, col.status);
              },
              style: {
                border: dragOverCol === col.status ? '2px solid var(--dsw-alias-brand-primary, #4d6bfe)' : '1px solid var(--dsw-alias-border-l1)',
                borderRadius: 10, padding: 10, background: dragOverCol === col.status ? 'color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 8%, var(--dsw-alias-bg-layer-2))' : 'var(--dsw-alias-bg-layer-2)',
                minHeight: 140, transition: 'background 150ms ease, border-color 150ms ease',
              },
            },
              h('div', { style: { fontWeight: 600, fontSize: 12.5, marginBottom: 8 } }, `${col.icon} ${col.label} (${tasks.filter((t) => t.status === col.status).length})`),
              tasks.filter((t) => t.status === col.status).map((t) => h('div', {
                key: t.id,
                draggable: true,
                onDragStart: (e) => { setDragTaskId(t.id); try { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move'; } catch { /* ignore */ } },
                onDragEnd: () => { setDragTaskId(''); setDragOverCol(''); },
                style: { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8, padding: '8px 10px', marginBottom: 8, fontSize: 12, cursor: 'grab', opacity: dragTaskId === t.id ? .5 : 1 },
              },
                h('div', { style: { marginBottom: 6, lineHeight: 1.45 } }, t.title),
                h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
                  h('span', null, `👤 ${botName(t.assigneeBotId)}`),
                  h('div', { style: { display: 'flex', gap: 4 } },
                    col.status !== 'todo' && h('button', { type: 'button', className: 'bc-chip', style: { fontSize: 10, padding: '0 6px' }, onClick: () => moveTask(t.id, col.status === 'done' ? 'doing' : 'todo') }, '◀ 退回'),
                    col.status !== 'done' && h('button', { type: 'button', className: 'bc-chip', style: { fontSize: 10, padding: '0 6px' }, onClick: () => moveTask(t.id, col.status === 'todo' ? 'doing' : 'done') }, '推进 ▶'),
                  ),
                ),
              )),
            )),
          ),
        ),
        h('div', null,
          h('strong', { style: { display: 'block', marginBottom: 4 } }, `📁 本群产出与修改的文件（${files.length}）`),
          h('div', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', marginBottom: 8 } }, '点击「查看 Diff」可对比文件首次记录前后的代码变化'),
          files.length === 0 ? h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, 'Bot 们还没有在项目目录里写入文件') :
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } }, files.map((f) => h('div', { key: f.path, style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8, padding: '8px 10px', fontSize: 12, background: 'var(--dsw-alias-bg-layer-1)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 } },
              h('span', { style: { fontFamily: '"Microsoft YaHei", "SimHei", "PingFang SC", sans-serif', fontWeight: 700, fontSize: 13, letterSpacing: '0.2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1, color: 'var(--dsw-alias-label-primary)' }, title: f.path }, f.path),
              h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flex: 'none' } },
                h('button', { type: 'button', className: 'bc-chip', style: { fontSize: 11 }, onClick: () => setDiffPath(f.path) }, '查看 Diff'),
                h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 11 } }, `${f.count} 次 · ${botName(f.lastBotId)}`),
              ),
            ))),
        ),
        diffPath && h(FileDiffModal, { roomId: room.id, filePath: diffPath, onClose: () => setDiffPath(''), Portal }),
      );
    }

    // Compact auto-growing pill composer with context & speed footer strip
    const PROMPT_TEMPLATES = [
      { label: '头脑风暴', text: '大家头脑风暴一下这个方向的可行方案，各自说说自己的思路：' },
      { label: '帮我审代码', text: '@Claude 帮忙审查一下当前项目里的代码质量、潜在 bug 和风险点' },
      { label: '拆活分工', text: 'DeepSeek 你牵头把这个目标拆成具体分工任务并派给合适的队友：' },
      { label: '继续推进', text: '接着上次的进度继续往下做，各自负责好自己那一块' },
      { label: '总结进度', text: '大家各自汇报一下目前进展、已完成的内容和遇到的卡点' },
    ];

    function readFileAsEntry(file) {
      return new Promise((resolve) => {
        const isImage = /^image\//i.test(file.type || '');
        const rd = new FileReader();
        rd.onload = () => {
          if (isImage) resolve({ name: file.name || `image-${Date.now()}.png`, type: file.type, dataUrl: String(rd.result || ''), content: '' });
          else resolve({ name: file.name || 'file.txt', type: file.type || 'text/plain', content: String(rd.result || '').slice(0, 80000), dataUrl: '' });
        };
        rd.onerror = () => resolve(null);
        if (isImage) rd.readAsDataURL(file);
        else rd.readAsText(file);
      });
    }

    function CompactComposer({ activeRoom, input, onInputChange, onSend, onStop, isBusy, mentionCandidates, onInsertMention, onCloseMention, dict, attachments = [], onAddAttachments, onRemoveAttachment }) {
      const taRef = useRef(null);
      const fileInputRef = useRef(null);
      const [mentionIdx, setMentionIdx] = useState(0);
      const handleFiles = async (fileList) => {
        if (!fileList || !fileList.length || !onAddAttachments) return;
        const arr = Array.from(fileList).slice(0, 6);
        const entries = (await Promise.all(arr.map(readFileAsEntry))).filter(Boolean);
        if (entries.length) onAddAttachments(entries);
      };
      useEffect(() => { setMentionIdx(0); }, [activeRoom?.id, (mentionCandidates || []).length]);
      const hasMentions = Array.isArray(mentionCandidates) && mentionCandidates.length > 0;
      useEffect(() => {
        const el = taRef.current;
        if (!el) return;
        el.style.height = '30px';
        const next = Math.min(160, Math.max(30, el.scrollHeight || 30));
        el.style.height = `${next}px`;
      }, [input, activeRoom?.id]);

      const metrics = computeRoomMetrics(activeRoom);
      const drafts = activeRoom?.drafts || [];
      let ctxTok = metrics.ctxTok;
      let ctxEstimated = metrics.ctxEstimated;
      let speed = metrics.lastSpeed;
      let speedLive = false;
      if (drafts.length > 0) {
        // Live running estimate from streamed draft characters
        let liveChars = 0;
        for (const d of drafts) liveChars += String(d.text || '').length + String(d.reasoning || '').length;
        const liveTok = Math.round(liveChars / 2.2);
        if (liveTok > ctxTok || ctxEstimated) { ctxTok = Math.max(ctxTok, liveTok); ctxEstimated = true; }
      }
      if (isBusy && speed === null) { speedLive = true; }

      const multiLine = String(input || '').includes('\n') || String(input || '').length > 64;
      const pillRadius = multiLine ? '20px' : '999px';

      return h('div', { className: 'bc-composer' },
        hasMentions && h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6, paddingLeft: 4, alignItems: 'center' } },
          mentionCandidates.map((b, i) => h('button', {
            key: b.id, type: 'button', className: 'bc-chip',
            'data-on': i === mentionIdx ? 'true' : undefined,
            onMouseEnter: () => setMentionIdx(i),
            onClick: () => onInsertMention(b),
          }, `@ ${b.name}`)),
          h('span', { style: { fontSize: 10.5, color: 'var(--dsw-alias-label-secondary)' } }, '↑↓ 选择 · Tab 补全'),
        ),
        attachments.length > 0 && h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6, paddingLeft: 4 } },
          attachments.map((f, i) => h('div', { key: `${f.name}-${i}`, style: { display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 7px', borderRadius: 8, background: 'var(--dsw-alias-bg-layer-2)', border: '1px solid var(--dsw-alias-border-l2)', fontSize: 11.5, maxWidth: 220 } },
            f.dataUrl ? h('img', { src: f.dataUrl, alt: f.name, style: { width: 28, height: 28, objectFit: 'cover', borderRadius: 4 } }) : h('span', null, '📄'),
            h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, f.name),
            h('button', { type: 'button', onClick: () => onRemoveAttachment && onRemoveAttachment(i), style: { border: 'none', background: 'transparent', cursor: 'pointer', color: 'var(--dsw-alias-label-secondary)', fontSize: 12, padding: 0 } }, '✕'),
          )),
        ),
        h('div', { className: 'bc-composer-pill', style: { borderRadius: pillRadius } },
          h('input', { ref: fileInputRef, type: 'file', multiple: true, accept: 'image/*,.txt,.md,.js,.ts,.tsx,.jsx,.py,.json,.html,.css,.log,.yml,.yaml,.xml,.sh,.java,.c,.cpp,.go,.rs', style: { display: 'none' }, onChange: (e) => { handleFiles(e.target.files); e.target.value = ''; } }),
          h('button', {
            type: 'button', title: '上传图片或文本/代码文件（也可直接 Ctrl+V 粘贴截图）', 'aria-label': '添加附件',
            onClick: () => fileInputRef.current && fileInputRef.current.click(),
            style: { width: 30, height: 30, borderRadius: '50%', border: 'none', background: 'transparent', color: 'var(--dsw-alias-label-secondary)', cursor: 'pointer', flex: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' },
          }, h('svg', { width: 17, height: 17, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48' }))),
          h('textarea', {
            ref: taRef,
            className: 'bc-composer-input',
            onPaste: (e) => {
              const items = e.clipboardData?.items;
              if (!items) return;
              const files = [];
              for (const it of items) {
                if (it.kind === 'file') { const f = it.getAsFile(); if (f) files.push(f); }
              }
              if (files.length) { e.preventDefault(); handleFiles(files); }
            },
            rows: 1,
            placeholder: activeRoom.type === 'group' ? '说点什么… 输入 @ 选择要回复的 Bot' : `对 ${activeRoom.title} 说点什么…`,
            value: input,
            onChange: (e) => onInputChange(e.target.value),
            onKeyDown: (e) => {
              if (hasMentions) {
                if (e.key === 'ArrowDown') { e.preventDefault(); setMentionIdx((i) => (i + 1) % mentionCandidates.length); return; }
                if (e.key === 'ArrowUp') { e.preventDefault(); setMentionIdx((i) => (i - 1 + mentionCandidates.length) % mentionCandidates.length); return; }
                if (e.key === 'Tab') { e.preventDefault(); onInsertMention(mentionCandidates[mentionIdx] || mentionCandidates[0]); return; }
                if (e.key === 'Escape') { e.preventDefault(); if (onCloseMention) onCloseMention(); return; }
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
                  // Enter selects highlighted mention only when input ends with an active @query (not already chosen)
                  const m = String(input || '').match(/@([^\s@]*)$/);
                  if (m && !m[1].includes('@') && input.trim().endsWith('@' + m[1]) && m[1].length < 16) {
                    const cands = mentionCandidates;
                    const sel = cands[mentionIdx] || cands[0];
                    if (sel) {
                      const prefix = input.slice(0, input.length - m[0].length);
                      onInsertMention(sel);
                      e.preventDefault();
                      return;
                    }
                  }
                }
              }
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent?.isComposing) {
                e.preventDefault();
                onSend();
              }
            },
          }),
          isBusy
            ? h('button', {
                type: 'button', className: 'bc-composer-send', title: `停止本轮（${dict.stop}）`, 'aria-label': '停止生成',
                style: { background: 'var(--dsw-alias-state-error-primary, #dc2626)' },
                onClick: onStop,
              }, h('span', { style: { width: 10, height: 10, borderRadius: 2, background: '#fff', display: 'block' } }))
            : h('button', {
                type: 'button', className: 'bc-composer-send', title: dict.send, 'aria-label': dict.send, disabled: !input.trim() && !attachments.length,
                onClick: onSend,
              }, h('svg', { width: 16, height: 16, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.2, strokeLinecap: 'round', strokeLinejoin: 'round' }, h('path', { d: 'M12 19V5M5 12l7-7 7 7' }))),
        ),
        h('div', { className: 'bc-composer-meta' },
          h('div', { className: 'bc-composer-meta-left' },
            h('span', { className: 'bc-metric-item', title: '当前会话上下文占用（最近一次模型调用的输入+输出 token；≈ 表示按文字估算）' },
              h('span', { style: { opacity: .75 } }, '上下文'),
              h('strong', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, `${ctxEstimated ? '≈' : ''}${formatTok(ctxTok)}`),
              h('span', { style: { opacity: .6, fontSize: 10 } }, 'tok'),
            ),
            h('span', { className: 'bc-metric-item', title: '生成速度（tokens / 秒；基于最近一次 Bot 回复统计）' },
              h('span', { style: { opacity: .75 } }, '速度'),
              speed !== null
                ? h(React.Fragment, null,
                    h('strong', { style: { fontWeight: 600, color: 'var(--dsw-alias-label-primary)' } }, speed.toFixed(1)),
                    h('span', { style: { opacity: .6, fontSize: 10 } }, 'tok/s'),
                  )
                : h('span', { style: { opacity: .6 } }, isBusy ? '生成中…' : '—'),
            ),
            activeRoomMembersModelLabel(activeRoom),
          ),
          h('span', { style: { opacity: .65, fontSize: 10.5 } }, 'Enter 发送 · Shift+Enter 换行 · 可粘贴图片'),
        ),
        h('div', { style: { display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center', padding: '5px 6px 0' } },
          h('span', { className: 'bc-tpl-label', style: { fontSize: 10.5, color: 'var(--dsw-alias-label-secondary)', marginRight: 2 } }, '常用模板'),
          PROMPT_TEMPLATES.map((t) => h('button', {
            key: t.label, type: 'button', className: 'bc-chip bc-tpl-chip', title: t.text,
            style: { fontSize: 10.5, padding: '1px 8px', opacity: .85 },
            onClick: () => onInputChange(input.trim() ? `${input.trim()} ${t.text}` : t.text),
          }, t.label)),
        ),
      );
    }

    function activeRoomMembersModelLabel(activeRoom) { return null; }

    function BotCrewApp({ ctx, locale, dict, Portal, iconUrl }) {
      const [bots, setBots] = useState([]);
      const [rooms, setRooms] = useState([]);
      const [models, setModels] = useState([]);
      const [activeRoomId, setActiveRoomId] = useState(() => readLastActiveRoomId());
      const [connected, setConnected] = useState(true);
      const [input, setInput] = useState('');
      const [mentionIds, setMentionIds] = useState([]);
      const [mentionQuery, setMentionQuery] = useState(null); // non-null when @ popup open
      const [busyRooms, setBusyRooms] = useState({});
      const [modal, setModal] = useState(null); // only for group create/edit modal
      const [viewTab, setViewTab] = useState('chat'); // 'chat' | 'workbench' | 'office'
      const [editingBotId, setEditingBotId] = useState(null); // null (closed) | '__new__' | bot.id
      const [botDrafts, setBotDrafts] = useState({}); // { [bot.id]: draft } — strictly isolated per bot!
      // Sidebar UI state — APPENDED after existing hooks to keep hook indices stable
      const [sideCollapsed, setSideCollapsed] = useState(() => readSidePref('bot-crew:sideCollapsed', '0') === '1');
      const [sideWidth, setSideWidth] = useState(() => clampSideWidth(readSidePref('bot-crew:sideWidth', String(SIDE_DEFAULT_WIDTH))));
      const [botsOpen, setBotsOpen] = useState(() => readSidePref('bot-crew:botsOpen', '1') !== '0');
      const [groupsOpen, setGroupsOpen] = useState(() => readSidePref('bot-crew:groupsOpen', '1') !== '0');
      const [sideQuery, setSideQuery] = useState('');
      const [draggingSide, setDraggingSide] = useState(false);
      const [workRoot, setWorkRoot] = useState('');
      const [panelTitle, setPanelTitle] = useState(() => readSidePref('bot-crew:panelTitle', '') || 'Bot 群聊');
      const savePanelTitle = (name) => { setPanelTitle(name); writeSidePref('bot-crew:panelTitle', name); };
      const [pendingAttachments, setPendingAttachments] = useState([]);
      useEffect(() => { setPendingAttachments([]); setMentionIds([]); }, [activeRoomId]);
      // Appended hooks — never shift existing indices
      const [msgSearchOpen, setMsgSearchOpen] = useState(false);
      const [msgSearchQuery, setMsgSearchQuery] = useState('');
      const [msgSearchIdx, setMsgSearchIdx] = useState(0);


      // Per-room draft text persistence (kept in localStorage so refresh or switching rooms never loses half-typed text)
      useEffect(() => {
        const saved = activeRoomId ? readSidePref(`bot-crew:draft:${activeRoomId}`, '') : '';
        setInput(saved || '');
        setMentionQuery(null);
      }, [activeRoomId]);
      useEffect(() => {
        if (!activeRoomId) return;
        if (input) writeSidePref(`bot-crew:draft:${activeRoomId}`, input);
        else { try { window.localStorage?.removeItem(`bot-crew:draft:${activeRoomId}`); } catch { /* ignore */ } }
      }, [input, activeRoomId]);
      useEffect(() => { setMsgSearchIdx(0); setMsgSearchQuery(''); }, [activeRoomId]);

      const toggleSideCollapsed = useCallback((next) => {
        setSideCollapsed((prev) => {
          const val = typeof next === 'boolean' ? next : !prev;
          writeSidePref('bot-crew:sideCollapsed', val ? '1' : '0');
          return val;
        });
      }, []);

      const toggleBotsOpen = useCallback(() => {
        setBotsOpen((prev) => { const v = !prev; writeSidePref('bot-crew:botsOpen', v ? '1' : '0'); return v; });
      }, []);
      const toggleGroupsOpen = useCallback(() => {
        setGroupsOpen((prev) => { const v = !prev; writeSidePref('bot-crew:groupsOpen', v ? '1' : '0'); return v; });
      }, []);

      // Drag-resize sidebar width (persisted, clamped 200..460px, Esc cancels to starting width)
      const dragCleanupRef = useRef(null);
      useEffect(() => () => { if (dragCleanupRef.current) dragCleanupRef.current(); }, []);

      const startSideDrag = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const startX = e.clientX;
        const startW = sideWidth;
        let lastW = startW;
        setDraggingSide(true);
        const onMove = (ev) => {
          lastW = clampSideWidth(startW + (ev.clientX - startX));
          setSideWidth(lastW);
          writeSidePref('bot-crew:sideWidth', lastW);
        };
        const cleanup = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          window.removeEventListener('keydown', onKey, true);
          dragCleanupRef.current = null;
          setDraggingSide(false);
        };
        const onUp = () => { writeSidePref('bot-crew:sideWidth', lastW); cleanup(); };
        const onKey = (ev) => { if (ev.key === 'Escape') { setSideWidth(startW); writeSidePref('bot-crew:sideWidth', startW); cleanup(); } };
        dragCleanupRef.current = cleanup;
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
        window.addEventListener('keydown', onKey, true);
      };

      const resetSideWidth = () => {
        setSideWidth(SIDE_DEFAULT_WIDTH);
        writeSidePref('bot-crew:sideWidth', SIDE_DEFAULT_WIDTH);
      };

      const activeRoom = useMemo(() => rooms.find((r) => r.id === activeRoomId) || null, [rooms, activeRoomId]);

      const post = useCallback(async (endpoint, body) => {
        const r = await fetch(`${API}/${endpoint}`, {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body || {}),
        });
        const j = await r.json().catch(() => ({}));
        if (!r.ok || j.ok === false) throw new Error(j.error || `HTTP ${r.status}`);
        return j;
      }, []);

      const fetchSnapshot = useCallback(async () => {
        const r = await fetch(`${API}/snapshot`, { credentials: 'same-origin', cache: 'no-store' });
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const j = await r.json();
        if (j.workRoot) setWorkRoot(j.workRoot);
        if (j.bots) setBots(j.bots);
        if (j.rooms) {
          setRooms((prev) => pureHelpers.mergeRoomsKeepingDrafts(prev, j.rooms));
          const busyNow = {};
          for (const r of j.rooms) if (r.busy) busyNow[r.id] = true;
          setBusyRooms(busyNow);
        }
        setConnected(true);
      }, []);

      // Load snapshot + model catalog + SSE subscription (mounted ONLY while panel is open!)
      useEffect(() => {
        let stopped = false;
        let es = null;
        let retry = null;

        fetchSnapshot().catch(() => { if (!stopped) setConnected(false); });
        fetch(`${API}/models`, { credentials: 'same-origin', cache: 'no-store' })
          .then((r) => (r.ok ? r.json() : { models: [] }))
          .then((j) => { if (!stopped && Array.isArray(j.models)) setModels(j.models); })
          .catch(() => {});

        const connect = () => {
          if (stopped || typeof EventSource === 'undefined') return;
          try {
            es = new EventSource(`${API}/events`, { withCredentials: true });
            es.addEventListener('snapshot', (ev) => {
              try { const j = JSON.parse(ev.data); setBots(j.bots || []); setRooms((prev) => pureHelpers.mergeRoomsKeepingDrafts(prev, j.rooms || [])); setConnected(true); } catch { /* ignore */ }
            });
            es.addEventListener('update', (ev) => {
              try {
                const j = JSON.parse(ev.data);
                if (j.bots) setBots(j.bots);
                if (j.metaOnly) {
                  setRooms((prev) => pureHelpers.mergeIncrementalRooms(prev, j));
                } else {
                  setRooms((prev) => pureHelpers.mergeRoomsKeepingDrafts(prev, j.rooms || []));
                }
                if (Array.isArray(j.rooms)) {
                  setBusyRooms((prevBusy) => {
                    // Keep only currently busy rooms from authoritative update (prevents stuck Stop button)
                    const next = {};
                    for (const r of j.rooms) if (r.busy) next[r.id] = true;
                    return next;
                  });
                }
                setConnected(true);
              } catch { /* ignore */ }
            });
            es.addEventListener('drafts', (ev) => {
              try {
                const data = JSON.parse(ev.data);
                setRooms((prev) => pureHelpers.applyDraftsFrame(prev, data).rooms);
                setBusyRooms((prev) => {
                  const next = { ...prev };
                  // Update only keys mentioned in this frame's explicit empty-draft rooms OR busy list
                  // Simplest: clear busy flags for rooms with empty drafts and not busyIds
                  for (const id of Object.keys(next)) { if (!(data?.busyIds || []).includes(id)) delete next[id]; }
                  for (const id of data?.busyIds || []) next[id] = true;
                  // Clear busy for rooms that got an explicit empty drafts array in items (they just finished)
                  for (const it of (data?.items || [])) {
                    if (Array.isArray(it.drafts) && it.drafts.length === 0) delete next[it.roomId];
                  }
                  return next;
                });
              } catch { /* ignore */ }
            });
            es.addEventListener('roomWorkbench', (ev) => {
              try { const j = JSON.parse(ev.data); setRooms((prev) => pureHelpers.mergeWorkbenchUpdates(prev, j.rooms)); } catch { /* ignore */ }
            });
            es.onopen = () => { if (!stopped) setConnected(true); };
            es.onerror = () => {
              try { es.close(); } catch { /* ignore */ }
              if (!stopped) {
                setConnected(false);
                retry = setTimeout(connect, 3000);
              }
            };
          } catch { /* ignore */ }
        };
        connect();

        // Fallback polling every 8s in case SSE is blocked (no rapid timers)
        const poll = setInterval(() => {
          if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
          fetchSnapshot().catch(() => {});
        }, 8000);

        return () => {
          stopped = true;
          try { es && es.close(); } catch { /* ignore */ }
          if (retry) clearTimeout(retry);
          clearInterval(poll);
        };
      }, [fetchSnapshot]);

      // Persist last opened chat window (group or DM) across panel closes / refreshes
      useEffect(() => {
        writeLastActiveRoomId(activeRoomId);
      }, [activeRoomId]);

      // Validate restored activeRoomId once rooms actually arrive; never wipe before initial snapshot loads
      useEffect(() => {
        if (!activeRoomId) return;
        if (rooms.length > 0 && !rooms.some((r) => r.id === activeRoomId)) setActiveRoomId(null);
      }, [rooms, activeRoomId]);

      const botMap = useMemo(() => {
        const m = {};
        for (const b of bots) m[b.id] = b;
        return m;
      }, [bots]);

      const openDm = async (botId) => {
        try {
          const j = await post('direct', { botId });
          if (j.room) {
            setRooms((prev) => {
              const exists = prev.some((r) => r.id === j.room.id);
              return exists ? prev.map((r) => (r.id === j.room.id ? j.room : r)) : [...prev, j.room];
            });
            setActiveRoomId(j.room.id);
          }
        } catch { /* ignore */ }
      };

      const sendCurrent = async () => {
        const text = input.trim();
        if ((!text && !pendingAttachments.length) || !activeRoom) return;
        const roomId = activeRoom.id;
        const filesToSend = pendingAttachments;
        setInput('');
        setPendingAttachments([]);
        setMentionQuery(null);
        setMentionIds([]);
        // Derive mention ids from actual text @names in the message so stale mentionIds never override what user typed
        const members = (activeRoom.botIds || []).map((id) => botMap[id]).filter(Boolean);
        const textMentionIds = members.filter((b) => {
          const re = new RegExp(`@${b.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}_])`, 'iu');
          return re.test(text);
        }).map((b) => b.id);
        setBusyRooms((s) => ({ ...s, [roomId]: true }));
        try {
          await post('send', { roomId, text, mentionIds: textMentionIds, files: filesToSend });
          fetchSnapshot().catch(() => {});
        } catch {
          setBusyRooms((s) => { const n = { ...s }; delete n[roomId]; return n; });
        }
      };

      const onInputChange = (val) => {
        setInput(val);
        const m = val.match(/@([^\s@]*)$/);
        if (m && activeRoom) {
          setMentionQuery(m[1]);
        } else {
          setMentionQuery(null);
        }
      };

      const insertMention = (bot) => {
        const next = input.replace(/@[^\s@]*$/, `@${bot.name} `);
        setInput(next);
        setMentionQuery(null);
        setMentionIds((prev) => prev.includes(bot.id) ? prev : [...prev, bot.id]);
      };

      const roomMembers = activeRoom ? (activeRoom.botIds || []).map((id) => botMap[id]).filter(Boolean) : [];
      const mentionCandidates = mentionQuery !== null ? pureHelpers.filterMentionBots(roomMembers, mentionQuery) : [];

      const drafts = activeRoom?.drafts || [];
      const hasLiveDrafts = drafts.length > 0;

      const openBotEditor = (bot) => {
        const key = bot ? bot.id : '__new__';
        setBotDrafts((prev) => pureHelpers.ensureBotDraft(prev, bot || { id: '__new__' }));
        setEditingBotId(key);
      };

      const patchBotDraft = (key, patch) => {
        setBotDrafts((prev) => pureHelpers.patchDraftForBot(prev, key, patch));
      };

      const saveBotDraft = async (draft) => {
        const key = draft.id || editingBotId;
        try {
          let j;
          if (key && key !== '__new__') {
            j = await post('bot-update', { id: key, ...draft });
          } else {
            j = await post('bot', draft);
          }
          if (!j || !j.bot) throw new Error('后端未返回已保存的 Bot');
          await fetchSnapshot();
          setBotDrafts((prev) => pureHelpers.cancelEditorDraft(prev, key));
          setEditingBotId(null);
        } catch (e) {
          window.alert(`保存失败：${e?.message || e}`);
        }
      };

      const closeBotEditorDiscardingDraft = () => {
        if (editingBotId) {
          setBotDrafts((prev) => pureHelpers.cancelEditorDraft(prev, editingBotId));
        }
        setEditingBotId(null);
      };

      const deleteGroupById = async (g, skipConfirm = false) => {
        if (!g || !g.id) return;
        if (!skipConfirm && !window.confirm(`确定删除群聊「${g.title}」吗？\n\n会停止群内正在运行的任务并清空群聊天记录；不会删除磁盘上的项目文件夹和代码。`)) return;
        try {
          await post('group-delete', { id: g.id });
          setModal(null);
          if (activeRoomId === g.id) setActiveRoomId(null);
          await fetchSnapshot();
        } catch (e) {
          window.alert(`删除群聊失败：${e?.message || e}`);
        }
      };

      const deleteBotById = async (botId) => {
        try {
          await post('bot-delete', { id: botId });
          await fetchSnapshot();
          setBotDrafts((prev) => { const n = { ...prev }; delete n[botId]; return n; });
          if (editingBotId === botId) setEditingBotId(null);
          if (activeRoomId === `dm:${botId}`) setActiveRoomId(null);
        } catch { /* ignore */ }
      };

      const handleGroupSubmit = async (data) => {
        try {
          if (modal?.mode === 'edit' && modal.initial?.id) {
            const j = await post('group-update', { id: modal.initial.id, ...data });
            if (!j || !j.group) throw new Error('后端未返回群信息');
          } else {
            const j = await post('group', data);
            if (!j || !j.group) throw new Error('后端未返回群信息');
            setActiveRoomId(j.group.id);
          }
          await fetchSnapshot();
          setModal(null);
        } catch (e) {
          window.alert(`保存群设置失败：${e?.message || e}`);
        }
      };

      const onApproval = useCallback((approvalId, outcome) => {
        post('approval', { approvalId, outcome }).then(() => fetchSnapshot()).catch(() => {});
      }, [post, fetchSnapshot]);

      const labels = useMemo(() => ({
        pending: dict.pending, allowed: dict.allowed, rejected: dict.rejected, cancelled: dict.cancelled,
        allowOnce: dict.allowOnce, reject: dict.reject, emptyRoom: dict.emptyRoom, typing: dict.typing,
      }), [dict.pending, dict.allowed, dict.rejected, dict.cancelled, dict.allowOnce, dict.reject, dict.emptyRoom, dict.typing]);

      // Lightweight bot meta map for memoized bubbles (only changes when bots list actually changes)
      const botMeta = useMemo(() => {
        const out = {};
        for (const b of bots) out[b.id] = { brand: b.brand, name: b.name };
        return out;
      }, [bots]);

      const groupItems = rooms.filter((r) => r.type === 'group');
      const qClean = sideQuery.trim().toLowerCase();
      const visibleBots = qClean
        ? bots.filter((b) => `${b.name} ${b.brand || ''} ${b.provider || ''} ${b.model || ''}`.toLowerCase().includes(qClean))
        : bots;
      const visibleGroups = qClean
        ? groupItems.filter((g) => `${g.title} ${(g.botIds || []).map((id) => botMap[id]?.name || '').join(' ')}`.toLowerCase().includes(qClean))
        : groupItems;

      const reopenSidebarBtn = sideCollapsed
        ? h('button', {
            type: 'button', className: 'bc-reopen-btn', title: '展开侧栏（Bot 与群组）', 'aria-label': '展开侧栏',
            onClick: () => toggleSideCollapsed(false),
          }, h('span', null, '☰'), h('span', null, '群组'))
        : null;

      return h('div', { className: 'bc-root' },
        h('style', null, CSS + (draggingSide ? '\n.bc-root, .bc-root * { user-select: none !important; cursor: col-resize !important; }' : '')),
        h('aside', {
          className: 'bc-side',
          style: {
            width: sideCollapsed ? '0px' : `${sideWidth}px`,
            opacity: sideCollapsed ? 0 : 1,
            borderRightWidth: sideCollapsed ? '0px' : '1px',
            visibility: sideCollapsed ? 'hidden' : 'visible',
            transition: draggingSide
              ? 'opacity 200ms ease, visibility 0s linear 200ms'
              : 'width 260ms cubic-bezier(.2,.8,.2,1), opacity 220ms ease, border-color 220ms ease, visibility 0s linear ' + (sideCollapsed ? '240ms' : '0ms'),
            overflow: 'hidden',
            pointerEvents: sideCollapsed ? 'none' : 'auto',
          },
        },
          h('div', { style: { width: `${sideWidth}px`, height: '100%', display: 'flex', flexDirection: 'column', minHeight: 0 } },
          h('div', { className: 'bc-side-head' },
            h('div', { className: 'bc-side-title' }, h(EditableTitle, { value: panelTitle, onSave: savePanelTitle, kind: 'panel', inputClass: 'bc-title-input panel-title-input', fontSize: 14 })),
            h('div', { style: { display: 'flex', alignItems: 'center', gap: 2 } },
              h('button', {
                type: 'button', className: 'bc-icon-btn', title: '新建 Bot',
                onClick: () => openBotEditor(null),
              }, '＋'),
              h('button', {
                type: 'button', className: 'bc-icon-btn', title: '收起侧栏（折叠 Bot 群组面板）', 'aria-label': '收起侧栏',
                onClick: () => toggleSideCollapsed(true),
              }, '«'),
            ),
          ),
          h('div', { className: 'bc-side-search-wrap' },
            h('input', {
              type: 'text', className: 'bc-side-search', placeholder: '搜索 Bot、模型或群组…', value: sideQuery,
              onChange: (e) => setSideQuery(e.target.value),
            }),
          ),
          h('div', { className: 'bc-side-sec' },
            h('button', { type: 'button', className: 'bc-sec-toggle', onClick: toggleBotsOpen, 'aria-expanded': botsOpen },
              h('span', { className: 'bc-sec-caret', 'data-open': botsOpen ? 'true' : 'false' }, '▸'),
              h('span', null, dict.myBots),
              h('span', { className: 'bc-count-pill' }, String(bots.length)),
            ),
            h('div', { className: 'bc-sec-actions' },
              h('button', {
                type: 'button', className: 'bc-icon-btn', title: '恢复官方 Bot 推荐模型',
                style: { width: 22, height: 22, fontSize: 12 },
                onClick: async () => {
                  await post('reset-models', {});
                  await fetchSnapshot();
                  const list = await fetch(`${API}/models`, { credentials: 'same-origin' }).then((r) => r.json()).catch(() => null);
                  if (list?.models) setModels(list.models);
                },
              }, '↺'),
              h('button', { type: 'button', className: 'bc-icon-btn', title: `+ ${dict.newBot}`, style: { width: 22, height: 22, fontSize: 13 }, onClick: () => openBotEditor(null) }, '＋'),
            ),
          ),
          h(CollapsibleSection, { open: botsOpen, maxHeight: 560, flex: 'none' },
            h('div', { className: 'bc-side-list', style: { overflowY: 'auto' } },
            visibleBots.length === 0 && h('div', { style: { padding: '4px 8px', fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, qClean ? '没有匹配的 Bot' : '还没有 Bot'),
            visibleBots.map((b) => h('div', { key: b.id, className: 'bc-row', 'data-active': activeRoomId === `dm:${b.id}` || editingBotId === b.id ? 'true' : 'false' },
              h('button', {
                type: 'button', className: 'bc-item',
                onClick: () => openDm(b.id),
                title: `${b.name} · ${(b.provider ? `${b.provider}/` : '') + (b.model || '默认模型')}`,
                style: { flex: 1, padding: '3px 4px', gap: 9 },
              },
                h(BrandAvatar, { brand: b.brand, name: b.name, size: 28, iconUrl }),
                h('div', { style: { minWidth: 0, flex: 1 } },
                  h('div', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500, fontSize: 12.5 } }, b.name),
                  h('div', { style: { fontSize: 10.5, color: 'var(--dsw-alias-label-secondary)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 1 } },
                    (b.provider ? `${b.provider}/` : '') + (b.model || '默认模型')),
                ),
              ),
              h('div', { className: 'bc-row-actions' },
                h('button', {
                  type: 'button', className: 'bc-edit-btn',
                  title: `编辑 ${b.name} 的模型与人设`,
                  onClick: (e) => { e.stopPropagation(); openBotEditor(b); },
                }, '编辑'),
              ),
            )),
            ),
          ),
          h('div', { className: 'bc-side-sec', style: { marginTop: 4 } },
            h('button', { type: 'button', className: 'bc-sec-toggle', onClick: toggleGroupsOpen, 'aria-expanded': groupsOpen },
              h('span', { className: 'bc-sec-caret', 'data-open': groupsOpen ? 'true' : 'false' }, '▸'),
              h('span', null, dict.groups),
              h('span', { className: 'bc-count-pill' }, String(groupItems.length)),
            ),
            h('div', { className: 'bc-sec-actions' },
              h('button', { type: 'button', className: 'bc-icon-btn', title: `+ ${dict.newGroup}`, style: { width: 22, height: 22, fontSize: 13 }, onClick: () => setModal({ kind: 'group', mode: 'create' }) }, '＋'),
            ),
          ),
          h(CollapsibleSection, { open: groupsOpen, maxHeight: 900, flex: 1 },
            h('div', { className: 'bc-side-list', style: { flex: 1, overflowY: 'auto' } },
            visibleGroups.length === 0 && h('div', { style: { padding: '6px 10px', fontSize: 11.5, lineHeight: 1.5, color: 'var(--dsw-alias-label-secondary)' } }, qClean ? '没有匹配的群聊' : '还没有群聊，点右上角「＋」把 Bot 拉一起'),
            visibleGroups.map((g) => h('div', {
              key: g.id, className: 'bc-row', 'data-active': activeRoomId === g.id ? 'true' : 'false',
            },
              h('button', {
                type: 'button', className: 'bc-item',
                onClick: () => setActiveRoomId(g.id),
                title: g.projectDir ? `${g.title}\n${g.projectDir}` : g.title,
                style: { flex: 1, minWidth: 0, padding: '3px 4px', gap: 9 },
              },
                h(GroupAvatarImg, { roomId: g.id, avatarVersion: `adult1-${g.avatarVersion || 0}`, size: 28, radius: 8 }),
                h('div', { style: { minWidth: 0, flex: 1 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 5, overflow: 'hidden' } },
                    (busyRooms[g.id] || g.busy) && h('span', { className: 'bc-live-dot', title: '正在运行' }),
                    h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500, fontSize: 12.5 } }, g.title),
                  ),
                  h('div', { style: { fontSize: 10.5, color: 'var(--dsw-alias-label-secondary)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 1 } },
                    (g.botIds || []).map((bid) => botMap[bid]?.name || '').filter(Boolean).slice(0, 4).join('、') || '还没有成员'),
                ),
              ),
              h('div', { className: 'bc-row-actions' },
                h('button', {
                  type: 'button', className: 'bc-edit-btn',
                  title: '删除该群聊（保留磁盘文件）',
                  style: { color: 'var(--dsw-alias-state-error-primary, #dc2626)' },
                  onClick: (e) => { e.stopPropagation(); deleteGroupById(g); },
                }, '删除'),
              ),
            )),
            ),
          ),
          h('div', {
            className: 'bc-side-resizer', title: '左右拖动调整侧栏宽度（双击恢复默认宽度）',
            onPointerDown: startSideDrag, onDoubleClick: resetSideWidth,
          }),
          ),
        ),
        h('div', { className: 'bc-main' },
          !activeRoom
            ? h('div', { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--dsw-alias-label-secondary)', position: 'relative' } },
                reopenSidebarBtn && h('div', { style: { position: 'absolute', top: 12, left: 16 } }, reopenSidebarBtn),
                !connected && h('div', { style: { color: 'var(--dsw-alias-state-warn-primary)' } }, dict.loadFailed),
                h('div', { style: { fontSize: 40, fontWeight: 700, color: 'var(--dsw-alias-brand-primary, #4d6bfe)', opacity: .8 } }, 'Bot Crew'),
                h('div', null, dict.selectPrompt),
                h('div', { style: { fontSize: 12 } }, '已为你预置 Gemini、Grok、ChatGPT、Claude、DeepSeek、Kimi、Qwen 七位成员，点 ✎ 给每位分配模型'),
              )
            : h(React.Fragment, null,
                h('div', { className: 'bc-head' },
                  reopenSidebarBtn && h('div', { style: { display: 'flex', alignItems: 'center', marginRight: 4, flex: 'none' } }, reopenSidebarBtn),
                  h('div', { style: { minWidth: 0, flex: 1 } },
                    h('div', { style: { fontWeight: 600, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 8 } },
                      activeRoom.type === 'group' ? h(GroupAvatarImg, { roomId: activeRoom.id, avatarVersion: activeRoom.avatarVersion, size: 26, radius: 8 }) : '',
                      h('span', { title: activeRoom.projectDir ? `项目目录：${activeRoom.projectDir}` : '' },
                        h(EditableTitle, {
                          value: activeRoom.title, kind: 'group', fontSize: 14.5,
                          onSave: (name) => post('group-update', { id: activeRoom.id, name }).then(fetchSnapshot).catch(() => {}),
                        }),
                      ),
                    ),
                    activeRoom.type === 'group' && h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' } },
                      roomMembers.map((b) => h('button', {
                        key: b.id, type: 'button', className: 'bc-chip', title: `点击 @${b.name}`,
                        style: { display: 'inline-flex', alignItems: 'center', gap: 5 },
                        onClick: () => setInput((v) => `${v}${v.endsWith(' ') || !v ? '' : ' '}@${b.name} `),
                      },
                        h('span', null, `@${b.name}`),
                        botShortTag(b) && h('span', { className: 'bc-chip-tag', style: { fontSize: 10, opacity: .72, borderLeft: '1px solid currentColor', paddingLeft: 5 } }, botShortTag(b)),
                      )),
                      h('button', { type: 'button', className: 'bc-chip', onClick: () => setModal({ kind: 'group', mode: 'edit', initial: activeRoom }) }, '群设置'),
                    ),
                    (() => {
                      // Handoff / who-is-speaking status line
                      if (!drafts.length) return null;
                      const names = drafts.map((d) => botMap[d.botId]?.name || '').filter(Boolean);
                      const lastBotMsg = [...(activeRoom.messages || [])].reverse().find((m) => m.kind === 'bot');
                      const lastMentions = lastBotMsg ? parseBotMentionNames(lastBotMsg.text, roomMembers) : [];
                      const waitingOn = lastMentions.filter((n) => names.includes(n));
                      const txt = names.length
                        ? (waitingOn.length && names.length <= waitingOn.length ? `正在等 ${names.join('、')} 接话…` : `${names.join('、')} 正在发言…`)
                        : '';
                      return txt ? h('div', { style: { marginTop: 5, fontSize: 11, color: 'var(--dsw-alias-label-secondary)', display: 'flex', alignItems: 'center', gap: 6 } },
                        h('span', { className: 'bc-live-dot' }), h('span', null, txt)) : null;
                    })(),
                    activeRoom.type !== 'group' && roomMembers[0] && h('div', { style: { marginTop: 5, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } },
                      h('span', null, `模型：${roomMembers[0].provider ? `${roomMembers[0].provider} / ${roomMembers[0].model}` : '默认模型'}`),
                      h('button', { type: 'button', className: 'bc-btn', style: { padding: '2px 8px', fontSize: 11 }, onClick: () => openBotEditor(roomMembers[0]) }, '编辑此 Bot（模型/人设）'),
                    ),
                  ),
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 10, flex: 'none' } },
                    activeRoom.type === 'group' && h('div', { className: 'bc-seg-tabs' },
                      h('button', { type: 'button', className: 'bc-seg-tab', 'data-on': viewTab === 'chat' ? 'true' : 'false', onClick: () => setViewTab('chat') }, '群聊'),
                      h('button', { type: 'button', className: 'bc-seg-tab', 'data-on': viewTab === 'workbench' ? 'true' : 'false', onClick: () => setViewTab('workbench') }, '任务与文件'),
                      h('button', { type: 'button', className: 'bc-seg-tab', 'data-on': viewTab === 'office' ? 'true' : 'false', onClick: () => setViewTab(viewTab === 'office' ? 'chat' : 'office') }, '工作小屋'),
                    ),
                    msgSearchOpen
                      ? h('div', { style: { display: 'inline-flex', alignItems: 'center', gap: 4, border: '1px solid var(--dsw-alias-border-l2)', borderRadius: 999, padding: '1px 8px', background: 'var(--dsw-alias-bg-layer-1)' } },
                          h('input', {
                            type: 'text', value: msgSearchQuery, autoFocus: true, placeholder: '搜索聊天内容…',
                            onChange: (e) => { setMsgSearchQuery(e.target.value); setMsgSearchIdx(0); },
                            onKeyDown: (e) => {
                              if (e.key === 'Escape') { setMsgSearchOpen(false); setMsgSearchQuery(''); }
                              else if (e.key === 'Enter' && e.shiftKey) setMsgSearchIdx((i) => Math.max(0, i - 1));
                              else if (e.key === 'Enter') setMsgSearchIdx((i) => i + 1);
                            },
                            style: { width: 130, border: 'none', outline: 'none', background: 'transparent', color: 'var(--dsw-alias-label-primary)', fontSize: 12 },
                          }),
                          (() => {
                            const q = msgSearchQuery.trim().toLowerCase();
                            const count = q ? (activeRoom.messages || []).filter((m) => (m.kind === 'bot' || m.kind === 'user') && String(m.text || '').toLowerCase().includes(q)).length : 0;
                            return h('span', { style: { fontSize: 10.5, color: 'var(--dsw-alias-label-secondary)', minWidth: 28, textAlign: 'center' } }, q ? `${count ? (Math.min(count, msgSearchIdx + 1)) : 0}/${count}` : '');
                          })(),
                          h('button', { type: 'button', className: 'bc-icon-btn', style: { width: 20, height: 20 }, title: '上一条', onClick: () => setMsgSearchIdx((i) => Math.max(0, i - 1)) }, '↑'),
                          h('button', { type: 'button', className: 'bc-icon-btn', style: { width: 20, height: 20 }, title: '下一条', onClick: () => setMsgSearchIdx((i) => i + 1) }, '↓'),
                          h('button', { type: 'button', className: 'bc-icon-btn', style: { width: 20, height: 20 }, title: '关闭搜索', onClick: () => { setMsgSearchOpen(false); setMsgSearchQuery(''); } }, '✕'),
                        )
                      : h('button', { type: 'button', className: 'bc-chip', onClick: () => setMsgSearchOpen(true), title: '搜索当前聊天的消息内容' }, '搜索聊天'),
                    h(JobsPill, { roomId: activeRoom.id, Portal }),
                    drafts.length > 0 && h('div', { style: { display: 'flex', alignItems: 'center', gap: 4, padding: '2px 8px', borderRadius: 999, background: 'var(--dsw-alias-bg-layer-2)' } },
                      drafts.slice(0, 5).map((d) => {
                        const b = botMap[d.botId];
                        return h(BrandAvatar, { key: d.botId, brand: b?.brand || '', name: b?.name || 'B', size: 22, iconUrl });
                      }),
                      h('span', { style: { fontSize: 11, color: 'var(--dsw-alias-label-secondary)', marginLeft: 4 } }, `${drafts.length} 位正在发言`),
                    ),
                    (drafts.length > 0 || activeRoom.busy || busyRooms[activeRoom.id]) && h('button', {
                      type: 'button', className: 'bc-btn', 'data-danger': 'true',
                      onClick: () => post('stop', { roomId: activeRoom.id }).then(fetchSnapshot).catch(() => {}),
                    }, `⏹ ${dict.stop}`),
                  ),
                ),
                viewTab === 'workbench' && activeRoom.type === 'group'
                  ? h(ProjectWorkbench, { room: activeRoom, bots, post, fetchSnapshot, Portal })
                  : viewTab === 'office'
                  ? h(OfficeErrorBoundary, { key: `office-eb-${activeRoom.id}`, onBackToChat: () => setViewTab('chat') },
                      h(OfficeRoomView, {
                        activeRoom, roomMembers, iconUrl, Portal,
                        onBackToChat: () => setViewTab('chat'),
                        onApproval,
                        onShowInChat: (q) => { setViewTab('chat'); if (q) { setMsgSearchQuery(q); setMsgSearchIdx(0); setMsgSearchOpen(true); } },
                        onMentionBot: (b) => { setViewTab('chat'); setInput(`@${b.name} `); },
                        onStopBot: (bid) => post('stop-bot', { roomId: activeRoom.id, botId: bid }).then(fetchSnapshot).catch(() => {}),
                        onJumpToMsg: (botId) => {
                          // Switch back to chat view and jump search to the bot's latest message
                          setViewTab('chat');
                          const ms = (activeRoom.messages || []).filter((m) => m.botId === botId || (m.senderBotId === botId));
                          const last = ms[ms.length - 1];
                          if (last && last.text) {
                            const snippet = String(last.text).replace(/\s+/g, ' ').slice(0, 8);
                            setMsgSearchQuery(snippet);
                            setMsgSearchIdx(0);
                            setMsgSearchOpen(true);
                          }
                        },
                      }),
                    )
                  : h(MessageStream, {
                      activeRoom, botMeta, labels, iconUrl, onApproval, Portal,
                      onPrioritize: (mid) => post('queue-prioritize', { roomId: activeRoom.id, messageId: mid }).then(fetchSnapshot).catch(() => {}),
                      onStopBot: (botId) => post('stop-bot', { roomId: activeRoom.id, botId }).then(fetchSnapshot).catch(() => {}),
                      onRetry: (mid) => { setBusyRooms((s) => ({ ...s, [activeRoom.id]: true })); post('retry-message', { roomId: activeRoom.id, messageId: mid }).then(fetchSnapshot).catch(() => {}); },
                      onForward: (mid, targetBot) => {
                        if (!targetBot || !targetBot.id) return;
                        const srcMsg = (activeRoom.messages || []).find((m) => m.id === mid);
                        if (!srcMsg) return;
                        const fromName = srcMsg.senderName || '队友';
                        const excerpt = String(srcMsg.text || '').replace(/\s+/g, ' ').slice(0, 900);
                        const text = `@${targetBot.name} 请看看刚才 ${fromName} 说的这个观点：「${excerpt}」\n你怎么看？同意就补充完善，有不同看法请直接指出风险或更好的替代方案。`;
                        setInput((v) => (v.trim() ? `${v.trim()}\n${text}` : text));
                        setMentionIds((prev) => prev.includes(targetBot.id) ? prev : [...prev, targetBot.id]);
                      },
                      forwardTargets: roomMembers,
                      searchQuery: msgSearchOpen ? msgSearchQuery : '',
                      activeHitIndex: msgSearchIdx,
                    }),
                viewTab === 'chat' && h(CompactComposer, {
                  activeRoom,
                  input,
                  onInputChange,
                  onSend: sendCurrent,
                  onStop: () => post('stop', { roomId: activeRoom.id }).then(fetchSnapshot).catch(() => {}),
                  isBusy: Boolean(drafts.length > 0 || activeRoom.busy || busyRooms[activeRoom.id]),
                  mentionCandidates: mentionQuery !== null ? mentionCandidates : [],
                  onInsertMention: insertMention,
                  onCloseMention: () => setMentionQuery(null),
                  dict,
                  attachments: pendingAttachments,
                  onAddAttachments: (items) => setPendingAttachments((prev) => [...prev, ...items].slice(0, 8)),
                  onRemoveAttachment: (idx) => setPendingAttachments((prev) => prev.filter((_, i) => i !== idx)),
                }),
              ),
        ),
        editingBotId !== null && (() => {
          const botObj = editingBotId === '__new__' ? null : bots.find((b) => b.id === editingBotId);
          if (editingBotId !== '__new__' && !botObj) return null;
          const draft = pureHelpers.draftForBot(botDrafts, botObj || { id: '__new__' });
          return h(BotEditorPanel, {
            key: editingBotId,
            draftKey: editingBotId,
            bot: botObj,
            draft,
            models,
            dict,
            iconUrl,
            onPatch: (patch) => patchBotDraft(editingBotId, patch),
            onSave: saveBotDraft,
            onClose: closeBotEditorDiscardingDraft,
            onDelete: deleteBotById,
          });
        })(),
        modal?.kind === 'group' && Portal && h(GroupModal, { initial: modal.initial, bots, dict, workRoot, post, fetchSnapshot, onClose: () => setModal(null), onSubmit: handleGroupSubmit, onDelete: async (id) => { const g = rooms.find((r) => r.id === id); await deleteGroupById(g || { id, title: '该群聊' }, true); }, Portal }),
      );
    }

    pureHelpers.foldConsecutiveTools = foldConsecutiveTools;
    pureHelpers.foldToolAndApprovalNoise = foldToolAndApprovalNoise;

    return {
      __helpers: pureHelpers,
      __components: { DraftBubbles, HistoryMessageList, ReasoningBox, foldConsecutiveTools },
      inject: ['slots'],
      apply(ctx) {
        let dict = DICTS[getLocaleLang(ctx)];
        const refreshDict = () => { dict = DICTS[getLocaleLang(ctx)]; };
        const offLocale = ctx.get('locale')?.subscribe?.(refreshDict);

        const iconUrl = API;

        const disposers = [];

        disposers.push(ctx.slots.inject('sidebar.panellist', () =>
          ctx.slots.register({
            name: 'sidebar.panellist',
            id: PANEL_ID,
            order: 45,
            label: () => dict.nav,
          }, function BotCrewIcon(props) {
            return h('svg', { width: props.size || 20, height: props.size || 20, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': 'true' },
              h('rect', { x: 3, y: 5, width: 13, height: 12, rx: 3 }),
              h('path', { d: 'M8 5V2.8M6.5 17l-1.2 2.2M11 17l1.2 2.2M9.5 10h.01M13 10h.01M8.5 13h4' }),
              h('path', { d: 'M17 9.5h2.5A1.5 1.5 0 0 1 21 11v7a1.5 1.5 0 0 1-1.5 1.5H17' }),
            );
          }),
        ));

        disposers.push(ctx.slots.inject('main', () =>
          ctx.slots.register({
            name: 'main',
            key: 'bot-crew',
          }, function BotCrewMain(props) {
            const Portal = props.useDocumentPortal();
            const lang = getLocaleLang(ctx);
            return h(BotCrewApp, { ctx, locale: lang, dict: DICTS[lang], Portal, iconUrl });
          }),
        ));

        ctx.effect(() => () => {
          offLocale?.();
          for (const d of disposers) { try { d(); } catch { /* ignore */ } }
        }, 'bot-crew: cleanup client slots');
      },
    };
  },
});
