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
        freeDiscussHint: '开启后 Bot 互相 @ 自动接话，达到轮数上限自动停',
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
.bc-row[data-active="true"] { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 10%, var(--dsw-alias-bg-layer-1)); }
.bc-row[data-active="true"]::before { content: ''; position: absolute; left: 0; top: 9px; bottom: 9px; width: 3px; border-radius: 2px; background: var(--dsw-alias-brand-primary, #4d6bfe); }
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
.bc-msg { display: flex; gap: 10px; align-items: flex-start; max-width: 88%; }
.bc-msg[data-self="true"] { align-self: flex-end; flex-direction: row-reverse; }
.bc-avatar { width: 34px; height: 34px; border-radius: 10px; display: flex; align-items: center; justify-content: center; flex: none; background: var(--dsw-alias-bg-layer-1); border: 1px solid var(--dsw-alias-border-l1); overflow: hidden; position: relative; }
.bc-avatar img { width: 24px; height: 24px; display: block; }
.bc-bubble { background: var(--dsw-specific-bubble, var(--dsw-alias-bg-layer-2)); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; padding: 8px 12px; min-width: 0; white-space: pre-wrap; word-break: break-word; line-height: 1.55; }
.bc-msg[data-self="true"] .bc-bubble { background: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 14%, var(--dsw-alias-bg-layer-1)); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 32%, transparent); }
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
.bc-chip[data-on="true"] { background: var(--dsw-alias-brand-primary, #4d6bfe); color: #fff; border-color: transparent; }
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
    const MessageBubble = memoFn(function MessageBubble(props) {
      const { m, botBrand, botName, labels, iconUrl, onApproval, Portal } = props;
      if (m.kind === 'system') {
        return h('div', { style: { textAlign: 'center', fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, m.text);
      }
      if (m.kind === 'dispatch') {
        return h('div', { style: { display: 'flex', gap: 10, alignItems: 'flex-start' } },
          h(BrandAvatar, { brand: botBrand || 'deepseek', name: m.senderName, iconUrl }),
          h('div', { style: { border: '1px solid color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 40%, transparent)', background: 'color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 9%, var(--dsw-alias-bg-layer-1))', borderRadius: 12, padding: '9px 13px', maxWidth: '88%', fontSize: 12.5, lineHeight: 1.6, whiteSpace: 'pre-wrap' } },
            h('div', { style: { fontSize: 11, fontWeight: 700, color: 'var(--dsw-alias-brand-primary, #4d6bfe)', marginBottom: 3 } }, '🧠 DeepSeek 总调度'),
            m.text,
          ),
        );
      }
      if (m.kind === 'tool') {
        return h('div', { className: 'bc-tool', title: m.text },
          `🔧 ${m.senderName || 'Bot'} · ${m.text}`);
      }
      const brand = botBrand || '';
      if (m.kind === 'approval') {
        const statusLabel = m.status === 'pending' ? labels.pending : m.status === 'allowed-once' ? labels.allowed : m.status === 'rejected' ? labels.rejected : labels.cancelled;
        return h('div', { style: { display: 'flex', gap: 10, alignItems: 'flex-start' } },
          h(BrandAvatar, { brand, name: m.senderName, iconUrl }),
          h('div', { className: 'bc-approval' },
            h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, fontSize: 12.5, fontWeight: 600 } },
              h('span', null, `⚠️ ${m.senderName} 请求执行工具：${m.toolName || 'tool'}`),
              h('span', { style: { fontSize: 11, fontWeight: 400 } }, statusLabel),
            ),
            m.text && h('div', { style: { marginTop: 6, fontSize: 12, color: 'var(--dsw-alias-label-secondary)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' } }, String(m.text).slice(0, 1200)),
            m.status === 'pending' && h('div', { style: { display: 'flex', gap: 8, marginTop: 10 } },
              h('button', { type: 'button', className: 'bc-btn', 'data-primary': 'true', onClick: () => onApproval(m.approvalId || m.id, 'allowed-once') }, labels.allowOnce),
              h('button', { type: 'button', className: 'bc-btn', 'data-danger': 'true', onClick: () => onApproval(m.approvalId || m.id, 'rejected') }, labels.reject),
            ),
          ),
        );
      }
      const isUser = m.senderType === 'user';
      return h('div', { className: 'bc-msg', 'data-self': isUser ? 'true' : 'false' },
        isUser
          ? h('div', { className: 'bc-avatar', style: { background: 'var(--dsw-alias-brand-primary, #4d6bfe)', color: '#fff', fontWeight: 600 } }, '我')
          : h(BrandAvatar, { brand, name: m.senderName || botName, iconUrl }),
        h('div', { className: 'bc-bubble', style: m.kind === 'error' ? { borderColor: 'var(--dsw-alias-state-error-primary, #dc2626)' } : undefined },
          isUser && m.queued && h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 5, fontSize: 11, color: 'var(--dsw-alias-state-warn-primary, #d97706)' } },
            h('span', null, '⏳ 排队中（本轮结束后自动发送）'),
            props.onPrioritize && h('button', {
              type: 'button', onClick: () => props.onPrioritize(m.id),
              style: { border: 'none', background: 'rgba(255,255,255,0.75)', color: '#1f2937', borderRadius: 5, padding: '1px 7px', fontSize: 11, cursor: 'pointer', fontWeight: 600 },
            }, '⚡ 立即插队'),
          ),
          !isUser && m.reasoning && h(ReasoningBox, { text: m.reasoning, titleName: m.senderName || botName, Portal }),
          !isUser && h('div', { className: 'bc-name-row' },
            h('strong', { style: { color: 'var(--dsw-alias-label-primary)' } }, m.senderName || botName || 'Bot'),
            (m.actualModel || m.model) && h('span', { style: m.actualModel && m.model && m.actualModel !== m.model ? { color: 'var(--dsw-alias-state-warn-primary, #d97706)' } : undefined },
              m.actualModel && m.model && m.actualModel !== m.model ? `实际调用:${m.actualModel}（设定:${m.model}）` : m.actualModel || m.model),
          ),
          m.text,
        ),
      );
    });

    // Isolated live draft bubbles: when only reasoning is streaming, show ONLY the ReasoningBox (no duplicate empty bubble!)
    const DraftBubbles = memoFn(function DraftBubbles({ drafts, botMeta, iconUrl, typingLabel, Portal }) {
      return h(React.Fragment, null, (drafts || []).map((d) => {
        const b = (botMeta && botMeta[d.botId]) || {};
        const hasText = Boolean(d.text && d.text.trim());
        // Only reasoning so far: render just the scrolling thinking window with avatar on the side — NO extra "正在思考…" text bubble
        if (!hasText && d.reasoning && d.reasoning.trim()) {
          return h('div', { key: `draft-${d.botId}`, className: 'bc-msg', 'data-draft': 'true' },
            h(BrandAvatar, { brand: b.brand || '', name: b.name || 'B', iconUrl }),
            h('div', { style: { flex: 1, maxWidth: '85%' } },
              h(ReasoningBox, { text: d.reasoning, titleName: b.name, live: true, Portal }),
            ),
          );
        }
        return h('div', { key: `draft-${d.botId}`, className: 'bc-msg', 'data-draft': 'true' },
          h(BrandAvatar, { brand: b.brand || '', name: b.name || 'B', iconUrl }),
          h('div', { className: 'bc-bubble' },
            d.reasoning && h(ReasoningBox, { text: d.reasoning, titleName: b.name, live: true, Portal }),
            h('div', { className: 'bc-name-row' },
              h('strong', { style: { color: 'var(--dsw-alias-label-primary)' } }, b.name || ''),
              h('span', { style: { display: 'inline-flex', alignItems: 'center', gap: 5 } },
                h('span', { className: 'bc-live-dot' }),
                h('span', null, '回复中…'),
              ),
            ),
            d.text || '',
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
      const names = [...new Set(group.items.map((i) => i.toolName || 'tool'))].slice(0, 3).join('、');
      return h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } },
        h('button', {
          type: 'button',
          style: { border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)', borderRadius: 6, padding: '3px 10px', fontSize: 11.5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 },
          onClick: () => setOpen((v) => !v),
        },
          h('span', null, '🔧'),
          h('span', null, `${group.senderName || 'Bot'} 调用了 ${group.count} 次工具（${names}）`),
          h('span', { style: { opacity: .65 } }, open ? '▾ 收起' : '▸ 展开'),
        ),
        open && h('div', { style: { marginTop: 5, display: 'flex', flexDirection: 'column', gap: 3, paddingLeft: 14, borderLeft: '2px solid var(--dsw-alias-border-l1)' } },
          group.items.map((it) => h('div', { key: it.id, className: 'bc-tool', style: { animation: 'none', maxWidth: '100%' }, title: it.text }, it.text)),
        ),
      );
    });

    // Memoized historical message list: consecutive tool rows folded automatically so chat stays clean
    const HistoryMessageList = memoFn(function HistoryMessageList({ messages, botMeta, labels, iconUrl, onApproval, Portal, onPrioritize }) {
      const folded = useMemo(() => foldConsecutiveTools((messages || []).filter((m) => m.kind !== 'dispatch')), [messages]);
      return h(React.Fragment, null, folded.map((item) => {
        if (item._toolGroup) {
          return h(ToolGroupRow, { key: item.key, group: item });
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
        });
      }));
    });

    // Smart scroll container + drafts: auto-scroll ONLY when user is near bottom; floating "back to bottom" button otherwise.
    function MessageStream({ activeRoom, botMeta, labels, iconUrl, onApproval, Portal, onPrioritize }) {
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

      return h('div', { className: 'bc-stream-wrap' },
        h('div', { className: 'bc-stream', ref: scrollRef, onScroll },
          msgs.length === 0 && drafts.length === 0 && h('div', { style: { margin: 'auto', maxWidth: 520, textAlign: 'center', color: 'var(--dsw-alias-label-secondary)', fontSize: 13, lineHeight: 1.8 } }, labels.emptyRoom),
          h(HistoryMessageList, { messages: msgs, botMeta, labels, iconUrl, onApproval, Portal, onPrioritize }),
          h(DraftBubbles, { drafts, botMeta, iconUrl, typingLabel: labels.typing, Portal }),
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

    const pureHelpers = {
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
          if (verMap[r.id] !== undefined && r.draftVersion !== undefined && verMap[r.id] < r.draftVersion) return r;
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
          const metaChanged = meta && (r.title !== meta.title || r.busy !== meta.busy || r.freeDiscuss !== meta.freeDiscuss || (r.botIds || []).join(',') !== (meta.botIds || []).join(','));
          if (nextMsgs === (r.messages || []) && !metaChanged) return r;
          return {
            ...r,
            ...(meta ? { title: meta.title, busy: meta.busy, freeDiscuss: meta.freeDiscuss, maxRounds: meta.maxRounds, botIds: meta.botIds, projectDir: meta.projectDir, concurrency: meta.concurrency } : {}),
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

    // Stateless per-bot editor panel: all form values live in draftsMap[draftKey], never in shared component state.
    function BotEditorPanel({ draftKey, bot, draft, models, dict, iconUrl, onPatch, onSave, onClose, onDelete }) {
      const modelOptions = pureHelpers.buildModelOptions(models, { provider: draft.provider, model: draft.model });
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
        h("div", { style: { display: "flex", justifyContent: "space-between", gap: 8, marginTop: 4 } },
          bot ? h("button", { type: "button", className: "bc-btn", "data-danger": "true", onClick: () => { if (window.confirm(`确定删除 Bot「${bot.name}」？`)) onDelete(bot.id); } }, "删除") : h("span"),
          h("div", { style: { display: "flex", gap: 8 } },
            h("button", { type: "button", className: "bc-btn", onClick: onClose }, dict.cancel),
            h("button", { type: "button", className: "bc-btn", "data-primary": "true", disabled: !String(draft.name || "").trim(), onClick: () => onSave(draft) }, bot ? dict.save : dict.create),
          ),
        ),
      );
    }

    function GroupModal({ initial, bots, dict, onClose, onSubmit, onDelete, Portal, workRoot }) {
      const [name, setName] = useState(initial?.title || '');
      const [projectDir, setProjectDir] = useState(initial?.projectDir || '');
      const [selected, setSelected] = useState(initial?.botIds || []);
      const [maxRounds, setMaxRounds] = useState(String(initial?.maxRounds || 6));
      const [concurrency, setConcurrency] = useState(String(initial?.concurrency || 3));
      const [freeDiscuss, setFreeDiscuss] = useState(Boolean(initial?.freeDiscuss));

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
      const [jobs, setJobs] = useState([]);
      const [arming, setArming] = useState('');
      const [loaded, setLoaded] = useState(false);
      const open = mounted && expanded;

      const openSmooth = () => {
        if (closeTimerRef.current) { clearTimeout(closeTimerRef.current); closeTimerRef.current = null; }
        setMounted(true);
        requestAnimationFrame(() => requestAnimationFrame(() => setExpanded(true)));
      };
      const closeSmooth = () => {
        setExpanded(false);
        if (closeTimerRef.current) clearTimeout(closeTimerRef.current);
        closeTimerRef.current = setTimeout(() => setMounted(false), 210);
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
        if (!open) return undefined;
        const onKey = (e) => { if (e.key === 'Escape') closeSmooth(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [open]);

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

      // Inline smooth push-down drawer anchored right under the capsule (no floating big overlay)
      const popNode = h('div', {
        className: 'bc-jobs-pop',
        style: {
          position: 'absolute',
          top: 'calc(100% + 6px)',
          right: 0,
          width: '276px',
          maxWidth: '76vw',
          maxHeight: expanded ? '300px' : '0px',
          overflow: 'hidden',
          opacity: expanded ? 1 : 0,
          transform: expanded ? 'translateY(0)' : 'translateY(-6px)',
          transition: 'max-height 240ms cubic-bezier(.2,.8,.2,1), opacity 190ms ease, transform 220ms cubic-bezier(.2,.8,.2,1)',
          pointerEvents: expanded ? 'auto' : 'none',
          background: 'var(--dsw-alias-bg-layer-1)',
          border: expanded ? '1px solid var(--dsw-alias-border-l2)' : '1px solid transparent',
          borderRadius: '10px',
          boxShadow: '0 6px 20px rgba(0,0,0,0.10)',
          padding: expanded ? '8px' : '0 8px',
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

      return h('div', { style: { position: 'relative', display: 'inline-flex' } },
        pillNode,
        popNode,
      );
    }

    // Full project workbench view: task board (todo/doing/done), produced files, brief & notes, export Markdown.
    function ProjectWorkbench({ room, bots, post, fetchSnapshot }) {
      const [newTask, setNewTask] = useState('');
      const [exportMsg, setExportMsg] = useState('');
      const tasks = room.tasks || [];
      const files = room.files || [];
      const botName = (id) => (bots.find((b) => b.id === id) || {}).name || '未指派';
      const cols = [
        { status: 'todo', label: '待办', icon: '⏳' },
        { status: 'doing', label: '进行中', icon: '⚡' },
        { status: 'done', label: '已完成', icon: '✅' },
      ];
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
            h('span', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, '总调度派活时自动创建任务，也可手动添加'),
          ),
          h('div', { style: { display: 'flex', gap: 8, marginBottom: 10 } },
            h('input', { className: 'bc-input', placeholder: '手动添加一项任务…', value: newTask, onChange: (e) => setNewTask(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter' && newTask.trim()) { post('task-add', { roomId: room.id, title: newTask.trim() }).then(() => { setNewTask(''); fetchSnapshot(); }); } } }),
            h('button', { type: 'button', className: 'bc-btn', 'data-primary': 'true', disabled: !newTask.trim(), onClick: () => post('task-add', { roomId: room.id, title: newTask.trim() }).then(() => { setNewTask(''); fetchSnapshot(); }) }, '+ 添加'),
          ),
          h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 12 } },
            cols.map((col) => h('div', { key: col.status, style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 10, padding: 10, background: 'var(--dsw-alias-bg-layer-2)', minHeight: 120 } },
              h('div', { style: { fontWeight: 600, fontSize: 12.5, marginBottom: 8 } }, `${col.icon} ${col.label} (${tasks.filter((t) => t.status === col.status).length})`),
              tasks.filter((t) => t.status === col.status).map((t) => h('div', { key: t.id, style: { background: 'var(--dsw-alias-bg-layer-1)', border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8, padding: '8px 10px', marginBottom: 8, fontSize: 12 } },
                h('div', { style: { marginBottom: 6 } }, t.title),
                h('div', { style: { display: 'flex', justifyContent: 'space-between', fontSize: 11, color: 'var(--dsw-alias-label-secondary)' } },
                  h('span', null, `👤 ${botName(t.assigneeBotId)}`),
                  h('div', { style: { display: 'flex', gap: 4 } },
                    col.status !== 'todo' && h('button', { type: 'button', className: 'bc-chip', style: { fontSize: 10, padding: '0 6px' }, onClick: () => post('task-update', { roomId: room.id, taskId: t.id, status: col.status === 'done' ? 'doing' : 'todo' }).then(fetchSnapshot) }, '◀ 退回'),
                    col.status !== 'done' && h('button', { type: 'button', className: 'bc-chip', style: { fontSize: 10, padding: '0 6px' }, onClick: () => post('task-update', { roomId: room.id, taskId: t.id, status: col.status === 'todo' ? 'doing' : 'done' }).then(fetchSnapshot) }, '推进 ▶'),
                  ),
                ),
              )),
            )),
          ),
        ),
        h('div', null,
          h('strong', { style: { display: 'block', marginBottom: 8 } }, `📁 本群产出与修改的文件（${files.length}）`),
          files.length === 0 ? h('div', { style: { fontSize: 12, color: 'var(--dsw-alias-label-secondary)' } }, 'Bot 们还没有在项目目录里写入文件') :
            h('div', { style: { display: 'flex', flexDirection: 'column', gap: 6 } }, files.map((f) => h('div', { key: f.path, style: { border: '1px solid var(--dsw-alias-border-l1)', borderRadius: 8, padding: '8px 10px', fontSize: 12, background: 'var(--dsw-alias-bg-layer-1)', display: 'flex', justifyContent: 'space-between' } },
              h('span', { className: 'bc-mono', title: f.path }, f.path),
              h('span', { style: { color: 'var(--dsw-alias-label-secondary)', fontSize: 11 } }, `编辑/写入 ${f.count} 次 · ${botName(f.lastBotId)}`),
            ))),
        ),
      );
    }

    // Compact auto-growing pill composer with context & speed footer strip
    function CompactComposer({ activeRoom, input, onInputChange, onSend, onStop, isBusy, mentionCandidates, onInsertMention, dict }) {
      const taRef = useRef(null);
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
        mentionCandidates && mentionCandidates.length > 0 && h('div', { style: { display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 6, paddingLeft: 4 } },
          mentionCandidates.map((b) => h('button', { key: b.id, type: 'button', className: 'bc-chip', onClick: () => onInsertMention(b) }, `@ ${b.name}`)),
        ),
        h('div', { className: 'bc-composer-pill', style: { borderRadius: pillRadius } },
          h('textarea', {
            ref: taRef,
            className: 'bc-composer-input',
            rows: 1,
            placeholder: activeRoom.type === 'group' ? '说点什么… 输入 @ 选择要回复的 Bot' : `对 ${activeRoom.title} 说点什么…`,
            value: input,
            onChange: (e) => onInputChange(e.target.value),
            onKeyDown: (e) => {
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
                type: 'button', className: 'bc-composer-send', title: dict.send, 'aria-label': dict.send, disabled: !input.trim(),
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
          h('span', { style: { opacity: .65, fontSize: 10.5 } }, 'Enter 发送 · Shift+Enter 换行 · 运行中发送自动排队'),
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
      const [viewTab, setViewTab] = useState('chat'); // 'chat' | 'workbench'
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
        if (!text || !activeRoom) return;
        const roomId = activeRoom.id;
        setInput('');
        setMentionQuery(null);
        const mentions = mentionIds;
        setMentionIds([]);
        setBusyRooms((s) => ({ ...s, [roomId]: true }));
        try {
          await post('send', { roomId, text, mentionIds: mentions });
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
        !sideCollapsed && h('aside', { className: 'bc-side', style: { width: `${sideWidth}px` } },
          h('div', { className: 'bc-side-head' },
            h('div', { className: 'bc-side-title' }, h('span', null, '🤖'), h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis' } }, 'Bot 群聊')),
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
          botsOpen && h('div', { className: 'bc-side-list', style: { flex: 'none', maxHeight: '44%' } },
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
              h('button', {
                type: 'button', className: 'bc-edit-btn',
                title: `编辑 ${b.name} 的模型与人设`,
                onClick: (e) => { e.stopPropagation(); openBotEditor(b); },
              }, '编辑'),
            )),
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
          groupsOpen && h('div', { className: 'bc-side-list', style: { flex: 1 } },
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
                h('span', { style: { width: 28, height: 28, borderRadius: 8, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, flex: 'none', background: 'color-mix(in srgb, var(--dsw-alias-brand-primary, #4d6bfe) 10%, transparent)' } }, '👥'),
                h('div', { style: { minWidth: 0, flex: 1 } },
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 5, overflow: 'hidden' } },
                    (busyRooms[g.id] || g.busy) && h('span', { className: 'bc-live-dot', title: '正在运行' }),
                    h('span', { style: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontWeight: 500, fontSize: 12.5 } }, g.title),
                  ),
                  h('div', { style: { fontSize: 10, color: 'var(--dsw-alias-label-secondary)', fontWeight: 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', marginTop: 1 } }, `${(g.botIds || []).length} 个 Bot · ${g.projectDir ? g.projectDir.split(/[\\/]/).pop() : ''}`),
                ),
              ),
              h('button', {
                type: 'button', className: 'bc-edit-btn',
                title: '删除该群聊（保留磁盘文件）',
                style: { color: 'var(--dsw-alias-state-error-primary, #dc2626)' },
                onClick: (e) => { e.stopPropagation(); deleteGroupById(g); },
              }, '删除'),
            )),
          ),
          h('div', {
            className: 'bc-side-resizer', title: '左右拖动调整侧栏宽度（双击恢复默认宽度）',
            onPointerDown: startSideDrag, onDoubleClick: resetSideWidth,
          }),
        ),
        h('div', { className: 'bc-main' },
          !activeRoom
            ? h('div', { style: { flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, color: 'var(--dsw-alias-label-secondary)', position: 'relative' } },
                reopenSidebarBtn && h('div', { style: { position: 'absolute', top: 12, left: 16 } }, reopenSidebarBtn),
                !connected && h('div', { style: { color: 'var(--dsw-alias-state-warn-primary)' } }, dict.loadFailed),
                h('div', { style: { fontSize: 44 } }, '🤖👥'),
                h('div', null, dict.selectPrompt),
                h('div', { style: { fontSize: 12 } }, '已为你预置 Gemini、Grok、ChatGPT、Claude、DeepSeek、Kimi、Qwen 七位成员，点 ✎ 给每位分配模型'),
              )
            : h(React.Fragment, null,
                h('div', { className: 'bc-head' },
                  reopenSidebarBtn && h('div', { style: { display: 'flex', alignItems: 'center', marginRight: 4, flex: 'none' } }, reopenSidebarBtn),
                  h('div', { style: { minWidth: 0, flex: 1 } },
                    h('div', { style: { fontWeight: 600, fontSize: 14.5, display: 'flex', alignItems: 'center', gap: 8 } },
                      activeRoom.type === 'group' ? '👥 ' : '',
                      activeRoom.title,
                      activeRoom.type === 'group' && h('span', { style: { fontWeight: 400, fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } },
                        (activeRoom.projectDir || '').replace(/^.*[\\/]/, '') ? `📁 ${activeRoom.projectDir}` : ''),
                    ),
                    activeRoom.type === 'group' && h('div', { style: { display: 'flex', gap: 6, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' } },
                      roomMembers.map((b) => h('button', {
                        key: b.id, type: 'button', className: 'bc-chip', title: `点击 @${b.name}`,
                        onClick: () => setInput((v) => `${v}${v.endsWith(' ') || !v ? '' : ' '}@${b.name} `),
                      }, `@${b.name}`)),
                      h('button', { type: 'button', className: 'bc-chip', onClick: () => setModal({ kind: 'group', mode: 'edit', initial: activeRoom }) }, `⚙ 群设置`),
                      h('button', { type: 'button', className: 'bc-chip', 'data-on': viewTab === 'chat' ? 'true' : undefined, onClick: () => setViewTab('chat') }, '💬 群聊'),
                      h('button', { type: 'button', className: 'bc-chip', 'data-on': viewTab === 'workbench' ? 'true' : undefined, onClick: () => setViewTab('workbench') }, '▦ 任务与文件'),
                    ),
                    activeRoom.type !== 'group' && roomMembers[0] && h('div', { style: { marginTop: 5, display: 'flex', alignItems: 'center', gap: 10, fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } },
                      h('span', null, `模型：${roomMembers[0].provider ? `${roomMembers[0].provider} / ${roomMembers[0].model}` : '默认模型'}`),
                      h('button', { type: 'button', className: 'bc-btn', style: { padding: '2px 8px', fontSize: 11 }, onClick: () => openBotEditor(roomMembers[0]) }, '编辑此 Bot（模型/人设）'),
                    ),
                  ),
                  h('div', { style: { display: 'flex', alignItems: 'center', gap: 8, flex: 'none' } },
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
                  ? h(ProjectWorkbench, { room: activeRoom, bots, post, fetchSnapshot })
                  : h(MessageStream, { activeRoom, botMeta, labels, iconUrl, onApproval, Portal, onPrioritize: (mid) => post('queue-prioritize', { roomId: activeRoom.id, messageId: mid }).then(fetchSnapshot).catch(() => {}) }),
                h(CompactComposer, {
                  activeRoom,
                  input,
                  onInputChange,
                  onSend: sendCurrent,
                  onStop: () => post('stop', { roomId: activeRoom.id }).then(fetchSnapshot).catch(() => {}),
                  isBusy: Boolean(drafts.length > 0 || activeRoom.busy || busyRooms[activeRoom.id]),
                  mentionCandidates: mentionQuery !== null ? mentionCandidates : [],
                  onInsertMention: insertMention,
                  dict,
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
        modal?.kind === 'group' && Portal && h(GroupModal, { initial: modal.initial, bots, dict, workRoot, onClose: () => setModal(null), onSubmit: handleGroupSubmit, onDelete: async (id) => { const g = rooms.find((r) => r.id === id); await deleteGroupById(g || { id, title: '该群聊' }, true); }, Portal }),
      );
    }

    pureHelpers.foldConsecutiveTools = foldConsecutiveTools;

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
