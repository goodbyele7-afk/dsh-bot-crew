# 工具驱动派活与文件写锁（路线 A + B）Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use subagent-driven-development or executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让 Bot 通过底层协作工具（`crew_handoff` / `crew_report_done` / `crew_ask` / `crew_team_status`）和文件写锁真正交接任务与停手等待，而不是靠文本里的 `@` 和口头约定。

**Architecture:** 新增独立模块 `lib/tickets.js`（纯数据状态机：工单 CRUD、文件锁归属查询、看板卡片同步）与 `lib/collab-tools.js`（`defineTool` 定义 + `guard` 拒绝逻辑 + 工具可见性限制辅助）。`engine.js` 负责在创建 Bot Agent 时挂载工具与守卫、管理每次群运行的 `leadCycle`（普通态 / 派活等待态 / 汇总验收态）并在所有派单完成后自动唤醒组长汇总。

**Tech Stack:** Node.js ESM（`node:test` + `node:assert/strict`）、DSH `@deepseek-ai/dsh-tools` 的 `defineTool` / `ctx.tools.register` / `ctx.tools.guard` / `ctx.tools.restrict`（通过动态导入或宿主 `ctx.get` 获取，测试环境用纯 mock ctx 兼容，不强依赖 Electron asar）。

**Spec:** `docs/superpowers/specs/2026-12-28-tool-driven-handoff-design.md`

## Global Constraints
- 私聊（`room.type === 'dm'`）行为完全不变，不启用工单状态机。
- 用户手动 `@` 谁必须仍会叫醒谁（接入同一工单循环，不再被跳过 BFS）。
- 全程 TDD：每个功能先写失败测试、跑失败、再实现到全绿；测试命令使用 `ELECTRON_RUN_AS_NODE=1` + `--test --test-force-exit --test-isolation=none`（Windows 沙箱必须）。
- 绝不发 GitHub Release，除非用户明确要求。

## Review Focus
- 模型调了 `crew_handoff` 后还想继续调 `write`：必须由 `terminateRun` + guard 同时拦下（Task 3、4 覆盖）。
- 成员只回文字没调 `crew_report_done`：回合结束必须兜底结单，绝不把组长卡死在无限等待（Task 4 覆盖）。
- 两个成员 `crew_handoff` 传入同一文件路径：不自动抢走别人未完成的文件锁，返回提示（Task 1、3 覆盖）。
- 用户手动 `@Kimi` 且 Kimi 又 `@Claude`：派单循环继续把 `@Claude` 转成工单派给 Claude（Task 4 覆盖）。
- 组长闲聊（只输出文字未派单）：直接回复，不写工单、不改看板（Task 4 覆盖）。

---

### Task 1: 工单数据层 `lib/tickets.js`（纯函数/类，零宿主依赖）

**Files:**
- Create: `lib/tickets.js`
- Test: `test/tickets.test.mjs`

**Interfaces:**
- Produces:
  - `createTicketStore(room)` → 操作 `room.tickets`（若不存在则初始化 `[]` 与 `room.nextTicketSeq || 1`）与 `room.tasks`（现有看板数组，格式 `{ id, title, status: 'todo'|'doing'|'done', assignee, ticketId, detail }` —— 先读 `store.js` 里现有 `tasks` 结构并保持兼容）。
  - 方法：
    - `create({ fromBotId, toBotId, kind, instruction, files = [], summary = '' })` → 返回 ticket 对象 `{ id, roomId, fromBotId, toBotId, kind, instruction, files: [...], status: 'open', summary, createdAt, doneAt: null, result: '' }`，并同步在 `room.tasks` 添加 `doing` 卡片（`ticketId` 关联）。
    - `complete(idsOrFilter, { summary, result })` → 把匹配且 `open` 的工单置为 `done`（写 `doneAt`/`result`），对应看板卡片移到 `done`。
    - `findOpenByOwner(botId)` → 该成员名下 `kind !== 'consult'` 且 `status === 'open'` 的工单数组。
    - `listOpenNonConsult()` → 所有进行中非咨询工单。
    - `findFileLock(absPath, projectDir, { excludeBotId } = {})` → 返回持有该规范化路径的 open 工单（排除 `excludeBotId`），文件匹配对 `files` 里每个条目用 `path.resolve(projectDir, f)` 后小写比较；目录形式（以 `/` 结尾）匹配其下文件。
    - `resolveBot(target, members)` → 接受 bot id、精确名字、大小写不敏感名字或唯一包含短名，返回 bot 对象或 `null`；重名/歧义返回 `null` 并带可选 `.ambiguous` 说明。
    - `assertFilesAvailable(files, projectDir, ownerBotId)` → 返回 `{ ok: true }` 或 `{ ok: false, conflicts: [{ file, ownerName, ticketId }] }`。

