---
name: flowneo-need-explore
description: FlowNeo 需求探索与任务创建。识别重任务、记录边界与验收，按本任务策略进入设计或申请免设计开工。
---

# 阶段一：需求探索（含任务创建）

创建编号在项目内唯一。中断后查 doctor 的 creations，原会话按原参数与原编号重试，冲突时保留现场。

先核对 requireDesign、designReview 与 effectiveStopLevel。用户要求先审时，即使免设计配置已启用，也必须进入 02。全文件停写期间先保持文稿冻结。

新建前用 doctor --session ID 查 sessionConstraints。同会话新建承接原有限制，核对生效状态后再写 01。不要为已有任务领取未关联限制。

目标：创建任务、澄清模糊需求、锁定需求边界、排除无效诉求，杜绝开发中途改需求、漏需求。

```
NO REQUIREMENT LEFT AMBIGUOUS — CLARIFY OR MARK ASSUMPTION BEFORE PROCEEDING
```

创建前分别检查 viewer、bindingStatus 和 inputEvidence。旁观或其他会话不表示索引损坏，未观测同版输入时提示独立终端操作。

先审登记后，建任务前禁止写产品。遇到 creationRecovery，原样重试已知创建参数或由用户在独立终端核对 task recover-create SLUG --session ID。禁止按同名另建替代任务。

## 执行步骤

1. 按 Router 选择固定 CLI 入口。已有绑定先 task status SLUG --session ID。新建执行 task new NAME --session ID --action-id 唯一值，重试沿用原参数。切换前核对原任务的 pendingEvidence 和暂停原因，核对 inputCoverage 和 guardCoverage。会话停写待定时由用户独立终端 task reconcile-stop --session ID。未核实项交用户处理。用户要求先看设计时追加 --design。记录返回的 slug、taskId、seq，后续修改带对应参数。禁止手工创建绑定或状态文件。
2. 拆解用户原始需求，提炼核心开发目标
3. 逐项明确：需求边界与不做事项、运行环境与兼容要求、验收标准
4. 存在模糊点时一次性列出全部疑问向用户确认（禁止拆成多轮）；无法确认的给出假设并显式标注
5. **设计档位判定**：按判定信号选档——涉及数据表/对外接口/跨模块依赖 → `全量`；纯逻辑/算法/UI 交互/重构/脚本 → `精简`；判定理由一句话。用户显式指定档位时以用户为准并注明「用户指定」
6. 按需**组织多 Agent 讨论**。用户明确要求多 Agent 讨论，或项目 `.flow-neo/config/plugin.config.json` 中 `stages.multiAgentDiscussion` 为布尔值 `true` 时，把上述目标、边界与验收标准交给 `flowneo-multi-agent-discussion`。用户要求跳过时不调用。已有同一任务、同一议题的讨论摘要就沿用，除非用户要求重议。
   - 由主 Agent 在本任务 01 末尾加可选章节「## 多 Agent 讨论」，记录实际参与者、通信方式、逐轮变化与依据、建议和未决问题。能力不足时按实际情况记录。未触发不写此节。
   - 未决问题留给设计阶段裁决。若跳过设计，影响需求边界或验收的分歧须在进入编码前交给用户裁决。讨论不扩大原任务范围。
7. 将各项写到任务目录的 01-need-explore.md，验收每项在行首、列表项或表格首列定义唯一 A1、A2 等编号及具体内容。普通引用、注释和代码示例不算定义。完成 01 或免设计开工时校验。档位单独写一行「档位：全量」或「档位：精简」。
8. 正常执行 task finish SLUG 进入 draft，调用 flowneo-design-plan。若用户要求先审阅、有阻塞分歧或不确定，始终选此路径。
9. 仅 policy.designMode=waiver 且用户明确要求实施时，可在 01 末尾按设计技能格式写入文件范围和任务清单，questions 必须为空。展示范围和 requestId，请用户回复「开工 编号」。在状态进入 implementing 前停等，批准来源记作配置豁免。

## 01-need-explore.md 模板

# 需求探索纪要：<任务名>

## 用户原始需求
<原文摘录>

## 核心开发目标
- <目标>

## 需求边界与不做事项
- 边界：
- 不做：

## 运行环境与兼容要求
- <环境/版本/兼容>

## 验收标准
- <可验证条目>

## 设计档位
档位：<全量 | 精简>
- 理由：<判定信号一句话；用户指定时注明>

## 待确认问题与结论
- Q：<问题> → A：<结论 或 【假设】>

## 完成条件

读取命令结果。进入 draft 后继续设计，进入 implementing 后先复核 canImplement。其他情况说明当前断点。

新建前用 doctor --check-create --session SID 核对创建依赖。普通文件仅占名称。历史、暂存或在途异常按 creationHealth.issues 核对原件和影响范围，勿清理或改写。
