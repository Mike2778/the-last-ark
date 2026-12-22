# 《最后的方舟》当前版本全面技术体检报告

- 基线：`demo-1.0.1` @ `c2221efd5816c0545acb0232678d195ced99a852`（Demo 1.4-B / PR #10 合并后）
- 日期：2026-12-22
- 范围：只读检查代码、实际执行测试、编写本报告。未修改游戏逻辑，未合并 PR，未删除分支，未开始 Demo 1.4-C。
- 方法：分三路审计（双人联机与 1.4-B 安全 / 生存基地与战斗 / 客户端与工程质量），关键疑点以内存模拟与异常注入复现；本地工作区无 `.git`，以任务给定基线审计当前文件树。

## 结论先行

1.4-B 本体完成度高：服务器权威校验、shotSeq 幂等、事件日志原子提交、safePaused、增量同步经得起复审，未发现可绕过死亡门、伪造结算或重复扣费的路径。真正的风险不在已实现部分，而在三处：

1. **双轨未接通**：增量生存基地（`src/game-core.js`）与双人森林战斗（`server/world-*`）只在房间层拼接，基地资源与战斗掉落/弹药之间无任何兑换或依赖——这是三缺口（无救援、无拾取、无结局呈现）的根源。
2. **异常路径**：持久化失败可崩整个进程、单个损坏房间可阻止全服启动、世界重置后旧日志会被重放进新世界。
3. **移动端可用性与工程门禁**：390×844 下摇杆/开火/HUD 在首屏之外；CI 未入仓且本地 ci.yml 本身跑不通；移动端关键路径无真实触控覆盖。

问题汇总（2026-12-22 复审修订后口径）：**技术故障 P0 ×0、Gameplay Blockers（玩法闭环阻断项）×3、P1 ×13、P2 ×21、P3 若干**。三个玩法缺口不再与严重技术故障混用 P0 分类，统一改称 `GB-1/GB-2/GB-3`（原 P0-1/P0-2/P0-3）；下文引用旧编号时以 GB 为准。

分类定义：P0=可能导致数据丢失/崩溃/严重安全问题的技术故障；Gameplay Blockers=核心版本发布前必须补齐的玩法闭环（非代码故障）；P1=重要技术问题（可靠性/核心体验）；P2=一般体验与维护问题；P3=优化建议。

证据标注：每项结论标注【实测】（本次实际运行测试/复现脚本/浏览器得到）或【代码审查推断】（读代码推导、未实际触发）。235 项测试通过不等于下列问题已被覆盖。

## D. 测试结果（本次实际执行，非引用旧报告）

| 项目 | 结果 |
|---|---|
| `npm test`（19 个测试文件） | 19/19 文件通过，退出码 0（报告口径 235 项） |
| `node scripts/coop-1.4b-browser-check.js` | 14/14 通过（双 Chrome 窗口 390×844 模拟，控制台错误 0，非真机） |
| `node scripts/coop-1.4a-browser-check.js` | 13/13 通过（同上模拟） |
| `node --check`（coop/scripts/tests） | 全部通过 |
| `npm outdated` | `{}`，未报告过期依赖 |
| `npm audit` | **未能验证**：registry 返回 403 policy_denied，不能宣称无漏洞 |
| 无法执行 | 真双手机、Android/iOS、公网 HTTPS/WSS、弱网/锁屏/后台冻结、真实断电 fsync、多进程同 DB |

## A. 当前已经实现的功能

### 双人联机
- 房间创建/加入：8 位邀请码、上限 2 人、房满/不存在拒绝（`server/rooms.js:27-37,315-343`）；服务端发 256-bit token、仅存 SHA-256 哈希、常量时间比对（`rooms.js:38-45,324-350`）；昵称清洗（`rooms.js:46-49`）。
- 状态机 lobby→playing（双 ready+在线）→paused（任一离线）→playing（`server/server.js:124-140`）；断线停 avatar、暂停世界、持久化（`server.js:324-341`）；token 重连恢复座位+位置+全量快照（`server.js:178-193,237-245`）。
- 防重连竞态：一人一活 socket，旧 socket 标 superseded 并以 4000 关闭，迟到 close/消息/排队任务均不生效（`server.js:169-193,246-247,269-332`）。
- 同步：共享经济 `state` 全量（action/1Hz）、`positions` 移动广播、`world` 全量仅 join/reconnect/resync + 10Hz 增量 delta（seq/baseSeq 缺口检测、removed 路径、客户端 resync）（`rooms.js:101-151`、`server/world-core.js:330-409`、`server.js:345-361`）。
- 并发一致性：每房间串行队列承载 action/interact/fire/switch/world tick，tick 合并防积压、日志提交后才广播（`rooms.js:155-159,538-557`）；action 幂等键 `(playerId,actionId)` 持久化、暂态拒绝不消费 ID（`rooms.js:355-394`）；移动服务端权威（方向意图、速度时间预算、碰撞、拒客户端坐标）（`server/scene.js:30-80`）。
- 销毁/过期：房主 `closeRoom`（`server.js:312-320`、`rooms.js:558-564`）、24h 无人在线 TTL 清扫（`rooms.js:565-575`）、心跳 ping/terminate（`server.js:366-373`）。
- 连接层：Origin 白名单、64KiB 上限、二进制帧拒绝（`server/ws.js:18-93`）；可信代理 XFF（`server.js:43-94`）；create/join/reconnect 按 IP 限流、move/fire/switch 分预算（`server.js:103-107,203-218`、`server/rate-limit.js`）。

