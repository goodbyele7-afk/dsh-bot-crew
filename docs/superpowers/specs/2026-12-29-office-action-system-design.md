# 3D 工作小屋动作系统（A/B/C 共存随机 + 防重叠）设计文档

日期：2026-12-29
状态：已与用户对齐确认（A、B、C 同时存在并随机选择，必须保证不重叠；完成后先自审再交付，不推送仓库）

## 目标（Goals）
- 让工作小屋里的真人比例 VRM 动漫角色在作业、空闲、传递信息时有丰富而自然的动作，而不是一直机械打字。
- 传递信息时 A（中央过道绕行送货）、B（远程随机抛掷：纸飞机 / 纸团纸条 / 挥手喊人）、C（自由网格 A* 寻路绕行送货）三种方式共存，并按权重随机触发。
- 严格保证：角色之间不重叠、不穿模、不叠动作；走路不穿桌椅沙发；站起来能正常走路、送完能坐回原座位且鞋底继续贴地、坐姿不穿模。

## 非目标（Non-goals）
- 不引入外部在线动作捕捉文件或额外大型模型下载（全部骨骼角度程序化生成 + 平滑插值）。
- 不改群聊调度核心逻辑（工单、审批、文件锁保持原样）；小屋动作只是真实群聊事件的可视化映射。
- 本次不推送 GitHub、不发 Release、不升版本号（用户明确要先本地审查）。

## 方案选择（Approaches）
- 动作实现方式：选择**程序化骨骼状态机 + 关键帧插值（lerp）**。对比下载 BVH/FBX 外部动捕库（体积大、VRM 骨骼重定向容易扭曲裙子/头发），直接驱动 VRM `humanoid` 骨骼角度更轻量可控，且能无缝衔接我们已标定好的坐姿/鞋底高度。
- 防重叠架构：选择**集中式 `ActionDirector` 调度器 + 网格占位/预留（Reservation Grid）+ 单角色互斥锁 + 配对方锁**。对比每个角色各自决策（极易撞车），集中调度能保证 A/C 走路路径预约和 B 抛掷互斥。

## 核心架构

### 1. 新模块 `lib/office-actions3d.js`（`window.OfficeActions3D`，纯 CSP 安全 IIFE）
- **占位与寻路网格（ActionGrid）**
  - 0.35m 网格覆盖房间（`x: -7.1..7.1, z: -5.1..8.8`）。
  - `setObstacles(rects)`：把当前所有家具（桌柜、沙发、茶几、书架、街机、座椅等非地毯装饰）的轴对齐包围盒（按旋转角度近似为 AABB）+ 工位桌椅包围盒 rasterize 成障碍格，并做 0.28m 膨胀（角色半径）。
  - `reservations`：`cellKey -> ownerBotId` 临时预留表。走路角色沿途格子被该角色独占预约，其他角色寻路时视为不可走，避免两人狭路相逢重叠。
  - `deskSpots`：每个工位旁定义的站立足点（椅子侧前方 0.62m 处），先到先得，谁占着谁才能站在那里交接。
  - `findAStar(startXZ, goalXZ, selfBotId)`：8 邻接 A*（对角方向额外检查两侧正交格非障碍，防止斜穿桌角），完成后做「视线拉直（line-of-sight smoothing）」减少折角。
  - `findAisleRoute(startXZ, goalXZ, selfBotId)`：方案 A 的中央过道绕行（先正交退到最近的主通道走廊中心线，沿走廊走到目标工位通道口，再拐入目标点），整条路线每段都在网格上做碰撞和预留检查；若走廊被家具堵死则返回 null。
  - `isSegmentClear(a, b, selfBotId)`：网格 DDA 超覆盖线段检查，用于路径校验与视线拉直。

