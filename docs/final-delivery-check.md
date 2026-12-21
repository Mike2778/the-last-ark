# 《最后的方舟》最终交付检查（合并前验收）

日期：2026-12-21。检查对象：`demo-1.2` 分支最新 commit
`bec8d1cd758a4484d9664b6e1b11b84257c9d027`
（PR #6 → `demo-1.0.1`，open，未合并；PR #5 同样未合并）。
本检查不合并任何 PR、不开发 Demo 1.3、不改单人冻结版本。

结论：以下全部通过。真机与公网部署仍未验证（见末尾），
代码复审通过 ≠ 真机/生产验收通过。

## 1. 干净环境安装 + 完整自动化测试（真实运行）

方法：把工作区源码复制到全新目录（不含 `node_modules`，
已确认不存在），在该目录执行 `npm ci`（按 package-lock 安装，
`added 1 package`，即 `ws`），再运行完整 `npm test`
（Node v24.22.1 / npm 10.9.4）。退出码 0。

结果：**16/16 测试文件、167 项全绿**，与上一轮报告数字一致，
本次为干净环境独立复跑，非引用旧日志。

| 文件 | 项数 |
| --- | --- |
| balance.test.js | 3 |
| browser-smoke.test.js | 4 |
| building-energy-display.test.js | 4 |
| coop-client-race.test.js | 11 |
| coop-reconnect.test.js | 11 |
| coop-review.test.js | 22 |
| coop-scene.test.js | 24 |
| coop.test.js | 15 |
| demo-0.9.test.js | 13 |
| demo-1.0.1.test.js | 10 |
| demo-1.0.test.js | 16 |
| energy.test.js | 7 |
| explore-quest.test.js | 5 |
| game-core.test.js | 9 |
| mobile-check.js（静态检查） | 6 |
| save-system.test.js | 7 |
| 合计 | **167** |

日志尾部原文：

```text
=== save-system.test.js ===
ok - new state carries saveVersion 10
ok - v7 save migrates to v10 without losing progress
...
7 tests passed

16/16 test files passed
```

## 2. 两个独立浏览器窗口双人验收（真实浏览器，非真机）

方法：从干净副本启动联机服务器（`PORT=18080 node server/server.js`，
SQLite 存储），用两个独立的 Chrome for Testing
159.0.8154.112 headless 进程（各自独立 profile/窗口，
390×844 移动视口模拟）通过 CDP 驱动真实 UI 操作，
断言读取 DOM 状态与 `ArkScene._players()` 权威位置。

结果：**13/13 通过**，控制台/页面错误 0，无横向溢出。

1. 两窗口均加载大厅。
2. A（NoahA）创建房间，得到 8 位邀请码。
3. B（NoahB）输邀请码加入，A 看到 B 在线。
4. 双方准备 → 两窗口均进入「合作进行中」。
5. 两名玩家同场景（A x=368、B x=464，y=230，两视角一致）。
6. A 键盘 ← 移动到太阳能板，B 视角看到 A x 368 → 122。
7. A 按 E 设施互动成功：「✅ 太阳能板旁搜刮到废料 +1」
   （服务器校验距离与结算）。
8. 共享资源两窗口一致：废料 0 → A:1 / B:1。
9. B 虚拟摇杆（112px）拖动右移，A 视角看到 B x 464 → 570。
10. B 断线：B 显示「连接已断开」，A 显示「已暂停（有人离线）」。
11. B 快速三连点「重连上次房间」→ 双方恢复「合作进行中」，
    仍 2 名玩家，B 位置恢复（x 570 → 570）。
12. 390px 无横向溢出（A/B 均为 0）。
13. 控制台/页面错误 0。

实际运行截图（本地 `docs/screenshots/`，PNG 二进制无法经
GitHub 连接器入仓，与此前各轮限制相同）：

- `final-01-playing-A-390.png` / `final-02-playing-B-390.png`
  双人同场景（A/B 视角）
- `final-03-solar-interact-A-390.png` A 在太阳能板旁互动
- `final-04-joystick-B-390.png` B 摇杆移动后
- `final-05-paused-A-390.png` B 断线后 A 暂停
- `final-06-reconnected-A-390.png` /
  `final-07-reconnected-B-390.png` 快速重连恢复后

注：验收脚本本身为一次性检查工具（CDP 驱动），未入仓；
流程可按 `docs/demo-1.2-scene-report.md` 复现步骤手动复现：
`npm ci && npm run coop`，两窗口打开 `http://localhost:8080`。

## 3. 单人冻结版本未变化（md5 实测）

| 文件 | md5 |
| --- | --- |
| build/demo-0.7.html | `19438a81c92870e8f664af21f47fff26` |
| build/demo-0.8.html | `c9d7e98ee3c0b45007e4b074f23a08f6` |
| build/demo-0.9.html | `58daa6ff556e5ffbfd94a2d99a883403` |
| build/demo-1.0.html | `708255a569717ac148e8f1eeb3bfca6b` |
| build/demo-1.0.1.html | `27517e3f900215ccdd986bfce4aaaa61` |

与各轮报告记录的前缀（`19438a81…` / `c9d7e98e…` /
`58daa6ff…` / `708255a5…` / `27517e3f…`）一致，未覆盖。

## 4. 未测试（如实保留）

- Android 真机：**未测试**。iOS 真机/Safari：**未测试**。
  上文浏览器验收为桌面 Chrome headless + 移动视口模拟，
  不是真机结果。
- 两台真实手机、局域网真机双人：**未测试**。
- 公网 HTTPS/WSS、真实云代理链与生产部署：**未测试**。
- CI workflow 仍因 GitHub App 无 workflows 写权限未入仓，
  未伪造 CI 成功记录（沿用此前状态）。

## 5. 交付状态

- 检查基线 commit：`bec8d1cd758a4484d9664b6e1b11b84257c9d027`
  （`demo-1.2` head，PR #6 open 未合并，mergeable_state clean）。
- 本文件为最终交付检查记录，单独提交到 `demo-1.2` 更新 PR #6；
  不合并 PR #5/#6，不开始 Demo 1.3，等待合并拍板。
