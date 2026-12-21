# Demo 1.0 测试报告（2026-12-21 本地实测，Node v24.22.1）

## 自动化测试（真实运行核心逻辑）
`npm test`：**10/10 文件、74 项全绿**。
- balance 3 / browser-smoke 4 / building-energy-display 4 /
  demo-0.9 13 / demo-1.0 16 / energy 7 / explore-quest 5 /
  game-core 9 / mobile-check 6 / save-system 7。
- demo-1.0 新增覆盖：地图区域数据与新区域门控、故事触发/抉择
  成本与持久修正/不可重选/付不起有替代、日志解锁、任务链
  随机条件只做支线、科技四阶代价型效果、耀斑/辐射危机、
  紧急采收/限电、fractional clicks 累加器、尘暴去重、绕过
  审计（含篡改 won 存档）、胜利后冻结、v9→v10 迁移与
  v10 往返、多路线模拟通关。
- 静态检查（非运行测试）：mobile-check 6 项（viewport/安全区/
  48px 触控/480px 列宽/小屏断点/像素渲染）、冻结版
  0.7/0.8/0.9 md5 校验、build 与 src 同步校验。

## 浏览器实际运行测试
- **未做真浏览器测试**（本机无 Chromium/Firefox）。
- 替代验证：`tests/browser-smoke.test.js` 在 Node vm 中以最小
  DOM/localStorage stub 真实执行单文件版三段内联脚本，模拟
  搜刮点击、探索页签像素地图渲染、探索坠毁区、故事页签与
  日志解锁、tick 与存档持久化（saveVersion 10），4 项通过。
  这不等于真浏览器兼容性结论。

## 真机测试
- Android 真机：**未测试**。
- iOS 真机：**未测试**。
- 触控、帧率、Safari/Chrome 差异均未验证，仅有静态移动适配检查。

## 数值模拟测试
- `node scripts/simulate.js` 13 条路线全部通关：平衡 4.85h、
  零点击 4.15h、点击频率 0.2/0.5/2 每秒、三科技路线、
  故事第二选项路线、3 个随机种子、采矿/研究偏重。
  详见 docs/demo-1.0-balance-simulation.md。非真人实测。

## 旧断言更新（与 1.0 需求直接相关）
- 存档版本 9→10（save-system、demo-0.9 往返测试）。
- build 同步目标 demo-0.9→demo-1.0（building-energy-display）。
- 任务链断言更新为 1.0 链（explore-quest）。
- 0.7/0.8/0.9 冻结版未覆盖，md5 与此前一致。
