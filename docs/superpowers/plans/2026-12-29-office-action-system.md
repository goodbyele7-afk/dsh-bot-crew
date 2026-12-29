# 3D 工作小屋动作系统（A/B/C 随机共存 + 防重叠）实施计划

> **For agentic workers:** 本会话已由用户明确指定执行方式：内联执行（executing-plans）+ 完成后自审交付，不推 GitHub。Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为 Bot Crew 3D 工作小屋实现作业小动作、B 远程抛掷（飞机/纸条/挥手）、A 过道绕行送货、C 网格 A* 寻路送货并存的随机动作系统，保证角色不重叠、不穿家具、回到坐姿鞋底精确贴地。

**Architecture:** 新增纯 JS 无依赖模块 `lib/office-actions3d.js`（占位/预约网格 + A* + 过道规划 + 集中式 `ActionDirector` 动作状态机，Node 与浏览器双端可加载以便单测），`lib/office-anime-engine.js` 增加通用 `applyActionPose` 骨骼/表情插值驱动，`client.js` 接入真实派单/回复事件与「演示互动」按钮。

**Tech Stack:** Three.js (r170)、@pixiv/three-vrm、纯 JS IIFE（CSP 无 eval）、Node `node:test`。

**Spec:** `docs/superpowers/specs/2026-12-29-office-action-system-design.md`

## Global Constraints

- 绝不 `git push`、不发 Release、不改 `package.json` 版本号（保持 `1.3.2`）。
- CSP 合规：`lib/*.js` 禁止出现 `eval(` 或 `new Function(`。
- 坐姿默认姿势继续调用原 `applyTypingPose`，保证鞋底贴地与臀不陷坐垫的既有校准不回归。
- 新增 vendor 路由必须在 `lib/http.js` 白名单 + `index.js` 路由列表 + `client.js` 加载器三处同时注册。
- 卸载时必须清理 RAF、监听、飞行道具/手持道具资源并 `forceContextLoss()`（与 v1.3.2 防泄漏标准一致）。

## Review Focus

1. **路径被家具或他人预约完全堵死**：A/C 寻路失败时必须自动降级为 B 远程投掷，绝不卡死或硬穿。
2. **多个互动同时触发 / 同一 Bot 连续被 @**：同一角色同一时刻只能处于一个非 idle 状态，同一对 (from,to) 不能并发两场互动；队列超限丢弃最旧请求。
3. **走路中用户修改布局/家具**：障碍物或工位位置变化时，正在走路的角色立即重新寻路，找不到路则原地停止并回座，不穿新摆下的家具。
4. **递送完成后回归坐姿**：必须精确回到原工位的 `localSeat` 世界坐标、原 `rotY` 与坐姿骨角，鞋子踩地、屁股贴垫，朝向不歪斜。
5. **频繁进出小屋 / 组件卸载**：异步加载完成前卸载时不创建 renderer、不残留动画定时器，卸载后不再更新已释放的骨骼。

---

### Task 1: 动作引擎核心 `lib/office-actions3d.js`（网格、A*、过道规划、ActionDirector）

**Files:**
- Create: `lib/office-actions3d.js`
- Create: `test/office-actions3d.test.mjs`

**Interfaces:**
- Produces `window.OfficeActions3D`（同时支持 `module.exports` CommonJS 便于 Node 测试）：
  - `createGrid(opts)` → `{ cellSize, bounds, setObstacles(rects), reserveCells(cells, ownerId), releaseByOwner(ownerId), worldToCell(x,z), cellToWorld(cx,cz), isWalkable(cx,cz,selfId), findAStar(startXZ, goalXZ, selfId), findAisleRoute(startXZ, goalXZ, selfId), isSegmentClear(a, b, selfId) }`
  - `chooseHandoffKind(dist, randomVal, busyRatio)` → `'B1' | 'B2' | 'B3' | 'A' | 'C'`（纯函数）
  - `createActionDirector(opts)` → `{ setActors(list), setObstacles(deskRects, furnitureRects), setWorkstations(wsList), requestHandoff(fromId, toId, nowSec, preferredKind?), triggerAmbient(botId, kind?, nowSec), update(nowSec, dt), getDebugSnapshot(), dispose() }`
  - `director.update` 输出（写入内部状态供 client 读取）：每个 actor 的 `{ state, x, z, rotY, seatBlend (1=纯坐姿, 0=纯站立), bonePose, expr, heldItem, faceTarget, bubbleText }`，以及 `projectiles` 数组 `{ id, kind ('plane'|'paper'|'note'), x, y, z, rx, ry, rz, scale, visible }`。

