# 版本记录

## Demo 1.4-B 敌人与战斗系统 — 2026-12-22（demo-1.4-b，PR #10，未合并）
- 三种敌人服务器 AI（掠食虫/装甲兽正面减伤/孢子飞行体越树
  弹丸阻挡）、能量手枪+脉冲步枪、服务器自动瞄准/切目标/
  切武器、死亡 dead 状态服务器强制、掉落只生成不拾取
- shotSeq 严格连续幂等；事件日志双后端（SQLite checksum +
  JSON crc/fsync）先落日志后确认；日志损坏 room.safePaused
  安全暂停与人工恢复；10Hz tick 只入房间串行队列
- 客户端敌人/弹丸/掉落/锁定/血条渲染，开火/切目标/切武器
  触控按钮与 HP/弹药 HUD；worldSaveVersion 保持 1
- 独立代码复审修复：P0 世界状态缺失/无效全入口安全拒绝
  （45aea8a/5035500）；P1-1 JSON 截断 rename 后父目录 fsync、
  失败抛错（e92c1ab）；P1-2 SQLite 仅模块明确不可用才回退
  JSON、初始化失败显式报错不分裂（f3a2030）
- 第二次复审修复：P0 entryGate 校验 hp 有限/dead 布尔、
  不完整玩家对象不读作存活（ae83ad2）；P1 applyAction 同过
  死亡门、拒绝零副作用不消耗 actionId（cb2610b）；P1 tick
  关键事件 appendEvents 整批原子提交（SQLite 事务/JSON
  tmp+rename），第二条失败无部分事件、重启不重放（3868ebf）
- 第三次复审修复：P1-1 JSON rename 后目录 fsync 失败先恢复
  旧日志并校验才报 committed=false，恢复不可校验报
  LOG_COMMIT_UNCONFIRMED/committed=true，rooms 保留世界并
  safe-pause（f66405b）；P1-2 重复事件完整 payload 比较，
  同 seq/type 或 shot 冲突 payload 不同报 LOG_CORRUPT，
  冲突批次不部分写入（b766285）
- 第四次复审修复：P1 writeAllAtomic 恢复旧日志时父目录
  fsync 必须成功才报 committed=false；恢复后目录 fsync 失败
  即使可见内容正确也报 LOG_COMMIT_UNCONFIRMED/committed=true，
  rooms 保留世界并 safe-pause；双次目录 fsync 失败注入 +
  tick/重启一致性测试
- 测试 npm test 19 文件 235 项全绿；双窗口 14/14（390×844
  模拟，非真机）；真双手机/HTTPS-WSS 未测。详见
  docs/demo-1.4b-report.md

## Demo 1.4-A PR #9 第二次复审修复 — 2026-12-21（demo-1.4-a，未合并）
- P2 客户端增量处理顺序（coop/coop.js）：m.seq <= worldSeq
  的重复/过期增量先行直接忽略，不请求 resync、不改缓存；
  无全量基线或 seq 跳跃、baseSeq 不匹配才请求 resync；
  仅 seq === worldSeq + 1 且 baseSeq 匹配时应用
- 测试 18 文件 203 项全绿（coop-1.4a 13→17：重复不 resync、
  过期不改缓存不 resync、真丢序只请求一次、resync 后继续
  增量，均以 vm 加载真实 coop.js 验证）；双窗口 13/13
  （390×844 模拟，非真机）；真双手机/HTTPS-WSS 未测

## Demo 1.4-A PR #9 复审修复 — 2026-12-21（demo-1.4-a，未合并）
- P1 世界广播改真增量（§4.2）：10Hz 每 tick 只发变化字段的
  嵌套 diff，安静 tick 仅 tick/timeSec，不再每 100ms 发完整
  世界状态；`state` 通道移除嵌入的全量 world
- 全量世界快照仅加入/重连/resync（仅目标连接）发送，阶段
  切换预留同一通道；增量包带 seq/baseSeq，客户端丢序发
  worldResync、重复/过期增量忽略、按序合并重构
- 测试 18 文件 199 项全绿（coop-1.4a 9→13：无变化字段不
  重发、双玩家增量重构一致、resync/重连全量）；双窗口
  13/13（390×844 模拟，非真机）；真双手机/HTTPS-WSS 未测