### 生存与基地经营（增量轨，单机与双人共用 `src/game-core.js`）
- 资源：搜刮废料（食物为 0 时减半）`game-core.js:298`；建筑产率 `rates:173`；探索 10 区域付食物得奖励+随机事件 `explore:354`。入口：单机 `src/main.js:225,230`；双人 `coop/coop.js:273,277` → `rooms.js:181,203`。
- 建筑：6 建筑（太阳能/采矿/农场/研究舱/电池/引擎），成本递增、任务/区域/科技/方舟门控 `build:291`；地图设施仅 5 个且多为只读快照 `scene.js:108-122`。
- 科技：12 科技三分支乘数效应 `techEffects:118`、`research:444`。
- 方舟修复：4 阶段 `repairArk:462`，引擎建成即 `won=true:295`；`launchArk:468` 存在但无 UI 调用。
- 危机/停电/维修：尘暴/耀斑降太阳能、故障停机、辐射增食物消耗 `tick:190-245`；解析式供能、停电停产不软锁 `energyInfo:145`；限电/紧急采收 `crisisAction:561`；故障维修 50 废料 `repairFault:308`。
- 任务/故事：25 任务链自动领取 `claimQuests:413`；8 章故事抉择 `chooseStory:539`（仅单机）；双人 `storyChoice` 为桩（`rooms.js:231`）。

### 战斗系统（世界轨）
- 3 敌人 AI：掠食虫近战、装甲兽慢速+正面 ±60° 减伤×0.35+转向限速、孢子飞行体距离带 144–240+弹丸；状态机 idle/detect/chase/attack/hurt/return/dead，索敌需视线、脱战 3s 丢视线/1.6 倍距离、回巢满血、60s 重生（`server/enemies.js:62-208`）；数值唯一定义 `server/world-balance.js:10-22`，8 刷新点 `server/world-map.js:107`。
- 碰撞：无寻路，直线+轴分离滑墙 `world-map.js:165`；卡住 2s 后单向垂直绕行 0.5s（仅近战 chase）`enemies.js:175-186`；敌人间分离 `enemies.js:188`；孢子越树不越设施 `world-map.js:162`。
- 玩家移动：服务器权威方向意图、速度预算 132px/s、dt 上限 120ms（`scene.js:30-80`）；客户端预测+插值 `coop/scene.js:248-275`。
- 武器：手枪 12 伤/0.35s/锁 320，步枪 6 伤/0.12s/锁 288，初始弹药 60/180、上限 240/720（`world-balance.js:24-29`）；服务器自动瞄准（威胁>距离>低血）、切目标/切武器+0.3s 公共冷却、即时命中、视线+距离复检（`server/combat.js:56-103,133-221`）。
- 死亡：HP 归零一次进入 `dead/deadTick`，敌人脱靶，统一入口门拒绝 move/interact/action/fire/switch 且零副作用（`world-core.js:208`、`combat.js:21`）。
- 敌人死亡/掉落生成：死亡一次、尸体 5s 清除、掉落加权随机（有机 45/晶体 25/弹药 12×30）生成唯一 ID 实体并广播渲染（`combat.js:112,183-196`）。**仅生成，无拾取。**
- 检查点/发现：靠近 96px 服务器结算发现+激活检查点（`world-core.js:293-314`），仅记录，无回血/复活用途。
- 存档恢复：世界逐字段迁移、坏实体单独丢弃（`world-core.js:58-176`）；关键事件日志（SQLite checksum / JSON crc+fsync）先落日志后确认、整批原子、损坏 safePaused+人工恢复（`server/store.js`、`rooms.js:249-313,450-533`）；15s 快照+增量广播；单机存档 v10 迁移+主备恢复+离线 8h 上限（`game-core.js:51,590-613`）。