- **动作导演（ActionDirector）**
  - 状态：`perBot: Map<botId, ActorState>`，每个 Bot 有状态机：`idleSeated`（默认坐姿作业/摸鱼）、`standing`（起身过渡）、`walking`（沿路径走）、`delivering`（面向对方递文件）、`receiving`（接文件/点头的回应，由对方触发）、`returning`（回自己工位）、`sittingDown`（坐下过渡）。
  - 互斥规则：
    1. 一个 Bot 在 `busy` 状态（非 `idleSeated`）时不能再接受新动作请求，新事件进入短队列（上限 6 条，超时 20s 丢弃）。
    2. `pairLock`：一对 `(fromId, toId)` 同时只允许存在一场互动。
    3. A/C 选中后先 `findPath`：若路径不存在或途中的落点被预约占用，则**自动降级为 B 远程抛掷**。
    4. 投掷物和接取不占用移动锁：远程投掷时角色原地站着（或坐着）做抬手投掷动作，飞行道具沿抛物线飞行，到达时若接收方正空闲坐下则触发「接球/拿纸条看」小动作（若接收方正忙或正走路，道具落在其桌面上，人只做抬眼看）。
  - 日常小动作（`idleSeated` 下按 9~18s 随机计时器触发）：
    - 坐姿作业类：`typingFocus`（加速敲键盘点头）、`chinRest`（托腮歪头思考，表情 `relaxed`）、`lookNeighbor`（转头看邻桌并轻微点头）。
    - 休闲摸鱼类：`stretch`（双臂上举后仰伸懒腰）、`drink`（拿马克杯喝水）、`scratchHead`（挠头）、`chatNeighbor`（邻座双方都在 `idleSeated` 且相邻 3.2m 内时，互相转头挥手闲聊）。
  - 传递动作细节：
    - **B1 纸飞机**：右手从桌面抬起做折纸动作（0.5s）→ 向后蓄力（0.25s）→ 向前甩臂掷出 → 精致折纸飞机从右手位置沿带正弦摆动的抛物线飞到目标工位桌面上方后缓缓飘落；目标角色转头注视 + 开心表情。
    - **B2 纸条 / 纸团**：拿起便签纸（或直接揉纸团）→ 侧手抛出 → 纸条/纸团沿抛物线落向目标桌面（0.75s 抛物线）；目标角色伸手接/拿起，表情 `surprised` 或微笑。
    - **B3 挥手喊人**：坐姿或微起身向对方方向转身，右手举高挥动 3 次，头顶浮出一个小气泡（Sprite）「@名字 帮我看下！」。
    - **A / C 走过去送文件**（持续约 5–9s）：
      1. `standing`（0.45s）：腿部从坐姿平滑展开到站立角（`upperLeg ≈ 0, lowerLeg ≈ 0.08`），髋部高度从坐姿 0.615m 平滑升到站立离地 0.905m（保持双脚落地）；
      2. `walking`：沿路径折线以 ~1.25m/s 移动，角色朝向平滑转向行进方向（`atan2(dx, dz)`），双腿前后交替摆动（`-0.45..0.45 rad`）+ 膝盖弯曲（`0.05..0.55 rad`）+ 双臂自然对摆，髋部高度 = `地面 + 0.905 - 步伐下沉补偿(sin(2*phase)*0.018)`；手里拿着一个棕色文件袋/文件夹模型（挂在左手或右手骨骼上）；
      3. `delivering`（1.3s）：走到目标工位侧前方站立足点停下，转身正对目标 Bot，双手向前伸出递出文件夹；文件夹在递出后段转移到目标角色手里（或落在桌面上）；双方对视微笑/点头；
      4. `returning`：沿原路径（释放访问锁后重新查一次是否被新预留挡住，如有则局部重寻路）走回自己椅子后的站立点；
      5. `sittingDown`（0.5s）：转身朝向工位前方（`rotY`），髋部高度平滑降回坐姿锚点、腿部插值回坐姿角，交接完锁释放，恢复默认 `applyTypingPose`（确保回到精确校准的坐姿与鞋底落地）。

### 2. 骨骼引擎扩展（`lib/office-anime-engine.js`）
- 新增 `applyActionPose(THREE, vrm, pose, timeSec, blinkVal)`，导出到 `OfficeAnimeEngine`：
  - `pose` 包含关节角度覆盖：`{ upperLegL, lowerLegL, footL, upperLegR, lowerLegR, footR, spine, chest, neck, head, armL, forearmL, armR, forearmR, handL, handR }`（每项为 `[x, y, z]` 欧拉角，支持 `null` 表示该部位沿用默认打字姿态或呼吸微动）；
  - 以及 `expr`（`happy` / `relaxed` / `surprised` / `calm` 等，映射到 VRM 表情 morph：`Fcl_ALL_Joy`、`Fcl_ALL_Surprised`、`Fcl_EYE_Smile` 等，带平滑权重），并在最后叠加眨眼 `blink`（保持与现有 blink 兼容）；
  - 走路摆腿时由调用方保证髋高补偿，脚底始终 ≥ `0`。
- 原有 `applyTypingPose` 保持不变（默认坐姿调用它，完全保留现有的精确坐姿校准）。

### 3. `client.js` 接入
- 新增 vendor 路由 `/vendor/office-actions3d.js`（`lib/http.js` 映射到 `office-actions3d.js`，`index.js` 路由列表加上，`no-cache` 头）。
- 加载顺序加入 `office-actions3d.js` 依赖。
- 用 `ActionDirector` 替换原来简陋的 `planeObjs` / `triggerRef.handoffQueue`：
  - 真实事件去重：`seenMsgIdsRef`（按房间记录已处理的最大消息 id 集合），只对**新到达的 `kind === 'dispatch'`（有 `toBotIds`）或明确的 Bot 间 @ 回复消息**触发一次 `director.requestHandoff(fromId, toId)`，首次加载历史消息只记录 id 不触发（防止每次进小屋都重放历史动画）。
  - 每帧更新：`director.update(dt, nowSec)` 返回每个 Bot 的当前动作描述（位置覆盖或坐姿锚点、旋转角、骨骼角度表、表情、手持物、是否正在走路）以及所有空中飞行道具的世界矩阵，然后应用到场景中的 VRM、道具和临时名牌气泡。
  - 障碍物网格同步：`rebuildDecor`、`applyLayoutPositions`、`rebuildScene` 后调用 `director.setWorldObstacles(deskRects, furnitureRects, roomBounds)`。
  - 右上角加「演示互动」按钮：点击随机挑一对不在忙动作的 Bot 触发一场 A/B/C 随机互动，方便用户立刻验收效果。
- 卸载清理：取消动作定时器、`disposeObject3D` 清理所有飞行道具与手持道具，确保和 v1.3.2 一样反复进出零泄漏、零白屏。

## 验收标准
1. 单元测试覆盖：A* 绕过家具障碍、路径不踩其他 Bot 预留格、走廊路线检查、互斥锁阻止同一角色同时执行两个动作、A/C 路径堵死时自动降级为 B、投掷物抛物线落点合理。
2. 真实无头 Chrome 渲染多张截图亲眼检查：B1 纸飞机飞行中、B2 纸条/纸团抛掷、C 网格寻路走到中途（不穿桌）、两人面对面递文件/接文件、伸懒腰/托腮小动作、回到坐姿后鞋底仍贴地且屁股不穿模。
3. 反复进出 15 次 + 连续触发多次互动，零报错、无角色重叠。
4. 代码自审（code-review）确认无回归后再交付，**不推 GitHub**。
