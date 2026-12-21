# 双人合作第一阶段测试报告

## 真实执行（自动化，本地）
`node tests/coop.test.js` — 真实服务器进程 + 两个真实 WebSocket
客户端（Node 内置 WebSocket）连 localhost，临时 SQLite 数据库。
15/15 通过：
1. A 建房得 8 位邀请码 + 服务器 token
2. 非法邀请码拒绝（room-not-found）
3. B 加入，双方在线状态正确
4. 第三人拒绝（room-full）
5. 双方准备前 action 被拒绝
6. 双方准备 → playing
7. 重复 actionId 只应用一次（幂等回放）
8. 两人并发建造串行化，资源不为负
9. 客户端直改资源/未知 action 被服务器拒绝
10. 第二阶段接口为显式 stub（phase2-not-implemented）
11. 断线 → paused，playTime 冻结
12. 错 token 重连拒绝（bad-credentials）
13. 正确 token 重连恢复座位并恢复 playing
14. 服务器重启后房间从 SQLite 恢复
15. 房主关房后无残留状态，邀请码失效

全量回归 `npm test`：见 PR 说明（单人模式测试文件全部继续通过，
联机代码未改 src/game-core.js、src/main.js 与任何冻结 build）。

## 真实浏览器（模拟双设备，非真机）
Chrome for Testing 159.0.8154.112 headless，390×844 移动视口，
两个独立页面分别扮演 A/B：A 建房 → B 输邀请码加入 → 双方准备 →
A 搜刮。两页状态一致（合作进行中 / 废料 1 / 食物 9 / 游戏时间 1s）。
截图：docs/screenshots/coop-phase1-01-lobby-390.png、
coop-phase1-02-playing-390.png、coop-phase1-03-partner-390.png
（PNG 无法经连接器 snapshot 入仓，本地保存，与 1.0.1 阶段相同限制）。

## 未测试（如实标注）
- 两台真实手机 / 外部网络 / 移动网络切换：未测试。
- Android Chrome、iOS Safari 真机：未测试。
- 公网部署、HTTPS/WSS、跨 NAT：未测试。
- 长时间在线稳定性、弱网丢包重连：未测试。

## 本地启动
```bash
node server/server.js          # 默认 http://localhost:8080
PORT=3000 ARK_DB=/path/rooms.db node server/server.js
```
两台设备同局域网：手机浏览器打开 http://<电脑IP>:8080 即可建房/加入。

## 部署说明
- 需要 Node ≥ 22.5（node:sqlite）；更旧版本自动降级 JSON 存储。
- 生产必须置于 HTTPS 反向代理后（Caddy/Nginx），客户端自动用 wss。
- 环境变量：PORT、ARK_DB（SQLite 路径，目录需可写并做备份）。
- 单进程即可；扩容前先完成 PostgreSQL 适配器与 sticky session。
- 健康检查：GET /healthz 返回房间数与存储类型。
