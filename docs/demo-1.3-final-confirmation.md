# Demo 1.3 PR #7 最终合并前确认

日期：2026-12-21（Asia/Shanghai）
状态：GPT 最终复审通过、批准合并 PR #7；未删除任何旧分支。

## 1. 准确 commit SHA

- PR #7：`demo-1.3` → `demo-1.0.1`，GPT 复核的最新 head =
  `15989bb1e8acfe006eefea15b665a05033e82fdd`，base =
  `8fb68c9b3af11a9ef324681852827eefabe7e03d`，mergeable_state=clean。
- 186 项 / 17 文件测试与浏览器 15/15 在功能代码 `8cdf8514` 上实际运行；
  其后 `15989bb1` 仅修复浏览器脚本自动创建截图目录（见第 3 节），
  并已在干净环境复跑 npm test 与双窗口验收，均通过。
- 本次同步更新本报告后按正常流程合并 PR #7 到 `demo-1.0.1`。

## 2. 干净环境 npm ci && npm test

方法：全新副本（排除 node_modules，确认无 node_modules）→ `npm ci` →
`npm test`。Node v24.22.1 / npm 10.9.4。

- `npm ci` 退出码 0：`added 1 package`（ws）。
- `npm test` 退出码 0：**17/17 test files passed**，`grep -c '^ok'` = **186**。

逐文件计数：balance 3 / browser-smoke 4 / building-energy-display 4 /
coop-1.3 19 / coop-client-race 11 / coop-reconnect 11 / coop-review 22 /
coop-scene 24 / coop 15 / demo-0.9 13 / demo-1.0.1 10 / demo-1.0 16 /
energy 7 / explore-quest 5 / game-core 9 / mobile-check 6（静态检查）/
save-system 7。合计 186。

完整日志见附录 A（npm ci）与附录 B（npm test，未删节）。

## 3. 浏览器双窗口验收（scripts/coop-1.3-browser-check.js）

在干净副本、最新 commit 代码上实际执行：
`node scripts/coop-1.3-browser-check.js`，退出码 0，**15/15**。
两个独立 Chrome for Testing 159.0.8154.112 headless 进程/profile，
390×844 移动视口模拟（**非真机**），真实 UI 点击；共享世界前置
服务器侧种子，动作全部 UI 触发。覆盖：建房、双方 playing、故障选择器
双窗口可见、A 研究→B 同步、B 探索→进度/资源一致、B 建造同步、
A 方舟修复→B 同步、B 维修故障双窗口清零且服务器扣约 50 scrap、
按钮禁用、B 断线 A 暂停、B 重连恢复共享状态、无横向溢出、
控制台/页面错误 0。完整输出见附录 C。

截图目录修复（commit `15989bb1`）：`scripts/coop-1.3-browser-check.js`
已加入 `fs.mkdirSync(shotDir, { recursive: true })`，自动创建
`docs/screenshots/`；已在删除该目录的干净副本中实证直接运行成功、
目录自动创建并生成截图，无需任何手动建目录步骤。

## 4. storyChoice 仍为已知 stub

`server/rooms.js`：`storyChoice() { return { ok: false, reason:
'phase2-not-implemented' }; }`，注释说明需批准双人确认规则；
`tests/coop-1.3.test.js` 有断言 `storyChoice stays stub until confirm
rule approved`。未宣称完整实现。

## 5. 冻结版本未修改（md5 实测，干净副本）

| 文件 | md5 |
|---|---|
| build/demo-0.7.html | 19438a81c92870e8f664af21f47fff26 |
| build/demo-0.8.html | c9d7e98ee3c0b45007e4b074f23a08f6 |
| build/demo-0.9.html | 58daa6ff556e5ffbfd94a2d99a883403 |
| build/demo-1.0.html | 708255a569717ac148e8f1eeb3bfca6b |
| build/demo-1.0.1.html | 27517e3f900215ccdd986bfce4aaaa61 |

与此前各轮报告一致。

## 6. 未测试（如实保留）

Android/iOS 真机、两台真实手机、公网 HTTPS/WSS 与生产部署未验证；
Chrome 移动视口模拟不冒充真机。CI workflow 仍因 GitHub App 无
workflows 权限未入仓。

结论：GPT 最终复审通过，批准合并 PR #7 到 `demo-1.0.1`；不删除任何旧分支。

## 附录 A：npm ci 完整输出（退出码 0）

```

added 1 package in 517ms
```

## 附录 B：npm test 完整日志（退出码 0，258 行）

```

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
ok - catalog exposes fault-repair cost for the client UI
ok - ark stage repair succeeds once, exact cost, repeat/duplicate no charge
ok - concurrent ark repair by both players charges exactly once
ok - emergency harvest settles once, partner blocked by cooldown, dup ignored
ok - harvest recovers after cooldown; insufficient stored energy refused
ok - fault repair succeeds, clears fault, charges 50 scrap once
ok - repair with no fault / unknown building refused without charge
ok - fault repair refused when scrap insufficient, fault remains
ok - duplicate fault-repair actionId does not re-charge
ok - both players repairing same fault: one settle, one charge, shared id ok

19 tests passed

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

## 附录 C：浏览器验收完整输出（退出码 0）

```
server http://127.0.0.1:36345/ chrome /home/hatch/.cache/ark-browsers/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell
ok - A creates room, 8-char invite code
ok - both windows reach playing
ok - fault picker lists faulted facility in both windows
ok - repair button enabled in both windows
ok - research by A syncs tech state to B
ok - explore by B syncs progress + shared resources
ok - build by B syncs to A
ok - ark repair by A syncs stage state to B
ok - fault repair by B clears fault in both windows
ok - fault repair charged ~50 scrap server-side (tick drift allowed)
ok - repair button disabled after fault cleared
ok - B disconnect pauses A
ok - reconnect restores playing + shared tech/ark/fault state
ok - no horizontal overflow (390px)
ok - console/page errors 0 in both windows

15/15 browser checks passed
```