### Demo 1.4-B 安全性（重点复核，全部通过）
- 死亡权威唯一数据源 `room.world.players[player.id]`；`entryGate` 统一拦截 move/interact/fire/switchTarget/switchWeapon/action，safePaused 优先、缺失/畸形世界状态安全拒绝、零副作用（`combat.js:21-39`，调用点 `scene.js:36,92`、`rooms.js:365,425`）。HP 归零只死一次、无 HP=1 锁、敌人不再索敌死者。
- 射击权威：字段白名单拒伪造（`rooms.js:417-424`）、shotSeq 严格连续/重复回放原结算/跳号过期拒绝/暂态拒绝不消费序号、冷却/弹药/武器匹配/锁定/视线全服务端校验（`combat.js:133-221`）。
- 原子提交：fire 先 append 事件日志后确认，失败整批回滚；tick 关键事件整批提交（SQLite 事务 / JSON tmp+fsync+rename+目录 fsync），`committed=true` 时保留已结算世界并 safe-pause 而非盲目回滚（`rooms.js:450-533`、`store.js:106-130,188-232`）。
- 重复 payload：同 eventSeq 或同 `(playerId,shotSeq)` 必须全 payload 相等才算重复，否则 duplicate-conflict，双后端一致（`store.js:38-61,114-125,247-255`）；SQLite checksum、JSON crc、仅无换行残尾可截断。
- safePaused：独立于 status 的持久化标记，畸形值也暂停、重启保留、重连不解除、tick 冻结、变更全拒（`rooms.js:64-74,278-313,489`）；重启按 snapshot boundary 校验并幂等重放。
- 降级纪律：仅 `node:sqlite` 明确不可用才回退 JSON，初始化损坏/权限错误上抛不分裂数据（`store.js:267-281`）。

### 客户端与移动端
- 摇杆 112px、战斗按钮 64px、通用按钮 min-height 48px、输入框 16px 防 iOS 缩放（`coop/coop.css:3,19-33`）；Pointer Events+setPointerCapture、死区、归一化、状态切换/断线/失焦清输入防按住穿越（`coop/scene.js:25-35,367-388`）。
- 开火按住连发、切目标/切武器触控、键盘并存（`coop/combat-input.js:40-85`）；shotSeq 单 pending、临时拒绝复用同号（`combat-input.js:19-39`）。
- HUD 显示 HP/武器/弹药/锁定 HP/倒下状态；敌人血条、锁定框、曳光、伤害飘字、队友方向箭头（`coop/world-render.js:103-210`）。
- 本地预测+服务器对账、队友插值、双设备独立摄像机；delta 按 seq 合并、丢序只请求一次 resync（`coop/coop.js:83-105`）。
- 断线锁移动、清输入、提示重连；token 存独立 localStorage 键；连接竞态守卫、连点禁用（`coop.js:33-70,149-161`）。

### 工程
- 唯一运行时依赖 `ws@^8.23.4`，lockfile 锁定带 integrity；`tests/run-all.js` 自动发现 19 个测试文件，任一失败退出码 1。
- build/balance 同步断言且当前确实同步（`build/index.html` 与 `build/demo-1.0.1.html` 内容一致）；浏览器脚本能抓异常与 console error 并查 390px 横向溢出。
- 昵称清洗后才进 innerHTML，正常路径无 XSS；静态文件白名单映射、无目录穿越面（`server.js:19-30`）。无 TODO/FIXME 残留。

## B. 尚未实现的功能

**完全没有实现**
- 倒地/救援/复活（计划 1.4-C）、闪避/技能（1.4-C）、掉落拾取/背包/仓库/制作（1.4-D）、双控制台合作任务、Boss/弱点（1.4-E）。代码注释与报告均明示，属范围决定。
- 自动重连、连接超时、延迟/RTT 显示、弱网提示；音频、震动、全屏、WakeLock、PWA/manifest、favicon；左手模式、灵敏度/画质设置、敌人插值、DPR 适配、横屏布局。
- lint/format、覆盖率、engines 声明、依赖审计自动化；CI 未入仓（见 P1-9）。

