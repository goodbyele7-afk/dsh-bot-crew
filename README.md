# dsh-bot-crew (Bot 群聊工作台)

A multi-model Bot group-chat workbench for [DeepSeek Harness (DSH)](https://github.com/deepseek-ai/deepseek-harness).

Create Bots for different models, talk to them one-on-one, or gather them in a shared group room where they discuss together, hand off work via `@mentions`, edit files in a shared project folder, and run tools with in-panel approval cards.

> **English** · [简体中文说明](#-简体中文说明)

![Bot Crew group chat](assets/screenshots/group-chat.png)

---

## What it is

DeepSeek Harness normally runs one conversation with one model at a time. **Bot Crew adds a second kind of space — a group chat for multiple models working together.**

Each Bot is a real DSH Agent session (not a fake single-shot prompt):
- It keeps its own conversation history and memory.
- You can choose models for each Bot (for example DeepSeek, GPT, Gemini, Claude, Grok, Kimi, or Qwen), and change a Bot's model later **without losing its memory**.
- It uses the `ptc` (or `cordis`) agent preset, so it has real tools (`read`, `write`, `edit`, shell, etc.) inside its working directory.
- It knows **who it is, which group it is in, and who its teammates are** — the teammate roster is injected live into its system prompt on every turn.

## Core Features

| Feature | What it does |
|---|---|
| **Per-Bot model selection** | Assign models from DSH's model catalog per Bot (including DeepSeek official account routes by default). Switching models calls `model.select` on the live session, preserving context. Set `allowOfficialDeepSeek: false` in plugin config to restrict Bot model routes. |
| **7 seeded brand personas** | First run seeds 7 personas: **Gemini, Grok, ChatGPT, Claude, DeepSeek, Kimi, Qwen** — with editable prompts and a one-click restore button. Create or delete custom Bots anytime. |
| **Tool-driven task handoff & file locks** | Built-in `crew_handoff`, `crew_report_done`, `crew_ask`, and `crew_team_status` tools back multi-agent work. For simple questions the group lead answers directly; once it delegates via `crew_handoff`, a formal ticket is created, its current turn stops, and file locks prevent teammates from overwriting each other's assigned files. Members report completion (or auto-close at turn end) and the lead is woken automatically to verify and summarize. Explicit user `@mentions` still talk directly to the chosen Bots. |
| **Smart room addressing & natural @ dispatch bubbles** | Addressing **"大家" / "你们" / "各位"** wakes all bots concurrently to answer together (questions go direct; work-delegation requests still go through ticket handoff). Bare-name calls like `Gemini呢 回复我` work too. Ticket handoffs appear as clean `@名字 任务` chat bubbles with a small ticket tag, backed by real tickets and locks. Stale tickets and file locks are automatically cleaned up on restart or after 15 minutes, and typing `都停下` immediately halts all bots. |
| **Bot-only utility tools & two-tier memory** | Each Bot session gets its own scoped tools (never polluting main DSH sessions): `bot_search_web`, `bot_fetch_url`, `bot_search_files`, `bot_find_files`, and `crew_memory`. Saying `记住：…` saves a preference across all groups; project notes stay isolated per room. Inspect and delete each Bot's memories in its Edit panel. |
| **Live write progress & tidy activity stream** | File writes show live file name, line/character counts, and elapsed seconds. Consecutive tool calls and resolved approvals collapse into a compact one-line summary with expandable details, keeping group conversations readable. |
| **Team contract & anti-overwrite** | Every Bot receives a dynamic team prompt: group name, teammate roster, collaboration rules (coordinate rather than fight, stay in your role, **read a shared file before editing it**, use tools deliberately). |
| **Shared project workspace** | Each group has a shared `projectDir`. Leave it empty to auto-create a folder per group, or point multiple groups at the same project directory. Absolute custom paths on any drive are supported. |
| **In-chat approval cards** | File writes and shell commands follow DSH approval policy (`ask`); approval cards appear directly in the group stream with *Allow once* / *Reject*. |
| **Rich Markdown & reasoning UI** | Code blocks with language label + one-click copy, tables, lists, headings, quotes, and links rendered safely in bubbles. Collapsible reasoning box, hover-to-copy messages with timestamps, and a rounded pill composer showing **context tokens** and **speed (tok/s)**. |
| **Image / file attachments & templates** | Paste screenshots directly (`Ctrl+V`) or click `📎` to attach images or code/log files; quick prompt-template chips sit below the composer. |
| **Customizable group avatar** | Default group avatar is the whale-girl mascot; upload your own image or reset anytime in Group Settings. |
| **Drag-and-drop Kanban & file Diff** | Drag task cards across todo / doing / done columns, and click **查看 Diff** on any tracked file to inspect line-by-line changes. |
| **Persona tag badges** | Member chips in the group header show short specialty badges (`推理`, `审查`, `方案`…) so you can see each Bot's role at a glance. |
| **Visible message queue** | Sending a message while Bots are busy puts your bubble on screen immediately with a `排队中` badge. Click **立即插队** to bump it to the front and interrupt the current run. |
| **Task board & file tracker** | Per-group task board (todo / doing / done) and a log of files written or edited by Bots. Export the full room transcript to Markdown inside the group project folder. |
| **Background jobs pill** | Top-right `后台` capsule smoothly expands a compact drawer listing background jobs started by this group's Bots, with stop confirmation. |
| **Clean sidebar layout** | Left sidebar folds away completely (`«` button and `☰ 群组` reopen button), Bot and Group sections fold individually, with a search box and drag-to-resize width (double-click the drag handle to reset). Remembers your last opened chat window. |
| **3D Office Room + Live Team Monitor (工作小屋)** | Switch the group header tab to **工作小屋** for a full-room trendy 3D studio rendered in Three.js with real-proportion VRM anime avatars (7 brand-styled hair colors/styles, accessories). It is a **live team monitor**, not just decoration: each avatar's name badge shows its real state (working / thinking / waiting approval / stuck / failed / idle) with state color, and bots that need you raise an on-screen bubble (`⚠ 等你批准…` / `⏳ 可能卡住了`); the top bar shows live team counters (busy / waiting approval / stuck / failed / open tickets) that jump to the affected bot on click; clicking a workstation opens a detail card with current activity, time since last action, pending approval cards you can allow/reject inline (including plan-review cards), open tickets, background jobs, and file diffs with one-click `@mention` / stop. Bots that stay silent for 5 minutes while working are flagged as possibly stuck; a recent model error shows as failed until they produce output again. Also: full-body **IK + critically damped spring animation**, **foot-lock planner**, 7 idle animations rotating per bot, **reactive handoff actions** — walk over via central aisle or A* collision-avoiding pathing, or throw a paper plane / note / wave, with reservation-grid anti-overlap and pair locks (automatically falls back to remote throw if a path is blocked), and gaze tracking. **布置房间** switches desk layouts (`排排坐` / `U 型协作岛` / `围合讨论弧` / `Loft 错落对坐`), furniture presets, add/move/rotate/recolor/remove per room. `演示互动` (labelled as a demo) triggers a random action. |

![3D Office Room](assets/screenshots/office-room-3d.png)
| **Non-intrusive session storage** | Bot Agent sessions are tagged with `origin: 'side'` so they stay out of DSH's normal left-hand session list. |

## Installation

### Option A — Prebuilt tarball from GitHub Release (recommended)

No build scripts run during installation:

```bash
dsh plugin --profile <your-profile> add "https://github.com/goodbyele7-afk/dsh-bot-crew/releases/latest/download/dsh-bot-crew.tgz"
```

### Option B — Directly from GitHub

```bash
dsh plugin --profile <your-profile> add "https://github.com/goodbyele7-afk/dsh-bot-crew"
```

After installing, **restart DSH** (or refresh the Web GUI). Look for the **Bot 群聊** icon in the far-left activity bar.

## Quick Start

1. Open the **Bot 群聊** panel from the left activity bar.
2. Click **编辑** next to a Bot to choose a `provider` and `model` (use the dropdowns from your DSH model catalog).
3. Click **群聊 → ＋** to create a group, pick members, and optionally set a shared `projectDir`.
4. Send a message. Tip: start with an explicit `@DeepSeek` or `@Gemini` when you want a specific person to lead.

![Bot editor](assets/screenshots/bot-editor.png)

## Storage Paths & Configuration

By default:
- State file: `<home>/.dsh/bot-crew/state.json`
- Default group workspace root: `<home>/dsh-workspaces/bot-crew`

Both can be overridden in your profile's `cordis.patch.yml`:

```yaml
- id: bot-crew
  config:
    dataDir: 'D:\dsh-data\bot-crew'        # where bots/groups/messages state.json lives
    workRoot: 'D:\dsh-workspaces\bot-crew' # parent folder for auto-created group project folders
```

Or via environment variables `BOT_CREW_DATA_DIR` and `BOT_CREW_WORK_ROOT`.

**Deleting a group never deletes its project files on disk** — it only removes the group's chat record from Bot Crew.

## Privacy & Security

- **Owner-only HTTP routes**: all `/__dsh_bot_crew/*` endpoints require `auth: 'required'` and check `principal.kind === 'owner'`. Non-owner requests are rejected.
- **Tool approvals**: Bot sessions run with approval policy `ask`, so sensitive file/shell operations require your confirmation in the chat panel.

## Credits & Trademarks

- Brand SVG icons come from [`@lobehub/icons-static-svg`](https://github.com/lobehub/lobe-icons) (MIT).
- Default group avatar is a community-created DeepSeek whale-girl fan illustration (OC「溟月」by 上善无形; DeepSeek whale-girl fan art by ZipZipPipe; curated in [model-muses](https://github.com/saya-ch/model-muses)). All character rights belong to their respective creators; replace it with your own avatar anytime in Group Settings.
- Gemini, Grok, OpenAI/ChatGPT, Claude, DeepSeek, Kimi, and Qwen names and trademarks belong to their respective owners. Persona presets are provided for convenience only — **this project is an independent community plugin and is not affiliated with or endorsed by any model vendor.**

## License

[MIT](LICENSE)

---

## 🇨🇳 简体中文说明

### 这是什么？

平时 DSH 一次对话只能跟一个模型聊。**Bot Crew 给你多出一个「多模型群聊工作台」**：你可以创建多个 Bot，给每个 Bot 指定不同的模型渠道，然后把它们拉进同一个群，让它们像项目组一样讨论、互相 `@` 派活、在共享文件夹里一起写代码或整理资料。

每个 Bot 背后都是一个真实的 DSH Agent 会话，拥有独立记忆和工具能力，不是一个简单的单次提示词模板。

### 功能一览

- **每个 Bot 单独选模型**：在「编辑」面板里自由挑选 DSH 已配置的供应商和模型（默认也开放 `deepseek-account` 官方渠道，可自行选择使用）；换模型只改当前会话模型绑定，**聊天记忆保留**。在插件配置里写 `allowOfficialDeepSeek: false` 可限制 Bot 的模型路由。
- **预置 7 位品牌人设**：首次打开自动预置 Gemini、Grok、ChatGPT、Claude、DeepSeek、Kimi、Qwen，人设可改、可一键恢复，也支持自建或删除 Bot。
- **底层工具派单与文件锁协作**：每个 Bot 都挂载了专属协作工具（`crew_handoff` 派单、`crew_report_done` 交差、`crew_ask` 咨询、`crew_team_status` 查工单）。简单闲聊由组长直接回答；一旦组长调 `crew_handoff` 派活，系统生成正式工单并锁定负责文件，**组长本轮强制停手**进入等待，成员完成后自动唤醒组长验收汇总。其他成员越界修改锁定文件会被底层工具守卫直接拦截；手动 `@` 某人时仍只由被点名的 Bot 回答。
- **群聊自然点名与 @ 派单气泡**：对群里说「大家 / 你们 / 各位」时全员并发一起回答（问全体问题直接答，交代干活仍走工单派单），也支持不带 `@` 的点名（如 `Gemini呢 回复我`）。组长派单在群里展现为自然的「@名字 任务」气泡，右上角附小角标，底层依然是工单与文件锁。重启或超过 15 分钟未更新的遗留工单自动清理释放锁，发送「都停下」立即中止全组。
- **Bot 专属工具与双层记忆**：只挂在 Bot 会话内、不影响主界面的 5 个专属工具（`bot_search_web`、`bot_fetch_url`、`bot_search_files`、`bot_find_files`、`crew_memory`）。对群里说「记住：…」会自动写入跨群共享偏好，项目细节记忆按群隔离；在 Bot 编辑面板可查看和删除它的记忆。
- **实时写文件进度与折叠活动流**：写文件时实时显示文件名、行数、字数与已用时间；连续的工具调用和已处理的审批自动合并成一行汇总，点开可看明细，不再刷屏。
- **团队认知与防覆盖公约**：每个 Bot 的系统提示里实时注入「所在群名 + 队友花名册 + 协作公约」，要求它们先接住队友的话、不抢活，改共享文件前先读取最新内容，不盲目覆盖队友刚写的代码。
- **共享工作目录**：每个群有共同的 `projectDir`。留空则按群自动创建独立子目录；也可以填一个自定义路径让多个群在同一个项目里干活。
- **群里的审批卡**：Bot 执行命令或改文件时，审批卡直接出现在群聊消息流里，点「允许一次 / 拒绝」即可。
- **思考小窗、Markdown 富文本与速度指标**：代码块带语言标签和一键复制按钮，支持表格、列表、标题、引用、加粗与行内代码；气泡悬停一键复制并显示时间；思考过程独立小窗；胶囊输入框下方实时显示 `上下文 xx tok` 和 `速度 xx tok/s`。
- **图片/文件附件与常用模板**：支持 `Ctrl+V` 直接粘贴截图或点击 `📎` 上传图片、代码/日志文件，输入框下方内置常用提示词模板快捷标签。
- **鲸鱼娘群头像**：默认使用大肥鱼鲸鱼娘头像，可在群设置里上传自定义头像或一键恢复默认。
- **看板拖拽换列与文件 Diff**：任务卡片可直接拖到「待办 / 进行中 / 已完成」任意列；文件列表点击「查看 Diff」即可查看代码逐行增删对比。
- **群成员特长小标签**：群标题下方的 `@Bot` 名字旁自动显示「推理 / 审查 / 方案」等小特长徽章，一眼看清每位成员定位。
- **排队立即可见 + 插队**：运行中发消息会立刻出现在聊天区并标注「排队中」；点击「⚡ 立即插队」可打断当前生成、优先处理你的新消息。
- **任务看板与文件追踪**：内置群任务看板和文件修改记录，支持把群聊记录导出为 Markdown（保存在该群项目目录下）。
- **右上角后台任务胶囊**：点击平滑展开小抽屉，查看并停止本群 Bot 启动的后台任务。
- **可折叠、可调宽的左侧栏**：整个侧栏可用 `«` 收起（收起后左上角出现 `☰ 群组` 展开按钮）；「我的 Bot」和「群聊」两个分组可单独折叠；带搜索框和拖拽调宽手柄（双击手柄恢复默认宽度）。重新打开面板会自动回到你上次看的群。
- **3D 工作小屋 + 实时团队监控台（真人比例动漫角色 + 潮酷整屋）**：群顶栏切到「工作小屋」进入完整的潮酷 3D 工作室。每位 Bot 都是正常人体比例的 VRM 二次元角色（专属发色发型与配饰），**名字名牌实时显示它的真实状态**：工作中 / 思考中 / 等审批 / 可能卡住 / 失败 / 空闲，按状态着色；需要你处理的 Bot 头顶会冒出提示气泡（`⚠ 等你批准…` / `⏳ 可能卡住了`）。顶部总览条实时汇总 **忙碌 / 等审批 / 卡住 / 失败 / 工单**，点击可跳到对应工位。点工位弹出详情卡：当前在做什么、距上次动作多少秒、待审批卡（可直接内联允许/拒绝，含计划评审卡）、未结工单、后台任务、相关文件 Diff，以及单独 @ / 只停他。静默超过 5 分钟的任务标为「可能卡住」，最近的模型报错显示为「失败」直到恢复产出。角色动画：全骨骼 IK + 临界阻尼弹簧平滑、脚底锁步防滑步、7 种待机动作错峰轮换、实时目光追踪、A*/过道寻路与三方式随机交接（走过去送文件、纸飞机、纸条、挥手喊人，带占位互斥与自动降级防重叠）；「演示互动」按钮为模拟演示。右上角「**布置房间**」可切换工位布局（排排坐 / U 型协作岛 / 围合讨论弧 / Loft 错落对坐）、主题与家具（添加/移动/旋转/换色/删除，按房间保存）。

### 安装方法

**方式 A：通过 GitHub Release 预构建包安装（推荐，不跑构建脚本）**

```bash
dsh plugin --profile <你的profile名称> add "https://github.com/goodbyele7-afk/dsh-bot-crew/releases/latest/download/dsh-bot-crew.tgz"
```

**方式 B：直接从 GitHub 仓库安装**

```bash
dsh plugin --profile <你的profile名称> add "https://github.com/goodbyele7-afk/dsh-bot-crew"
```

安装后重启 DSH（或刷新网页），点左侧活动栏的 **Bot 群聊** 图标即可打开。

### 快速上手

1. 点左侧的 **Bot 群聊** 图标。
2. 给想用的 Bot 点「编辑」，选好供应商和模型。
3. 在「群聊」分组点 `＋` 新建群，勾选成员；需要共用项目目录就填一个文件夹路径（留空则自动建）。
4. 在输入框里发消息。想指定谁带头，就输入 `@` 加上它的名字。

### 存储位置与自定义配置

默认路径：
- 状态文件：`<用户目录>/.dsh/bot-crew/state.json`
- 群默认工作根目录：`<用户目录>/dsh-workspaces/bot-crew`

如果你希望放在 D 盘（或其他盘符），可以在 profile 的 `cordis.patch.yml` 中配置：

```yaml
- id: bot-crew
  config:
    dataDir: 'D:\dsh-data\bot-crew'
    workRoot: 'D:\dsh-workspaces\bot-crew'
```

**删除群聊不会删除磁盘上的项目文件**，只会移除群聊记录和停止群内运行任务。

### 安全说明

- **严格鉴权**：所有接口都要求 DSH 登录态且为 `owner` 身份才能调用。
- **操作需审批**：Bot 会话审批策略设为 `ask`，高风险文件/命令操作会在聊天区征求你的同意。

### 商标说明

Gemini、Grok、OpenAI/ChatGPT、Claude、DeepSeek、Kimi、Qwen 等名称与商标归各自公司所有；品牌图标来自 MIT 协议的 `@lobehub/icons-static-svg`。默认群头像来自社区鲸鱼娘二创立绘（OC「溟月」原作者上善无形，DeepSeek 元素二创 ZipZipPipe，收录于 [model-muses](https://github.com/saya-ch/model-muses)），角色形象版权归原创作者所有，可在群设置中自由替换。本项目为独立社区插件，与各模型厂商无官方关联。

## License

[MIT](LICENSE)
