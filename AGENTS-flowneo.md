<!-- FLOWNEO:BEGIN -->
<SUBAGENT-STOP>
受委派的子代理只执行分配的工作，不创建、审批、切换任务，不越过主任务的写入范围。
</SUBAGENT-STOP>

# FlowNeo 工程工作流调度核心（Router）

## 先识别任务

- 读取 FLOWNEO_SESSION。已有绑定先查 task status，按 state、executableActions、blockers、nextAction 续作。未绑定时 task list，要求用户明确选定已有任务或新建，禁止根据任务数猜测。
- 新功能、接口、重构、多文件、信号不明或用户要求完整流程均为重任务。先看方案、确认后开发等要求必走 02，创建时加 --design。重任务不得中途降级。
- 单点小修、不新增文件的轻任务可直接执行并自查。需求扩大或重叠受管范围时先停写并记录现场，转入完整流程。只读咨询不建任务。
- 仅要求多 Agent 讨论时调用 flowneo-multi-agent-discussion，只读汇报。重任务仅在用户要求或 stages.multiAgentDiscussion=true 时于 01 收尾组织一次。用户可跳过，结果只作建议。

## 操作入口

项目安装使用 node .flow-neo/runtime/flowneo.mjs。插件安装使用 SessionStart 注入的同版 CLI 绝对路径，或已安装的 flowneo。禁止隐式下载。下文命令省略入口。先核对 doctor --session ID，未装或冲突时说明覆盖缺口。
写操作带 --session ID --id TASK_ID --seq N --action-id 唯一值，参数来自当前任务，重试原样。无 ID 不绑定 unknown，允许显式选中草稿或用户终端确认。旧任务先 task migrate SLUG 预览，征得同意后加 --apply TOKEN。
新任务 task new NAME --session ID --action-id 唯一值，切换先暂停原任务，archive_pending 先由用户保留或归档，再 task bind SLUG --session ID。交接须由用户确认。应用只修改本任务可编辑的 Markdown。禁止手改 workflow.json、status.md、绑定、快照、日志或历史。

## 五阶段

| 状态 | 技能 | 操作 |
|---|---|---|
| exploring | flowneo-need-explore | 01 需求与验收，task finish 进设计。豁免仍须用户开工 |
| draft / pending / approved | flowneo-design-plan | 02 全量或精简设计，提交后展示全文，等待明确批准与开工 |
| implementing | flowneo-task-execute | 仅 canImplement=true 时在 scope 内编码并自测 |
| reviewing | flowneo-code-review | 04 先用 review inspect 核对送审批次，问题退回再修改 |
| delivering / archive_pending | flowneo-git-archive | 05 交付，按策略保留或归档 |

## 流转纪律

- 明确停写或要求先确认再写时立即暂停，锁忙待落盘也禁止写入，展示 pause.id、增删改和未知项。仅用当前核对编号恢复，批准和开工另行处理。缺失回调同批次可继续，切换、返工、送审前有 pendingEvidence 确认原操作已停止后请用户独立终端 task reconcile SLUG，取消不释放未结路径。归属冲突立即停写。异常查 doctor --task SLUG。
- 全部停写 编号 命中时 effectiveStopLevel=all-files，含队列中的限制，连文稿也停写。用户可在独立终端 task resume SLUG 选择仅改方案。REJECTED_REQUEST 先核对绑定再查 task status 取号。
- 每个阶段只用最新 requestId。批准、恢复、交付或有效操作失败后重新取号。重投只展示回执，组合指令部分成功时不得补开工。inputCoverage 与 guardCoverage 分开核对。
- 先审停写产品。sessionConstraints 同会话新建承接。新建查 doctor --check-create，交接查 bindingReadiness 后取新号。用户独立终端核对 task reconcile-stop --session ID。无归属结果用 task reconcile-result --record ID，保护受影响路径，禁止交接与交付，核对不代替恢复。
- viewer 与 bindingStatus 分开核对，旁观不交接。effectiveDraftFrozen 时禁止退回解冻。依 resumeOptions 逐项确认，先核对证据与外部变化。输入记录查 inputEvidence。
- 排查用 task status SLUG --session ID --read-only。refreshRequired 时核实后用默认状态查询刷新。designReview 未满足时旧批准不能开工，按最低修订重新提交并批准。
- 查询 task status SLUG --session ID 和 design show SLUG --session ID --read-only。任何拒绝均停下并说明原因。不得调用用户确认入口代答，不用模拟、代理、模板或口头转述代替用户。
- 依 answerableQuestions 先答必选题。仅执行当前版本及已选选项。需求变化退回 01，方案变化退回 02。待答、撤回、暂停、失效时不改业务文件。通过 Hook 直接处理用户明确回复，未生效时请用户在独立终端操作。
- 宿主可能未启用 Hook。仅在实测覆盖通道报告强制拦截。报告未核实的改动。设计通过不授权 Git 提交、推送、发布或部署。
<!-- FLOWNEO:END -->