**只有部分实现**
- `recoverSafePaused` 无任何调用入口（`rooms.js:294` 仅函数存在）——safe-paused 房间对玩家是死局，只能房主关房或等 24h TTL。
- 无离房/释放座位（`leave` 只关 socket，`server.js:321`，座位+token 保留 24h；客人无法关房、房主弃房则客人被锁死）；token 永不过期/不轮换；无优雅停机（无 SIGTERM 处理）。
- 占位实体：4 个资源点只有 `available:true` 占位（`world-map.js:82`、`world-core.js:44`），永不枯竭/再生；玩家 `energy:100`、`downed` 字段从不使用。
- 桩/半接线：双人 `storyChoice` 返回 `phase2-not-implemented`；`launchArk` 无 UI/网络入口；设施互动除太阳能搜刮外全是只读文本；农场/电池/引擎在地图上无对应设施。
- 双轨断裂：掉落有机/晶体与基地废料/食物/数据无映射；战斗不产出基地资源，基地科技不影响武器/HP；菜单探索区域与森林地图地点无关。
- 双人结局：数值可达（修 4 阶段→建引擎→`won`），但双人端无任何胜利呈现（`coop/` 全文无 won 处理），通关后仍可被打死、无重开入口；单机端有完整胜利横幅+重置。

**已实现但尚未充分测试**
- 真双手机、Android/iOS、公网 HTTPS/WSS、弱网/锁屏/后台冻结（报告自认未测）。
- `recoverSafePaused`/`sweepExpired`/closeRoom 排队竞态无测试；持久化失败注入只覆盖事件日志路径，未覆盖 create/join/bind/ready/move/close 的 persist 失败。
- 损坏 `rooms.data` 启动、世界重置+旧日志、JSON `rooms.json` 损坏、空闲连接超时、慢客户端背压、多进程同 DB、真实断电 fsync 均无测试。
- 摇杆拖动、多指同时摇杆+开火、横屏、320px、iOS Safari 从未被执行（浏览器脚本开火为合成 PointerEvent、移动靠键盘事件）。

## 三个已知缺口专项

1. **倒地/救援/复活：完全未实现。** HP 归零直接永久 `dead`，无倒地计时、无救援、无检查点复活、无治疗（HP 只降不升）。双人全灭房间永久软锁，唯一出路房主关房删档或等 24h TTL；死亡跨重启保留（有测试断言）。
2. **掉落拾取入库：未实现。** 掉落只生成/渲染/持久化，无拾取意图、无距离校验、无背包/仓库、无过期。实测连杀 40 只掉落停在上限 32（`combat.js:113` 满了静默返回 null），此后永不再掉；弹药总量有限且无补充，敌人却 60s 无限重生，打完弹药战斗轨停摆。
3. **逃生闭环：未组装。** 开局有大厅/准备门控，但无开场叙事、无目标/任务 UI（catalog 不含 quests）；中段双轨互不喂给；结局双人端无呈现。即「能算赢，不能看见赢」。
4. **敌人寻路：长距离必卡。** 实测 5 只地面敌人从基地出生点 return 回巢，180s 后全部卡在森林边缘 x≈875–879 不回血不 idle；全图网格扫掠 return 104 个采样点失败（本地 420px 内全过）。见 P1-5。

## C. 现存问题清单

### Gameplay Blockers（玩法闭环阻断项，原 P0-1~3；技术故障 P0 为 0）

**GB-1（原 P0-1）死亡永久软锁（缺口 1）【代码审查推断+既有测试断言死亡跨重启保留】**
- 位置：`world-core.js:20,208-227`、`combat.js:21-39`、`rooms.js:397,490`
- 复现：任一玩家 HP 0 → 全部入口 `player-dead`；双人全灭后房间照常 tick 但无人能操作。
- 影响：一局作废且无自救。修复：按 1.4-C 落地倒地/救援/检查点复活，至少先加检查点复活兜底。测试：双倒地、救援打断、复活位置/HP、重放不重复复活。

**GB-2（原 P0-2）掉落无拾取+上限封死+弹药耗尽（缺口 2）【实测连杀掉落停在 32】**
- 位置：`combat.js:112-127`、`world-balance.js:30-37`，全仓无 pickup 处理。
- 复现：连杀 40 只掉落恒为 32；或打空弹药后 fire 恒 `no-ammo`。
- 影响：战斗收益为零且不可持续。修复：拾取意图（服务器距离校验+幂等+入库映射）、掉落过期/合并。测试：双人同抢只结算一次、满弹药拾取、重启不重复入库。

**GB-3（原 P0-3）双人结局无呈现、闭环未组装（缺口 3）【代码审查推断：coop/ 全文无 won 处理】**
- 位置：`game-core.js:295,468`、`coop/coop.js:200-237`、`rooms.js:231`
- 复现：引擎建成广播后客户端无任何变化，仍可移动/开火/被打死。
- 影响：数小时经营无终点反馈。修复：won 双端结局屏+冻结世界 tick+重开/关房；任务目标 UI。测试：建引擎瞬间双端收到结局、won 后敌人不再造成伤害。

### P1

