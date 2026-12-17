---
name: flowneo-need-explore
description: FlowNeo 阶段一·需求探索与任务创建。新建重任务时使用，绑定会话、澄清需求，按需组织多 Agent 讨论，产出 01-need-explore.md。独立讨论不建任务。
---

# 阶段一：需求探索（含任务创建）

目标：创建任务、澄清模糊需求、锁定需求边界、排除无效诉求，杜绝开发中途改需求、漏需求。

```
NO REQUIREMENT LEFT AMBIGUOUS — CLARIFY OR MARK ASSUMPTION BEFORE PROCEEDING
```

## 执行步骤

1. **创建任务**（已存在本会话绑定的任务则跳过本步，直接从步骤 2 开始）：
   - 与用户确认任务名；slug 优先用任务的英文短横线名（如 user-center），用户未提供则由任务名清洗生成（空格/斜杠→`-`；与 .flow-neo/tasks/ 既有目录冲突时追加 -2、-3）
   - 创建 `.flow-neo/tasks/<slug>/status.md`：`task: <任务名>`、`slug: <slug>`、`stage: 1`、`artifacts: []`、`updated: <当前时间>` 五字段
   - 写本会话绑定：从注入的 `<FLOWNEO_SESSION>` 块读 `session_id`，写入 `.flow-neo/sessions/<session_id>.md` 内容 `task: <slug>`；session_id 为 `unknown` 时跳过此步（无绑定机制的环境仍可走任务流程，仅失去多会话隔离）
2. 拆解用户原始需求，提炼核心开发目标
3. 逐项明确：需求边界与不做事项、运行环境与兼容要求、验收标准
4. 存在模糊点时一次性列出全部疑问向用户确认（禁止拆成多轮）；无法确认的给出假设并显式标注
5. **设计档位判定**：按判定信号选档——涉及数据表/对外接口/跨模块依赖 → `全量`；纯逻辑/算法/UI 交互/重构/脚本 → `精简`；判定理由一句话。用户显式指定档位时以用户为准并注明「用户指定」
6. 按需**组织多 Agent 讨论**。用户明确要求多 Agent 讨论，或项目 `.flow-neo/config/plugin.config.json` 中 `stages.multiAgentDiscussion` 为布尔值 `true` 时，把上述目标、边界与验收标准交给 `flowneo-multi-agent-discussion`。用户要求跳过时不调用。已有同一任务、同一议题的讨论摘要就沿用，除非用户要求重议。
   - 由主 Agent 在本任务 01 末尾加可选章节「## 多 Agent 讨论」，记录实际参与者、通信方式、逐轮变化与依据、建议和未决问题。能力不足时按实际情况记录。未触发不写此节。
   - 未决问题留给设计阶段裁决。若跳过设计，影响需求边界或验收的分歧须在进入编码前交给用户裁决。讨论不扩大原任务范围。
7. 按下方模板写入 `.flow-neo/tasks/<slug>/01-need-explore.md`
8. 更新本任务 status.md，artifacts 追加 01-need-explore.md。若 `stages.skipDesign=true`，设 stage 为 3 并调用 flowneo-task-execute，否则设为 2 并调用 flowneo-design-plan。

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
- 档位：<全量 | 精简>
- 理由：<判定信号一句话；用户指定时注明>

## 待确认问题与结论
- Q：<问题> → A：<结论 或 【假设】>

## 完成条件

status.md 已按配置推进至阶段 2 或 3，边界与验收标准已经用户确认或标注假设。
