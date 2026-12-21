# 《最后的方舟》Demo 1.2 报告：重连稳定性 + 俯视角双人场景原型

日期：2026-12-21。分支：`demo-1.2`（基于修复后的 `coop-phase1`，
PR 目标 `demo-1.0.1`）。单人模式与冻结 build
（0.7/0.8/0.9/1.0/1.0.1）未覆盖、未改动。

## 第一阶段：PR #5 重连竞态修复（已推送 coop-phase1）
- 根源：重连在新 socket 上 bind 后，旧 socket 的 close 事件迟到，
  旧处理无条件把玩家标离线并暂停世界；旧 socket 关闭完成前还能
  继续发操作。
- 修复：session 增加 superseded 标记，`isCurrent()` 以
  `room.conns` 当前绑定为准；被替换 socket 的迟到 close 不触碰
  online/状态，迟到消息返回 `superseded`，已入队 action 执行前
  复查绑定、被替换则不结算。
- 新增 `tests/coop-reconnect.test.js` 7 项；当时全量 14 文件 126 项全绿。

## 第二阶段：俯视角场景原型
- 地图（`coop/scene-map.js`，服务器与客户端共享同一份几何）：
  26×18 格像素基地，方舟主体、太阳能板阵列、资源仓库、采矿设备、
  研究设施 5 座可交互建筑，道路、岩石/水晶障碍、外围地形。
  建筑与障碍均为实体碰撞，轴分离移动可贴墙滑动。
- 双人角色：A 橙色宇航服 / B 青绿宇航服，16×20 代码像素精灵
  （`coop/scene.js` 内像素图，可替换为 PNG 素材；
  `scripts/make-sprites.py` 可导出 `assets/coop-players.png`，
  PNG 二进制无法经连接器入仓，本地生成）。
  两人同场景互见位置/移动/朝向/走路动画，名字标签区分，
  离线变灰并标注「离线」，重连恢复原位置。
- 操作：PC WASD/方向键 + E 互动；手机左下虚拟摇杆（112px）、
  右下互动按钮（104px，均 ≥48px），触屏连续移动，竖屏优先，
  桌面浏览器兼容。相机跟随自己。
- 设施互动（服务器校验距离 ≤58px）：太阳能板旁搜刮（走
  applyAction 幂等+经济校验，共享结算）、仓库查看共享资源、
  研究设施查看科技、采矿设备/方舟主体查看状态。太远拒绝。
- 联机架构（服务器权威，`server/scene.js`）：客户端只发方向
  意图（约 15 次/秒），服务器按真实流逝时间（单条上限 120ms）
  以 132px/s 上限移动、校验碰撞/边界、广播权威 positions。
  客户端坐标直接拒绝（client-position-rejected），超速向量钳制，
  移动消息频率限制（服务端最小间隔 20ms + 连接级预算）。
  位置状态与经济状态分离：移动永不改资源，资源只走
  applyAction。断线角色停止并离线、世界暂停、移动拒绝；
  位置持久化，重连恢复。
- 美术：Canvas 2D 代码像素画，建筑带动画（方舟天线闪烁/引擎
  光焰、太阳能板扫光、采矿钻头、研究站天线转动、设施标签、
  接近时虚线高亮），地形水晶发光、围栏灯闪烁。原型素材，
  未来可整体替换正式素材而不改协议。

## 测试（分开报告，不虚报）
- 自动化（真实运行）：新增 `tests/coop-scene.test.js` 13 项，
  覆盖任务书 10 项中的双人进入、互见移动、同时移动不覆盖、
  碰撞/边界、断线停止、重连恢复、非法移动拒绝、共享资源
  服务器验证（含重复 actionId）、手机控件存在与尺寸；
  全量 `npm test` 见 PR 描述（真实运行数字）。
- Chrome 双页面真实浏览器（Chrome for Testing 159 headless
  shell，390×844 移动视口模拟，非真机）：两页面建房→加入→
  准备→合作进行中；A 键盘向左走到太阳能板，B 页面看到 A
  移动（368→25），A 按 E 互动搜刮 +1，两页共享资源一致；
  B 虚拟摇杆拖动移动（464→555），A 页面看到；无横向溢出；
  控制台/页面错误 0。截图本地
  `docs/screenshots/demo-1.2-0{1,2,3}-*.png`（PNG 无法经
  连接器入仓）。浏览器测试中发现并修复：ellipse 参数缺失、
  障碍物压道路堵路、断线未广播 positions。