**P1-1 持久化失败直接崩溃整个进程【实测复现，见下】**
- 位置：`server.js:219-322` 消息处理无 try/catch；`rooms.js:314,321,341` persist 上抛；`ws.js:57` emit 无捕获。
- 复现：注入 `store.upsert` 抛错后发 `create` → 未捕获异常进程 exit 1。join/ready/move/close/sweep 同理。
- 影响：单房间写失败拖垮全部房间；join 失败时玩家已入座、token 永不下发，座位永久烧毁；create 失败留孤儿房。
- 修复：消息处理与定时器顶层捕获并回 error；create/join 先 persist 成功再入座或失败回滚；排队任务失败要回结果（现队列吞错 `rooms.js:155-159`）。
- 测试：各入口注入 upsert 失败，断言进程存活、座位不烧毁、可重试。

**P1-2 世界重置后旧事件日志被重放到新世界【实测复现，见下】**
- 位置：`world-core.js:58-71` 不兼容时重置（eventSeq/boundary 归零）；`rooms.js:63,243,249-258` 随后无条件重放全部旧日志。
- 复现：不兼容 world + 日志含 `playerDead` seq1，重启后显示「已安全重置」但玩家 `dead=true,hp=0`。
- 影响：未来版本升级时死亡/射击/发现从旧日志「复活」进新世界。修复：重置时同步归档/清空日志，或记录日志代次 epoch 只重放同代事件，同事务完成。测试：版本不兼容+含 shot/dead/discovered 日志重启，新世界干净且序号不冲突。

**P1-3 单个房间数据损坏导致全服无法启动【实测复现，见下】**
- 位置：`rooms.js:52-87` 构造器假设形状合法；`store.js:102` `loadAll` 无 checksum、JSON.parse 直接上抛；`rooms.js:239-245` 逐房构造无隔离。
- 复现：`players:{}` 房间行 → `new RoomManager` 抛错；`processed:{}` 同理。
- 影响：一个房间损坏=所有房间不可用。修复：逐房 try/catch 隔离损坏房（safePaused/隔离+告警）；逐字段清洗；`rooms.data` 加 checksum。测试：混合正常+损坏房启动，正常房可玩、损坏房隔离不丢数据。

#### P1-1/P1-2/P1-3 最小复现证据（2026-12-22 复审修订时实际运行）

脚本要点（内存假 store 直接驱动 `server/rooms.js` 的 `RoomManager`，不改游戏代码）：P1-1 让 `store.upsert` 抛 `disk-full` 后分别调用 `createRoom`/`joinRoom`；P1-2 构造 `worldSaveVersion:999` 的不兼容世界 + 日志含 `{eventSeq:1,type:'playerDead'}` 后构造 `RoomManager`；P1-3 让 `loadAll` 返回一个正常房 + 一个 `players:{}` 损坏房后构造 `RoomManager`。实际输出：

```text
P1-1 create threw: disk-full rooms left: 1
P1-1 join threw: disk-full players seated: 2 (token never returned)
P1-2 notice: 世界存档不兼容，已安全重置 dead: true hp: 0 eventSeq: 1
P1-3 constructor threw: TypeError this.players.forEach is not a function
```

即：create 失败留孤儿房（rooms=1）、join 失败玩家已入座但 token 永不下发（座位烧毁）、世界已重置但旧 `playerDead` 仍重放致 `dead=true,hp=0`、单个损坏房使 `RoomManager` 构造抛错（全服无法启动）。消息层无 try/catch 使 P1-1 异常上抛至进程退出属【代码审查推断】（`server.js` 消息处理与 `ws.js` emit 均无捕获），本次未实际拉起服务器进程验证 exit code。

#### PR #11 mergeable 状态核查（2026-12-22）

复审时 GitHub 返回 `mergeable=false`；修订时经 GitHub 连接器重新读取 PR #11，`mergeable_state="clean"`、head `7f2567c`、base `demo-1.0.1@c2221ef`、仅 1 个文件。判断：`false` 为 GitHub 合并状态计算中的瞬时结果（PR 创建后约 16 秒即被读取），非真实冲突；本报告与基线无文件重叠（基线无此文件）。本次修订推送后将再次读回确认。

**P1-4 safePaused 无恢复入口【代码审查推断：全仓无调用点】**
- 位置：`rooms.js:294`。影响：生产上 safePaused 等于永久锁房。修复：受控运维入口（鉴权+审计），或至少房主可申请重置。测试：恢复后幂等状态一致、广播全量 resync。

**P1-5 敌人寻路长距离卡住【实测】**
- 位置：`enemies.js:50-58,118-128,164-186`、`world-map.js:165-171`
- 复现：见缺口专项 4。影响：被拖离巢穴的敌人永久滞留/不回血，刷新点变空、难度漂移。
- 修复：网格 A*/流场（48×36 极小）或 return/chase 共用脱困+路径点；脱战超时传送回巢兜底。测试：全图任意可达点 return 扫掠、设施中心线对峙、树丛凹口追击。

