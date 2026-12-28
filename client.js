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

    const CHIBI_3D_PAL = {
      deepseek: { hair: 0x3564f0, body: 0x3b5bf0, trim: 0xffffff, accent: 0x8fd3ff, skin: 0xffe9dc, hairStyle: 'pigtails' },
      claude: { hair: 0xe57943, body: 0xf5d8c2, trim: 0xe0764a, accent: 0xff9d5c, skin: 0xffebe0, hairStyle: 'bob' },
      chatgpt: { hair: 0x16b98d, body: 0x2dd4a8, trim: 0xffffff, accent: 0x86efac, skin: 0xffe9dc, hairStyle: 'bob' },
      gemini: { hair: 0x5a8cf8, body: 0x4b78e8, trim: 0xffd86b, accent: 0xffd86b, skin: 0xffe9dc, hairStyle: 'buns' },
      grok: { hair: 0x2b2f38, body: 0x374151, trim: 0xa3e635, accent: 0xa3e635, skin: 0xfde3d3, hairStyle: 'short' },
      kimi: { hair: 0x202748, body: 0x2d3566, trim: 0xc7d2fe, accent: 0xc7d2fe, skin: 0xffe9dc, hairStyle: 'long' },
      qwen: { hair: 0xa16ef7, body: 0xa78bfa, trim: 0xfff3b0, accent: 0xffffff, skin: 0xffe9dc, hairStyle: 'ponytail' },
      custom: { hair: 0x64748b, body: 0x94a3b8, trim: 0xf1f5f9, accent: 0xe2e8f0, skin: 0xffe9dc, hairStyle: 'short' },
    };

    function loadThreeScript() {
      if (window.THREE && window.THREE.WebGLRenderer) return Promise.resolve(window.THREE);
      if (window.__bcThreePromise) return window.__bcThreePromise;
      window.__bcThreePromise = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = `${API}/vendor/three.classic.js`;
        s.async = true;
        s.onload = () => {
          if (window.THREE && window.THREE.WebGLRenderer) { resolve(window.THREE); return; }
          window.__bcThreePromise = null;
          reject(new Error('3D 引擎脚本未正确初始化'));
        };
        s.onerror = () => { window.__bcThreePromise = null; reject(new Error('3D 引擎脚本下载失败')); };
        (document.head || document.documentElement).appendChild(s);
      });
      return window.__bcThreePromise;
    }

    function makeCanvasTexture(THREE, w, h, drawFn) {
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      drawFn(c.getContext('2d'), w, h);
      const tex = new THREE.CanvasTexture(c);
      tex.anisotropy = 8;
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    }

    function makeLabelSprite(THREE, name, tag, isActive = false) {
      const tex = makeCanvasTexture(THREE, 384, 96, (g, w, h) => {
        g.fillStyle = isActive ? 'rgba(255,250,235,0.97)' : 'rgba(255,255,255,0.96)';
        g.strokeStyle = isActive ? '#3b82f6' : '#cbd5e1';
        g.lineWidth = isActive ? 5 : 3;
        g.beginPath();
        if (g.roundRect) g.roundRect(5, 5, w - 10, h - 10, 30); else g.rect(5, 5, w - 10, h - 10);
        g.fill(); g.stroke();
        g.fillStyle = isActive ? '#1d4ed8' : '#0f172a';
        g.font = 'bold 36px "PingFang SC", "Microsoft YaHei", sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(tag ? `${name} · ${tag}` : name, w / 2, h / 2 + 2);
      });
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sp = new THREE.Sprite(mat);
      sp.scale.set(2.45, 0.61, 1);
      sp.renderOrder = 50;
      return sp;
    }

    // Rounded box geometry via extruded rounded rectangle shape (smooth bevel corners, no sharp cheap edges)
    function roundedBoxGeo(THREE, w, h, d, radius = 0.05, bevelSeg = 4) {
      const r = Math.min(radius, w / 2 - 0.001, d / 2 - 0.001);
      const s = new THREE.Shape();
      const x = -w / 2 + r, y = -d / 2 + r, rw = w - 2 * r, rh = d - 2 * r;
      s.moveTo(x, y);
      s.lineTo(x + rw, y);
      s.quadraticCurveTo(x + rw + r, y, x + rw + r, y + r);
      s.lineTo(x + rw + r, y + rh);
      s.quadraticCurveTo(x + rw + r, y + rh + r, x + rw, y + rh + r);
      s.lineTo(x, y + rh + r);
      s.quadraticCurveTo(x - r, y + rh + r, x - r, y + rh);
      s.lineTo(x - r, y + r);
      s.quadraticCurveTo(x - r, y, x, y);
      const geo = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: true, bevelThickness: Math.min(r * 0.35, h * 0.2), bevelSize: Math.min(r * 0.35, r * 0.35), bevelSegments: bevelSeg, curveSegments: 8, steps: 1 });
      geo.rotateX(-Math.PI / 2);
      geo.translate(0, -h / 2, 0);
      geo.computeVertexNormals();
      return geo;
    }

    function rbox(THREE, w, h, d, mat, radius = 0.05) {
      const m = new THREE.Mesh(roundedBoxGeo(THREE, w, h, d, radius), mat);
      m.castShadow = true; m.receiveShadow = true;
      return m;
    }

    // Procedural studio environment map (softbox lights reflection -> makes materials look like high-end vinyl figure render!)
    function buildStudioEnvironment(THREE, renderer) {
      try {
        const pmrem = new THREE.PMREMGenerator(renderer);
        const envScene = new THREE.Scene();
        envScene.background = new THREE.Color(0xf5f2eb);
        // Big softbox panels
        const panelMat = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide });
        const p1 = new THREE.Mesh(new THREE.PlaneGeometry(12, 8), panelMat); p1.position.set(0, 8, 6); p1.lookAt(0, 0, 0); envScene.add(p1);
        const p2 = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: 0xdbeafe, side: THREE.DoubleSide }));
        p2.position.set(-8, 5, -4); p2.lookAt(0, 0, 0); envScene.add(p2);
        const p3 = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: 0xffedd5, side: THREE.DoubleSide }));
        p3.position.set(8, 5, -2); p3.lookAt(0, 0, 0); envScene.add(p3);
        const rt = pmrem.fromScene(envScene, 0.04);
        pmrem.dispose();
        return rt.texture;
      } catch { return null; }
    }

    // Dynamic name + real-time work status label sprite (crisp retina canvas)
    function makeWorkBadgeSprite(THREE) {
      const c = document.createElement('canvas');
      c.width = 512; c.height = 160;
      const tex = new THREE.CanvasTexture(c);
      if ('colorSpace' in tex && THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 8;
      const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
      const sprite = new THREE.Sprite(mat);
      sprite.scale.set(3.4, 1.06, 1);
      sprite.renderOrder = 60;
      const draw = (name, tag, statusText, active) => {
        const g = c.getContext('2d');
        g.clearRect(0, 0, c.width, c.height);
        // Main card shadow & rounded body
        g.fillStyle = 'rgba(15,23,42,0.14)';
        g.beginPath(); g.roundRect(10, 12, c.width - 20, 128, 32); g.fill();
        g.fillStyle = active ? '#fffbeb' : '#ffffff';
        g.strokeStyle = active ? '#3b82f6' : '#cbd5e1';
        g.lineWidth = active ? 5 : 3;
        g.beginPath(); g.roundRect(10, 6, c.width - 20, 128, 32); g.fill(); g.stroke();
        // Name + tag
        g.fillStyle = active ? '#1d4ed8' : '#0f172a';
        g.font = 'bold 38px "PingFang SC", "Microsoft YaHei", sans-serif';
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(tag ? `${name} · ${tag}` : name, c.width / 2, 44);
        // Status text
        g.fillStyle = active ? '#047857' : '#64748b';
        g.font = '500 30px "PingFang SC", "Microsoft YaHei", sans-serif';
        const shortStatus = String(statusText || '').slice(0, 20);
        g.fillText(shortStatus, c.width / 2, 96);
        tex.needsUpdate = true;
      };
      draw('', '', '', false);
      return { sprite, draw };
    }

    // Code editor texture for monitor screen (draws realistic IDE layout with syntax colors)
    function drawCodeScreen(THREE, texture, working, isShell, phaseTick) {
      const c = texture.image;
      const scaleCtx = c.width / 512;
      const g = c.getContext('2d');
      g.save(); g.scale(scaleCtx, scaleCtx);
      const w = c.width / scaleCtx, h = c.height / scaleCtx;
      g.fillStyle = '#111827'; g.fillRect(0, 0, w, h);
      // Title bar
      g.fillStyle = '#1f2937'; g.fillRect(0, 0, w, 34);
      for (let i = 0; i < 3; i++) { g.fillStyle = ['#ef4444', '#fbbf24', '#22c55e'][i]; g.beginPath(); g.arc(20 + i * 20, 17, 6, 0, Math.PI * 2); g.fill(); }
      g.fillStyle = '#9ca3af'; g.font = 'bold 16px monospace'; g.fillText(isShell ? 'Terminal — npm' : working ? 'agent.ts — Working' : 'workspace', 86, 22);
      // Sidebar
      g.fillStyle = '#0b1220'; g.fillRect(0, 34, 44, h - 34);
      if (working) {
        const palette = isShell ? ['#4ade80', '#86efac', '#22d3ee'] : ['#60a5fa', '#c084fc', '#34d399', '#fbbf24'];
        for (let r = 0; r < 13; r++) {
          const y = 52 + r * 22;
          if (y > h - 16) break;
          g.fillStyle = '#475569'; g.font = '12px monospace'; g.fillText(String(r + 1).padStart(2, '0'), 8, y);
          const indent = ((r * 3 + phaseTick) % 4) * 14;
          const lineW = 60 + ((r * 37 + phaseTick * 5) % 150);
          g.fillStyle = palette[r % palette.length];
          g.fillRect(54 + indent, y - 10, Math.min(lineW, w - 120 - indent), 9);
          g.fillStyle = 'rgba(226,232,240,0.55)';
          g.fillRect(54 + indent + lineW + 8, y - 10, 40 + (r * 11) % 50, 9);
        }
        if (isShell) {
          g.fillStyle = '#052e16'; g.fillRect(44, h - 48, w - 44, 48);
          g.fillStyle = '#4ade80'; g.font = 'bold 16px monospace';
          g.fillText('> ' + (phaseTick % 2 === 0 ? 'Running build & tests...' : '✓ All checks passed'), 58, h - 18);
        }
        // Blinking cursor
        if (phaseTick % 2 === 0) { g.fillStyle = '#ffffff'; g.fillRect(w * 0.58, h - 64, 10, 14); }
      } else {
        g.fillStyle = '#334155'; g.font = '18px sans-serif';
        g.fillText('Standby · Ready for task', 70, h / 2);
      }
      g.restore();
      texture.needsUpdate = true;
    }

    function buildDeskProps3D(THREE, g, woodTopY) {
      const std = (c, r = 0.5) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.05 });
      // Stack of 2 books on desk left
      const b1 = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.32), std(0x3b82f6));
      b1.position.set(-0.95, woodTopY + 0.04, 0.78); b1.castShadow = true; g.add(b1);
      const b2 = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.07, 0.28), std(0xef4444));
      b2.position.set(-0.95, woodTopY + 0.115, 0.78); b2.rotation.y = 0.2; b2.castShadow = true; g.add(b2);

      // Coffee mug (lathe body + handle torus) with coffee surface
      const mug = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.08, 0.18, 18), std(0xffffff, 0.3));
      mug.position.set(0.92, woodTopY + 0.09, 0.82); mug.castShadow = true; g.add(mug);
      const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.078, 16), std(0x4a2511, 0.2));
      coffee.rotation.x = -Math.PI / 2; coffee.position.set(0.92, woodTopY + 0.175, 0.82); g.add(coffee);
      const handle = new THREE.Mesh(new THREE.TorusGeometry(0.05, 0.015, 8, 14), std(0xffffff, 0.3));
      handle.position.set(1.01, woodTopY + 0.09, 0.82); g.add(handle);

      // Desk lamp (base + curved stem + shade + warm glowing bulb)
      const lampBase = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.15, 0.04, 16), std(0x334155, 0.3));
      lampBase.position.set(-1.05, woodTopY + 0.02, 1.28); g.add(lampBase);
      const lampStem = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.65, 8), std(0x475569, 0.3));
      lampStem.position.set(-1.05, woodTopY + 0.34, 1.28); lampStem.rotation.z = -0.25; g.add(lampStem);
      const lampShade = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.2, 18, 1, true), new THREE.MeshStandardMaterial({ color: 0xf59e0b, side: THREE.DoubleSide, roughness: 0.4 }));
      lampShade.position.set(-0.98, woodTopY + 0.64, 1.28); lampShade.rotation.z = -0.3; g.add(lampShade);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), new THREE.MeshBasicMaterial({ color: 0xfff3c4 }));
      bulb.position.set(-0.97, woodTopY + 0.59, 1.28); g.add(bulb);

      // Pen holder with colorful pens
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.05, 0.14, 12), std(0x64748b));
      cup.position.set(1.05, woodTopY + 0.07, 1.25); g.add(cup);
      for (let p = 0; p < 3; p++) {
        const pen = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.2, 6), std([0xef4444, 0x3b82f6, 0xfacc15][p]));
        pen.position.set(1.05 + (p - 1) * 0.022, woodTopY + 0.15, 1.25); pen.rotation.z = (p - 1) * 0.2; g.add(pen);
      }
    }

    // Build HQ 3D chibi figure with hair styles, shoes, hoodie, facial details & articulated arms
    function buildChibi3D(THREE, brand) {
      const pal = CHIBI_3D_PAL[brand] || CHIBI_3D_PAL.custom;
      const root = new THREE.Group();
      const mat = (c, r = 0.38) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, metalness: 0.02, clearcoat: 0.55, clearcoatRoughness: 0.25 });

      // Legs & cute shoes (seated, sticking out from chair front toward desk +Z)
      const shoeMat = mat(0x2b2d42, 0.35);
      const pantsMat = mat(0x334155, 0.65);
      for (const sx of [-0.16, 0.16]) {
        const leg = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.2, 6, 12), pantsMat);
        leg.rotation.x = Math.PI / 2.2;
        leg.position.set(sx, 0.08, 0.2);
        leg.castShadow = true;
        root.add(leg);
        const shoe = new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), shoeMat);
        shoe.position.set(sx, 0.05, 0.38);
        shoe.scale.set(1, 0.72, 1.45);
        shoe.castShadow = true;
        root.add(shoe);
      }

      // Hoodie torso
      const bodyMat = mat(pal.body, 0.55);
      const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.24, 10, 22), bodyMat);
      torso.position.set(0, 0.4, 0);
      torso.scale.set(1.08, 1, 0.92);
      torso.castShadow = true;
      root.add(torso);
      // Hoodie front pocket
      const pocket = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.16, 0.08), mat(pal.body, 0.65));
      pocket.position.set(0, 0.32, 0.26);
      root.add(pocket);
      // Hoodie strings / drawstrings
      for (const sx of [-0.07, 0.07]) {
        const cord = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.14, 6), mat(pal.trim, 0.4));
        cord.position.set(sx, 0.5, 0.28);
        root.add(cord);
      }
      // Collar ribbon bowtie
      const tie = new THREE.Mesh(new THREE.OctahedronGeometry(0.06, 0), mat(pal.trim, 0.3));
      tie.position.set(0, 0.57, 0.28); tie.scale.set(1.2, 0.9, 0.5); root.add(tie);

      // Head group
      const head = new THREE.Group();
      head.position.set(0, 0.64, 0);
      root.add(head);
      const skinMat = mat(pal.skin, 0.38);
      const face = new THREE.Mesh(new THREE.SphereGeometry(0.5, 64, 48), skinMat);
      face.position.set(0, 0.44, 0);
      face.scale.set(1.08, 0.97, 0.98);
      face.castShadow = true;
      head.add(face);

      // Ears (cute small skin ears)
      for (const sx of [-1, 1]) {
        const ear = new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 10), skinMat);
        ear.position.set(sx * 0.52, 0.42, -0.02);
        head.add(ear);
      }

      const hairMat = mat(pal.hair, 0.45);
      // Back hair volume (shape depends on hairstyle)
      if (pal.hairStyle === 'long' || pal.hairStyle === 'pigtails') {
        const longBack = new THREE.Mesh(new THREE.CapsuleGeometry(0.46, 0.45, 10, 24), hairMat);
        longBack.position.set(0, 0.16, -0.14);
        longBack.scale.set(1.1, 1, 0.72);
        longBack.castShadow = true;
        head.add(longBack);
      } else {
        const bob = new THREE.Mesh(new THREE.SphereGeometry(0.52, 28, 20), hairMat);
        bob.position.set(0, 0.36, -0.12);
        bob.scale.set(1.1, 0.98, 0.9);
        head.add(bob);
      }
      // Hair cap hemisphere above forehead
      const hairCap = new THREE.Mesh(new THREE.SphereGeometry(0.545, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.44), hairMat);
      hairCap.position.set(0, 0.46, -0.04);
      hairCap.rotation.x = -0.22;
      hairCap.castShadow = true;
      head.add(hairCap);

      // 5 sculpted bangs across forehead
      for (let i = -2; i <= 2; i++) {
        const bang = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), hairMat);
        bang.position.set(i * 0.15, 0.68 - Math.abs(i) * 0.015, 0.36 - Math.abs(i) * 0.03);
        bang.scale.set(1.1, 0.95, 0.65);
        bang.rotation.z = -i * 0.14;
        head.add(bang);
      }
      // Side locks framing face
      for (const sx of [-1, 1]) {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.24, 6, 10), hairMat);
        lock.position.set(sx * 0.48, 0.4, 0.18);
        lock.rotation.z = sx * 0.1;
        head.add(lock);
      }

      // Big expressive glossy eyes with eyelashes & 2 highlights
      const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x172033, roughness: 0.08, metalness: 0.05, clearcoat: 1.0, clearcoatRoughness: 0.05 });
      const irisMat = new THREE.MeshStandardMaterial({ color: pal.accent, roughness: 0.2 });
      const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
      for (const ex of [-0.19, 0.19]) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.064, 20, 16), eyeMat);
        eye.position.set(ex, 0.41, 0.46);
        eye.scale.set(0.92, 1.32, 0.5);
        head.add(eye);
        const iris = new THREE.Mesh(new THREE.SphereGeometry(0.038, 12, 10), irisMat);
        iris.position.set(ex, 0.395, 0.487);
        iris.scale.set(1, 1.1, 0.3);
        head.add(iris);
        const gl1 = new THREE.Mesh(new THREE.SphereGeometry(0.022, 10, 8), whiteMat);
        gl1.position.set(ex + 0.018, 0.445, 0.495); head.add(gl1);
        const gl2 = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 6), whiteMat);
        gl2.position.set(ex - 0.016, 0.39, 0.492); head.add(gl2);
      }
      // Blush
      const blushMat = new THREE.MeshStandardMaterial({ color: 0xfb7185, roughness: 0.85, transparent: true, opacity: 0.52 });
      for (const bx of [-0.3, 0.3]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.058, 12, 10), blushMat);
        b.position.set(bx, 0.32, 0.405);
        b.scale.set(1.15, 0.6, 0.32);
        head.add(b);
      }
      // Smile mouth (cat-mouth 3 arc curves)
      const mouthCurve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(-0.05, 0.33, 0.482), new THREE.Vector3(0, 0.28, 0.492), new THREE.Vector3(0.05, 0.33, 0.482));
      const mouth = new THREE.Mesh(new THREE.TubeGeometry(mouthCurve, 12, 0.009, 6, false), new THREE.MeshBasicMaterial({ color: 0x9f1239 }));
      head.add(mouth);

      // Brand-specific 3D hairstyles & iconic accessories
      if (pal.hairStyle === 'pigtails') {
        // DeepSeek whale twin-tails + maid headband + whale tail back accessory
        for (const sx of [-1, 1]) {
          const tail = new THREE.Group();
          const tp = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.36, 8, 14), hairMat);
          tp.position.set(0, -0.2, 0); tp.rotation.z = sx * -0.3; tp.castShadow = true; tail.add(tp);
          const ribbon = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.03, 8, 16), mat(0xffffff));
          ribbon.rotation.x = Math.PI / 2; tail.add(ribbon);
          tail.position.set(sx * 0.54, 0.52, -0.14);
          head.add(tail);
        }
        // White ruffled maid headband
        for (let i = -4; i <= 4; i++) {
          const ruffle = new THREE.Mesh(new THREE.SphereGeometry(0.055, 10, 8), mat(0xffffff, 0.3));
          const a = i * 0.18;
          ruffle.position.set(Math.sin(a) * 0.51, 0.48 + Math.cos(a) * 0.5, 0.05);
          head.add(ruffle);
        }
        // Little blue whale ornament on hair side
        const whale = new THREE.Mesh(new THREE.SphereGeometry(0.09, 14, 10), mat(0x93c5fd));
        whale.position.set(-0.38, 0.82, 0.15); whale.scale.set(1.3, 0.8, 0.6); head.add(whale);
      } else if (brand === 'claude') {
        const bow = new THREE.Group();
        for (const sx of [-1, 1]) {
          const w = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 14), mat(0xfff7ed, 0.35));
          w.rotation.z = sx * Math.PI / 2; w.position.set(sx * 0.1, 0, 0); bow.add(w);
        }
        const knot = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), mat(pal.accent)); bow.add(knot);
        bow.position.set(0.3, 0.88, 0.15); bow.rotation.z = 0.2; head.add(bow);
      } else if (brand === 'gemini') {
        for (const sx of [-1, 1]) {
          const bun = new THREE.Mesh(new THREE.SphereGeometry(0.18, 18, 14), hairMat);
          bun.position.set(sx * 0.48, 0.8, -0.08); bun.castShadow = true; head.add(bun);
        }
        const starShape = new THREE.Shape();
        for (let i = 0; i < 10; i++) {
          const r = i % 2 === 0 ? 0.11 : 0.048, a = (i / 10) * Math.PI * 2 - Math.PI / 2;
          if (i === 0) starShape.moveTo(Math.cos(a) * r, Math.sin(a) * r); else starShape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
        }
        starShape.closePath();
        const star = new THREE.Mesh(new THREE.ExtrudeGeometry(starShape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.01, bevelThickness: 0.01 }), mat(0xffd86b, 0.25));
        star.position.set(0.3, 0.72, 0.42); head.add(star);
      } else if (brand === 'chatgpt') {
        for (let i = 0; i < 2; i++) {
          const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), mat(0x4ade80, 0.3));
          leaf.position.set(0.16 + i * 0.1, 0.94 + i * 0.04, 0.05); leaf.scale.set(0.45, 1.3, 0.35); leaf.rotation.z = -0.5 + i * 1.0; head.add(leaf);
        }
      } else if (brand === 'kimi') {
        const moon = new THREE.Mesh(new THREE.TorusGeometry(0.08, 0.03, 8, 18, Math.PI * 1.45), mat(0xfef08a, 0.25));
        moon.position.set(0.32, 0.8, 0.26); moon.rotation.z = 0.5; head.add(moon);
      } else if (brand === 'qwen') {
        const pt = new THREE.Group();
        const pony = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 0.4, 8, 16), hairMat);
        pony.position.set(0, -0.22, -0.06); pony.rotation.x = -0.3; pony.castShadow = true; pt.add(pony);
        pt.position.set(0.12, 0.95, -0.22); pt.rotation.z = -0.25; head.add(pt);
        // Cloud hairpin
        for (const [cx, cr] of [[-0.06, 0.05], [0.03, 0.068], [0.1, 0.05]]) {
          const puff = new THREE.Mesh(new THREE.SphereGeometry(cr, 10, 8), mat(0xffffff, 0.3));
          puff.position.set(-0.26 + cx, 0.85, 0.28); head.add(puff);
        }
      } else if (brand === 'grok') {
        const hb = new THREE.Mesh(new THREE.TorusGeometry(0.53, 0.035, 10, 28, Math.PI), mat(0x111827, 0.3));
        hb.position.set(0, 0.44, 0); head.add(hb);
        for (const sx of [-1, 1]) {
          const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 18), mat(0x1f2937, 0.3));
          cup.rotation.z = Math.PI / 2; cup.position.set(sx * 0.54, 0.44, 0); head.add(cup);
          const ring = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 8, 18), mat(0xa3e635, 0.2));
          ring.rotation.y = Math.PI / 2; ring.position.set(sx * 0.595, 0.44, 0); head.add(ring);
        }
      }

      // Articulated arms with shoulder sleeves & hands
      const armL = new THREE.Group(), armR = new THREE.Group();
      armL.position.set(-0.32, 0.5, 0.06);
      armR.position.set(0.32, 0.5, 0.06);
      for (const [grp, sx] of [[armL, -1], [armR, 1]]) {
        const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), bodyMat);
        grp.add(shoulder);
        const sleeve = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, 0.26, 8, 14), bodyMat);
        sleeve.rotation.x = Math.PI / 2.4;
        sleeve.position.set(sx * 0.03, -0.05, 0.17);
        sleeve.castShadow = true;
        grp.add(sleeve);
        const hand = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 12), skinMat);
        hand.position.set(sx * 0.04, -0.13, 0.32);
        hand.scale.set(1, 0.85, 1.1);
        hand.castShadow = true;
        grp.add(hand);
        root.add(grp);
      }

      return { root, head, armL, armR };
    }

    function buildPaperPlane3D(THREE) {
      const g = new THREE.Group();
      const geo = new THREE.BufferGeometry();
      const L = 0.55, S = 0.38;
      const verts = new Float32Array([
        0, 0.05, L,  -S, 0, -L,   0, 0.2, -L * 0.85,
        0, 0.05, L,   0, 0.2, -L * 0.85,  S, 0, -L,
        0, 0.05, L,   0, 0.2, -L * 0.85,  0, 0.0, -L * 0.9,
      ]);
      geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide, roughness: 0.4 }));
      mesh.castShadow = true;
      g.add(mesh);
      return g;
    }

    function OfficeRoomView({ activeRoom, roomMembers, iconUrl, onBackToChat }) {
      const mountRef = useRef(null);
      const [loadErr, setLoadErr] = useState('');
      const [ready, setReady] = useState(false);
      const sceneDataRef = useRef({ members: [], drafts: [], roomTitle: '' });

      useEffect(() => {
        sceneDataRef.current = { members: roomMembers || [], drafts: activeRoom.drafts || [], roomTitle: activeRoom.title || '', messages: activeRoom.messages || [] };
      }, [roomMembers, activeRoom.drafts, activeRoom.title, activeRoom.messages]);

      useEffect(() => {
        let cancelled = false;
        let cleanupFn = null;
        loadThreeScript().then((THREE) => {
          try {
          if (cancelled || !mountRef.current) return;
          const mount = mountRef.current;
          const W = mount.clientWidth || 900, H = mount.clientHeight || 560;

          const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
          renderer.setSize(W, H);
          renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
          renderer.shadowMap.enabled = true;
          renderer.shadowMap.type = THREE.PCFSoftShadowMap;
          if (THREE.ACESFilmicToneMapping) renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.12;
          if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
          mount.innerHTML = '';
          mount.appendChild(renderer.domElement);

          const scene = new THREE.Scene();
          scene.background = new THREE.Color(0xe9eef5);
          const envTex = buildStudioEnvironment(THREE, renderer);
          if (envTex) { scene.environment = envTex; scene.environmentIntensity = 0.65; }

          // Top-down roof view camera (isometric-ish from above)
          const frustum = 14.8;
          const camera = new THREE.OrthographicCamera(-frustum * (W / H) / 2, frustum * (W / H) / 2, frustum / 2, -frustum / 2, 0.1, 200);
          const camState = { azimuth: 0.12, elevation: 0.74, dist: 23, target: new THREE.Vector3(0, 0.6, 0) };
          const applyCam = () => {
            const { azimuth, elevation, dist, target } = camState;
            camera.position.set(target.x + Math.sin(azimuth) * Math.cos(elevation) * dist, target.y + Math.sin(elevation) * dist, target.z + Math.cos(azimuth) * Math.cos(elevation) * dist);
            camera.lookAt(target);
          };
          applyCam();

          // Lighting: hemisphere + warm directional sunlight with soft shadows
          scene.add(new THREE.AmbientLight(0xfff7ed, 0.42));
          const hemi = new THREE.HemisphereLight(0xffffff, 0xe8d5b7, 0.85);
          scene.add(hemi);
          const sun = new THREE.DirectionalLight(0xfff2dd, 1.65);
          sun.position.set(8, 18, 10);
          sun.castShadow = true;
          sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
          sun.shadow.camera.left = -16; sun.shadow.camera.right = 16;
          sun.shadow.camera.top = 16; sun.shadow.camera.bottom = -16;
          sun.shadow.camera.far = 60;
          scene.add(sun);

          // Hardwood floor texture (procedural canvas)
          const woodTex = makeCanvasTexture(THREE, 512, 512, (g, w, h) => {
            g.fillStyle = '#e2c299'; g.fillRect(0, 0, w, h);
            for (let row = 0; row < 8; row++) {
              for (let col = 0; col < 4; col++) {
                const off = (row % 2) * 64;
                const shadeVal = 210 + ((row * 7 + col * 13) % 30);
                g.fillStyle = `rgb(${shadeVal},${shadeVal - 30},${shadeVal - 65})`;
                g.fillRect(col * 128 + off - 64, row * 64 + 1, 126, 62);
              }
            }
          });
          woodTex.wrapS = THREE.RepeatWrapping; woodTex.wrapT = THREE.RepeatWrapping;
          woodTex.repeat.set(3, 3);
          const floor = new THREE.Mesh(new THREE.PlaneGeometry(24, 20), new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.8 }));
          floor.rotation.x = -Math.PI / 2;
          floor.receiveShadow = true;
          scene.add(floor);
          // Soft center rug
          const rug = new THREE.Mesh(new THREE.BoxGeometry(16, 0.03, 13), new THREE.MeshStandardMaterial({ color: 0xdbe7f3, roughness: 0.95 }));
          rug.position.y = 0.01;
          rug.receiveShadow = true;
          scene.add(rug);

          // Low perimeter walls (back & left) + window frames so it reads as a real 3D room from above
          const wallMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.9 });
          const wallBack = new THREE.Mesh(new THREE.BoxGeometry(24, 2.2, 0.35), wallMat);
          wallBack.position.set(0, 1.1, -10); wallBack.castShadow = true; wallBack.receiveShadow = true; scene.add(wallBack);
          const wallLeft = new THREE.Mesh(new THREE.BoxGeometry(0.35, 2.2, 20), wallMat);
          wallLeft.position.set(-12, 1.1, 0); wallLeft.castShadow = true; wallLeft.receiveShadow = true; scene.add(wallLeft);

          // Windows on back wall (blue glass panes)
          for (const wx of [-6, 0, 6]) {
            const win = new THREE.Mesh(new THREE.BoxGeometry(3.6, 1.3, 0.1), new THREE.MeshStandardMaterial({ color: 0x93c5fd, emissive: 0x1d4ed8, emissiveIntensity: 0.15 }));
            win.position.set(wx, 1.35, -9.8); scene.add(win);
          }

          // Whiteboard on back wall with room title
          const boardCanvas = makeCanvasTexture(THREE, 512, 180, (g) => {}); // draw dynamically below
          const boardMat = new THREE.MeshStandardMaterial({ map: boardCanvas });
          const board = new THREE.Mesh(new THREE.BoxGeometry(5.6, 1.9, 0.1), boardMat);
          board.position.set(0, 2.5, -9.6);
          scene.add(board);
          const drawBoard = (title) => {
            const c = boardCanvas.image;
            const g = c.getContext('2d');
            g.fillStyle = '#ffffff'; g.fillRect(0, 0, c.width, c.height);
            g.strokeStyle = '#94a3b8'; g.lineWidth = 10; g.strokeRect(5, 5, c.width - 10, c.height - 10);
            g.fillStyle = '#1e293b'; g.font = 'bold 42px "PingFang SC", "Microsoft YaHei", sans-serif'; g.textAlign = 'center';
            g.fillText(title || '协作小屋', c.width / 2, 86);
            g.fillStyle = '#3b82f6'; g.font = '24px sans-serif';
            g.fillText('Bot Crew Office', c.width / 2, 134);
            boardCanvas.needsUpdate = true;
          };
          drawBoard(activeRoom.title);

          // Potted plants in corners
          const makePlant = (px, pz) => {
            const g = new THREE.Group();
            const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.35, 0.65, 18), new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.7 }));
            pot.position.y = 0.33; pot.castShadow = true; g.add(pot);
            for (let i = 0; i < 6; i++) {
              const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 10), new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.6 }));
              const a = (i / 6) * Math.PI * 2;
              leaf.position.set(Math.cos(a) * 0.25, 0.9 + (i % 2) * 0.2, Math.sin(a) * 0.25);
              leaf.scale.set(0.6, 1.3, 0.6);
              leaf.castShadow = true;
              g.add(leaf);
            }
            g.position.set(px, 0, pz);
            scene.add(g);
          };
          makePlant(-10.4, -8.3); makePlant(10.4, -8.3); makePlant(-10.4, 8.3); makePlant(10.4, 8.3);
          // Corkboard with colorful sticky notes on back wall
          const cork = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.8, 0.08), new THREE.MeshStandardMaterial({ color: 0xc48a56, roughness: 0.95 }));
          cork.position.set(-7.2, 2.4, -9.75); scene.add(cork);
          for (let ni = 0; ni < 6; ni++) {
            const note = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.62), new THREE.MeshStandardMaterial({ color: [0xfef08a, 0xfbcfe8, 0xbbf7d0, 0xbfdbfe, 0xfed7aa, 0xfef08a][ni] }));
            note.position.set(-8.2 + (ni % 3) * 1.0, 2.7 - Math.floor(ni / 3) * 0.7, -9.7);
            note.rotation.z = (ni % 2 === 0 ? 0.08 : -0.06);
            scene.add(note);
          }
          // Wall clock with hands on back wall right
          const clockFace = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.62, 0.08, 32), new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.3 }));
          clockFace.rotation.x = Math.PI / 2; clockFace.position.set(7.4, 2.5, -9.78); scene.add(clockFace);
          const rim = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.05, 12, 32), new THREE.MeshStandardMaterial({ color: 0x334155 }));
          rim.position.set(7.4, 2.5, -9.74); scene.add(rim);
          const handM = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.48, 0.02), new THREE.MeshBasicMaterial({ color: 0x1e293b }));
          handM.position.set(7.4, 2.5, -9.72); handM.geometry.translate(0, 0.22, 0); scene.add(handM);
          // Frame poster
          const poster = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.8, 0.06), new THREE.MeshStandardMaterial({ color: 0x1e3a8a, roughness: 0.5 }));
          poster.position.set(9.6, 2.5, -9.78); scene.add(poster);
          const posterIn = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 2.5), new THREE.MeshStandardMaterial({ color: 0x60a5fa }));
          posterIn.position.set(9.6, 2.5, -9.74); scene.add(posterIn);
          // Window curtains on side wall
          for (const cz of [-5.5, 3.5]) {
            const curtain = new THREE.Mesh(new THREE.BoxGeometry(0.25, 2.6, 1.8), new THREE.MeshStandardMaterial({ color: 0x93c5fd, roughness: 0.8 }));
            curtain.position.set(-11.65, 1.5, cz); curtain.castShadow = true; scene.add(curtain);
          }


          // Workstations map
          let stations = [];
          const rebuildStations = (members) => {
            for (const s of stations) scene.remove(s.group);
            stations = [];
            const n = members.length;
            const rowCounts = layoutOfficeRows(Math.max(1, n));
            const groupSpacingX = 4.6, rowSpacingZ = 4.3;
            const totalRows = rowCounts.length;
            const rowZ = (rIdx) => (rIdx - (totalRows - 1) / 2) * rowSpacingZ;
            // Slight rotation of whole station so 3/4 of cute face is visible
            const stationYaw = 0.36;

            const phys = (c, r = 0.4, metal = 0.02) => new THREE.MeshPhysicalMaterial({ color: c, roughness: r, metalness: metal, clearcoat: 0.35, clearcoatRoughness: 0.3 });

            let idx = 0;
            rowCounts.forEach((cnt, rIdx) => {
              const startX = -((cnt - 1) * groupSpacingX) / 2;
              for (let c = 0; c < cnt; c++) {
                const m = members[idx++];
                if (!m) continue;
                const g = new THREE.Group();
                const sx = startX + c * groupSpacingX, sz = rowZ(rIdx);
                g.position.set(sx, 0, sz);
                g.rotation.y = stationYaw;

                // Desk tabletop (rounded corners) + dark edge bevel
                const top = rbox(THREE, 2.95, 0.14, 1.65, phys(0xdfa968, 0.38), 0.06);
                top.position.set(0, 0.94, 1.08); g.add(top);
                for (const [lx, lz] of [[-1.3, 0.38], [1.3, 0.38], [-1.3, 1.78], [1.3, 1.78]]) {
                  const leg = rbox(THREE, 0.12, 0.9, 0.12, phys(0x8c5a2b, 0.5), 0.03);
                  leg.position.set(lx, 0.45, lz); g.add(leg);
                }
                // Mouse pad + desk mat
                const matPad = rbox(THREE, 1.85, 0.02, 0.78, phys(0x1e293b, 0.85), 0.01);
                matPad.position.set(0, 1.015, 0.95); g.add(matPad);

                // Monitor ALIGNED STRAIGHT on desk, parallel to desk edge (facing -Z toward character; character sits slightly to the right so face not blocked)
                const monGroup = new THREE.Group();
                monGroup.position.set(-0.34, 1.01, 1.28); // centered-left on desk
                monGroup.rotation.y = Math.PI; // screen faces -Z directly toward character, stand straight & perpendicular!
                // Monitor outer bezel (rounded)
                const bezel = rbox(THREE, 1.48, 0.92, 0.08, new THREE.MeshStandardMaterial({ color: 0x111827, roughness: 0.25, metalness: 0.35 }), 0.03);
                bezel.position.set(0, 0.56, 0); monGroup.add(bezel);
                // Screen surface on +Z local of bezel (which after rotY=PI faces world -Z toward character)
                const codeTex = makeCanvasTexture(THREE, 1024, 640, () => {});
                drawCodeScreen(THREE, codeTex, false, false, 0);
                const scrMat = new THREE.MeshStandardMaterial({ map: codeTex, emissive: 0xffffff, emissiveMap: codeTex, emissiveIntensity: 0.6, roughness: 0.2 });
                const scr = new THREE.Mesh(new THREE.PlaneGeometry(1.36, 0.8), scrMat);
                scr.position.set(0, 0.56, 0.045); monGroup.add(scr);
                // Sleek aluminum stand neck & rounded base
                const neck = rbox(THREE, 0.1, 0.24, 0.08, phys(0x9ca3af, 0.3, 0.5), 0.02);
                neck.position.set(0, 0.12, -0.01); monGroup.add(neck);
                const mbase = rbox(THREE, 0.56, 0.035, 0.38, phys(0x9ca3af, 0.3, 0.5), 0.015);
                mbase.position.set(0, 0.015, 0); monGroup.add(mbase);
                g.add(monGroup);

                // Mechanical keyboard (centered under character's hands, straight with desk)
                const kb = rbox(THREE, 1.02, 0.07, 0.36, phys(0xe5e7eb, 0.3), 0.02);
                kb.position.set(-0.12, 1.05, 0.88); g.add(kb);
                const keyColors = [0x334155, 0x334155, 0x334155, 0x334155, 0x475569, 0x334155];
                for (let r = 0; r < 4; r++) {
                  for (let k = 0; k < 12; k++) {
                    const isAccent = (r === 0 && k >= 10) || (r === 3 && k === 5);
                    const key = rbox(THREE, 0.062, 0.032, 0.062, phys(isAccent ? 0x3b82f6 : 0x334155, 0.45), 0.012);
                    key.position.set(-0.43 + k * 0.078, 0.045, -0.125 + r * 0.082);
                    kb.add(key);
                  }
                }
                // Mouse (rounded ergonomic)
                const mouse = new THREE.Mesh(new THREE.SphereGeometry(0.085, 20, 14), phys(0xf8fafc, 0.2));
                mouse.position.set(0.58, 1.05, 0.88); mouse.scale.set(0.85, 0.55, 1.35); mouse.castShadow = true; g.add(mouse);

                // Desk props (books, coffee mug, lamp, pens)
                buildDeskProps3D(THREE, g, 1.01);

                // Ergonomic office chair (rounded backrest + armrests)
                const chairMat = phys(0x334155, 0.6);
                const seat = rbox(THREE, 1.08, 0.12, 1.0, chairMat, 0.05);
                seat.position.set(0, 0.46, -0.12); g.add(seat);
                const backrest = rbox(THREE, 1.06, 1.1, 0.13, chairMat, 0.06);
                backrest.position.set(0, 1.02, -0.62); backrest.rotation.x = -0.1; g.add(backrest);
                for (const sx of [-0.58, 0.58]) {
                  const armRest = rbox(THREE, 0.08, 0.06, 0.65, chairMat, 0.02);
                  armRest.position.set(sx, 0.78, -0.1); g.add(armRest);
                }
                const post = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.42, 14), phys(0x9ca3af, 0.25, 0.7));
                post.position.set(0, 0.22, -0.12); g.add(post);
                // Chair 5-star base legs
                for (let i = 0; i < 5; i++) {
                  const a = (i / 5) * Math.PI * 2;
                  const foot = rbox(THREE, 0.42, 0.05, 0.07, chairMat, 0.02);
                  foot.position.set(Math.cos(a) * 0.2, 0.04, -0.12 + Math.sin(a) * 0.2);
                  foot.rotation.y = -a; g.add(foot);
                }

                // Chibi worker (sitting slightly to the right of monitor line so cute face never hidden by screen!)
                const chibi = buildChibi3D(THREE, m.brand);
                chibi.root.position.set(0.14, 0.48, -0.05);
                g.add(chibi.root);

                // High-res dynamic name + live status badge above desk
                const badge = makeWorkBadgeSprite(THREE);
                badge.draw(m.name, botShortTag(m), '待命中', false);
                badge.sprite.position.set(0, 3.2, 0.15);
                g.add(badge.sprite);

                scene.add(g);
                stations.push({ botId: m.id, name: m.name, group: g, chibi, scrMat, codeTex, lastTick: -1, badge, lastStatus: '待命中', lastActive: false, x: sx, z: sz });
              }
            });
            return rowCounts;
          };

          rebuildStations(sceneDataRef.current.members);
          let lastMembersKey = sceneDataRef.current.members.map((m) => m.id + m.brand).join(',');
          let lastRoomTitle = sceneDataRef.current.roomTitle;

          // Plane animations
          const planes = [];
          const prevDraftBotIds = new Set(sceneDataRef.current.drafts.map((d) => d.botId));
          const prevLastBotMsgId = { v: null };

          const spawnPlane = (fromBotId, toBotId) => {
            const s0 = stations.find((s) => s.botId === fromBotId);
            const s1 = stations.find((s) => s.botId === toBotId);
            if (!s0 || !s1 || s0 === s1) return;
            const mesh = buildPaperPlane3D(THREE);
            scene.add(mesh);
            planes.push({
              mesh,
              start: performance.now(),
              dur: 1250,
              p0: new THREE.Vector3(s0.x, 1.9, s0.z + 0.5),
              p1: new THREE.Vector3(s1.x, 1.9, s1.z + 0.5),
            });
          };

          // Mouse drag to rotate & wheel zoom
          let dragging = false, lastX = 0, lastY = 0;
          const dom = renderer.domElement;
          const onDown = (e) => { dragging = true; lastX = e.clientX; lastY = e.clientY; };
          const onMove = (e) => {
            if (!dragging) return;
            camState.azimuth -= (e.clientX - lastX) * 0.006;
            camState.elevation = Math.max(0.35, Math.min(1.45, camState.elevation + (e.clientY - lastY) * 0.005));
            lastX = e.clientX; lastY = e.clientY;
            applyCam();
          };
          const onUp = () => { dragging = false; };
          const onWheel = (e) => { e.preventDefault(); camState.dist = Math.max(10, Math.min(36, camState.dist + e.deltaY * 0.012)); applyCam(); };
          dom.addEventListener('pointerdown', onDown);
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
          dom.addEventListener('wheel', onWheel, { passive: false });

          const onResize = () => {
            if (!mountRef.current) return;
            const w = mountRef.current.clientWidth || 900, h = mountRef.current.clientHeight || 560;
            renderer.setSize(w, h);
            camera.left = -frustum * (w / h) / 2; camera.right = frustum * (w / h) / 2;
            camera.top = frustum / 2; camera.bottom = -frustum / 2;
            camera.updateProjectionMatrix();
          };
          let ro = null;
          if (typeof ResizeObserver !== 'undefined') { ro = new ResizeObserver(onResize); ro.observe(mount); }

          let raf = null;
          const animate = (now) => {
            raf = requestAnimationFrame(animate);
            if (document.visibilityState === 'hidden') return;

            // Rebuild stations if member list changed
            const curMembers = sceneDataRef.current.members || [];
            const mKey = curMembers.map((m) => m.id + m.brand).join(',');
            if (mKey !== lastMembersKey) { lastMembersKey = mKey; rebuildStations(curMembers); }

            // Spawn handoff paper planes on real events
            const draftsNow = sceneDataRef.current.drafts || [];
            const msgsNow = sceneDataRef.current.messages || [];
            const lastBotMsg = [...msgsNow].reverse().find((m) => m.kind === 'bot');
            if (lastBotMsg && prevLastBotMsgId.v === null) prevLastBotMsgId.v = lastBotMsg.id;
            else if (lastBotMsg && lastBotMsg.id !== prevLastBotMsgId.v) {
              prevLastBotMsgId.v = lastBotMsg.id;
              const mentioned = curMembers.find((m) => m.id !== lastBotMsg.botId && String(lastBotMsg.text || '').includes('@' + m.name));
              if (mentioned) spawnPlane(lastBotMsg.botId, mentioned.id);
            }
            for (const d of draftsNow) {
              if (!prevDraftBotIds.has(d.botId)) {
                // Check who called them
                const caller = [...msgsNow].reverse().find((m) => m.kind === 'bot' && m.botId !== d.botId);
                const targetBot = curMembers.find((m) => m.id === d.botId);
                if (caller && targetBot && String(caller.text || '').includes('@' + targetBot.name)) {
                  spawnPlane(caller.botId, d.botId);
                }
              }
            }
            prevDraftBotIds.clear();
            for (const d of draftsNow) prevDraftBotIds.add(d.botId);

            // Animate each station's chibi according to real work status
            for (const s of stations) {
              const d = draftsNow.find((x) => x.botId === s.botId);
              const isWork = Boolean(d);
              const isShell = /pwsh|bash|sh|run_code/.test(d?.activity?.toolName || '');
              const isThink = isWork && !d.text && !(d.activity && d.activity.toolName);
              const t = now / 1000 + s.x;

              // Update work status badge when changed
              let statusText = '待命中';
              if (isWork) {
                const act = d.activity || {};
                if (act.toolName) {
                  const fn = String(act.detail || '').split(/[\\/]/).pop() || act.detail || '';
                  statusText = isShell ? '执行命令: ' + fn : (act.toolName === 'read' ? '读 ' + fn : (act.toolName === 'edit' || act.toolName === 'write' ? '写 ' + fn : '工具 ' + act.toolName));
                } else statusText = d.text ? '正在写回复…' : '正在思考…';
              }
              if (s.lastStatus !== statusText || s.lastActive !== isWork) {
                s.lastStatus = statusText; s.lastActive = isWork;
                s.badge.draw(s.name, botShortTag({ brand: (stations.find(x => x.botId === s.botId) ? undefined : '') }), statusText, isWork);
                // Draw with tag passed from members
                const mObj = (sceneDataRef.current.members || []).find((mm) => mm.id === s.botId);
                s.badge.draw(s.name, botShortTag(mObj || {}), statusText, isWork);
              }

              if (isWork) {
                const freq = isShell ? 28 : 16;
                s.chibi.armL.rotation.x = Math.sin(t * freq) * 0.35 - 0.15;
                s.chibi.armR.rotation.x = Math.sin(t * freq + Math.PI) * 0.35 - 0.15;
                s.chibi.head.rotation.y = isThink ? Math.sin(t * 2.2) * 0.22 : Math.sin(t * 4) * 0.05;
                s.chibi.head.rotation.z = isThink ? Math.sin(t * 1.5) * 0.12 : 0;
                s.chibi.root.position.y = 0.35 + Math.abs(Math.sin(t * freq * 0.5)) * 0.025;
                const tick = Math.floor(now / 180);
                if (s.lastTick !== tick) { s.lastTick = tick; drawCodeScreen(THREE, s.codeTex, true, isShell, tick); }
              } else {
                s.chibi.armL.rotation.x *= 0.9; s.chibi.armR.rotation.x *= 0.9;
                s.chibi.head.rotation.y *= 0.92; s.chibi.head.rotation.z *= 0.92;
                s.chibi.root.position.y = 0.35 + Math.sin(t * 2) * 0.008;
                if (s.lastTick !== -1) { s.lastTick = -1; drawCodeScreen(THREE, s.codeTex, false, false, 0); }
              }
            }

            // Animate paper planes along 3D parabolic curve
            for (let i = planes.length - 1; i >= 0; i--) {
              const pl = planes[i];
              const p = (now - pl.start) / pl.dur;
              if (p >= 1) { scene.remove(pl.mesh); planes.splice(i, 1); continue; }
              const x = pl.p0.x + (pl.p1.x - pl.p0.x) * p;
              const z = pl.p0.z + (pl.p1.z - pl.p0.z) * p;
              const y = pl.p0.y + (pl.p1.y - pl.p0.y) * p + Math.sin(p * Math.PI) * 2.4;
              pl.mesh.position.set(x, y, z);
              pl.mesh.rotation.y = Math.atan2(pl.p1.x - pl.p0.x, pl.p1.z - pl.p0.z);
              pl.mesh.rotation.x = -Math.cos(p * Math.PI) * 0.4;
              pl.mesh.rotation.z = Math.sin(p * Math.PI * 2) * 0.25;
            }

            if (typeof handM !== 'undefined') handM.rotation.z = -now / 20000;
            renderer.render(scene, camera);
          };
          raf = requestAnimationFrame(animate);
          setReady(true);

          cleanupFn = () => {
            try {
              if (raf) cancelAnimationFrame(raf);
              if (ro) ro.disconnect();
              dom.removeEventListener('pointerdown', onDown);
              window.removeEventListener('pointermove', onMove);
              window.removeEventListener('pointerup', onUp);
              dom.removeEventListener('wheel', onWheel);
              renderer.dispose();
              if (dom.parentNode === mount) mount.removeChild(dom);
            } catch { /* ignore */ }
          };
          } catch (err) { if (!cancelled) setLoadErr(err?.message || String(err)); }
        }).catch((e) => { if (!cancelled) setLoadErr(e?.message || String(e)); });

        return () => { cancelled = true; if (cleanupFn) cleanupFn(); };
      }, []);

      return h('div', { className: 'bc-office-room', style: { flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'var(--dsw-alias-bg-base)' } },
        h('div', { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 18px', background: 'var(--dsw-alias-bg-layer-1)', borderBottom: '1px solid var(--dsw-alias-border-l1)', flex: 'none' } },
          h('div', { style: { display: 'flex', alignItems: 'center', gap: 10 } },
            h('strong', { style: { fontSize: 13.5 } }, `${activeRoom.title} · 3D 工作小屋`),
            h('span', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } }, '3D 渲染 · 拖动画面可旋转视角 · 滚轮缩放'),
          ),
          h('button', { type: 'button', className: 'bc-btn', onClick: onBackToChat }, '返回群聊'),
        ),
        h('div', { style: { flex: 1, minHeight: 0, position: 'relative' } },
          // React NEVER renders children inside mountRef — Three.js owns that DOM exclusively (prevents removeChild reconcile crash)
          h('div', { ref: mountRef, style: { position: 'absolute', inset: 0 } }),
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

    // Isolated live draft bubbles: when only reasoning is streaming, show ONLY the ReasoningBox (no duplicate empty bubble!)
    const DraftBubbles = memoFn(function DraftBubbles({ drafts, botMeta, iconUrl, typingLabel, Portal, onStopBot }) {
      const stopBtn = (botId) => onStopBot ? h('button', {
        type: 'button', title: '只停止这位 Bot（其他 Bot 继续）', onClick: (e) => { e.stopPropagation(); onStopBot(botId); },
        style: { fontSize: 10.5, padding: '1px 7px', borderRadius: 6, border: '1px solid var(--dsw-alias-border-l2)', background: 'var(--dsw-alias-bg-layer-1)', color: 'var(--dsw-alias-state-error-primary, #dc2626)', cursor: 'pointer' },
      }, '停止') : null;
      return h(React.Fragment, null, (drafts || []).map((d) => {
        const b = (botMeta && botMeta[d.botId]) || {};
        const hasText = Boolean(d.text && d.text.trim());
        if (!hasText && d.reasoning && d.reasoning.trim()) {
          return h('div', { key: `draft-${d.botId}`, className: 'bc-msg', 'data-draft': 'true' },
            h(BrandAvatar, { brand: b.brand || '', name: b.name || 'B', iconUrl }),
            h('div', { style: { flex: 1, maxWidth: '85%' } },
              h(ReasoningBox, { text: d.reasoning, titleName: b.name, live: true, Portal }),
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
                  h('span', null, '正在发言…'),
                ),
                h('span', { style: { marginLeft: 'auto' } }, stopBtn(d.botId)),
              ),
              d.text ? h(RichText, { text: d.text }) : '',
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
      const names = [...new Set(group.items.map((i) => i.toolName || 'tool'))].slice(0, 3).join('、');
      return h('div', { style: { fontSize: 11.5, color: 'var(--dsw-alias-label-secondary)' } },
        h('button', {
          type: 'button',
          style: { border: '1px solid var(--dsw-alias-border-l1)', background: 'var(--dsw-alias-bg-layer-2)', color: 'var(--dsw-alias-label-secondary)', borderRadius: 6, padding: '3px 10px', fontSize: 11.5, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 },
          onClick: () => setOpen((v) => !v),
        },
          h('span', null, group.items.some((i) => i.toolStatus === 'error') ? '❌' : '🔧'),
          h('span', null, `${group.senderName || 'Bot'} 调用了 ${group.count} 次工具（${names}）`),
          group.items.some((i) => i.toolStatus === 'error') && h('span', { style: { color: 'var(--dsw-alias-state-error-primary, #dc2626)', fontSize: 11 } }, `${group.items.filter((i) => i.toolStatus === 'error').length} 失败`),
          h('span', { style: { opacity: .65 } }, open ? '▾ 收起' : '▸ 展开'),
        ),
        open && h('div', { style: { marginTop: 5, display: 'flex', flexDirection: 'column', gap: 3, paddingLeft: 14, borderLeft: '2px solid var(--dsw-alias-border-l1)' } },
          group.items.map((it) => h('div', { key: it.id, className: 'bc-tool', 'data-status': it.toolStatus || 'running', style: { animation: 'none', maxWidth: '100%' }, title: it.text }, `${it.toolStatus === 'error' ? '❌' : it.toolStatus === 'success' ? '✅' : '🔧'} ${it.text}`)),
        ),
      );
    });

    // Memoized historical message list: consecutive tool rows folded automatically so chat stays clean
    const HistoryMessageList = memoFn(function HistoryMessageList({ messages, botMeta, labels, iconUrl, onApproval, Portal, onPrioritize, onRetry, onForward, forwardTargets, forwardOpenId, activeHitId }) {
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
                initial?.id ? h(GroupAvatarImg, { roomId: initial.id, avatarVersion: initial.avatarVersion, size: 52, radius: 14 })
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
                            try { await post('group-avatar', { roomId: initial.id, dataUrl: rd.result }); await fetchSnapshot?.(); onClose?.(); } catch (err) { window.alert(err.message); }
                          };
                          rd.readAsDataURL(f);
                        },
                      }),
                    ),
                    h('button', { type: 'button', className: 'bc-btn', style: { fontSize: 12 }, onClick: async () => { await post('group-avatar', { roomId: initial.id, dataUrl: '' }); await fetchSnapshot?.(); onClose?.(); } }, '恢复默认鲸鱼娘'),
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
              h('span', { style: { fontFamily: 'monospace', fontSize: 11.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', minWidth: 0, flex: 1 }, title: f.path }, f.path),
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
      const [panelTitle, setPanelTitle] = useState(() => readSidePref('bot-crew:panelTitle', '') || 'Bot 群聊');
      const savePanelTitle = (name) => { setPanelTitle(name); writeSidePref('bot-crew:panelTitle', name); };
      const [pendingAttachments, setPendingAttachments] = useState([]);
      useEffect(() => { setPendingAttachments([]); }, [activeRoomId]);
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
        const mentions = mentionIds;
        setMentionIds([]);
        setBusyRooms((s) => ({ ...s, [roomId]: true }));
        try {
          await post('send', { roomId, text, mentionIds: mentions, files: filesToSend });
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
                  ? h(OfficeRoomView, { activeRoom, roomMembers, iconUrl, onBackToChat: () => setViewTab('chat') })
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
                h(CompactComposer, {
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
