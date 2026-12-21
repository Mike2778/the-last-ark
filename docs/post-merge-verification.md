# 《最后的方舟》Demo 1.2 合并后复核

日期：2026-12-21。复核对象：`demo-1.0.1` 分支最新合并提交
`8fb68c9b3af11a9ef324681852827eefabe7e03d`（PR #6 合并 commit，
此前 PR #5 合并 commit `8a826a8efcfb087147c6dd341153bdc715da6eed`，
顺序先 #5 后 #6）。Demo 1.3 开发已暂停，本报告随
`docs/post-merge-verification.md` 提交到 `demo-1.3` 分支，
等待 GPT 独立复审后再继续；不删除任何旧分支。

结论：以下全部通过。真机与公网部署仍未验证（见第 5 节）。

## 1. 干净环境 npm ci + npm test（真实运行）

方法：全新 `git clone https://github.com/Mike2778/the-last-ark.git`，
`git checkout 8fb68c9`（HEAD 实测
`8fb68c9b3af11a9ef324681852827eefabe7e03d`），确认无
`node_modules`，Node v24.22.1 / npm 10.9.4，执行
`npm ci && npm test`。

- `npm ci`：`added 1 package in 614ms`（即 `ws`）。
- `npm test`：**16/16 测试文件、167 项全绿**（`grep -c '^ok'` = 167），
  组合命令退出码 **0**。
- 逐文件项数与合并前最终交付检查一致：balance 3 / browser-smoke 4 /
  building-energy-display 4 / coop-client-race 11 / coop-reconnect 11 /
  coop-review 22 / coop-scene 24 / coop 15 / demo-0.9 13 /
  demo-1.0.1 10 / demo-1.0 16 / energy 7 / explore-quest 5 /
  game-core 9 / mobile-check 6（静态）/ save-system 7 = 167。
- 完整日志见附录 A（237 行，未删节）。

## 2. 双人流程再验证（真实浏览器，非真机）

方法：从上述干净副本启动服务器（`PORT=18081 node server/server.js`），
两个独立 Chrome for Testing 159.0.8154.112 headless-shell 进程
（独立 profile，390×844 移动视口模拟）经 CDP 驱动真实 UI，
断言 DOM 状态与 `ArkScene._players()` 权威位置。

结果：**13/13 通过**，退出码 0，控制台/页面错误 0。

```text
PASS both lobbies load
PASS A creates room, 8-char code QQH68ZUY
PASS B joins, A sees B online
PASS both ready -> playing
PASS same scene positions both views A:368,464 B:368,464
PASS A moves left, B sees it 368 -> 84
PASS A solar interact succeeds ✅ 太阳能板旁搜刮到废料 +1
PASS shared scrap consistent & increased A scrap=1 B scrap=1
PASS B disconnect: B shows disconnected, A paused
PASS rapid reconnect restores playing, still 2 players
PASS positions restored after reconnect 84,464 -> 84,464
PASS no horizontal overflow 390px A=0 B=0
PASS console/page errors 0 []
DUAL-WINDOW 13/13 passed
```

覆盖：建房、加入、双方准备、移动互见、太阳能设施互动、
共享资源一致、断线暂停、三连点快速重连恢复且仍 2 人、
位置恢复、无横向溢出。截图本地保存
`docs/screenshots/post-merge-0{1,2,3}-*.png`
（PNG 二进制无法经 GitHub 连接器入仓，与此前各轮限制相同）。
注：这是桌面 Chrome headless + 移动视口模拟，不是真机结果。

## 3. 冻结版与分支状态（实测）

单人冻结版 md5（在 8fb68c9 干净副本实测，未变化）：

| 文件 | md5 |
| --- | --- |
| build/demo-0.7.html | `19438a81c92870e8f664af21f47fff26` |
| build/demo-0.8.html | `c9d7e98ee3c0b45007e4b074f23a08f6` |
| build/demo-0.9.html | `58daa6ff556e5ffbfd94a2d99a883403` |
| build/demo-1.0.html | `708255a569717ac148e8f1eeb3bfca6b` |
| build/demo-1.0.1.html | `27517e3f900215ccdd986bfce4aaaa61` |