**P1-6 孢子压树双向失明【实测】**
- 位置：`world-map.js:162-164,192-199`、`enemies.js:40-49,137-153`、`combat.js:40-55`
- 复现：孢子停树格中心、玩家 180px 外开阔地，LOS=false，孢子不索敌、玩家无法锁定。
- 修复：LOS 忽略起点所在格/对飞行体忽略树层，或禁止孢子在树格中心悬停。测试：压树索敌/射击/被锁定三向用例。

**P1-7 存档恢复实体校验不足【实测】**
- 位置：`world-core.js:79-92,133-174`
- 复现：`hp:-5,state:'chase'` 敌人继续咬人且玩家无法锁定；`hp:99999` 原样保留；缺 damage/ttl 的弹丸使玩家 HP 变 NaN、入口门永久锁死；掉落 amount 99999、检查点可恢复成资源点、`lastShotAtSec:1e9` 锁死冷却。
- 修复：逐字段钳制（hp 0..maxHp、state 白名单、弹丸默认 damage/ttl、checkpoint 限 kind、时间字段限 ≤timeSec）。测试：上述夹具恢复后不变量断言。

**P1-8 基地存档未校验+双轨持久化年龄不一致**
- 位置：`rooms.js:60`（`saved.game` 直用未走 migrateSave）、`rooms.js:397-411`（基地 tick 不落盘）、`store.js:147`（JSON flush 无 fsync）。
- 复现：篡改 resources 为负/NaN 重启带病运行；经营 10 分钟杀进程，基地回滚到上次动作时刻，世界恢复到 15s 内，两轨错位。
- 修复：恢复时 migrateSave 校验；基地状态随 15s 快照一并落盘；JSON flush 补 fsync。测试：崩溃注入后两轨时间差断言。

**P1-9 基地动作无空间绑定、搜刮可远程刷**
- 位置：`rooms.js:180-232`（build/research/explore/ark/crisis 无距离校验）、`game-core.js:298-307`（搜刮无冷却）。
- 复现：森林深处点按钮即可建建筑/修方舟；搜刮连点绕过设施距离要求，每次整房落盘。
- 影响：地图设施沦为装饰、早期经济被点击速度主导、写放大。修复：动作绑定设施距离、搜刮加冷却或改采集点。测试：远距离被拒、设施旁成功。

**P1-10 390×844 下摇杆/开火/HUD 全部在首屏之外，横屏基本不可玩**
- 位置：`coop/index.html:20-39`、`coop/coop.css:1-15`（无媒体查询、无覆盖式布局）。
- 复现：`docs/screenshots/demo-1.4b-combat-a.png` 中 canvas 底部已超出 844，提示/HUD/摇杆/开火键都在折叠线以下；844×390 横屏更远。双窗口检查只断言无横向溢出，没查控件在视口内。
- 修复：playing 时紧凑布局，隐藏/折叠邀请码与玩家列表，canvas 按 100dvh 预算，摇杆与战斗按钮覆盖 canvas 两侧底部（safe-area），HUD 覆盖顶部；横屏断点。
- 测试：390×844、360×640、844×390 三视口断言控件 boundingRect 在视口内且不遮挡。

**P1-11 CI 缺失且本地 ci.yml 即使入仓也会失败**
- 位置：`.github/workflows/ci.yml:1-15`；多处文档自述 CI 未入仓（App 无 workflows 权限）。
- 复现：ci.yml 无 `npm ci`，干净 runner 上 `npm test` 必缺 `ws`；Node 写死 20，而 `node:sqlite` 需 ≥22.5，CI 只测 JSON 回退、SQLite 主路径无覆盖。
- 修复：有权限者入仓；加 npm ci、Node 22/24、package.json 写 engines、permissions/timeout/concurrency。测试：Actions 首跑全绿；故意改坏断言确认变红。

**P1-12 断线体验：无自动重连/超时/延迟感知，断线后半数按钮可点但静默丢弃**
- 位置：`coop/coop.js:51-162,255-260`、`coop/combat-input.js:40-46`
- 复现：握手挂起按钮永久禁用；断线后开火/切目标/切武器/互动仍可点且静默丢弃；按住开火断线 holdTimer 不停、pendingSeq 跨房间残留；无 RTT 指示，半开连接最长约 60s 才被发现。
- 修复：连接 8–10s 超时可取消；指数退避自动重连；断线统一禁用并停 holdTimer、清 pendingSeq；应用层 ping 显示延迟。测试：CDP 网络模拟离线/高延迟断言。