- [ ] **Step 1: 写失败测试** `test/tickets.test.mjs`，断言：
  - 创建 2 张工单后 `listOpenNonConsult().length === 2`、`nextTicketSeq` 自增、`room.tasks` 出现 2 条 `ticketId` 对应卡片；
  - `findFileLock(path.join(projectDir, 'src/auth.js'), projectDir)` 命中锁定它的工单，且 `excludeBotId` 为持有人时不命中；
  - `complete` 后工单 `status === 'done'`、锁释放、对应看板卡片变成 `done`；
  - 文件重叠冲突 `assertFilesAvailable` 返回 `ok: false` 与冲突 owner 名；
  - `resolveBot('kimi', members)` 和 `resolveBot('Kimi', members)` 都能找到 Kimi，未知名返回 `null`。
- [ ] **Step 2: 跑 `node --test --test-force-exit --test-isolation=none test/tickets.test.mjs` 确认失败（模块不存在）。**
- [ ] **Step 3: 实现 `lib/tickets.js`（纯 JS，先读 `store.js` 的 task 结构以对齐字段名）。**
- [ ] **Step 4: 重跑确认 PASS，提交。**

### Task 2: 协作工具与守卫 `lib/collab-tools.js`

**Files:**
- Create: `lib/collab-tools.js`
- Test: `test/collab-tools.test.mjs`

**Interfaces:**
- Consumes: Task 1 的工单操作函数（以 `ticketApi` 参数传入：`{ list, create, complete, findOpenByOwner, findFileLock, assertFilesAvailable, resolveBot }`），避免模块间循环依赖。
- Produces:
  - `buildCollabToolDefs({ ticketApi, members, selfBot, room, projectDir, runtime, onEvent })` → 返回 4 个普通工具定义对象数组（纯对象 `{ name, description, parameters, output: { schema: {type:'object'}, render }, execute }`，在 engine 里用宿主 `defineTool` 包装或直接传给注册器——为兼容测试与 PTC，提供 `toDefineTool` 包装函数接收 `defineTool`）：
    - `crew_handoff(to, task, files?, summary?)`：校验目标非本人；若文件锁冲突则返回 `{ ok:false, error, conflicts }` 而不改状态；成功则建 `task` 工单、记录 `runtime.handoffCount = (runtime.handoffCount||0)+1`、往 `runtime.dispatchedTicketIds` push 工单 id、置 `runtime.terminateRun = true`，返回 `{ ok: true, ticketId, message: '派单成功。你已停止执行并进入等待状态，请不要再调用写文件或运行命令工具，等系统唤醒你汇总。' }`。调用 `onEvent({ type: 'handoff', ticket })` 通知引擎写群消息卡片。
    - `crew_report_done(summary, result)`：将本 Bot 名下 open 任务工单结单，写 `summary`/`result`，置 `runtime.terminateRun = true`，触发 `onEvent({ type: 'report_done', tickets, summary })`。
    - `crew_ask(to, question)`：建 `consult` 工单，触发 `onEvent({ type: 'consult', ticket })`，置 `runtime.terminateRun = true`，返回提示「咨询请求已发出，本轮结束；收到对方回答后系统会通知你继续」。
    - `crew_team_status()`：返回 `{ openTickets: [...], otherBotsBusy: [...], recentDone: [...] }`。
  - `createToolGuard({ getRoom, ticketApi, projectDir, runtime, selfBot, isWriteToolName })` → 返回同步守卫函数 `guard(exec)`：若 `isWriteToolName(exec.name || exec.definition?.name)`，提取 `args.file_path || args.path || args.file` 解析绝对路径：
    - `runtime.blockWrites === true`（组长派活等待态）→ 返回拒绝字符串「当前处于派活等待状态，组长只负责派单与汇总，请等成员 `crew_report_done` 后由系统唤醒你验收。」
    - `runtime.terminateRun === true` → 返回拒绝字符串「派活/交差指令已生效，本轮执行已结束，请勿继续修改文件。」
    - 文件被其他成员的 open 工单锁定 → 返回含负责人姓名与工单号及建议 `crew_ask` 的拒绝字符串。
    - 否则返回 `undefined`（放行）。
  - `isWriteToolName(name)` → 匹配 `/^(write|edit|multiedit|multi_edit|apply_patch|file_write|write_file|edit_file|str_replace.*)$/i`。
  - `toolStateBlock(ticketApi, selfBot, projectDir)` → 返回一小段中文文本摘要（当前进行中工单 id/负责人/文件），供注入 prompt。

