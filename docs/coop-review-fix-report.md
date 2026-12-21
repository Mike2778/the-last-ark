# PR #5 复审修复报告（coop-phase1，未合并）

## 修复内容
1. **WebSocket 换成熟库**：删除自实现 RFC6455，改用 `ws@^8.23.4`
   （`server/ws.js` 只做 Origin 校验、二进制拒绝、心跳记账的薄封装；
   握手/掩码/分片/控制帧/UTF-8/长度上限由 ws 处理）。
   启动前需 `npm install`（package.json + package-lock.json 已入仓，
   node_modules 不入仓）。
2. **房间创建限速**：新增 `server/rate-limit.js` 滑动窗口限速器。
   创建默认每 IP 10 次/10 分钟，join/reconnect 20 次/分钟；
   过期 IP 记录在每次命中与 60 秒 sweep 时清理，map 不无界增长。
   另有全局房间上限 `ARK_MAX_ROOMS`（默认 1000）与连接上限 2000。
   邀请码仍为 8 位 crypto 随机（31^8 ≈ 8.5×10^11）。
3. **Origin 白名单**：同源（Origin host == Host）始终允许；
   `ARK_ALLOWED_ORIGINS`（逗号分隔完整 Origin）允许独立部署前端；
   开发环境额外允许 localhost；**生产（NODE_ENV=production）
   拒绝任意第三方网站 Origin，无 Origin 请求默认也拒绝**
   （`ARK_ALLOW_NO_ORIGIN=1` 可显式放行非浏览器客户端）。
4. **actionId 组合去重**：去重键改为 `playerId:actionId`，两名玩家
   可用相同 actionId 各自结算；同玩家重复/断线重连重试回放原结果
   不重复结算。旧版裸 actionId 记录升级后仍按重复处理（不重结算）。
   瞬时拒绝（not-playing / partner-offline）不再占用 actionId，
   世界恢复后同 id 可正常结算一次。
5. **并发强断言**：见下测试 17–20。

第二阶段接口（explore/research/storyChoice/crisisAction/repairArk）
仍为显式 stub（`phase2-not-implemented`），**未实现**，方案见
docs/coop-phase2-design.md。单人模式与冻结 build 未改动
（md5：0.7 19438a81… / 0.8 c9d7e98e… / 0.9 58daa6ff… /
1.0 708255a5… / 1.0.1 27517e3f…）。

## 自动化测试（真实执行，localhost）
新增 `tests/coop-review.test.js` 20/20：
1. Origin 策略单测（生产拒任意/无 Origin，放行同源+白名单）
2. 限速器超限标记 + 过期 IP 记录清理
3. 生产任意网站 Origin 升级被拒（403）
4. 生产无 Origin 升级被拒
5. 白名单与同源升级放行
6. 未掩码帧 → close 1002
7. ping → pong 回显 payload
8. 分片文本消息重组并处理（建房成功）
9. 二进制帧 → close 1003
10. 非法 UTF-8 → close 1007
11. 超 64KiB payload → close 1009
12. RSV 位未协商扩展 → close 1002
13. 分片控制帧 → close 1002
14. 握手缺 Sec-WebSocket-Key → HTTP 400
15. 房间创建频率限制触发（rate-limited）
16. 两玩家相同 actionId 各自结算（clicks +2）
17. 断线重连后同 actionId 重试不重复结算
18. 并发建造竞态：废料恰够 1 台采矿机，两人同时建 →
    恰一人成功、成本只扣一次、采矿机 +1、资源不为负
19. 同玩家并发三连发相同 actionId 只结算一次
20. 服务器重启后幂等记录有效，重放不重复结算

原 `tests/coop.test.js` 15/15 继续通过。
全量 `npm test`：**13/13 文件、119 项全绿**（真实运行）。

## 真实浏览器测试（与自动化分开报告）
Chrome Headless Shell 159.0.8154.112，390×844 移动视口，
两个独立浏览器上下文模拟双设备：A 建房 → B 输邀请码加入 →
双方准备 → A 搜刮。两页状态一致（合作进行中 / 废料 1 /
食物 10），控制台与页面错误 0。
截图本地保存 docs/screenshots/coop-review-01-playing-390.png、
coop-review-02-partner-390.png（PNG 二进制无法经连接器
snapshot 入仓，与此前阶段相同限制）。

## 未测试（如实标注）
- 两台真实手机、外部/移动网络、Android/iOS 真机：未测试。
- 公网 HTTPS/WSS 部署、跨 NAT、弱网长稳：未测试。
- Origin 白名单在真实反向代理（Host/Origin 头转发）下：未测试，
  部署时需确认代理透传 Host 与 Origin。

## 安全与部署说明
```bash
npm install
# 开发：局域网手机打开 http://<电脑IP>:8080（同源 Origin 放行）
node server/server.js
# 生产：必须 HTTPS 反向代理后运行
NODE_ENV=production PORT=8080 ARK_DB=/var/lib/ark/rooms.db \
  ARK_ALLOWED_ORIGINS=https://your-frontend.example \
  ARK_MAX_ROOMS=1000 node server/server.js
```
- 生产不要设置 ARK_ALLOW_NO_ORIGIN，除非确有非浏览器客户端。
- 反向代理需透传 Host、Origin 与 Upgrade 头；token 只走 WSS。
- 限速按连接 IP 计算：反向代理后所有连接 IP 相同会共享配额，
  生产需在代理层做真实 IP 限速，或后续版本支持可信
  X-Forwarded-For（当前不信任该头，防伪造）。
- SQLite 文件目录需可写并备份；单进程部署，扩容前先做
  PostgreSQL 适配与 sticky session（见架构文档）。

## 已知问题
- 幂等记录每房间保留最近 500 条，超出后最旧记录被淘汰，
  极旧 actionId 重放理论上可再结算（客户端 actionId 为随机值，
  正常重试窗口内无影响）。
- 限速为单进程内存实现，多实例部署需共享存储限速。
- CI workflow 仍因 GitHub App 无 workflows 权限未入仓（沿用
  0.8 阶段状态，未伪造）；本地 npm test 已真实运行。

## Demo 1.2 第一阶段追加：重连竞态修复（2026-12-21）
- 根源：重连在新 socket 上 bind 后，旧 socket 的 close 事件迟到，
  旧处理无条件把玩家标离线并暂停世界；旧 socket 在关闭完成前
  还能继续发操作。
- 修复（server/server.js）：session 增加 superseded 标记，
  isCurrent() 以 room.conns 当前绑定为准；被替换 socket 的迟到
  close 不触碰 online/状态，迟到消息返回 superseded，已入队
  action 在执行前复查绑定、被替换则不结算。
- 新增 tests/coop-reconnect.test.js 7 项集成测试（真实服务器 +
  真实 WebSocket 客户端）：双方在线、旧连接迟到关闭不误标离线
  不暂停、旧连接不能操作、5 次快速连续重连、重复 actionId
  跨重连只结算一次、真断线暂停、重连恢复。
- 全量 npm test：14/14 文件、126 项全绿（真实运行）。
