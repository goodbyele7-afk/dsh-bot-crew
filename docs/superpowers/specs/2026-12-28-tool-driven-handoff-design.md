# 工具驱动派活与文件写锁（路线 A + B）设计文档

日期：2026-12-28
状态：已与用户确认方案（路线 A + B；组长「简单问题直接答，派活模式只派单/验收/汇总」）

## 1. 意图与根因

当前 Bot Crew 的协作只存在文本层：
- 引擎通过正则 `parseMentions(text)` 扫描 Bot 回复正文里的 `@名字` 来决定下一个发言者，Bot 本身没有 `handoff`（派活）或 `report_done`（交差）工具。
- 模型在思考或正文中写「@Kimi，这块交给你，我等待结果」只是普通文本；只要它还没结束当前 agent 循环，它就会继续调 `write`/`bash` 自己把活干完。
- 用户手动 `@` 某人后走的分支跑完即结束（不再解析后续 `@`）；只有未手动 `@` 且 DeepSeek 先开口的分支才有 BFS 接力，且有 `maxTurns` / 每人最多 2 次发言硬截断。
- Bot 看不到队友正在改哪些文件；共享目录写权限完全平权，文字公约无法阻止越界覆盖。

目标：把「协作」从聊天文本下沉为 **DSH 底层工具 + 工具守卫（guard）+ 工单状态机**，使派活、停手、唤醒、文件隔离成为物理强制行为，文字约定只作辅助说明。

## 2. 方案选型（Approaches）

- **路线 A（工具驱动派活）+ 路线 B（工单与文件写锁）合并实施（已选）**：保留多 Bot 群聊与平等成员界面，工具层强制派活/交差/文件归属。
- 路线 C（纯父子 subagent 托管）：同步等待天然可靠，但退化为星型上下级，失去多模型群聊互相接话形态，故不采用。

## 3. 非目标（Non-goals）

- 不删除模型自由闲聊与普通对话能力。
- 不改变 Bot 现有模型选择 / 渠道配置逻辑。
- 不改 Activity Bar 或 Mission Control 插件。

## 4. 底层机制设计

### 4.1 工单（Ticket）数据模型（存于 `store.js` 群房间 `room.tickets` 持久化）
字段：
- `id`（如 `T1`, `T2` 递增）
- `roomId`, `fromBotId`（`user` 表示用户直接派发）, `toBotId`
- `kind`：`task`（正式任务工单）| `consult`（询问/咨询）| `lead`（用户直接交给某 Bot 的总任务）
- `title` / `instruction`（自包含任务描述）
- `files`（该工单认领/负责的文件相对路径列表，用于写锁）
- `status`：`open`（待领取/进行中）| `done`（已完成）| `cancelled`
- `summary` / `result`（完成汇报摘要）
- `createdAt` / `doneAt`

辅助索引（引擎内存 + `store` 查询）：给定 `roomId` 与文件绝对路径，找到持有它的 `open` 工单负责人。

### 4.2 四个群协作工具（通过 `ctx.tools.register(defineTool(...))` 作用域在 `agentCtx` 内注册）
所有工具内部通过闭包捕获 `roomId` 和 `bot.id`（注册在每个 Bot 的会话 scope 里，不会串群）：

1. `crew_handoff(to, task, files?, summary?)`（派活 / 移交）
   - `to`：队友名字或 id（支持大小写不敏感与短名模糊匹配，不依赖正则）。
   - 行为：创建工单 `status: 'open'`，锁 `files`；在群消息流写入 `kind: 'dispatch'` 的正式派单卡；记录 `runtime.dispatchTo.push(toBotId)`。
   - 工具返回值：`{ ok: true, ticketId, instruction: '派单已生效并已停止你的本轮执行。你已进入等待状态，请勿继续调用写文件或命令工具；收到成员汇报后系统会自动唤醒你。' }`，并设置 `runtime.terminateRun = true`（通过监听器在工具结果一返回就取消当前 agent 的剩余循环，杜绝派完活继续写代码）。

2. `crew_report_done(summary, result, files_changed?)`（完成交差）
   - 行为：把当前 `bot.id` 在该群所有（或指定）`open` 且非 `consult` 的工单标记为 `done`，写入结果与产出文件；在群里写入一条完成汇报消息（含派单人信息）；设置 `runtime.terminateRun = true` 结束本轮工具循环，避免交差后又顺手改别的。

3. `crew_ask(to, question)`（跨队友咨询，不转移任务所有权）
   - 行为：创建 `kind: 'consult'` 工单，目标 Bot 收到咨询提示后给出简短回答；引擎在本次 `_runOneBotInRoom` 内同步或回合后立即把回答发回提问 Bot 的新回合。咨询不会夺取原工单文件锁的所有权（咨询方仅获得临时只读或经同意改特定文件）。

4. `crew_team_status()`（查询当前环境）
   - 返回：当前群所有 `open`/`done` 工单列表（id、负责人、任务、锁定文件）、其他成员当前是否正在跑、最近一次队友产出。

