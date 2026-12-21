# Demo 1.3 部署与真双手机验收准备（P0，未实测）

状态：**准备文档**。两台真实手机、公网 HTTPS/WSS 尚未实测，
不得以 Chrome 模拟冒充真机结果。

## 局域网实测流程（两台手机）
1. 电脑与两台手机连同一 Wi-Fi；电脑 `npm ci && npm run coop`
   （默认 8080，监听地址见 server/server.js 配置）。
2. 手机浏览器打开 `http://<电脑局域网IP>:8080`。
3. A 创建房间把 8 位邀请码给 B；B 加入；双方准备进入 playing。
4. 验收清单：同场景互见移动、摇杆/互动、共享搜刮/建造/研究/
   探索数值两端一致、一台锁屏/断网另一台暂停、重连恢复原位置
   与共享进度、快速连点重连不重复结算。
5. 记录：手机型号、系统/浏览器版本、网络、每项结果与截图。

## 公网 HTTPS/WSS 部署要点
- Node 服务置于反向代理（Nginx/Caddy）后，TLS 终止于代理，
  `/ws` 升级转发；页面 https 时客户端自动用 wss。
- 生产配置：`NODE_ENV=production`、Origin 白名单
  `ARK_ALLOWED_ORIGINS`、可信代理 `ARK_TRUSTED_PROXIES`
  （仅代理直连 IP/CIDR，禁止无条件信任 X-Forwarded-For，
  见 docs/coop-architecture.md）。
- 房间数据 SQLite 文件需持久卷与备份；单进程限速在多实例
  部署时需代理层限速补充。
- 上线前验收：公网两台手机（不同网络）建房/加入/断线重连、
  非白名单 Origin 被拒、邀请码枚举限速生效。

## 已知限制
- 故事双人选择仍为 stub（待确认规则）；探索/研究/危机/方舟
  已接通服务器权威通道（Demo 1.3 第一阶段）。
- 真机触控、弱网长稳、iOS Safari 后台冻结行为未验证。
