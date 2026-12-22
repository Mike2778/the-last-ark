# Demo 1.4-B 验收报告：双人合作敌人与战斗系统

> 分支 `demo-1.4-b`（基线 `demo-1.0.1`），PR #10。
> GPT 第五轮方案复审通过后按方案 §10 六步实施，每步独立 commit。
> 未合并、未删分支、未进入 1.4-C。GPT 独立代码复审暂不通过后，
> 已按 P0 + 2×P1 逐项修复；第二次复审再提 P0 + 2×P1，
> 亦已逐项修复并重新提交，等待再次复审。

## 实施内容

- 三种敌人服务器 AI：掠食虫（贴身咬击）、装甲兽（慢速追击、
  正面 ±60° 受击 ×0.35、转向限速）、孢子飞行体（距离带滞回、
  可越树、弹丸被树阻挡）。状态机 idle/detect/chase/attack/
  hurt/dead/return，脱战回出生点回血，死亡 60s 后重生。
- 武器：能量手枪（锁定 320/冷却 0.35s/伤害 12）、脉冲步枪
  （288/0.12s/6）；服务器自动瞄准（威胁>最近>低 HP、迟滞重选）、
  手动切目标、切武器公共冷却；即时命中，客户端只发
  `{shotSeq, weaponId}`，伪造目标/坐标/伤害字段拒绝。
- 玩家 HP 归零进入 `dead/deadTick`（不锁 HP=1、无复活）；
  死亡数据源唯一 `room.world.players[player.id]`，移动/互动/
  开火/切目标/切武器服务器统一拒绝且零副作用，缺失世界状态
  安全拒绝；不依赖客户端禁用按钮。
- 掉落只生成唯一 ID 实体（有机材料/晶体/弹药），不拾取。
- shotSeq 严格连续（`=== lastShotSeq+1`）：重复回放原结算、
  跳号/过期拒绝、临时拒绝不消耗序号。
- 事件日志（§6.3 不降级）：射击结算为单个原子事件先落日志
  后确认，提交失败整批回滚未确认。SQLite `room_events` 含
  SHA-256 checksum（覆盖 code/event_seq/player_id/shot_seq/
  payload）；JSON NDJSON + crc + fsync，仅无换行残缺尾段可
  截断，有换行记录损坏一律安全暂停。双后端同语义同测试。
- `room.safePaused` 独立标记（非 room.status）：日志损坏时
  tick 冻结、一切世界变更拒绝、持久化跨重启、重连不解除；
  人工修复后 `recoverSafePaused` 经串行队列校验重放，
  一致后解除并广播全量 resync。
- 串行队列实际接入：10Hz `worldTimer` 只 enqueue 每房间 tick
  （同房间合并防积压），tick/开火/敌人攻击/死亡/掉落/序号/
  快照共用房间队列，日志提交后才广播 delta；tick 位置快照
  与移动写入协调。
- 客户端：敌人三型轮廓/朝向、弹丸、掉落、锁定框、血条、
  曳光与伤害飘字渲染；开火（按住连发）/切目标/切武器按钮
  ≥48px，键盘 Space/J/Q/1/2；HP/弹药/锁定 HUD。
- 存档：`worldSaveVersion` 保持 1，战斗字段逐字段迁移，
  旧房间直接升级；数值唯一定义 `server/world-balance.js`
  UMD 双端同字节。

## 六步 commits

| 步 | 内容 | commit |
|---|---|---|
| 1 | 数值表 + 刷新表/视线 | `a8616ef` |
| 2 | 敌人 AI + 世界实体 | `cf4ab31` |
| 3 | 自动瞄准/战斗结算 | `0d4169f` |
| 4 | 事件日志/rooms/安全暂停/串行队列 | `3d8b513` |
| 5 | 客户端渲染/触控/HUD | `f7354c0` |
| 6 | 双窗口脚本/报告/CHANGELOG | 本 commit |

## 独立代码复审修复（2026-12-22）

| 项 | 修复 | commit |
|---|---|---|
| P0 死亡入口绕过 | `entryGate` 对 room/world/players 缺失或结构无效、玩家状态无效统一返回 `no-world-state`，不默认存活；移动/互动/fire/switchTarget/switchWeapon 全入口零副作用测试；旧场景单测夹具显式建模存活世界玩家 | `45aea8a` + `5035500` |
| P1-1 JSON 截断持久化 | `truncateEvents` rename 后 fsync 父目录；rename/目录 fsync/日志损坏均抛错不报成功，临时文件清理；异常注入测试。归档后保留日志合法从 >1 开始，append/truncate 只校验内部连续性、load 仍校验快照边界 | `e92c1ab` |
| P1-2 SQLite 静默回退 | `openStore` 仅 `node:sqlite` 明确不可用（未知内置模块/找不到该模块/无 DatabaseSync）才回退 JSON 并记录日志；损坏、权限、其他初始化错误抛 `SQLITE_INIT_FAILED`，不创建分裂 JSON 后端；注入与真实损坏文件测试 | `f3a2030` |

## 第二次独立代码复审修复（2026-12-22）

