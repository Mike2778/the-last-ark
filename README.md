# 《最后的方舟》The Last Ark

手机优先 · 像素风 · 科幻生存增量游戏。通关时长目标 4–6 小时，HTML/CSS/JavaScript。

## 运行
- 可运行版本：`build/index.html`（单文件，双击/手机浏览器打开）
- 源码版：`src/index.html`（需与 `style.css`、`game-core.js`、`main.js` 同目录）

## 测试
```bash
npm test
node scripts/simulate.js  # 数值模拟
```

## 目录
- `src/` 游戏核心代码（`game-core.js` 纯逻辑，可 Node 测试）
- `assets/` 图片/音效/素材（见 assets/README.md）
- `docs/` 设计、路线图、版本记录、审查报告
- `tests/` 自动化逻辑测试 + 手机适配检查
- `build/` 可运行版本（每个版本保留，不覆盖旧版）
- `server/` + `coop/` 双人合作联机服务器与客户端（第一阶段：房间/邀请码/重连）

## 分工
- Noah：游戏总设计、玩法/数值/剧情、代码审查
- Muse：工程执行、测试、版本提交（Git/PR）

当前版本：Demo 1.0.1 单人 + 双人合作第一阶段（分支 coop-phase1；联机服务器需先 `npm install`，再 `npm run coop`，见 docs/coop-architecture.md 与 docs/coop-review-fix-report.md）
