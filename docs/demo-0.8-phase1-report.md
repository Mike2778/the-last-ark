# Demo 0.8 第一阶段报告（底层稳定，未加大型玩法）

分支：`demo-0.8`（基于 main 962cebe）。Demo 0.7 基线未覆盖：
`build/demo-0.7.html` md5 `19438a81c92870e8f664af21f47fff26` 与 0.7 推送时一致。

## 完成项（均有测试实测）
1. 存档系统：`saveVersion: 8`；v7→v8 迁移（不丢进度、不改输入、负数钳制）；
   损坏存档备份恢复（primary→backup→legacy v7→new）；主存档写入前保留上一份完好备份。
2. 数值外置：`src/balance.json` 为唯一数据源，`npm run build:balance` 生成浏览器用
   `src/balance.js`，同步性由测试校验。
3. 能源经济重构：生产/消耗/库存/容量分离，tick 计算顺序写在 `game-core.js` 注释；
   储能上限、耗储能供能、储能耗尽停产、能源与资源不为负（解析式 powered 时长）。
4. 探索/任务可扩展结构：区域 `requires/repeatable/maxCompletions/cooldownSec/events`，
   任务 `requires` 前置链 + 条件 DSL（resource/building/explored/clicks）。
5. 可运行版：`build/demo-0.8.html`（单文件，smoke 测试通过）+ `build/index.html` 同步更新。

## 测试（本地实测，Node v24）
`npm test` → 6/6 测试文件通过：balance 3、energy 7、explore-quest 5、
game-core 9、mobile 6、save-system 7（合计 37 项断言组）。
覆盖：旧存档迁移、损坏恢复、能源不负、储能上限、离线收益边界
（0s/时钟倒退/恰好 8h/超 8h）、任务前置、手机适配静态检查。

## 未解决 / 未完成（如实标注）
- CI workflow 文件 `.github/workflows/ci.yml` 已写好（本地），但 Muse GitHub App
  无 workflows 权限，推送返回 403，未能入仓；需 Noah 手动在 GitHub 网页添加该文件，
  内容见 PR 描述。`npm test` 本地与 CI 命令一致。
- 真机实测未做（iOS Safari / Android Chrome），手机适配仅静态检查。
- 探索随机事件仅预留 `events: []` 结构，未实现事件逻辑。
- 4–6 小时通关数值曲线未验证；balance 数值沿用 0.7。
- tick 仍为 setInterval 1s + 时间戳差，后台节流下靠 dt 补算，未改 rAF。

## 下一阶段（等 ChatGPT 审查后再定）
手动补 CI 文件并确认 Actions 全绿；真机适配；探索事件表；数值曲线模拟。

## PR 审查修复（ChatGPT 复审前，demo-0.8 分支）
- 修复建筑卡片仍读 0.7 旧字段 `b.energy`（显示「能源 undefined」）：
  新增核心纯函数 `buildingEnergyText(b)`，按 `energyProduction` /
  `energyConsumption` / `storageCapacity` 显示（如「产能 +2/s」「耗能 -1/s」），
  `src/main.js` 建筑卡片改用该函数。
- 全面检查新版 UI 旧字段引用：`src/main.js` / `src/index.html` 仅此一处
  （任务 `.check`、区域数值型 `cost` 等 0.7 字段均无残留；`state.energy`
  为 0.8 存档结构，属正常引用）。
- 重新构建 `build/demo-0.8.html` + `build/index.html` 与 `src/` 同步；
  `build/demo-0.7.html` 未覆盖（md5 不变）。
- 新增回归测试 `tests/building-energy-display.test.js`（4 项）：全部建筑
  产能/耗能文案、无 undefined、产+耗+储能组合、UI 源码无旧字段、
  build 与 src 逐字同步校验。
- 测试：`npm test` → 7/7 文件、41 项全绿（原 37 + 新增 4）。
- CI workflow 权限问题保留原样，未改 main 绕过；PR 未合并，等复审。
