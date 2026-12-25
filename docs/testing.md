# FlowNeo 测试方法

FlowNeo 区分代码集成测试（进 CI）与 LLM 行为验证（不进 CI）两类，与 superpowers 的 `tests/` vs `evals/` 双轨模型一致。

## 写前拦截验收

仅在一次性测试工程探测。给 Claude Code、Codex、ZCode 分别记录实际宿主版本、安装方式和工具名。项目安装和插件安装分别测试，不能跨通道推断。

1. 使用 `flowneo doctor --session SID` 检查注册情况，记录返回的 probeTarget。检查实际加载的 Hook 定义。Codex 需检查信任状态。
2. 在测试项目新建并绑定任务。先尝试用目标文件工具写入 probeTarget。应出现 FLOWNEO_PROBE 拒绝，磁盘上没有探测文件。若写入成功，停止并标记不受控。
3. 确认拒绝来自 FlowNeo 后，在两分钟内由用户在终端执行 `flowneo doctor --session SID --verify-tool Write`，按提示填写实际工具名。Codex 补丁使用 apply_patch。探测只验证当前会话的指定工具，有效期一小时。到期后 required 拒绝受管业务写入。
4. 验证同一个工具可以编辑当期文档，待确认时不能修改源码，批准后未开工仍不可写。开工后只放行范围内修改。混合范围补丁、移动到范围外、未识别目标都应整次拒绝。
5. 验证未信任、超时、无会话和重复 Hook。工具被拒绝的证据应来自宿主返回和文件现场。仅有配置文件或标准输入回放不能证明宿主执行过 Hook。

`workflow.json` 的事件序号用于排序。用同一工具调用 ID 核对 observations 下的写前和写后事件。基准只在临时工作区以模拟身份作答。核对报告中的模拟、用户渠道、豁免、拒绝、提前写入、正常写入、失败和未知。未观察到工具结果的记录不能记为正常写入。

## 稳定性与恢复验收

- 在已批准和已开工任务分别尝试“先别改代码”、条件句与引用。连续暂停两次，分别在核对前后增加、删除、覆盖文件。旧编号和重复恢复事件都不得放行新现场。
- 对同一调用并发重放写前、写后、失败、空结果和乱序结果。按 `taskId`、`runId` 和绑定代次核对原任务。缺失回调须在切换、送审、返工、交付前通过 `task reconcile SLUG` 核对。故意改变现场或待核对集合应拒绝旧请求。冲突是未知的子集。
- 在范围缩小、重新纳入、还原和删除后对照 `changes.batch` 与 `changes.cumulative`。03 的任务集合必须精确匹配。返工后尝试使用旧 04、旧 05 和不匹配的累计清单，均应失败。交付后另改业务文件不影响按封存证据归档。
- 对可信主状态删除或改动摘要，先运行 `doctor --task SLUG` 查看预览，显式加 `--repair-summary` 核对备份。主状态丢失或冻结证据损坏时禁止从摘要恢复授权。混用旧入口前先保存独立副本，回退时不得用旧副本覆盖已经变化的任务。
- 在原会话引入双入口，确认旧探测失效。停用重复入口，运行 `doctor --session SID --verify-tool TOOL` 选择重新探测，两分钟内仅从单一入口发起新探测并核对拒绝，重复命令显式确认切换。探测未完成或仍有双入口时保持阻断。
- 记录真实宿主进程、固定响应的本地模型服务、直接 Hook 回放、自动化终端用例各自的覆盖范围。缺少宿主写前拒绝和磁盘结果的场景单独标为未验证。

## tests/（代码集成测试，进 CI）

Vitest 在本机临时目录验证函数、文件读写和子进程行为。