### 4.3 组长（Team Lead）权限与运行状态机
- **谁当组长**：群成员中的 `bot-deepseek`（若存在）；若群设置指定了其他 `orchestratorId` 则用它；都没有时无专职组长，走普通成员派活。
- **组长两态切换（用 `agentCtx.tools.restrict` + 内存状态）**：
  - **普通态（闲聊/简单问题）**：组长拥有正常工具（可读写），直接回答用户；提示词说明「若需要多人分工写代码/项目任务，请调用 `crew_handoff` 派发子任务；一旦调用派单工具，你将进入只读等待状态」。
  - **派活/等待态（进入派活模式）**：一旦组长为某个用户请求调用了 `crew_handoff`（或用户明确要求多人协作），该用户请求对应的 `leadCycle` 标记为 `delegated: true`：
    - 调用 `agentCtx.tools.restrict({ deny: ['write', 'edit', 'bash', 'pwsh', 'apply_patch'] })`（具体工具名以运行时 `getAll` 匹配写类名，并配合 guard 兜底），**立即阻断**组长直接改文件/跑命令的能力。
    - 引擎结束组长本轮，进入 `waiting_for_members`，界面「接话状态行」显示真实文案：`组长正在等 Kimi、Claude 完成工单 T1、T2…`。
- **成员执行与唤醒组长**：
  - 引擎从派单队列并发（受群 `concurrency` 限制）唤醒被指派成员，prompt 中写明其工单号、任务内容、认领文件清单以及完成后必须调用 `crew_report_done`。
  - 若某成员干完后只回了文字忘了调 `crew_report_done`，引擎兜底在该轮结束时把它的 `open` 工单标为 `done`（记录 result 为其回复文本），保证状态机绝不会卡死在等待态。
  - 所有被该 `leadCycle` 派出的非 `consult` 工单全部 `done`（或成员调用失败/报错结束）后，引擎**自动唤醒组长进入「验收汇总回合」**：
    - 暂时解除写工具限制但提示「你现在处于验收汇总阶段：请 read 检查成员产出文件、汇总共识与风险、向用户给出最终交付总结；若发现某块不合格，可再次调用 `crew_handoff` 派回该成员返工（最多返工 2 轮/单）」。
    - 若组长在汇总回合再次 `crew_handoff`，循环回到等待态；否则本轮输出作为最终回复呈现给用户，循环结束。

### 4.4 路线 B：文件写锁与新鲜度校验（`tools.guard` 同步守卫）
在创建 Bot 会话时（或引擎启动时通过 scope 链）给每个 Bot 的 `agentCtx.tools.guard(exec => ...)` 注册守卫：
- 当 `exec` 的工具为写文件类（按 `exec.name` 与 `exec.definition.name` 匹配 `write` / `edit` / `apply_patch` / `file_write` 等，并从 `args` 提取 `file_path` / `path` / `file`）：
  - 若该路径落在另一个成员持有的 `status === 'open'` 工单 `files` 列表内（相对 `projectDir` 规范化比较，大小写不敏感）：**返回字符串拒绝理由**（DSH `guard` 原生支持返回字符串作为拒绝原因），内容包含负责人名字、工单号，并明确建议调用 `crew_ask` 或让组长改派。
  - 若当前 Bot 正处于 `terminateRun` 或组长等待态且调用写文件工具：返回拒绝理由「当前处于派活等待状态，组长只负责派单与汇总，请勿自行修改文件」。
- `crew_handoff` 传入的 `files` 如果与另一张仍在进行中的工单锁定文件重叠：`crew_handoff` 工具本身返回警告或要求先指派给原负责人/协调合并，不自动拆锁。
- 与现有「任务与文件」看板整合：房间 `tasks`（看板卡片）与 `room.tickets` 同步展示——派单自动在看板 `doing` 列生成卡片并标记负责人，交差自动把卡片移到 `done` 列；用户手动拖动看板列或关闭卡片时同步更新工单状态。

### 4.5 提示词改为「环境说明书」
重写 `buildTeamSystemPrompt` 与 `buildGroupPrompt`：
- 明确告知模型：你处在一个由工单状态机驱动的多智能体环境中；正文中写 `@某人` 或「我等待某人」不会触发系统派活，只有调用 `crew_handoff` 才会真正派活并停止你的执行；完成后必须调 `crew_report_done`；每步工具返回附带 `[团队环境]` 状态摘要（当前进行中工单与负责人）。
- 文本 `@名字` 仅保留为**兜底解析**：当某 Bot 回合正常结束（未调 `report_done`）且工单仍未结、正文包含合法 `@队友` 且语气为交办任务时，将其自动转成 `handoff` 派单（带 `textFallback: true` 日志），防止老习惯导致断链。私聊（DM）不启用工单状态机，保持现有单 Bot 行为。

## 5. 关键边界与测试要求（TDD）
1. `handoff` 工具创建工单 + 锁文件 + 触发 `terminateRun`，使组长本轮循环立刻中止、不再写文件。
2. 组长进入派活模式后调用 `write` 被 guard 拒绝；成员 A 改成员 B 锁定文件被 guard 拒绝并返回含负责人名字的提示。
3. 成员完成调 `report_done`（或回合结束兜底）后工单变 `done`、看板卡片进 `done` 列；全部完成后自动唤醒组长进行汇总回合，组长汇总文本输出到群里后循环结束。
4. 闲聊（组长未调 `handoff`）不进入派活态，直接输出回答。
5. 文本兜底 `@` 断链测试：模型不调工具只写 `@Kimi 请处理` 时也能触发派单；手动 @ 分支同样接入状态机。
6. 原有 121 项测试全部通过（其中针对旧 `engine` 接力流程的断言按新状态机语义同步更新）。
