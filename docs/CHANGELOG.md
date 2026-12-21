# 版本记录

## Demo 0.7 — 2026-12-21
- 建立长期工作区与目录结构（src/assets/docs/tests/build）
- 核心逻辑 `src/game-core.js`：资源生产、能源、探索、任务、存档（含离线收益）
- 手机优先 UI：`src/index.html` + `style.css` + `main.js`
- 可运行单文件版 `build/index.html`
- 自动化测试 `tests/game-core.test.js`、`tests/mobile-check.js`
- 注：workspace 内未找到既有 Demo 0.7 文件，本版为按设定新建的初始原型，保留为 0.7 基线，不覆盖任何旧版。

## Demo 0.8 第一阶段 — 2026-12-21（分支 demo-0.8，待审查）
- 存档 saveVersion 8 + v7 迁移 + 损坏备份恢复
- 数值外置 `src/balance.json`（生成 `balance.js`）
- 能源经济重构：生产/消耗/库存/容量，计算顺序文档化
- 探索/任务可扩展数据结构：前置链、条件 DSL、可重复/冷却字段
- `build/demo-0.8.html` 单文件版；0.7 基线保留不覆盖
- 测试扩至 6 文件 37 项，`npm test` 全绿
- 已知未完成：CI workflow 因 App 权限未能入仓（见 phase1 报告）
- PR 审查修复：建筑卡片能源显示改用 energyProduction/energyConsumption
  （buildingEnergyText），新增 building-energy-display 回归测试，
  build/demo-0.8.html 重新构建同步；测试 7 文件 41 项全绿

## Demo 0.9 — 2026-12-21（分支 demo-0.9，待 ChatGPT 复审）
- 五阶段主线任务链（15 任务）+ 底层前置锁定：build/explore/research/
  repairArk 核心层校验，资源无限也无法绕过通关；建筑成本成长
- 探索随机事件：6 类事件、注入随机数可测、一次性事件防刷、
  可重复区域冷却+收益递减；新增荒原/遗迹/通讯塔区域
- 科技树三方向 9 项，效果真实作用于产量/能源/探索/搜刮
- 危机系统：食物短缺（搜刮减半不停产）、能源预警/停产、
  尘暴预警与太阳能减半、设施故障与维修
- 方舟修复四阶段，全部完成才能建造引擎通关
- 存档 v9，保留 v7/v8 迁移与损坏备份恢复
- 数值模拟：平衡路线机器人约 4.9h 通关（见模拟报告，非真人实测）
- `build/demo-0.9.html` 单文件版；0.7/0.8 基线保留不覆盖（md5 校验）
- 测试 8 文件 54 项全绿；真机实测未做
- 旧断言更新：存档版本 8→9、引擎不可直建、build 同步目标改
  demo-0.9、储能建筑能源文案（均与 0.9 需求直接相关）
