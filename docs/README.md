# Bot 群聊（Bot Crew）

在左侧图标栏新增「Bot 群聊」面板，支持创建多个 Bot（每个绑定任意已接入模型）、拥有完整工具在项目目录协同干活，以及把多个 Bot 拉进群聊讨论。

## 数据与目录（全部在 D 盘）

- 配置与群聊记录：`D:\dsh-data\bot-crew\state.json`
- 默认项目工作目录：`D:\dsh-workspaces\bot-crew\<roomId>`（每个群可在「群设置」里改成任意自定义路径，例如 `D:\Projects\my-app`）

## 核心机制

- **真实 Agent 引擎**：每个 Bot 在每个群/私聊中拥有独立的 DSH Agent（按 `botId::roomId` 隔离，互不抢话、不串上下文），`origin: 'side'` 不在左侧常规会话列表刷屏；只挂载 `ptc`（PTC 模式）或 `cordis`（创造模式）预设，拥有完整工具协同干活，绝不使用 `chat` 预设。
  - 每个 Bot 的人设通过 `systemPrompt.section({ name: 'deployment:persona-prefix', text: 人设 })` 在同作用域覆盖预设默认前缀，并保留工具使用规范。
- **群聊上下文**：所有 Bot 共享群 `projectDir`，每个 Bot 保持自己的人设与独立历史，并在每次发言时收到最近群聊记录，实现配合协作。
- **接话规则**：
  - 输入 `@名字`（或输入框用 `@` 弹出的选择器）→ 只让被点名的 Bot 回答；
  - 不 @ 任何人 → 群内所有 Bot 按顺序依次回答（后发言的能看到先发言者的内容）；
  - 开启「自由讨论」→ Bot 回复中 `@其他成员` 会自动触发接力，达到 `maxRounds` 自动停止，随时可点「⏹ 停止」。
- **群内审批**：所有 Bot 会话的审批请求被前置拦截，**只**在群聊里生成审批卡片（「允许一次 / 拒绝」），不会同时弹到普通会话输入框上方；拒绝或取消即安全拦截。
- **官方图标**：Gemini / Grok / ChatGPT(OpenAI) / Claude / DeepSeek / Kimi / Qwen 七个官方品牌矢量图标来源于 `@lobehub/icons-static-svg`（MIT），保存在 `assets/icons/`。
