# Demo 0.9 实施计划与数据结构设计

基线：`demo-0.8` 分支（head `8656030`）。新建 `demo-0.9` 分支；
不改 `main`、不覆盖 `build/demo-0.7.html` / `build/demo-0.8.html`、
不合并 PR #1。数值仍以 `src/balance.json` 为唯一数据源。

## 实施顺序（每步独立 commit，核心逻辑保持纯函数可测）
1. 本计划文档。
2. 数值表扩展：建筑门槛/成本成长、五阶段任务链、探索事件表、
   科技树、危机参数、方舟修复阶段（全部进 balance.json）。
3. 核心系统：底层前置锁定（build/explore/research/repairArk 统一校验）、
   注入随机数的探索事件、科技效果、危机（预警/影响/恢复）、
   方舟四阶段与启动结局、存档 v9（保留 v7/v8 迁移）。
4. 移动端 UI：科技/方舟页签、危机横幅、事件消息、面板签名防闪烁。
5. 测试：新增任务锁定/事件/科技/危机/方舟/迁移测试；
   更新与 0.9 需求直接冲突的旧断言（存档版本 8→9、引擎不可直建、
   build 同步目标改为 demo-0.9），并在报告中注明。
6. 数值模拟脚本（贪心机器人多路线）+ 模拟报告；
   构建 `build/demo-0.9.html`；系统文档与改动记录；创建独立 PR，不合并。

## 数据结构设计
- 建筑：`requires {quests[], zones[], techs[], ark[]}`、`costGrowth`
  （第 n 座成本 = 基础成本 × growth^n，向上取整）、`maxCount`（引擎 1）。
- 任务：`stage` 1–5、`requires[]` 链、条件 DSL 扩展
  `resource|building|explored|clicks|tech|ark|techCount`。
- 探索事件：区域 `events[]` 每项
  `{id,type,weight,once,reward,loss,effect,text}`，type ∈
  resource|ruins|damage|survivor|environment|tech；
  `explore(state,zoneId,now,rng)` 注入随机数，默认用存档内种子 PRNG；
  `once` 事件记入 `state.eventsSeen` 后不再进入奖池（防无限刷）；
  结果写入 `state.lastEvent` 供 UI 显示，返回值仍为 boolean 兼容旧调用。
- 科技：`techs[] {id,name,branch,cost,requires{techs,quests,zones},effect}`，
  effect 为乘数表（farmRate/minerRate/allRate/solarProduction/
  consumption/foodUse/storageBonus/exploreFoodDiscount/scavenge）；
  `state.tech[id]=true`，`techEffects(state)` 聚合后真实作用于
  rates/energyInfo/tick/explore/scavenge。
- 危机：`state.crises {stormUntil, nextStormAt, log[]}`（游戏内秒
  `state.playTimeSec` 计时）；食物/能源危机由状态实时推导
  （`crisisStatus(state)` 返回预警/生效/恢复办法）；
  设施故障 `state.faults[buildingId]=数量`，有效建筑数 =
  总数 − 故障数，`repairFault(state,id)` 花废料恢复。
  食物消耗仅在设施供电时发生，食物归零只降低手动搜刮收益，
  不停产、不卡死（采矿机仍产废料可建农场自救）。
- 方舟：`arkStages[] {id,name,cost,requires{ark,techs,zones,quests,buildings}}`，
  `state.ark[id]=true`；引擎建造要求四阶段全部完成（底层校验），
  建成即 `won`。富裕的新存档也无法绕过任务/科技/探索直接通关。
- 存档 v9：新增 `tech/ark/faults/eventsSeen/crises/playTimeSec/
  rngState/crew/lastEvent`；v7/v8 迁移补默认值，旧进度不丢；
  损坏备份恢复机制沿用 0.8。