- [ ] **Step 1: 写失败测试** `test/collab-tools.test.mjs`：覆盖 `handoff` 成功（工单+`terminateRun`+`onEvent`）、`handoff` 锁冲突拒绝、`report_done` 结单、`guard` 对越界写文件和 `blockWrites` 的拒绝、读工具与未锁定文件放行。
- [ ] **Step 2: 跑测试确认失败。**
- [ ] **Step 3: 实现 `lib/collab-tools.js`（`parameters` 使用 DSH 统一 schema DSL：`{ type: 'string', required: true, description: '...' }`、`{ type: 'array', items: { type: 'string' }, description: '...' }`，先看 `dsh-tools` README 确认 array items 字段名——使用运行时兼容的 object/json 形式并保证无 schema 校验异常）。**
- [ ] **Step 4: 测试通过，提交。**

### Task 3: `engine.js` 接入工具注册、守卫与按角色权限裁剪

**Files:**
- Modify: `lib/engine.js`（`_ensureBotAgent` 与 `setup` 回调）
- Test: `test/engine-collab-tools.test.mjs`

**Interfaces:**
- Consumes: `buildCollabToolDefs`, `createToolGuard`, `isWriteToolName`（Task 2）。
- Produces:
  - `_ensureBotAgent` 的 `setup(agentCtx, agent)` 中：
    - 注册 4 个协作工具到 `agentCtx.tools.register(...)`（仅当 `this.ctx.tools` 可用且群聊环境；为支持 PTC 与 Native 双根注册表，统一通过 `agentCtx.tools.register(def)`，宿主会按作用域下发到根注册表——注意 README 说明 PTC 下 `ctx.tools` 只暴露 `run_code` 但工具会作为程序内绑定可用；**必须确认 PTC 预设下模型能否直接看到并调用非 `run_code` 工具**，见 Step 2 调查）。
    - 注册 `agentCtx.tools.guard(createToolGuard(...))`。
    - 维护 `this.botRuntimes`（`Map<"${bot.id}::${roomId}", runtime>`），每个 runtime 含 `{ terminateRun, blockWrites, dispatchedTicketIds, handoffCount }`。
    - 在事件监听 `_onSessionEvent`（搜索现有 `session/event` 监听器处理 `tool/call` 或 `tool/result` 的位置）：当 `runtime.terminateRun` 为 true 且收到该会话新的工具调用或工具结果时，立即调用 `agent.cancel({ kind: 'user' })` 打断剩余循环。

- [ ] **Step 1: 先查 PTC 根注册表对 `ctx.tools.register` 的处理（读 `D:/DSH/resources/app.asar/dsh/node_modules/@deepseek-ai/tool-registry-ptc` 或 `dsh-tool-registry-ptc` 的 README/index.js）**，确定 Bot 默认 `ptc` 预设下自定义协作工具是直接可见还是通过 `run_code` 里的 `tools.crew_handoff` 调用；若走 PTC 程序绑定，`handoff` 执行完在 `runtime.terminateRun` 后**还必须拦截后续 PTC 代码块里的写文件调用**（guard 已能做到，因为 PTC 内部写文件也走同一 guard/exec 管道）。
- [ ] **Step 2: 写失败测试**（mock `agentCtx.tools.register/guard/restrict` 捕获注册的回调）：断言 `setup` 注册了 4 个工具与 1 个 guard；调用 `handoff` 工具的 `execute` 后 `runtime.terminateRun === true`，且随后触发 guard 拒绝写文件。
- [ ] **Step 3: 实现 `_ensureBotAgent` 挂载逻辑与 `terminateRun` 即时中断监听。**
- [ ] **Step 4: 测试通过，跑全量测试确认旧用例不回归，提交。**

### Task 4: 群运行状态机（组长两态切换 + 工单驱动唤醒 + 文本 `@` 兜底）

**Files:**
- Modify: `lib/engine.js`（`sendUserMessage` 内部群回合执行段、`_runOneBotInRoom` 提示词构造）、`lib/store.js`（`tasks` 兼容字段如缺省）
- Test: `test/handoff-state-machine.test.mjs`