| 项 | 修复 | commit |
|---|---|---|
| P0 无效世界玩家对象 | `entryGate` 校验权威字段：`hp` 必须有限数值、`dead` 必须布尔，否则 `no-world-state`；`{}`/`{hp:100}`/`{dead:false}`/类型错误/NaN/Infinity 等夹具在 move/interact/fire/switchTarget/switchWeapon 全入口拒绝且零副作用 | `ae83ad2` |
| P1 action 入口漏检 | `applyAction` 先过同一 `entryGate`（含 safePaused）：死亡/缺失/无效拒绝，不写 `processed`、不推进 `room.seq`、不改游戏状态、不持久化、不消耗 actionId；死亡玩家直接发 `action` 专项测试 | `cb2610b` |
| P1 tick 事件批量原子性 | 新增 `store.appendEvents` 整批原子提交：整批先校验（结构/序号连续/批内 shot 唯一/与既有日志冲突），SQLite 单事务插入、失败回滚，JSON 整文件 tmp+fsync+rename+父目录 fsync 原子替换；`_worldTickRoom` 一次提交全部关键事件，失败恢复内存备份。双后端第二条事件失败注入（SQLite 触发器中断第二条插入、JSON rename 失败）均无部分事件；tick 批量失败后重启重放无部分状态、随后可整批提交 | `3868ebf` |

## 第三次独立代码复审修复（2026-12-22）

| 项 | 修复 | commit |
|---|---|---|
| P1-1 JSON rename 后 fsync 失败语义 | `writeAllAtomic` 区分 rename 前/后失败：rename 前抛 `committed=false`；rename 后父目录 fsync 失败时先恢复旧日志内容并校验可见字节一致，才抛 `committed=false`（调用方回滚内存安全）；恢复无法校验则抛 `LOG_COMMIT_UNCONFIRMED`/`committed=true`，rooms tick/fire 保留已结算世界并 safe-pause，不盲目回滚。注入测试覆盖 store 级恢复/不可恢复、tick 级恢复（内存+日志双恢复、重启不重放、不暂停）与 commit-unconfirmed（世界保留、safe-pause、重启重放一致且仍暂停） | `f66405b` |
| P1-2 重复事件完整性校验 | SQLite/JSON `appendEvents` 重复判断改完整内容比较（稳定序列化、键序无关）：同 `eventSeq`/同 `(playerId,shotSeq)` 且 payload 完全一致才算重复；同 seq 同 type 不同 payload、shot 唯一冲突 payload 不同均抛 `LOG_CORRUPT` duplicate-conflict；冲突批次整批不写。双后端回归测试 | `b766285` |

## 第四次独立代码复审修复（2026-12-22）

| 项 | 修复 |
|---|---|
| P1 恢复旧日志的目录持久性 | `writeAllAtomic` 恢复旧日志时，父目录 fsync 成功纳入 `committed=false` 判定：恢复 rename/unlink 后目录 fsync 失败，即使当前可见内容与旧日志一致，也抛 `LOG_COMMIT_UNCONFIRMED`/`committed=true`，rooms 保留已结算世界并 safe-pause，不盲目回滚。异常注入测试：首次目录 fsync 失败、恢复 rename 成功、第二次目录 fsync 再失败，断言 `committed=true`；tick 级同场景验证世界保留、安全暂停、重启后世界与暂停均保留、不误作未提交 |

## 测试证据

- 自动化：`npm test` 退出码 0，**19/19 测试文件、235 项全绿**
  （含新增 `tests/coop-1.4b.test.js` 32 项：AI 状态机、咬击、
  脱战回血、飞行体距离带/弹丸、死亡一次、迁移、开火幂等/
  跳号/冷却、击杀掉落一次、装甲弧面含角度环绕、威胁优先、
  SQLite+JSON 双后端日志损坏/边界/尾段、rooms 重启恢复、
  死亡/安全暂停门、串行队列合并、三轮复审 P0/P1 专项（字段校验、action 门、双后端批量原子/重启重放、rename 后 fsync 失败恢复/commit-unconfirmed、重复事件完整 payload 冲突）；1.4-A 17 项回归全绿，
  增量字段白名单已纳入 enemies/projectiles/drops）。
- 双窗口：`node scripts/coop-1.4b-browser-check.js` 退出码 0，
  **14/14 通过**（两独立 Chrome 进程、390×844 移动视口模拟，
  非真机；遭遇由服务器侧种子布置，锁定/开火/切武器/断线
  重连均经真实 UI 操作并在双窗口断言；控制台错误 0、
  无横向溢出；截图 `docs/screenshots/demo-1.4b-*.png`
  本地生成，未随 PR 提交二进制）。
- 真机：两台真实手机、Android/iOS、公网 HTTPS/WSS **未测**，
  不宣称通过。

## 已知边界

- 无倒地/救援/复活（1.4-C）、无掉落拾取（1.4-D）、无 Boss/
  弱点（1.4-E）、无闪避/技能（1.4-C）；storyChoice 仍 stub。
- 敌人无寻路（直线+滑墙+卡住绕行），数值初值待试玩校准。
- 人工恢复为服务器侧操作（`RoomManager.recoverSafePaused`），
  未向玩家暴露入口。
