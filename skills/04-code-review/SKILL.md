---
name: flowneo-code-review
description: FlowNeo 阶段四代码审查。只读核验已完成的变更和验证证据，发现问题按类型退回，通过后进入交付。
---

# 阶段四：代码自查审查

doctor 返回 partial 时分开核对 taskHealth 和 recovery.failed，保留可读任务原状态，信息不全时不得通过。

遇到 INVALID_CONFIG 先核对具体配置项，修正后重新查询可执行动作。启动摘要不能替代现场复核。

只读排查可使用 task status SLUG --session ID --read-only。发现 STOP_PENDING、DESIGN_REVIEW_REQUIRED 或跨任务范围冲突时，先核对相关约束，不得通过审查。

先确认 task status SLUG --session ID 处于 reviewing，读取 design show SLUG --session ID --read-only、选择表和 03 记录。比对当前 runId、任务全集、累计净变化与本轮差异。核对未知记录、移出范围遗留和核对事件，不把文件差异归因给未确认的调用。存在 pendingEvidence 时先请用户在独立终端核对。审查阶段只允许直接编辑 04-code-review.md。复测需要写入时使用隔离副本或退回 03。

送审前检查 effectiveDraftFrozen 和待核对证据。用户明确禁止修改文稿时只读检查，不通过退回来解冻。

核对旧停写、转存凭据和已关联限制。遇到局部诊断失败或创建未完成时保持停写，不从缺失字段推断核对成功。

## 审查清单（逐项执行）

1. 设计一致性：实现与 本任务 02-design-plan.md 逐条比对，偏差按下方规则退回处理
2. 逻辑与边界：空值、越界、并发、资源释放、异常路径
3. 代码规范：命名、重复代码、死代码、无用依赖
4. 性能与安全：N+1 查询、超大内存占用、注入/XSS/敏感信息硬编码
5. shortcut 收割：检索本次变更中的 `flowneo-shortcut:` 注释，逐条核对已登记进 03-task-record.md——未登记或限度已消除时退回 03 处理
6. 在 04 登记问题、依据、根因和退回目标。

## 04-code-review.md 模板

# 代码审查报告：<任务名>

## 审查范围
<变更文件清单>

## 审查结果
| 类别 | 问题 | 严重度 | 处理 |
|------|------|-------|------|

## 设计一致性比对
- <逐条结论>

## shortcut 收割
- <本次变更中 flowneo-shortcut 清单与登记核对结论，或「无」>

## 送审现场

使用 review inspect SLUG --session ID --run-id RUN_ID 核对本轮、累计、移出范围及未知项。truncated 为真时用 --cursor 加 nextCursor 继续，现场变化后从头读取。旧记录 digest-only 只证明整体是否一致。不得据此猜测逐行变化。遇到占用或未结项先核对，matchesSubmission 为假时退回 03 重测。查询不刷新状态，通过时重新核验。

verificationScope=content-only 表示仅核验内容。独立检查 git diff --summary HEAD 和新文件可执行位。resultHolds 未结清不得通过。

## 流转

- 代码缺陷用 review return SLUG --to 3 --reason BUG-1。退回 03 修复后重新测试送审。设计问题用 --to 2，范围问题用 --to 1。
- 通过时在审查结果章节独立写「结论：通过」，再单独写「runId: 当前批次」。执行 review pass SLUG。进入 delivering 后再调用 flowneo-git-archive。

复审时分开核对 taskHealth 的 targetBinding、sessionBinding 与 viewerRole。摘要旧修复标为 superseded 仅代表后续合法状态已取代它，不能推断原修复成功。