- [ ] Step 1: 写 `test/office-actions3d.test.mjs`：测 A* 绕矩形障碍不穿格、预留格对他人的阻挡、A/C 堵死时 `requestHandoff` 降级为 `'B*'`、同一角色忙碌时拒绝并发互动、配对互斥锁、走完 A/C 后 `state` 回到 `'idleSeated'` 且 `seatBlend === 1`。
- [ ] Step 2: 跑测试确认 RED（模块不存在）。
- [ ] Step 3: 实现 `lib/office-actions3d.js`。
- [ ] Step 4: 跑测试 GREEN，并做本地 commit（不 push）。

### Task 2: 骨骼动作姿态 `applyActionPose` 扩展与手持/飞行道具建模

**Files:**
- Modify: `lib/office-anime-engine.js`
- Create: `lib/office-action-props3d.js`（或并入 `office-actions3d.js` 的 `buildActionProp(THREE, kind)`，为减少 vendor 请求合并进 `office-actions3d.js`）
- Test: `test/office-actions3d.test.mjs`

**Interfaces:**
- `AE.applyActionPose(THREE, vrm, poseSpec, timeSec, blinkVal)`：`poseSpec` 形如 `{ legUL, legLL, footL, legUR, legLR, footR, spine, neck, head, armL, foreL, armR, foreR, handL, handR }`（数组 `[x,y,z]` 或 `null`）+ `expr`（`{ happy, relaxed, surprised, joy }` 数值权重）。`null` 部位保持 T-pose 坐姿自然角/小幅呼吸。
- `OF3.buildProp(THREE, kind)`：`kind` 为 `'plane'`（折纸飞机）、`'paper'`（揉皱纸团）、`'note'`（粉色便签纸）、`'folder'`（棕色牛皮纸文件袋/文件夹）、`'mug'`（马克杯）→ 返回 `THREE.Group`。

- [ ] Step 1: 写测试检查 `applyActionPose` 已导出且 `buildProp` 五种道具全部返回含 mesh 的 Group、CSP 合规。
- [ ] Step 2: 跑测试 RED。
- [ ] Step 3: 实现 `applyActionPose` 与 `buildProp`（导出到 `OfficeActions3D` 或 `OfficeAnimeEngine`）。
- [ ] Step 4: 跑测试 GREEN。

### Task 3: `client.js` / `lib/http.js` / `index.js` 集成与「演示互动」入口

**Files:**
- Modify: `lib/http.js`、`index.js`、`client.js`
- Test: `test/office-actions3d.test.mjs`（集成断言）、跑全量 `test/*.test.mjs`

**Interfaces:**
- 路由 `/vendor/office-actions3d.js` 返回 `lib/office-actions3d.js`，`cache-control: no-cache`。
- `client.js` 中 `OfficeRoomView` 创建 `actionDirector` 实例：监听 `activeRoom.messages` 中新出现的 `kind === 'dispatch'` 且 `botId`/`toBotIds` 有效的事件（首次仅记录已见 id，不触发历史重放）→ `requestHandoff`；每帧读取 `director.getActors()` 与 `director.getProjectiles()` 应用到 VRM（坐姿状态时 `applyTypingPose` 与 `applyActionPose` 按 `seatBlend` 混合权重或直接切换）与道具池。
- 顶栏按钮「演示互动」调用 `director.requestRandomDemo(nowSec)`。
- 障碍物同步：家具增删移动/布局切换/角色重建后调用 `director.setObstacles`。
- 卸载时 `actionDirector.dispose()`。

- [ ] Step 1: 写集成测试（路由、脚本加载、旧 `planeObjs` 不再与 actionDirector 双重驱动、演示按钮存在）。
- [ ] Step 2: 实现集成并跑全量测试。

### Task 4: 真实渲染截图验收 + 自审（code-review）+ 清理交付（不推仓库）

**Files:**
- 临时渲染脚本放工作区根目录，验收后全部删除（截图可保留 3~4 张在 `D:\DSH1\DSH1\assets-download\` 供用户查看，包外不会进 npm pack）。

- [ ] Step 1: 本地测试服务器渲染以下场景并逐张 `read_image` 亲眼看：
  - B1 纸飞机抛出飞行瞬间（手臂投掷姿态 + 飞机在空中）；
  - B2 纸条/纸团抛掷 + 对方转头反应；
  - C/A 角色起身走路在中途（迈步腿不陷地、不穿桌子，拿着文件袋）；
  - 到达目标工位面对面递文件（两人不重叠、文件袋交接）；
  - 回到工位坐下后（鞋底贴地、屁股贴垫）；
  - 空闲小动作（托腮/伸懒腰）。
- [ ] Step 2: 用 `code-review` skill 自审本次 diff，修复发现的问题并补回归测试。
- [ ] Step 3: 全量测试通过、`plugin_manager` 重载本地插件、清理全部临时脚本、确认 `git status` 只有预期文件改动、未推送远程，向用户交付验收结果与预览图。
