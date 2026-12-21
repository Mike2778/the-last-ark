# 双人合作联机架构（第一阶段）

## 现状审查（Demo 1.0.1）
- 状态：`src/game-core.js` 是纯逻辑 UMD 模块，Node 与浏览器共用同一份代码；
  全部数值来自 `balance.json`，所有变更操作（build/explore/research/
  repairArk/chooseStory/crisisAction）都在核心层校验前置与成本。
- 计时：单人由 `src/main.js` 每秒 `setInterval` 调 `Core.tick(state, dt)`；
  离线收益在 `parseSave` 里按 lastTick 计算并封顶 8 小时。
- 存档：localStorage 主+备份双键，saveVersion 10，支持 v7/v8/v9 迁移与
  损坏恢复、字段白名单净化。

结论：核心已是「纯函数式状态机」，天然适合服务器权威——服务器直接
`require` 同一份 game-core，客户端只发意图，不需要重写玩法逻辑。

## 架构
```
手机A ─┐  WebSocket(JSON)   ┌──────────────────────────────┐
       ├──────────────────▶ │ Node 服务器 (零 npm 依赖)      │
手机B ─┘                    │  server/server.js  HTTP+WS    │
                            │  server/ws.js      RFC6455    │
                            │  server/rooms.js   房间/权威状态│
                            │  server/store.js   SQLite 持久化│
                            │  src/game-core.js  玩法校验(共用)│
                            └──────────────────────────────┘
单人模式：完全独立，仍是 build/demo-1.0.1.html + localStorage，
服务器不读不写单人存档；联机身份 token 用独立 localStorage 键。
```

### 技术选型说明
- Node.js + WebSocket：按任务书。WS 协议层自实现 RFC6455（握手/分片/
  ping-pong/掩码校验/64KB 上限），避免引入依赖与供应链风险；规模变大后
  PR #5 复审后已换为成熟库 `ws`（server/ws.js 薄封装），rooms.js 不感知传输层。
- SQLite：用 Node ≥22.5 内置 `node:sqlite`，零安装；旧 Node 自动降级
  JSON 文件（原子 rename）。`store.js` 接口只有 loadAll/upsert/remove，
  换 PostgreSQL 只需新写一个适配器，房间逻辑不动。
- 邀请码：8 位、31 字符无歧义字母表（去 0/O/1/I/L），crypto 随机，
  约 8.5×10^11 空间；join/reconnect 按 IP 限速 20 次/分钟防枚举。

### 服务器权威与并发
- 共享世界状态只存在于服务器内存 + SQLite；客户端发
  `{type:'action', actionId, action, payload}` 意图，服务器用 game-core
  校验后应用，再广播完整状态。客户端无任何写资源的通道，
  未知 action（如 setResources）直接拒绝。
- 并发：每房间一条串行队列处理 action，Node 单线程执行，
  两人同时建造不可能都通过同一份资源的 canAfford 检查。
- 幂等：actionId 客户端生成，服务器记住最近 500 个已处理 id 及结果
  （随房间持久化），重复请求回放原结果、不重复扣费/发放。
- 计时：服务器每秒 tick，但仅当房间 playing 且双方在线；
  任一人断线立即 paused，playTime 冻结，无离线收益（必须同时在线）。

### 身份与重连
- 创建/加入时服务器发 playerId + 256 位随机 token，只存 SHA-256 哈希，
  token 仅在 joined 消息出现一次。昵称仅展示，不作身份依据。
- 重连需 code+playerId+token，timingSafeEqual 比对；同一玩家新连接
  会踢掉旧 socket。错 token 拒绝且不泄露房间细节。
- 房间上限 2 人，第三人 `room-full`；房主可关房（删除持久化）；
  无人在线超过 24h 的房间由定时清扫删除。

### 协议（第一阶段）
| 方向 | type | 说明 |
|---|---|---|
| C→S | create / join / reconnect | 建房 / 邀请码加入 / token 重连 |
| C→S | ready | 准备状态，双方准备自动开始 |
| C→S | action | 意图：scavenge / build（已启用） |
| C→S | closeRoom / leave | 房主关房 / 离开 |
| S→C | joined / state / actionResult / error | 身份 / 全量状态广播 / 结果 / 错误 |

### 第二阶段预留接口
`ACTION_HANDLERS` 已预留 explore / research / storyChoice /
crisisAction / repairArk 五个入口，第一阶段明确返回
`phase2-not-implemented`，不半成品应用。共享科技/地图/故事/危机/
方舟在第二阶段逐个接通同一套校验+幂等+广播通道；双人故事选择需
额外设计（双方确认/投票）后再启用 storyChoice。

## 已知限制
- 全量状态广播：当前状态体积小（KB 级）足够；内容变大后改增量 diff。
- 单进程内存房间表：横向扩容需 sticky session 或把房间状态外置，
  PostgreSQL 适配器是第一步。
- 无账号系统：token 丢失（清浏览器数据）即失去座位，只能重开房间；
  正式版应接账号/OAuth。
- 部署必须走 HTTPS/WSS 反向代理，token 不能在明文 ws 上传输。


## PR #5 复审修复补充（安全与部署）
- 传输层：`ws` 库处理握手/掩码/分片/控制帧/UTF-8/64KiB 上限；
  二进制消息关闭 1003。协议异常测试见 tests/coop-review.test.js。
- Origin：同源与 `ARK_ALLOWED_ORIGINS` 白名单放行；生产
  （NODE_ENV=production）拒绝任意第三方网站 Origin 与无 Origin
  连接（`ARK_ALLOW_NO_ORIGIN=1` 显式放行非浏览器客户端）。
  反向代理需透传 Host、Origin、Upgrade 头。
- 限速：创建房间每 IP 10 次/10 分钟，join/reconnect 20 次/分钟，
  过期记录定期清理；全局房间上限 `ARK_MAX_ROOMS`（默认 1000）。
  代理后 IP 相同会共享配额，生产需代理层真实 IP 限速；
  当前不信任 X-Forwarded-For（防伪造）。
- 幂等：去重键 `(playerId, actionId)`，持久化，重启有效；
  瞬时拒绝不占用 actionId。
- 第二阶段方案见 docs/coop-phase2-design.md（未实现，接口仍 stub）。