## Demo 1.4-A 世界骨架 — 2026-12-21（demo-1.4-a，待复审）
- PR #8 计划已批准合并入 demo-1.0.1（merge 6f694a3）；旧分支保留
- 荧光森林地图 server/world-map.js（48×36，基地西南保留）、
  世界核心 server/world-core.js（worldSaveVersion=1、检查点/
  共享发现、10Hz tick、快照边界、旧存档安全重置）
- 双设备独立摄像机 + 队友方向箭头；tick/持久化分离
- 测试 18 文件 195 项全绿；双窗口 11/11（非真机）；
  报告 docs/demo-1.4a-report.md；真双手机/HTTPS-WSS 未测

## Demo 1.3 PR #7 复审修复 — 2026-12-21（demo-1.3，未合并）
- 补齐故障维修 UI：故障设施选择器 + 维修按钮（选项/成本来自
  服务器状态与 catalog，无故障/非 playing 禁用，服务器扣费结算）
- 服务器测试补齐：方舟阶段成功/双人同修只扣一次、紧急采收
  扣储能/冷却/不足拒绝、故障维修成功/无故障/废料不足/重复
  actionId/双人同修只结算一次（coop-1.3 9→19 项）
- 真实浏览器双窗口（Chrome 159 双进程 390×844 模拟，非真机）
  15/15：研究/探索/建造/方舟/故障维修双窗口同步、断线暂停
  重连恢复；脚本 scripts/coop-1.3-browser-check.js，截图本地
- 干净环境 npm ci + npm test 退出码 0，17 文件 186 项全绿；
  报告 docs/demo-1.3-review-fix-report.md（含完整日志）
- 真机/公网 HTTPS/WSS 未测试；storyChoice 仍 stub

## Demo 1.3 第一阶段 — 2026-12-21（demo-1.3，待复审）
- PR #5/#6 已按序合并入 demo-1.0.1（8a826a8 / 8fb68c9）；
  合并后干净环境 npm ci + npm test 16 文件 167 项全绿，
  冻结 build md5 未变
- 合作生存接通：research / explore / crisisAction（含维修故障）/
  repairArk 走服务器权威 + (playerId, actionId) 幂等通道；
  storyChoice 仍 stub（待双人确认规则）
- 客户端合作面板：建造/科技/探索/方舟/危机按钮 + 危机状态；
  服务器下发只读 catalog
- 新增 tests/coop-1.3.test.js 9 项；部署与真双手机验收准备
  docs/demo-1.3-deployment-and-real-device.md（真机/公网未测）

## Demo 1.2 第二次复审修复 — 2026-12-21（demo-1.2，未合并）
- 修复 coop/coop.js 客户端 WebSocket 竞态：局部 socket + 回调
  有效性校验，旧 socket 延迟 open/message/close 不再发送旧请求、
  覆盖新状态或误报断线；新连接关闭旧连接，连点按钮连接中禁用
- 新增 tests/coop-client-race.test.js 11 项（含真实服务器快速
  重连单有效连接）；全量 npm test 16 文件 167 项全绿
- Chrome 双页面 7/7（390×844 模拟，非真机）；真机/公网未测试
- 报告：docs/demo-1.2-scene-report.md

## 双人合作第一阶段 PR #5 复审修复 — 2026-12-21（coop-phase1，未合并）
- WebSocket 自实现 RFC6455 替换为成熟库 ws@^8.23.4（npm install 后启动）
- 房间创建限速（每 IP 10 次/10 分钟）+ 全局房间/连接上限，
  过期 IP 限速记录定期清理
- Origin 白名单：同源与 ARK_ALLOWED_ORIGINS 放行，生产拒绝
  任意第三方网站与无 Origin 连接
- actionId 去重改为 (playerId, actionId) 组合；瞬时拒绝不占用 id
- 新增 tests/coop-review.test.js 20 项（协议异常/Origin/限速/
  组合幂等/并发竞态/重启幂等）；全量 npm test 13 文件 119 项全绿
- 第二阶段仅设计文档 docs/coop-phase2-design.md，接口仍为 stub
- 报告：docs/coop-review-fix-report.md；真机/公网未测试

## 双人合作第一阶段 — 2026-12-21（分支 coop-phase1，待审查）
- 服务器权威联机：Node 零依赖 HTTP+WebSocket（自实现 RFC6455）、
  房间邀请码（8 位 crypto 随机）、最多 2 人、双方准备开始
- 身份：服务器发 token（只存哈希），断线重连恢复座位；
  任一人离线共享世界暂停，playTime 冻结
- 并发/幂等：房间串行队列 + actionId 去重，重复请求不重复扣费；
  客户端只能发意图，服务器用同一 game-core 校验
