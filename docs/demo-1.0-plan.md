# Demo 1.0 实施计划（基线 demo-0.9 @ PR #2 head b0c3d55）

## 现状检查（2026-12-21 本地实测）
- `npm test`：8/8 文件、54 项全绿；模拟平衡路线 4.89h 通关，
  但阶段 2 约 0.5 分钟、阶段 3 约 4 分钟到达，前中期内容过薄。
- 核心：`src/game-core.js` 纯逻辑（任务底层锁定、事件注入 RNG、
  科技、危机、方舟四阶段、存档 v9）；数值唯一数据源 `src/balance.json`。
- 已知 0.9 问题：模拟器 fractional clicks 小数点击被向上取整
  （0.5 击/秒实际约 0.6 击/秒）；探索事件尘暴可与定时尘暴叠加/
  紧接着重复触发；胜利后仍可建造/探索/研发；迁移存档 `won:true`
  无引擎也可标记通关。

## 数据结构设计（全部进 balance.json，核心只读配置）
- 区域 zones：新增 `map{x,y,icon,terrain}`、`desc`、`danger`(0-3)、
  `route`(资源路线标签)；新增荒漠 desert（可重复）、废弃研究站
  research、地下遗迹 underground 三个区域，各有独立事件池。
- 故事 story：章节 `{id,title,speaker,trigger,text,choices[]}`，
  trigger 支持 quest/zone/tech/ark/stage；choice 含即时资源增减、
  船员变化与持久 `flag`；`storyModifiers` 把 flag 映射为产量/耗能/
  搜刮等真实倍率（含收益与代价）。日志 logs 按区域解锁。
- 任务 quests：主链插入确定性前中期目标（搜刮次数、采矿机×3、
  荒原×3、储能电池、研究站、地下遗迹）；随机条件（船员/故事）
  只做支线，绝不卡主链。条件 DSL 新增 storyCount/crew。
- 科技 techs：三方向各加第 4 阶，含代价型效果（工业产能↑耗能↑）。
- 危机 crisis：新增太阳耀斑（定时、预警、太阳能骤降）、反应堆
  辐射（探索后食物消耗↑，靠科技/故事选择解除）；新增危机应对
  动作 emergency-harvest（耗储能换食物）、load-shed（限电模式：
  耗能↓产量↓，可开关）。所有危机保留预警/影响/恢复文案。
- 存档 v10：新增 story/storyFlags/loadShed/wonAt/耀斑调度字段；
  v7/v8/v9 均可迁移；`won` 仅当引擎已建造才成立（防篡改标记）。

## 0.9 修复
1. 模拟器点击累加器：小数点击跨步长结转，整点击才执行。
2. 尘暴去重：事件尘暴在尘暴中不延长、不叠加；触发后把定时
   尘暴推迟到本次结束 + 最小间隔之后。
3. 前期节奏：主链新目标 + 可重复区域冷却，使阶段 2/3 到达时间
   显著后移（模拟报告给出实测阶段时间）。
4. 绕过审计：build/explore/research/repairArk/chooseStory/
   crisisAction/scavenge 全部核心层校验前置；胜利后全部冻结。
5. 胜利状态：记录 wonAt，tick 停产，UI 显示通关结算，只读观星。

## 文件改动清单
- 新增：docs/demo-1.0-plan.md（本文件）、docs/demo-1.0-systems.md、
  docs/demo-1.0-balance-simulation.md、docs/demo-1.0-test-report.md、
  tests/demo-1.0.test.js、build/demo-1.0.html
- 修改：src/balance.json（+生成 balance.js）、src/game-core.js、
  src/main.js（像素地图/故事页签/危机动作/胜利结算）、
  src/index.html、src/style.css、scripts/build-demo.js（输出 1.0，
  不覆盖 0.7/0.8/0.9）、scripts/simulate.js（点击累加器、故事
  选择、路线/频率参数）、package.json、README.md、docs/CHANGELOG.md
- 旧测试断言更新（与 1.0 需求直接相关）：存档版本 9→10、
  build 同步目标 demo-0.9→demo-1.0；0.7/0.8/0.9 冻结版 md5 校验。

## 交付与验证
- 本地：npm test 全绿、模拟多路线/种子/点击频率、单文件 vm 冒烟
  （浏览器实际运行的替代验证，明确标注非真机）。
- GitHub：新建 demo-1.0 分支（基于 demo-0.9），模块化独立
  commits，独立 PR，不合并 PR #1/#2，不改 main。
- 未做：Android/iOS 真机测试（明确标注未测试）。