**P1-13 多处测试给假信心**
- 位置：三处「frozen builds md5 check」只定义 md5 函数从不调用（`tests/demo-0.9.test.js:179-182` 等）；`tests/mobile-check.js` 只查单人 src 不查 coop；`tests/coop-scene.test.js:377` 断言与真实 CSS 覆盖脱节。
- 影响：235 项全绿对「手机上能不能玩」几乎无证明力。修复：md5 断言补全或删除改名；mobile-check 扩展到 coop；浏览器检查用 CDP 真实多指触控。测试：mutation 自检（改 CSS 宽度应变红）。

### P2

- **P2-1 未入房连接无超时/心跳**（`server.js:157-163,366-373`）：2000 条空连接可耗尽上限低成本 DoS。修复：入房超时 30s、心跳覆盖全部、按 IP 连接上限。
- **P2-2 无发送背压**（`ws.js:63` 不查 bufferedAmount）：慢客户端内存无界增长；positions 广播每 move 全量构造 publicState。修复：超阈值合并/丢弃/断开。
- **P2-3 safePaused 时 legacy 经济 tick 仍推进（已复现）**（`rooms.js:397-411` 不查 safePaused）：暂停语义不一致。修复：tickAll 同步查 safePaused。
- **P2-4 关房不通知、不落 tombstone**（`server.js:312-319`、`rooms.js:558-564`、`store.js:104,236`）：remove 失败/崩溃后房间连同 token 复活；对方只看到 socket 关闭。修复：先 persist closed tombstone、单事务 remove、广播关房消息清 identity。
- **P2-5 JSON 房间快照耐久性弱且损坏静默清零**（`store.js:146-147,235`）：rooms.json 解析失败静默 `map={}`、flush 无 fsync，safePaused 标记可丢失绕过人工恢复。修复：flush 补 fsync、损坏保留副本并隔离。
- **P2-6 限流器可放大 CPU/内存；重连与加入共用配额**（`rate-limit.js:14-20`、`server.js:228-245`）：超限仍 push、filter 二次方；同 NAT 合法重连被误杀。修复：环形计数、按 IP+code 分桶、重连单独配额。
- **P2-7 近战隔障碍结算（实测）**（`enemies.js:137-162` 不查视线）：隔方舟拐角仍被咬。修复：近战结算补 LOS 复检。
- **P2-8 受击硬直可永久僵直（实测）**（`combat.js:197-203`）：步枪连射掠食虫全程未移动未攻击。修复：硬直不刷新/免疫窗/霸体。
- **P2-9 死亡/safePaused 时客户端仍预测移动**（`coop/scene.js:24,248-262`）：本地幽灵移动、橡皮筋回弹、英文拒绝原因刷屏。修复：预测门控加入 dead/safePaused、锁战斗按钮。
- **P2-10 死亡玩家仍触发发现/检查点（实测）**（`world-core.js:293-314` 只查 online）：尸体可刷复活点。修复：跳过 dead；检查点补语义。
- **P2-11 弹丸离散步进与幻影攻击事件**（`world-core.js:228-246,276-287`）：dt 钳 0.5s 时单步 90px 可穿人穿树；弹丸满上限仍发 enemyAttack 事件。修复：子步进/线段判定；事件与生成绑定。
- **P2-12 无身体碰撞**（`scene.js:74`）：玩家可穿过敌人/队友重叠。修复：软推挤。
- **P2-13 小屏溢出与安全区缺失**（`coop.css` 无 @media、无 safe-area）：<296px 横向溢出、刘海屏可能被遮。修复：小屏断点+safe-area padding。
- **P2-14 Canvas 固定 384×512 无 DPR 适配**（`coop/scene.js:36,355`）：高 DPR 发糊、平板拉伸。修复：按 min(DPR,2) 放大 backing store。
- **P2-15 敌人/弹丸 10Hz 跳步无插值；玩家插值与帧率耦合**（`world-render.js:124-192`、`scene.js:263-269`）。修复：前后帧时间插值；`1-exp(-dt/τ)`。
- **P2-16 步枪射速被客户端钳制**（`combat-input.js:42` 140ms vs 冷却 0.12s）：零延迟约 7.1 发/s（设计 8.3），RTT 100ms 再腰斩。修复：间隔 ≤100ms 或按冷却调度+HUD 冷却指示。
- **P2-17 每秒全量 state 引发 DOM 重建与消息被覆盖**（`rooms.js:103-118`、`coop.js:206-236`）：catalog 约 2KB 每秒重发、select 每秒重建、错误文案一闪而过。修复：catalog 仅 joined 下发、select 变化时重建、消息最短展示时长。
- **P2-18 性能浪费**（`scene.js:239-317` 大厅也全量绘制、每帧写 DOM；`coop.js:14-31` 每 delta 深拷贝 world）。修复：非 playing 降帧、DOM 变更检测、delta 原地合并。
- **P2-19 文档与代码多处不一致**：README 仍写 Demo 1.2/分支 demo-1.2；roadmap 只到 1.0 且与 build 保留策略矛盾；CHANGELOG 顶部称 1.4-B「未合并」且时序混乱；package.json version 仍 1.0.1-dev。修复：按现状重写并加文档路径检查进 CI。
- **P2-20 浏览器兼容无兜底**：JSON.parse 无 try/catch、脚本加载失败静默半死、无 favicon 404、clipboard 在局域网 http 下静默无反应（真机验收主路径）。修复：解析守卫、失败横幅、内联 favicon、clipboard 回退+反馈。
- **P2-21 HUD 信息不足且易跳动**：单行文本、无队友 HP/HP 条、aria-live 每 10Hz 刷屏。修复：固定高度 HUD 条+HP 条、关键事件播报。