- Android 真机：**未测试**。iOS 真机/Safari：**未测试**。
  两台真实手机、公网部署：**未测试**。

## 启动
```bash
npm install
npm run coop   # http://localhost:8080
```
两台设备同一局域网打开 `http://<电脑IP>:8080`，A 建房把邀请码
给 B，B 加入，双方准备后进入同一基地场景。生产部署见
`docs/coop-review-fix-report.md`（HTTPS/WSS、Origin 白名单）。

## 已知问题 / 未完成
- 场景目前只有基地一张图，无星球探索区域切换（下一阶段）。
- 设施互动除太阳能搜刮外为只读查看；建造/科技/探索/故事/
  危机/方舟修复的场景化入口未接（协议接口已预留，见
  `docs/coop-phase2-design.md`）。
- 角色只有左右翻转+走路帧，无上下方向独立精灵。
- CI workflow 仍因 GitHub App 无 workflows 权限未入仓，未伪造。

## Demo 1.2 复审修复（PR #5/#6 修复后复审，未合并）
- **P0 大厅移动门控**：`server/scene.js` 仅 `room.status==='playing'`
  允许移动，lobby/paused/closed 一律拒绝且不攒移动时间（拒绝时
  重置 move 时钟，状态切换时服务器停步+重置）；客户端
  `coop/scene.js` 非 playing 停止本地预测、吸附权威坐标、状态
  变化清空按键/摇杆（按住不放的键在松开前保持屏蔽），提示文案
  区分等待准备/暂停/断线。测试：单人 lobby、双方未准备、仅一人
  准备时发送 move 坐标不变（集成），lobby/paused/closed 三态
  单元断言，playing 后移动正常（原用例 2/3）。
- **P1 重连队列竞态**：`tests/coop-reconnect.test.js` 新增阻塞
  房间队列用例——旧 socket 提交 action/interact 入队后新 socket
  reconnect 替换，释放队列后旧操作不结算、不扣资源、不加
  clicks；同一 actionId 在新 socket 重试只结算一次。原快速连续
  重连/迟到 close/重复 actionId 用例保留。
- **P1 移动协议压力**：注入时钟单元测试验证累计位移 ≤
  SPEED×真实流逝时间（100msg/s 持续 2s）、空闲后 100 条瞬时
  突发 ≤ 一条消息的攒时上限（MAX_DT 120ms）、异常向量
  （NaN/Infinity/字符串/null/坐标直写）拒绝、巨大向量归一化、
  边界与建筑碰撞在重复冲击下成立；真实 socket 高频（10ms×120）
  与 60 条突发同样断言累计预算。首条被接受的 move 只启动时钟
  （dt=0），突发无法花未挣到的时间。另修复连接级限速 move 与
  其他消息共用计数导致 interact 被误杀，改为分开预算。
- **P1 生产代理限速**：`ARK_TRUSTED_PROXIES` 显式可信代理名单
  （精确 IP / IPv4 CIDR，无 trust-all，`*` 忽略）；仅直连对端
  可信时才解析 X-Forwarded-For（右起跳过可信跳，伪造前置条目
  无效，畸形链回退对端）。直连/反代/多层代理的限速行为、生产
  示例（Nginx + 环境变量）与测试说明见
  `docs/coop-architecture.md`。集成测试验证可信代理后两客户端
  独立创建配额。
- **P2 客户端断线**：`coop/coop.js` onclose 立即通知场景停预测、
  清输入、自己头像离线、状态栏与场景提示明确显示断线锁定；
  重连后以服务器权威位置恢复（浏览器双页面实测）。
- **测试（真实运行，2026-12-21）**：`npm test` **15/15 文件、
  156 项全绿**（coop-scene 24、coop-reconnect 11、coop-review 22，
  其余不变）；冻结 build md5 未变（0.7 `19438a81…`、0.8
  `c9d7e98e…`、0.9 `58daa6ff…`、1.0 `708255a5…`、1.0.1
  `27517e3f…`）。