- 持久化：node:sqlite（旧 Node 降级 JSON），接口预留 PostgreSQL；
  第二阶段接口（explore/research/story/crisis/ark）为显式 stub
- 单人模式未改动；联机测试 15 项 + 全量回归见
  docs/coop-phase1-test-report.md；真两台设备未测试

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

## Demo 1.0 — 2026-12-21（分支 demo-1.0，待 ChatGPT 复审）
- 像素地图：10 区域（新增荒漠/废弃研究站/地下遗迹），危险等级、
  资源路线、独立事件池、探索进度可视
- 故事系统：8 章幸存者通讯抉择（真实资源/船员/持久修正，含代价）
  + 10 篇区域日志揭示星球秘密
- 前中期扩充：任务 15→25（搜刮/采矿机×3/荒原×3/储能/研究站/
  地下遗迹主链目标；随机条件只做支线防卡死）
- 科技三方向各加第 4 阶（含代价型工业产线）；危机新增太阳耀斑、
  反应堆辐射，新增紧急采收/限电模式应对动作
- 修复 0.9 问题：模拟器 fractional clicks 累加器、事件尘暴与
  定时尘暴去重、绕过审计（篡改 won 无效）、胜利后冻结与结算
- 存档 v10，保留 v7/v8/v9 迁移与损坏备份恢复
- 数值模拟：平衡路线 4.85h，13 条路线/种子/频率全部通关
  （见模拟报告，非真人实测）；修复模拟发现的食物链软锁
- `build/demo-1.0.html` 单文件版；0.7/0.8/0.9 基线保留不覆盖
- 测试 10 文件 74 项全绿（含 vm DOM-stub 冒烟）；真浏览器与
  Android/iOS 真机未测试

## Demo 1.0.1 — 2026-12-21（分支 demo-1.0.1，验收修复，待复审）
- 真实 Chromium（Chrome for Testing 159 headless shell）验收：
  Demo 1.0 39/39、1.0.1 回归 40/40 通过，控制台/页面错误 0；
  截图本地 docs/screenshots/（PNG 未入仓，连接器只支持 UTF-8）
- 修复紧急采收刷食物：300 秒冷却 + 储能按真实容量钳制 +
  按钮冷却禁用（原 1100 储能连点 22 次得 2640 食物）
- 地图格子改为点选查看信息，探索走卡片按钮，防误触高消耗区域
- 单次 tick 跳变钳制 8h 离线上限（休眠/后台不能绕过）
- 存档迁移净化：未知区域/任务/故事选项剔除、crew 上限 10、
  储能钳制真实容量；localStorage 抛错时内存游玩不崩
- 故事抉择显示即时效果与长期修正；紧凑大数字；卡片按钮
  最小宽防竖排；viewport 允许缩放；切后台自动存档
- 路线对比模拟：11 条路线 + 20 种子全部通关（4.10–6.50h），
  报告 docs/demo-1.0.1-balance-comparison.md
- `build/demo-1.0.1.html` 单文件版；0.7/0.8/0.9/1.0 基线保留
  不覆盖（md5 校验，1.0 为 708255a5…）
- 测试 11 文件 84 项全绿；Android/iOS 真机未测试；CI workflow
  仍因 App 无 workflows 权限未入仓，未伪造成功记录

## Demo 1.2 — 2026-12-21（分支 demo-1.2，俯视角双人场景原型，待复审）
- 第一阶段：修复 PR #5 重连竞态（旧 socket 迟到关闭误标离线/
  暂停、旧 socket 继续操作），新增 coop-reconnect 7 项测试，
  独立 commit 推 coop-phase1
- 俯视角 2D Pixel Art 方舟基地：5 座可交互设施、道路、障碍、
  碰撞滑动；双人独立像素角色（橙/青绿）同场景互见移动
- 服务器权威位置同步：客户端只发方向意图，服务器限速/碰撞/
  边界校验并广播；坐标直写拒绝；位置与经济状态分离
- PC WASD/方向键/E；手机虚拟摇杆+互动按钮（≥48px），竖屏优先
- 设施互动服务器校验距离；太阳能搜刮共享结算且幂等
- 测试：coop-scene 13 项 + Chrome 双页面真实浏览器验收
  （互见移动/摇杆/互动/共享一致，错误 0，截图本地）；
  Android/iOS 真机未测试
- 单人模式与冻结 build 未覆盖
