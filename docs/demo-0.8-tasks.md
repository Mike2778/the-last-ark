# Demo 0.8 开发任务清单（底层稳定优先）

## P0 底层
- [x] 数值表外置为 `src/balance.js`，Noah 可直接调参（第一阶段部分完成，见 phase1 报告）
- [x] 存档迁移机制（version 7→8 不丢档）+ 存档导出/导入（第一阶段部分完成，见 phase1 报告）
- [ ] tick 改 requestAnimationFrame/时间戳差，防后台节流误差
- [x] 能源系统细化：储能上限、停产原因提示、设施开关（第一阶段部分完成，见 phase1 报告）
- [ ] CI：push 自动跑 tests/

## P1 玩法
- [ ] 探索改为可重复 + 随机事件表
- [x] 任务链（前置依赖）与章节目标（第一阶段部分完成，见 phase1 报告）
- [ ] 升级/科技树雏形
- [ ] 离线收益结算弹窗

## P2 表现
- [ ] 像素素材接入 assets/（方舟舱段图、设施图标）
- [ ] 音效（WebAudio 合成先行）
- [ ] 真机适配实测（iOS Safari / Android Chrome）

验收：tests 全绿 + build/demo-0.8.html 可运行 + CHANGELOG 更新，旧版保留。