- `main` 未被意外修改：`origin/main` =
  `962cebe5c5529e84050d3958054c224d2b6f05e9`
  （Initial import: The Last Ark Demo 0.7 workspace），
  合并目标按授权为 `demo-1.0.1`，不是 main。
- 旧分支全部保留（clone 实测）：`main`、`coop-phase1`、
  `demo-0.8`、`demo-0.9`、`demo-1.0`、`demo-1.0.1`、
  `demo-1.2`、`demo-1.3`，未删除任何分支。

## 4. Demo 1.3 初始提交 af3f546（暂停，等复审）

提交：`af3f54626c89bf6f241945403f6225d8e1614d44`
"Demo 1.3 phase1: shared survival research/explore/crisis/ark +
deployment prep"（`demo-1.3` → `demo-1.0.1`，PR #7，open，未合并）。
相对 `8fb68c9` 的完整文件修改清单
（`git diff --name-status 8fb68c9 af3f546` 实测，
8 文件，+247 / -15）：

```text
M  coop/coop.js
M  coop/index.html
M  docs/CHANGELOG.md
A  docs/demo-1.3-deployment-and-real-device.md
M  server/rooms.js
A  tests/coop-1.3.test.js
M  tests/coop-scene.test.js
M  tests/coop.test.js
```

实现内容：

- `server/rooms.js`：`research` / `explore` / `crisisAction`
  （含 `repair-fault`）/ `repairArk` 由 phase2 stub 接通为
  服务器权威 core 校验 + `(playerId, actionId)` 幂等通道；
  探索事件用服务器种子 RNG，客户端不掷骰；`publicState`
  新增只读 `catalog`（建筑/科技/区域/方舟阶段）与
  `crises` 状态。`storyChoice` 仍为显式 stub
  （双人确认规则待批准，未半成品应用）。
- `coop/coop.js` + `coop/index.html`：合作生存面板
  （建造/科技/探索/方舟下拉 + 限电/紧急采收按钮 + 危机状态），
  非 playing/断线时禁用；探索事件文本回显。
- `tests/coop-1.3.test.js`（新增 9 项）：catalog+危机状态、
  并发同研只扣一次、重复 actionId 不重扣、未知/锁定拒绝、
  共享探索一次性+服务器事件、限电幂等、紧急采收门控、
  storyChoice 保持 stub、暂停拒绝不占 id 且重试只结算一次。
- `tests/coop.test.js`：原 stub 断言更新为锁定拒绝；
  `tests/coop-scene.test.js`：burst 断言加 50ms 调度容差。
- `docs/demo-1.3-deployment-and-real-device.md`：
  局域网双手机流程、HTTPS/WSS 反代、Origin/可信代理生产配置
  （仅文档，未实测）。

测试结果（本次独立复跑，非引用旧日志）：全新 clone
`git checkout af3f546` 后 `npm ci && npm test`，
退出码 **0**，**17/17 测试文件、176 项全绿**
（`grep -c '^ok'` = 176；比合并基线多 coop-1.3 的 9 项）。
完整日志见附录 B。

状态：**Demo 1.3 已暂停继续开发**，等待 GPT 独立复审
PR #7 后再继续；本报告提交本身不含任何 1.3 功能改动。

## 5. 未测试（如实保留）

- Android 真机 / iOS 真机：**未测试**。
- 两台真实手机、局域网真机双人：**未测试**。
- 公网 HTTPS/WSS、真实云代理链与生产部署：**未测试**。
- CI workflow 仍因 GitHub App 无 workflows 写权限未入仓，
  未伪造 CI 成功记录。

## 附录 A：8fb68c9 干净环境完整日志（npm ci && npm test，退出码 0）