### P3（优化建议，合并列示）
- 死亡/safePaused 后重复请求不回放原结果（`rooms.js:365-375,425-431`）：只读回放应置于死亡门之前。
- 死亡后 avatar moving 标志不清除（`world-core.js:214-215`）；recoverSafePaused 先清标记后 persist；`_enterSafePaused` persist 失败被吞；重放不恢复 lastShotAtSec/weaponId 等，冷却重启后可能提前；非关键状态崩溃回滚至多 15s 建议文档明示。
- JSON 后端每次 append 全量重写日志、preserveCorrupt 每次 load 复制损坏日志可填盘；lastSeen 不落盘 TTL 可能提前清房；healthz 未授权暴露房间数；服务端无 TLS 依赖反代需部署文档强制 WSS；单进程假设无文件锁防护。
- 客户端成本显示误导（catalog 基础价 vs 实际 1.32^n 递增价）；无目标指引；切武器/切目标无自身冷却；won 后仍 1Hz 广播；switchTarget 排序与自动瞄准不一致。
- 重复/未用代码：`coop/scene-map.js` 已被 world-map 取代仍被加载；三份浏览器脚本各复制约 90 行 CDP harness；五个测试文件各复制 Client 类；精灵表双份维护、产出 PNG 无人引用；CSS 重复定义。build 双份相同文件、build-demo 覆盖「冻结」版且日志字符数写成 bytes；coop 静态资源无哈希/ETag。
- 脚本健壮性：make-sprites.py 依赖未声明、run-all 无单文件超时、无 engines/lint/format/coverage；摇杆不跟踪 pointerId、开火按钮无 touch-action、select 聚焦时 WASD/Space 误触发、错误文案原始英文码、无 aria 语义。

## E. 下一阶段开发建议

**必须先修复（进入 1.4-C 前或与之同批）**
1. P1-1 持久化失败不崩进程+座位回滚；P1-3 损坏房隔离；P1-2 重置清日志——三项均为已复现的数据/可用性风险，修复面小、与玩法无关。
2. P1-10 移动端紧凑覆盖式布局——不修则真机验收无从谈起。
3. P1-4 给 recoverSafePaused 受控运维入口，否则 safePaused 生产等于永久锁房。

**可以留到 Demo 1.4-C（与救援/闪避同批设计）**
- GB-1 倒地救援复活（1.4-C 本体）、P2-9/P2-10 死亡相关客户端与发现门控、P1-5 网格寻路（救援走位依赖）、P1-6 孢子 LOS、P2-7/P2-8 近战 LOS 与硬直。
- P1-12 自动重连/超时、P2-13~P2-16 移动端适配与插值。

**后续版本（1.4-D/E 及以后）**
- GB-2 拾取入库（1.4-D 本体）、GB-3 结局/目标 UI（垂直切片组装时）、P1-9 动作空间绑定（采集点落地时一并）、Boss/弱点（1.4-E）。
- P1-11 CI 入仓（需有 workflows 权限者操作，越早越好但不阻塞玩法）、P1-13 测试假信心清理、P2-19 文档对齐、P3 技术债。

**建议修复顺序**：P1-1 → P1-3 → P1-2 → P1-10 → P1-4 →（批准后）1.4-C 方案（含 GB-1、P1-5）→ 1.4-D（GB-2）→ 结局闭环（GB-3）。

---
本报告仅为体检结论，未修改任何游戏逻辑。等待 Noah 与 ChatGPT 独立复审，确定修复范围后再进入下一阶段。
