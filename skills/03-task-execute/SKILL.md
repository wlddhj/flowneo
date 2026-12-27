---
name: flowneo-task-execute
description: FlowNeo 阶段三开发执行。按已批准快照或合法配置豁免执行任务，记录自测，交给工作流选择审查或交付。
---

# 阶段三：分任务编码执行

遇到 cleanupOnly 由用户独立核对原决定，仅清理残留，仍需复查剩余限制与 canImplement。

绑定异常导致撤回或取消未完成时，保持临时停写。用户核对归属后仍需重新取号决定。禁止用修复绑定代替恢复。

排查时使用 task status SLUG --session ID --read-only。refreshRequired 时核对并刷新后再判断，全部停写 编号 命中后按 effectiveStopLevel 停止修改。重审未完成时禁止沿用旧批准。

停写登记异常时立即停手，核对实际限制。根据 resumeOptions 一次处理一个原因，恢复后重查 runId 和 canImplement。撤回或取消登记失败只临时停写。

doctor 返回 partial 时先保留原件，按 issues 和 recovery 核实工作区。待核对事件不能因为 paused 为空而视为解除。任务创建中断请先核对 creationRecovery。

## 开工检查

1. 按 Router 运行 task status SLUG --session ID。必须为 implementing 且 canImplement=true，核对 taskId、session、runId、scope、answers、policy。禁止代用户开工。
2. 读取 design show SLUG --session ID 对应的快照和最终选择。按依赖执行并测试。免设计按 01 实施，记录豁免。任何阻断或撤回都停止新写入，展示已有差异，不擅自回滚。
3. 表外需求先 design revise SLUG --to 1，技术方案变化先 design revise SLUG。重新批准开工前不得改动业务代码。
4. 记录实际测试命令、失败、限制和结果。分别说明 changes.batch 本轮差异、changes.cumulative 累计净变化、retired 移出范围遗留及 uncertain 未知区间。首次纳入前的内容是起点，差异不能证明作者。填 03-task-record.md，在末尾加入唯一的 ~~~flowneo 清单，按实际情况替换示例。
5. 执行 task finish SLUG，只有进入 reviewing 才调用 flowneo-code-review。进入 delivering 时调用 flowneo-git-archive 并披露免审查。

## 编码守则（贯穿全部任务）

- 最小实现阶梯：动手前按序取第一个成立的档——代码库已有可复用 → 标准库/平台特性 → 已装依赖 → 最小新代码；禁止无人要求的抽象、配置项与「以后会用」代码
- 引入新依赖须 02 已背书，未背书先退回设计再审批
- 懒于方案、不懒于变更：变更波及的 callers/测试/fixtures 一并完成，不留半成品
- 不可削减：信任边界校验、防数据丢失的错误处理、安全、02 明确要求的行为
- 临时取舍落痕：实现层已知限度的取舍写代码注释 `flowneo-shortcut: <限制>, <何时升级>`，并在 03 记录表格「问题与解决」列登记同标记；设计未覆盖的功能决策不适用本标记——退回 02 重新审批

## 03-task-record.md 模板

# 编码执行记录：<任务名>

| # | 任务 | 状态 | 变更文件 | 问题与解决 |
|---|------|------|---------|-----------|

## 自测结果
- <执行了什么验证，结果如何>

~~~flowneo
{"runId":"替换为当前执行批次","tasks":["T1"],"changed":["src/export.ts"],"tests":"实际执行命令与结果","passed":false}
~~~

tasks 逐项覆盖当前设计，每个编号仅一次。changed 使用 changes.cumulative，允许空清单。用户要求停写时立即停止并核对 pause.id、增删改路径和 pendingEvidence。锁忙待保存和未能登记都须停写。明确等待确认再写也需暂停。不得抢占其他实施、审查或交付任务的范围。主动暂停且证据已结清可让出范围，恢复时重新核对占用和变化。缺失结果同批次可继续，切换、送审、返工前确认原调用已经停止，再请用户在独立终端执行 task reconcile SLUG。路径矛盾按未知处理，取消后仍须单独核对未结调用。冲突立即停写，不代用户核对、恢复或批准。

按 pendingCalls 显示调用次数，pendingEvidence 展示全部证据。resultHolds 中受影响的路径暂停写入，保留可证实不相交的文件操作。未归属结果由用户在独立终端 task reconcile-result --record ID 核对，未结清前不得送审。

测试全部通过后才允许将 passed 改为 true。返工必须重新测试并更新 runId。

stopLevel=all-files 时禁止修改 03 和产品文件。核对 resultHolds 中的 origin，来自已归档调用的新目标由用户通过独立终端核对，不重新激活旧任务。

任务交接按请求方 bindingReadiness 核实当前任务和停写。需要确认时请用户在独立终端操作，交接后重新取号。消息送达或已答题不等于已批准，单独批准后仍需开工。