```text

added 1 package in 614ms

> the-last-ark@1.0.1-dev test
> node tests/run-all.js


=== balance.test.js ===
ok - balance.json is valid and complete
ok - generated balance.js in sync with balance.json
ok - core actually reads balance values

3 tests passed

=== browser-smoke.test.js ===
ok - single-file build has no external refs and 3 inline scripts
ok - boots, renders build tab, scavenge click gains scrap
ok - explore tab renders pixel map; exploring dock works; story tab renders
ok - tick interval runs without error and persists save v10

4 tests passed

=== building-energy-display.test.js ===
ok - every building shows its production/consumption, no undefined
ok - combined production + consumption + storage building
ok - UI source has no legacy building-config field references
ok - build/demo-1.0.1.html and build/index.html are in sync with src/

4 tests passed

=== coop-client-race.test.js ===
ok - second connect closes/abandons the previous socket
ok - new socket joins and reaches playing
ok - delayed old onopen sends no stale request
ok - old socket messages do not overwrite new state
ok - old socket close does not display a false disconnect
ok - new socket operates normally after old-socket events
ok - current socket close still shows disconnect + unlocks lobby
ok - rapid create clicks leave one effective connection
ok - rapid join/create clicks leave one effective connection
ok - rapid reconnects: still 2 players, both online, playing
ok - server keeps one effective connection per player after rapid reconnect

coop-client-race: 11 passed

=== coop-reconnect.test.js ===
ok - both online, world playing
ok - replaced old socket late close does not mark player offline / pause
ok - replaced old socket cannot execute game actions
ok - rapid consecutive reconnects keep player online, world playing
ok - duplicate actionId after reconnect does not double-settle
ok - P1: queued old-socket action after reconnect does not settle
ok - P1: same actionId retried on live socket settles exactly once
ok - P1: queued old-socket interact after reconnect does not settle
ok - P1: interact retried on live socket settles exactly once
ok - genuine disconnect pauses shared world
ok - reconnect resumes world, both online
11 reconnect-race tests passed

=== coop-review.test.js ===
ok - origin policy: prod rejects arbitrary/no origin, allows same-origin + allowlist
ok - trusted proxy: XFF honoured only from configured proxies, spoof-proof
ok - trusted proxy integration: per-client create quota behind proxy
ok - rate limiter: over-limit flagged, expired IP records cleaned
ok - production upgrade from arbitrary website origin rejected (403)
ok - production upgrade without Origin rejected by default
ok - allowlisted and same-origin upgrades accepted in production
ok - unmasked client frame -> close 1002
ok - ping control frame answered with pong echoing payload
ok - fragmented text message reassembled and handled
ok - binary frame -> close 1003 (JSON text only)
ok - invalid UTF-8 text frame -> close 1007
ok - payload over 64KiB cap -> close 1009
ok - RSV bit set without negotiated extension -> close 1002
ok - fragmented control frame -> close 1002
ok - handshake without Sec-WebSocket-Key -> HTTP 400
ok - room creation frequency limit enforced per IP
ok - same actionId from two players settles twice (player-scoped dedup)
ok - disconnect + reconnect + same actionId retry does not re-settle
ok - concurrent build race: exactly one succeeds, cost deducted once
ok - same-player concurrent duplicate actionId settles exactly once
ok - idempotency record survives server restart, replay not re-settled

22 coop review tests passed

=== coop-scene.test.js ===
ok - map: 5 facilities solid, spawns walkable
ok - P0 unit: lobby/paused/closed reject move, coordinates unchanged
ok - P1 unit: sustained 100msg/s cumulative displacement within time budget
ok - P1 unit: instant burst after idle capped to MAX_DT bank
ok - P1 unit: abnormal vectors + coordinate writes rejected/clamped
ok - P1 unit: boundary + building collision hold under repeated moves
ok - P0: single player in lobby cannot move
ok - P0: both present, neither ready, cannot move
ok - P0: only one ready, movement still locked
ok - 1. both players enter scene at distinct spawns
ok - 2. A moves, B sees A move
ok - 3. B moves, A sees B move
ok - 4. simultaneous movement, positions not overwritten
ok - 5. collision with building + map bounds effective
ok - 8. illegal teleport rejected, overspeed clamped by server
ok - facility interact too far rejected server-side
ok - 9. solar interact server-validated + duplicate actionId ignored
ok - warehouse interact returns shared resources snapshot
ok - P1: sustained high-frequency socket moves within cumulative budget
ok - P1: 60-message burst cannot exceed banked speed budget
ok - P1: abnormal direction vectors rejected over socket
ok - 6. disconnect stops avatar, pauses world, movement rejected
ok - 7. reconnect restores avatar position and resumes
ok - 10. mobile joystick + interact button present, >=48px targets
24 coop scene tests passed

=== coop.test.js ===
ok - A creates room, gets 8-char invite code + server token
ok - illegal invite code rejected
ok - B joins, both online status correct
ok - third player rejected (room-full)
ok - action before both-ready start rejected
ok - both ready -> playing
ok - duplicate actionId applied once only
ok - concurrent builds serialized, resources never negative
ok - unknown/direct-edit action rejected by server
ok - phase-2 interface reserved as explicit stub
ok - disconnect pauses shared world (playTime frozen)
ok - reconnect with wrong token rejected
ok - token reconnect restores seat and resumes world
ok - room saved and restored after server restart (sqlite)
ok - closed room leaves no running state, code dead

15 coop tests passed

=== demo-0.9.test.js ===
ok - five quest stages exist and chain is locked in order
ok - bottom-layer gating: rich fresh save cannot bypass to win
ok - building cost grows with count
ok - exploration events: injected RNG is deterministic, all 6 types exist
ok - once-only event rewards cannot be farmed repeatedly
ok - damage event faults a facility; repair restores it
ok - tech tree: 3 branches, prerequisites, real effects
ok - crises: food shortage weakens scavenge, never soft-locks
ok - crises: energy outage + storm warning/active with recovery text
ok - ark four stages in order, then engine launch wins
ok - save v10 round-trip keeps tech/ark/faults/events; v8 migrates
ok - simulation: balanced bot finishes within 4-6h, no soft-lock
ok - frozen builds untouched (static md5 check)

13 tests passed

=== demo-1.0.1.test.js ===
ok - emergency harvest has a cooldown (no battery-to-food spam)
ok - emergency harvest clamps stored to real capacity
ok - single tick jump capped at offline limit (sleep/background)
ok - migrate sanitizes unknown zones/quests/story, caps crew + stored
ok - rich fresh state cannot bypass gates (build/explore/tech/ark)
ok - repeatable exploration EV decays below cost (no infinite farm)
ok - no dead end: broke + foodless + faulted can always scavenge back
ok - story modifiers exported for UI effect preview
ok - static: map select-not-explore, safe storage, viewport zoom allowed
ok - frozen builds untouched incl. 1.0 (static md5 check)

10 tests passed

=== demo-1.0.test.js ===
ok - map zones: 10 zones with map/desc/danger/route, distinct positions
ok - new zones gated in core: research needs lab quest, underground needs bridge quest
ok - story: trigger-gated, choice has real cost/effect, cannot re-decide
ok - story: unaffordable choice rejected, free alternative still works (no dead end)
ok - story: crew choice and logs unlock by exploration
ok - early/mid quest chain: deterministic gates, random conditions only optional
ok - tech tier 4: three branches, tradeoff effect is real
ok - crisis: solar flare warning/active cuts solar, radiation raises food use
ok - crisis actions: emergency harvest and load-shed tradeoff
ok - 0.9 fix: fractional clicks accumulate, never round up
ok - 0.9 fix: event storm does not stack on active storm nor retrigger scheduled storm
ok - 0.9 fix: bypass audit — rich fresh save still cannot skip anything
ok - 0.9 fix: post-win state frozen (no build/explore/research/scavenge/tick production)
ok - save v10: v9 migrates keeping story defaults; v10 round-trip keeps story/flags
ok - simulation: routes/seeds/frequencies win, balanced within 4-6h
ok - frozen builds untouched incl. 0.9 (static md5 check)

16 tests passed

=== energy.test.js ===
ok - production/consumption/net separated
ok - surplus charges storage, capped at capacity
ok - deficit drains storage first, production continues while stored > 0
ok - storage empty + deficit = halt, energy/resources never negative
ok - partial powered period in long tick (analytic, not whole-period ratio)
ok - offline with deficit only gains for stored-energy duration
ok - invalid dt is a no-op

7 tests passed

=== explore-quest.test.js ===
ok - zone prerequisite chain locks later zones
ok - quest prerequisites: q2 cannot claim before its chain (1.0 chain)
ok - condition DSL types
ok - repeatable + cooldown + maxCompletions structure works
ok - balance data carries extensible fields

5 tests passed

=== game-core.test.js ===
ok - new state defaults
ok - production ticks
ok - energy deficit halts production (no negative)
ok - build pays cost / rejects unaffordable
ok - explore once only, costs food
ok - quests claim once
ok - save round-trip + offline capped 8h
ok - corrupt / old-version save rejected
ok - engine locked until ark repaired (no bypass)

9 tests passed

=== mobile-check.js ===
ok   - viewport meta
ok   - safe-area inset
ok   - touch target >=48px
ok   - max-width phone column
ok   - small-screen breakpoint
ok   - pixelated rendering

6 mobile checks passed

=== save-system.test.js ===
ok - new state carries saveVersion 10
ok - v7 save migrates to v10 without losing progress
ok - migration does not mutate input / clamps negatives
ok - unsupported versions rejected (too old / future)
ok - corrupt primary recovers from backup
ok - both corrupt -> fresh state, no throw
ok - offline boundary: 0s, negative clock, exactly 8h, beyond 8h

7 tests passed

16/16 test files passed
```

