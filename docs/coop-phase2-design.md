# 双人合作第二阶段设计（方案，未实现）

状态：**设计稿**。当前 coop-phase1 中 explore / research /
storyChoice / crisisAction / repairArk 仍为显式 stub
（`phase2-not-implemented`）。本文件是复审后实施方案，
不代表任何第二阶段功能已经完成。

## 总原则
- 沿用第一阶段通道：客户端只发意图
  `{type:'action', actionId, action, payload}`，服务器在房间
  串行队列内用同一 `src/game-core.js` 校验并结算，
  `(playerId, actionId)` 幂等去重，结算后广播全量 state。
- 每个新 action 上线时同步补：核心校验单测、并发/幂等集成
  测试、双页面浏览器测试；未测不标记完成。
- 随机事件必须由服务器用存档内种子 PRNG 结算
  （core 已支持注入 rng），客户端不掷骰子，防刷一次性奖励。
- 任一人离线共享世界暂停的规则不变；所有 action 在
  paused / partner-offline 时瞬时拒绝且不占用 actionId。

## 接入顺序（逐个接通，逐个 PR）
1. **建筑与资源**（已部分接通 scavenge/build）：补 repairFault、
   危机应对动作（紧急采收/限电）的服务器校验与冷却；
   建筑列表/成本完全由 core 计算，客户端只传 buildingId。
2. **科技研究** `research {techId}`：core.researchAvailable
   校验前置链与资源，research 结算；两人同时研究同一科技时
   串行队列保证只扣一次费、第二人收到已研究结果。
3. **探索地图** `explore {zoneId}`：core.zoneAvailable 校验
   区域解锁/冷却/食物成本；事件由服务器种子 rng 结算，
   一次性事件进 explored 记录防重复刷；广播事件文本给双方，
   消息带发起者昵称。
4. **危机事件**：tick 内由服务器触发（尘暴/耀斑/辐射/故障），
   广播预警与状态；`crisisAction` 只接受 core 定义的应对
   动作并校验冷却与成本，避免连点刷资源（1.0.1 已修单人版，
   联机沿用同一 core 冷却）。
5. **故事选择** `storyChoice {chapterId, choiceId}`：需先定
   双人规则——建议「任一玩家可提议，另一方 30 秒内确认，
   超时或拒绝则不结算；双方都在线才可发起」。
   提议/确认是两个 action，各自幂等；最终结算只发生一次，
   抉择不可重选（core 已保证）。此规则需 Noah/GPT 确认后实施。
6. **方舟修复与共同通关** `repairArk {stageId}` +
   引擎建造：core.arkAvailable 校验四阶段顺序与科技/探索
   前置；通关后服务器冻结世界（won 状态），双方收到结算，
   后续 action 全部拒绝；房间保留只读观星状态。

## 协议与状态增量
- state 广播继续全量下发（当前规模足够）；若消息过大再做
  增量 diff，不提前优化。
- 新增只读事件消息 `{type:'event', text, by}` 供双方看
  探索/危机/故事结果；不携带可写状态。
- 存档结构沿用房间 game 字段（core saveVersion 10），
  第二阶段不新增存档版本；故事提议的未决状态单独存
  `pendingStory` 并随房间持久化，重启后过期作废。

## 验收标准（每步）
- 两客户端并发同操作：资源只扣/发一次（强断言）。
- 断线重连重试同 actionId 不重复结算；重启后幂等有效。
- 非法 payload / 未解锁目标 / 资源不足被服务器拒绝，
  客户端篡改不生效。
- 单人模式全量测试继续通过，冻结 build md5 不变。
- 真两台手机局域网实测与公网 WSS 部署验证单列，
  未做时如实标注，不以模拟冒充。
