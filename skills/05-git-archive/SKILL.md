---
name: flowneo-git-archive
description: FlowNeo 阶段五交付与可恢复归档。核对经历的阶段，按当前任务策略保留成果、等待选择或迁移快照。
---

# 阶段五：交付归档

1. 读取 task status SLUG --session ID。delivering 时根据实际经过的阶段填写 05-archive-summary.md。列出设计或审查豁免、未覆盖的宿主能力和验证限制。
2. 按 Router 执行 task finish SLUG。archived 即交付并归档，retained 表示留存。archive_pending 时展示结果并请用户单独回复「归档 编号」或「保留 编号」。没有回答就停等。
3. 稍后归档由用户在独立终端执行 archive move SLUG。中断时用 archive recover SLUG。历史和绑定由程序维护，不执行手工移动或删除。
4. Git 提交、推送、发布及部署须有用户的单独授权。

## 05-archive-summary.md 模板

# 交付归档：<任务名>

## 功能总结
## 变更文件清单
## 核心实现复盘
## 遗留问题与迭代建议
## 工件索引
- 本任务 01~05 全部工件路径

## 完成条件

明确告知用户实际交付状态、快照位置或待选项。