## 附录 B：af3f546 干净环境完整日志（npm ci && npm test，退出码 0）

```text

added 1 package in 498ms

> the-last-ark@1.0.1-dev test
> node tests/run-all.js


=== balance.test.js ===
ok - balance.json is valid and complete
ok - generated balance.js in sync with balance.json
ok - core actually reads balance values

3 tests passed

=== browser-smoke.test.js ===
ok - single-file build has no external refs and 3 inline scripts
ok - boots, renders build tab, scavenge click gains scrap
ok - explore tab renders pixel map; exploring dock works; story tab renders
ok - tick interval runs without error and persists save v10

4 tests passed

=== building-energy-display.test.js ===
ok - every building shows its production/consumption, no undefined
ok - combined production + consumption + storage building
ok - UI source has no legacy building-config field references
ok - build/demo-1.0.1.html and build/index.html are in sync with src/

4 tests passed

=== coop-1.3.test.js ===
ok - publicState carries catalog + crisis status
ok - concurrent same-tech research settles once, charged once
ok - duplicate actionId replay does not re-charge
ok - unknown/locked research/explore/ark/crisis rejected
ok - shared explore settles once with server event, repeat rejected
ok - crisis load-shed idempotent under duplicate actionId
ok - emergency harvest gated by core (no farm)
ok - storyChoice stays stub until confirm rule approved
ok - paused rejection does not consume actionId; retry settles once

9 tests passed

=== coop-client-race.test.js ===
ok - second connect closes/abandons the previous socket
ok - new socket joins and reaches playing
ok - delayed old onopen sends no stale request
ok - old socket messages do not overwrite new state
ok - old socket close does not display a false disconnect
ok - new socket operates normally after old-socket events
ok - current socket close still shows disconnect + unlocks lobby
ok - rapid create clicks leave one effective connection
ok - rapid join/create clicks leave one effective connection
ok - rapid reconnects: still 2 players, both online, playing
ok - server keeps one effective connection per player after rapid reconnect

coop-client-race: 11 passed

=== coop-reconnect.test.js ===
ok - both online, world playing
ok - replaced old socket late close does not mark player offline / pause
ok - replaced old socket cannot execute game actions
ok - rapid consecutive reconnects keep player online, world playing
ok - duplicate actionId after reconnect does not double-settle
ok - P1: queued old-socket action after reconnect does not settle
ok - P1: same actionId retried on live socket settles exactly once
ok - P1: queued old-socket interact after reconnect does not settle
ok - P1: interact retried on live socket settles exactly once
ok - genuine disconnect pauses shared world
ok - reconnect resumes world, both online
11 reconnect-race tests passed

=== coop-review.test.js ===
ok - origin policy: prod rejects arbitrary/no origin, allows same-origin + allowlist
ok - trusted proxy: XFF honoured only from configured proxies, spoof-proof
ok - trusted proxy integration: per-client create quota behind proxy
ok - rate limiter: over-limit flagged, expired IP records cleaned
ok - production upgrade from arbitrary website origin rejected (403)
ok - production upgrade without Origin rejected by default
ok - allowlisted and same-origin upgrades accepted in production
ok - unmasked client frame -> close 1002
ok - ping control frame answered with pong echoing payload
ok - fragmented text message reassembled and handled
ok - binary frame -> close 1003 (JSON text only)
ok - invalid UTF-8 text frame -> close 1007
ok - payload over 64KiB cap -> close 1009
ok - RSV bit set without negotiated extension -> close 1002
ok - fragmented control frame -> close 1002
ok - handshake without Sec-WebSocket-Key -> HTTP 400
ok - room creation frequency limit enforced per IP
ok - same actionId from two players settles twice (player-scoped dedup)
ok - disconnect + reconnect + same actionId retry does not re-settle
ok - concurrent build race: exactly one succeeds, cost deducted once
ok - same-player concurrent duplicate actionId settles exactly once
ok - idempotency record survives server restart, replay not re-settled

22 coop review tests passed

=== coop-scene.test.js ===
ok - map: 5 facilities solid, spawns walkable
ok - P0 unit: lobby/paused/closed reject move, coordinates unchanged
ok - P1 unit: sustained 100msg/s cumulative displacement within time budget
ok - P1 unit: instant burst after idle capped to MAX_DT bank
ok - P1 unit: abnormal vectors + coordinate writes rejected/clamped
ok - P1 unit: boundary + building collision hold under repeated moves
ok - P0: single player in lobby cannot move
ok - P0: both present, neither ready, cannot move
ok - P0: only one ready, movement still locked
ok - 1. both players enter scene at distinct spawns
ok - 2. A moves, B sees A move
ok - 3. B moves, A sees B move
ok - 4. simultaneous movement, positions not overwritten
ok - 5. collision with building + map bounds effective
ok - 8. illegal teleport rejected, overspeed clamped by server
ok - facility interact too far rejected server-side
ok - 9. solar interact server-validated + duplicate actionId ignored
ok - warehouse interact returns shared resources snapshot
ok - P1: sustained high-frequency socket moves within cumulative budget
ok - P1: 60-message burst cannot exceed banked speed budget
ok - P1: abnormal direction vectors rejected over socket
ok - 6. disconnect stops avatar, pauses world, movement rejected
ok - 7. reconnect restores avatar position and resumes
ok - 10. mobile joystick + interact button present, >=48px targets
24 coop scene tests passed

=== coop.test.js ===
ok - A creates room, gets 8-char invite code + server token
ok - illegal invite code rejected
ok - B joins, both online status correct
ok - third player rejected (room-full)
ok - action before both-ready start rejected
ok - both ready -> playing
ok - duplicate actionId applied once only
ok - concurrent builds serialized, resources never negative
ok - unknown/direct-edit action rejected by server
ok - locked explore zone rejected by server (Demo 1.3)
ok - disconnect pauses shared world (playTime frozen)
ok - reconnect with wrong token rejected
ok - token reconnect restores seat and resumes world
ok - room saved and restored after server restart (sqlite)
ok - closed room leaves no running state, code dead

15 coop tests passed

=== demo-0.9.test.js ===
ok - five quest stages exist and chain is locked in order
ok - bottom-layer gating: rich fresh save cannot bypass to win
ok - building cost grows with count
ok - exploration events: injected RNG is deterministic, all 6 types exist
ok - once-only event rewards cannot be farmed repeatedly
ok - damage event faults a facility; repair restores it
ok - tech tree: 3 branches, prerequisites, real effects
ok - crises: food shortage weakens scavenge, never soft-locks
ok - crises: energy outage + storm warning/active with recovery text
ok - ark four stages in order, then engine launch wins
ok - save v10 round-trip keeps tech/ark/faults/events; v8 migrates
ok - simulation: balanced bot finishes within 4-6h, no soft-lock
ok - frozen builds untouched (static md5 check)

13 tests passed

=== demo-1.0.1.test.js ===
ok - emergency harvest has a cooldown (no battery-to-food spam)
ok - emergency harvest clamps stored to real capacity
ok - single tick jump capped at offline limit (sleep/background)
ok - migrate sanitizes unknown zones/quests/story, caps crew + stored
ok - rich fresh state cannot bypass gates (build/explore/tech/ark)
ok - repeatable exploration EV decays below cost (no infinite farm)
ok - no dead end: broke + foodless + faulted can always scavenge back
ok - story modifiers exported for UI effect preview
ok - static: map select-not-explore, safe storage, viewport zoom allowed
ok - frozen builds untouched incl. 1.0 (static md5 check)

10 tests passed

=== demo-1.0.test.js ===
ok - map zones: 10 zones with map/desc/danger/route, distinct positions
ok - new zones gated in core: research needs lab quest, underground needs bridge quest
ok - story: trigger-gated, choice has real cost/effect, cannot re-decide
ok - story: unaffordable choice rejected, free alternative still works (no dead end)
ok - story: crew choice and logs unlock by exploration
ok - early/mid quest chain: deterministic gates, random conditions only optional
ok - tech tier 4: three branches, tradeoff effect is real
ok - crisis: solar flare warning/active cuts solar, radiation raises food use
ok - crisis actions: emergency harvest and load-shed tradeoff
ok - 0.9 fix: fractional clicks accumulate, never round up
ok - 0.9 fix: event storm does not stack on active storm nor retrigger scheduled storm
ok - 0.9 fix: bypass audit — rich fresh save still cannot skip anything
ok - 0.9 fix: post-win state frozen (no build/explore/research/scavenge/tick production)
ok - save v10: v9 migrates keeping story defaults; v10 round-trip keeps story/flags
ok - simulation: routes/seeds/frequencies win, balanced within 4-6h
ok - frozen builds untouched incl. 0.9 (static md5 check)

16 tests passed

=== energy.test.js ===
ok - production/consumption/net separated
ok - surplus charges storage, capped at capacity
ok - deficit drains storage first, production continues while stored > 0
ok - storage empty + deficit = halt, energy/resources never negative
ok - partial powered period in long tick (analytic, not whole-period ratio)
ok - offline with deficit only gains for stored-energy duration
ok - invalid dt is a no-op

7 tests passed

=== explore-quest.test.js ===
ok - zone prerequisite chain locks later zones
ok - quest prerequisites: q2 cannot claim before its chain (1.0 chain)
ok - condition DSL types
ok - repeatable + cooldown + maxCompletions structure works
ok - balance data carries extensible fields

5 tests passed

=== game-core.test.js ===
ok - new state defaults
ok - production ticks
ok - energy deficit halts production (no negative)
ok - build pays cost / rejects unaffordable
ok - explore once only, costs food
ok - quests claim once
ok - save round-trip + offline capped 8h
ok - corrupt / old-version save rejected
ok - engine locked until ark repaired (no bypass)

9 tests passed

=== mobile-check.js ===
ok   - viewport meta
ok   - safe-area inset
ok   - touch target >=48px
ok   - max-width phone column
ok   - small-screen breakpoint
ok   - pixelated rendering

6 mobile checks passed

=== save-system.test.js ===
ok - new state carries saveVersion 10
ok - v7 save migrates to v10 without losing progress
ok - migration does not mutate input / clamps negatives
ok - unsupported versions rejected (too old / future)
ok - corrupt primary recovers from backup
ok - both corrupt -> fresh state, no throw
ok - offline boundary: 0s, negative clock, exactly 8h, beyond 8h

7 tests passed

17/17 test files passed
```