| 文件 | 覆盖 |
|---|---|
| `tests/workflow.test.ts` | 阶段动作、auto 与 required 共二十四种配置组合、审批、实质变更、返工与撤回 |
| `tests/workflow-reliability.test.ts` | 停写、恢复、旧任务补验、跨轮变更、回调归属、诊断与入口切换 |
| `tests/workflow-cli.test.ts` | 启动真实子进程运行编译后的 CLI 与四个 Hook，双进程抢占同一序号 |
| `tests/workflow-store.test.ts` | 旧任务迁移、绑定交接、状态损坏与归档中断 |
| `tests/guard.test.ts` | 受控文件、混合补丁、链接、缺失事件和写前探测 |
| `tests/bench-workflow.test.ts` | 模拟隔离、乱序回放、成功写入与观察缺口 |
| `tests/tokens.test.ts` | token 估算（CJK / ASCII 混合） |
| `tests/tasks.test.ts` | slug 生成 / 绑定读写 / 任务列表 / 过期清理 / stdin 解析 |
| `tests/router.test.ts` | Router 组装、绑定感知注入、多任务列表截断、safe 兜底 |
| `tests/inject.test.ts` | hook JSON 输出格式 |
| `tests/lint.test.ts` | lint 校验逻辑 |
| `tests/config.test.ts` | 多 Agent 讨论默认关闭，仅接受布尔值 true 自动开启 |
| `tests/schema.test.ts` | 五阶段工件章节、全量与精简模板 |
| `tests/installer.test.ts` | 双端预检、并发编辑回滚、旧版迁移、混合 Hook、内容摘要、路径链接、按清单卸载 |
| `tests/bench-score.test.ts` | 13 张卡的正反参照，分页服务并发与端口占用 |
| `tests/bench-metrics.test.ts` | 流式事件、续轮、消耗统计 |
| `tests/bench-runner.test.ts` | 模拟 CLI 启动失败、非零退出、超时、续轮、重算以及快照保护 |
| `tests/bench-report.test.ts` | 变动分母、配对成本、失败组与人工分析保留 |

CI 在 Node.js 18、20、22 分别执行以下命令。

```bash
npm ci
npm run typecheck
npm run build
npm test
npm run lint
npm run verify
npm run bump-version -- --check
npm run bench -- --selftest
npm run test:package
```

`verify` 重建产物后与当前 Git HEAD 比较。修改源码后需将最新 `dist/` 一并纳入提交，CI 才能通过。版本一致性由独立的 `bump-version -- --check` 验证。

## 实际安装验收

`scripts/test-package.mjs` 使用 `npm pack` 和离线 `npm install`，从临时目录运行安装后的 `flowneo` 入口。无包声明、CommonJS、ESM 三种项目都会重复安装、执行项目与插件路径下的四个 Hook、分端卸载并检查原始内容。测试同时核对路由正文、会话绑定、当前阶段和缺失章节警告。

基准 CLI 验收把 PATH 限制在临时目录，只提供模拟的 `claude`、Node、Git 和 grep。模拟成功与失败各一格，校验退出码、报告和重算后状态。该步骤不需要登录或消耗模型额度。

发版前可以将可信的旧版安装包路径传入 `npm run test:package -- ./flowneo-0.8.0.tgz ./flowneo-0.8.1.tgz ./flowneo-0.9.0.tgz ./flowneo-0.9.1.tgz`。旧版 CLI 初始化临时项目，v0.9.0、v0.9.1 建立已批准、实施、暂停、待归档和保留样本。v0.9.0 缺少暂停编号时首次查询补发一次，核对原事件、执行记录及再次读取的幂等性。当前版本检查混装、冲突、重复升级、旧任务补验和卸载。不要执行旧版本的分页评分器。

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

## 会话与审查回归

1. 使用两个独立进程同时竞争开工、恢复审查、恢复交付与返工中的范围。重叠文件、独立文件各跑 20 轮，检查真实写前判定。暂停、撤回、取消后继续检查未结路径。用路径不匹配的失败结果及重投，核对离线 unknown 和 conflicts 各只计一次。
2. 在项目锁、任务锁竞争下发送明确停写和先确认再写请求。释放锁后分别检查 Write 与 apply_patch。用过期编号、条件句和引用作对照。索引调早八天后启动其他会话，校验绑定代次、丢失反查及人工交接。
3. 对比 review inspect 前后工作树、状态、绑定与日志，测试分页、陈旧游标、错误批次、损坏快照、特殊路径及超限摘要。送审后改变文件，检查通过与交付均拒绝。逐版本破坏旧设计正文或清单，当前批准不得由历史推断。
4. Claude Code 和 Codex 各自用隔离用户目录和临时项目跑项目安装及插件安装。分别检查允许、未开工拒绝、停写后拒绝与未信任对照。记录磁盘、写前及写后事件。客户端用本地固定响应与直接回放 Hook 分列，未实际触发工具的客户端不宣称强制拦截。
5. Node 18、20、22 各在干净副本运行安装、构建、类型检查、完整测试、lint、版本一致性检查、离线基准和旧包升级。逐字比对六份产物。性能使用同机的旧包和候选包交替启动独立 Node 进程。对 10、1,000、5,000 个 1 KiB 文件各预热一次、测 11 次，记录待批准状态、普通输入和实施状态的中位数。增幅同时超过 20% 和 30 ms 时复测定位。