- **Chrome 双页面（Chrome for Testing 159.0.8154.112 headless，
  390×844 移动视口模拟，非真机）6/6**：lobby 按住方向键头像
  不动+锁定提示；双方准备进入 playing；A 移动 B 看到
  （368→166）；B 断线 A 暂停且输入锁定、B 显示断线状态；
  B 重连双方恢复 playing；无横向溢出，控制台/页面错误 0。
  截图本地 `docs/screenshots/demo-1.2-review-0{1,2}-*.png`
  （PNG 无法经连接器入仓）。
- **未测试**：Android/iOS 真机、两台真实手机、公网 HTTPS/WSS
  与真实云代理链。未开始 Demo 1.3，未合并 PR #5/#6。

### 复现步骤
1. `npm install && npm run coop`，浏览器开 `http://localhost:8080`
   建房（先不要准备、不要让第二人加入），按住 WASD/方向键或
   拖摇杆：头像不动，提示「等待双方准备，开始后才能移动」。
2. 第二个浏览器/无痕窗口加入，双方点准备后按住方向键：头像
   移动，对方页面同步看到。
3. 任一页面断网或关掉标签页：另一页面显示暂停且移动锁定；
   重连上次房间后恢复 playing 与原位置。
4. 自动化：`npm test`（含上述门控/竞态/压力/代理用例）。

## Demo 1.2 第二次复审修复：客户端 WebSocket 连接竞态（未合并）
- **问题（修复前复现）**：`coop/coop.js` 的 `connect()` 回调引用
  全局 `ws`。连续两次 connect 时旧 socket 不被关闭；旧 socket
  延迟 onopen 会把旧请求发到新 socket 上，旧 onmessage 可覆盖
  新连接状态，旧 onclose 可把已恢复的玩家显示为断线。新增
  `tests/coop-client-race.test.js` 后在旧代码上实测失败
  （`creating a new connection closes/abandons the old socket`
  断言不成立），确认竞态可复现。
- **修复**：每次 `connect()` 创建独立局部 `socket`，`ws = socket`
  后立即关闭旧连接；onopen/onmessage/onclose 全部先校验
  `ws === socket`，被替换 socket 的事件一律忽略（不发送、不改
  UI、不显示断线）；当前 socket 关闭时 `ws = null` 并走原断线
  流程。创建/加入/重连按钮在连接中禁用，当前 socket
  joined/error/close 时恢复，防止连点产生多个有效连接；
  action/ready/closeRoom 发送统一走就绪校验。正常建房、加入、
  断线暂停、重连恢复逻辑不变。
- **新增测试** `tests/coop-client-race.test.js` 11 项：vm 加载真实
  `coop/coop.js` + 假 DOM/WebSocket 确定性排序——连续两次
  connect、新 socket 先 open/joined/playing、旧 socket 延迟
  open/message/close 不发送/不覆盖/不误报断线、新 socket 仍可
  操作、当前 socket 关闭仍显示断线、快速连点创建/加入只剩一个
  有效连接；真实服务器段：5 次快速重连后仍 2 名玩家在线
  playing，旧 socket action 不结算、最新 socket 只结算一次
  （每名玩家一个有效连接）。
- **测试（真实运行，2026-12-21）**：`npm test` **16/16 文件、
  167 项全绿**（上一轮 15 文件 156 项 + 新增 11 项）；冻结 build
  md5 未变（0.7 `19438a81…`、0.8 `c9d7e98e…`、0.9
  `58daa6ff…`、1.0 `708255a5…`、1.0.1 `27517e3f…`）。
- **Chrome 双页面（HeadlessChrome 159.0.8154.112，390×844 移动
  视口模拟，非真机）7/7**：快速三连点创建只建一个房间无错误；
  lobby 门控、双方准备 playing、A 移动 B 看到（368→166）、
  B 断线暂停+锁定、B 三连点重连恢复 playing、无横向溢出、
  控制台/页面错误 0。截图本地
  `docs/screenshots/demo-1.2-review2-0{1,2}-*.png`
  （PNG 无法经连接器入仓）。
- **未测试**：Android/iOS 真机、两台真实手机、公网 HTTPS/WSS。
  未合并 PR #5/#6，未开始 Demo 1.3。