**Interfaces:**
- Consumes: `this.botRuntimes`、Task 1/2 的工单与工具接口。
- Produces:
  - `executeGroupCycle(roomId, userText, { explicit, attachments, st })` 取代原先 767–839 行的三分支：
    1. **确定组长**：`leadBot = members.find(m => m.id === (room0.orchestratorId || 'bot-deepseek')) || null`。
    2. **用户手动 `@` 了若干人（`explicit.length > 0`）**：为每个被 @ 的人创建 `task` 工单（instruction = userText），进入**直接成员执行阶段**（不让其他未点名成员插嘴；若包含 DeepSeek 且 DeepSeek 是组长，DeepSeek 可直接答也可派单，按工具返回决定）。若只有一个人被 @ 且是私聊式简短问答（非派活）——统一走工单但成员结束后不要求组长强制总结（`needLeadSummary = explicit.length > 1 || 组长参与了派单`）。对这群被点名的成员并发执行（上限 `room.concurrency`）。
    3. **未手动 `@`（常规群消息）**：若有 `leadBot` 且未 `st.stopRequested`，先以普通态跑 `leadBot`（`runtime.blockWrites = false`）。
       - 若 `leadBot` 本轮没有调 `crew_handoff` 且没有产生非咨询工单 → **闲聊/简单问题直接结束**（只发它自己的回复文本；文本兜底仅在它明确 `@` 其他成员交办时才触发派单）。
       - 若调用了 `crew_handoff`（或文本兜底识别出明确交办给队友的任务）→ 进入**派活等待态**：对所有未完成非咨询工单设 `runtime.blockWrites = true`（组长上下文），状态栏写入草稿提示 `组长正在等 ${names} 完成工单…`，并发执行所有 `open` 工单负责人（每个负责人一轮，完成后标 `done`；若负责人中途调 `crew_ask` 则触发咨询单回复后由负责人继续一轮，受单工单最多 3 轮约束）。
    4. **无专职组长群**：若用户消息文本包含 `@` 则先派给被 @ 者；否则并发让各成员认领（保持现有群体发言但把文字 `@` 接入工单派单）。
    5. **汇总回合**：只要本轮为某用户请求创建过非咨询工单，且所有非咨询工单全部 `done`（或负责人调用报错终止）后，若有 `leadBot` 且 `leadBot` 未在已完成成员里直接回答完毕 → 给 `leadBot` 发送「成员交差汇总」prompt（附上每张工单负责人+`summary`/`result`+文件列表），允许 `read` 验收，**再次放开文字输出作为最终总结发给用户**；若组长在汇总回合又调 `crew_handoff` 且总循环深度 `< 3`，则再回到等待态循环一次；否则结束整个 cycle。
  - `_runOneBotInRoom` 改动：
    - 调用前重置 `runtime.terminateRun = false`；
    - 在 prompt 末尾追加 `toolStateBlock(...)` 与当前角色指令（有指派工单时明确给出工单号、任务和负责文件，并提醒「完成后必须调用 `crew_report_done` 工具交差，只写文字不算交差」）；
    - 回合结束后：若该 Bot 有 open 的非 `consult` 指派工单且未通过工具结单 → 兜底自动 `complete`（`result` 取最终回复文本）；若返回文本里有 `parseMentions` 提到其他成员且带交办语气（或该轮仍未交差），解析成后续工单加入待办队列（兼容文本 @ 习惯，不再受每人 2 次硬卡而是受**每用户请求总工单上限 16 张、每单最多 2 次返工**约束）。
  - `buildTeamSystemPrompt` / `buildGroupPrompt` 更新为「环境说明书」：明确写出「正文里写 @某人 或 等待某人 不会自动让队友开工；调 `crew_handoff` 才会真正创建工单、锁定文件并停止你本轮的执行；组长在派活模式下写文件会被系统拒绝，职责是拆活派单与最终验收汇总」。

- [ ] **Step 1: 写失败测试** `test/handoff-state-machine.test.mjs`（mock `agents.create` 返回可编程 agent：`whenIdle` 里根据当前工单/角色执行预设行为——模拟「组长调 handoff 后被系统停止 → 成员干活 report_done → 组长被唤醒输出最终总结」，以及「组长只回文字闲聊不建工单」「成员不调 report_done 兜底结单」「手动 @Kimi 后 Kimi 文字 @Claude 继续派单」四个场景）。
- [ ] **Step 2: 跑测试确认失败。**
- [ ] **Step 3: 实现状态机与提示词重写。**
- [ ] **Step 4: 跑新测试 + 全量测试，修掉旧测试中与旧 `@` 轮次硬截断冲突的断言（确保语义已改为工单制）。**
- [ ] **Step 5: Commit。**

### Task 5: 看板/状态栏/3D 展示联动 + 回归验证

**Files:**
- Modify: `lib/http.js`（如有看板状态接口同步更新工单）、`client.js`（如任务卡需要显示负责人字段/工单编号展示——只做最小只读展示适配，不动 3D 结构）
- Test: `test/tickets-http-sync.test.mjs`

- [ ] **Step 1: 检查 `http.js` 现有 task 移动/更新接口，让手动把 `doing` 拖回 `todo` 或标记 `done` 时同步更新对应 `ticketId` 的工单状态。**
- [ ] **Step 2: 先写测试再实现，确认拖动卡片完成会释放文件锁。**
- [ ] **Step 3: 跑全量测试 + 确认插件插槽 `active: true`（`plugin_manager` disable/enable 重载后端，`cordis_inspect` 验证）。**
- [ ] **Step 4: Commit，向用户说明测试方法与派活体验变化（不自动发版）。**
