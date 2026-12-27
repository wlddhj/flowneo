---
name: flowneo-git-archive
description: FlowNeo 阶段五交付与可恢复归档。核对经历的阶段，按当前任务策略保留成果、等待选择或迁移快照。
---

# 阶段五：交付归档

修复摘要后先比对 repair.status 和 lastRepair 的操作号与备份。结果未明时保留现场，禁止继续归档。

发现未关联限制或终止请求待核对时先查 doctor --session ID。交付与工作流审批分别核验，不得补签。

交付前核对 effectiveStopLevel 和 designReview。待合并的全文件停写、范围冲突或未完成的重审均不得放行交付。封存后保留历史决定。

1. 读取 task status SLUG --session ID。delivering 时根据实际经过的阶段填写 05-archive-summary.md。列出设计或审查豁免、未覆盖的宿主能力和验证限制。
2. 核对当前批次的 03 和 04 或免审记录。05 末尾使用唯一的清单，changed 取 changes.cumulative。返工后重新核实本轮差异、累计清单和未知项，禁止复用旧 05。按 Router 执行 task finish SLUG。archived 即交付并归档，retained 表示留存。核实 resultHolds 已结清。自动核验仅覆盖内容，另查 Git 文件模式与新文件可执行位。archive_pending 时重新取当前 requestId，展示结果并请用户单独回复「归档 编号」或「保留 编号」。没有回答就停等。
3. 稍后归档由用户在独立终端执行 archive move SLUG。中断时用 archive recover SLUG。已交付任务遇到历史重复阻塞，提示用户在独立终端执行 task reconcile SLUG，仅核对封存证据，再单独选择归档。历史和绑定由程序维护，不执行手工移动或删除。
4. Git 提交、推送、发布及部署须有用户的单独授权。

交付前核对当前会话与任务绑定，检查文稿冻结、恢复选项和未结证据。历史观测不能替代本次授权。

待归档时的无号限制由会话保留。核对旧交付决定后再单独保留或归档，随后查询 sessionConstraints。归档不会替下一任务解除限制。

## 05-archive-summary.md 模板

# 交付归档：<任务名>

## 功能总结
## 变更文件清单
## 核心实现复盘
## 遗留问题与迭代建议
## 工件索引
- 本任务 01~05 全部工件路径

~~~flowneo
{"runId":"替换为当前执行批次","changed":["src/export.ts"]}
~~~

交付前用 review inspect SLUG --session ID --run-id RUN_ID 比对送审成果。现场变化时退回 03 重测。05 成功封存才默认释放范围，归档时检查已封存的证据。archive_pending 须由用户明确保留或归档，不提示暂停，也不代用户选择。

## 完成条件

明确告知用户实际交付状态、快照位置或待选项。

归档恢复前核对 doctor --check-create 与历史任务身份。同名普通文件只占名称，禁止覆盖。回退前保留工作区及管理目录，旧版只在副本上只读核对。
