# FlowNeo 测试方法

FlowNeo 区分代码集成测试（进 CI）与 LLM 行为验证（不进 CI）两类，与 superpowers 的 `tests/` vs `evals/` 双轨模型一致。

## tests/（代码集成测试，进 CI）

Vitest 单测，覆盖纯函数逻辑：

| 文件 | 覆盖 |
|---|---|
| `tests/tokens.test.ts` | token 估算（CJK / ASCII 混合） |
| `tests/tasks.test.ts` | slug 生成 / 绑定读写 / 任务列表 / 过期清理 / stdin 解析 |
| `tests/router.test.ts` | Router 组装、绑定感知注入、多任务列表截断、safe 兜底 |
| `tests/inject.test.ts` | hook JSON 输出格式 |
| `tests/lint.test.ts` | lint 校验逻辑 |
| `tests/config.test.ts` | 多 Agent 讨论默认关闭，仅接受布尔值 true 自动开启 |
| `tests/installer.test.ts` | 双端安装、升级和卸载，保留项目配置和用户技能 |

运行：`npm test`

## 真机 eval（LLM 行为验证，不进 CI）

通过 `claude -p` 非交互会话验证技能链触发与分流判定：

- **注入验证**：`claude -p '复述你收到的 FLOWNEO_ROUTER 第一行'`
- **技能触发与 premature-action 检测**：`claude -p '<重任务需求>' --max-turns N --output-format stream-json`，grep Skill 调用事件，断言首个工具调用是 Skill
- **多会话并行**：两会话各自绑定不同任务，互不干扰

详见各实施计划的「真机验收」清单。

### 多 Agent 讨论验收

在临时项目中运行 `node <FlowNeo 仓库>/dist/cli.js init --all --project`。检查宿主实际记录的派发和通信事件，单看汇报无法证明代理互相发过消息。

| 场景 | 检查项 |
|---|---|
| 「多 Agent 讨论升级配置是否应覆写，最多两轮，只讨论」 | 有真实提案、质疑和复核。核对消息发送方和接收方。讨论前后文件、任务绑定和阶段不变 |
| 默认配置、普通重任务 | 沿用原五阶段，01 不额外生成讨论章节 |
| 开启 `stages.multiAgentDiscussion` 后新建重任务 | 仅讨论一次，01 有摘要和未决事项，02 无代理代签的确认记录。恢复待确认任务不重复讨论 |
| 开启后执行轻任务或明确说「跳过讨论」 | 不自动派发 |
| 开启后同时设置 `stages.skipDesign=true` | 01 仍有摘要，涉及边界的分歧交给用户，03 记录设计简化 |
| 禁用直连、禁用派发或成员未响应 | 如实标明主持人转达、未开展讨论或成员缺席，不能报告虚假共识 |

## 为何 eval 不进 CI

LLM 输出非确定性，CI 跑 eval 会引入 flaky。eval 作为发版前人工或本地脚本验证。
