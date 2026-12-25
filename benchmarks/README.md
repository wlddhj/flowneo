# FlowNeo 基准测试

量化验证「有无 FlowNeo 工作流」对交付质量的影响。方法论参照 ponytail benchmarks（真实 headless 会话、多臂对照含排伪臂、good/bad 参照验证评分器、工作区保留支持离线重算），指标围绕 FlowNeo 的**质量主张**设计。

## 臂

| 臂 | 注入方式 | 说明 |
|---|---|---|
| `baseline` | 无 | 裸 Claude Code，公平基线 |
| `flowneo` | `--plugin-dir` 本仓库 | 完整 FlowNeo（Router 注入 + 五阶段技能） |
| `verbal` | `--append-system-prompt` | 排伪臂：一句话「先分析需求并形成设计方案，再编码实现，编码完成后自查审查再交付」——若一句话就能达到 FlowNeo 效果，基准应如实显示 |

## 隔离（防基线污染）

每格使用独立的 Git 工作区，先建在系统临时目录，跑完后保存到 `~/.flowneo/benchmarks/runs/<stamp>/<任务>/<臂>-<轮次>/workspace/`。这样可以避免 IDE 将测试仓库识别为项目的 Git 根目录。

- `--setting-sources project,local`（不加载 user 级全局插件）
- `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1` / `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`（不加载任何 CLAUDE.md/AGENTS.md 与自动记忆）
- flowneo 臂才带 `--plugin-dir`；种子自动补 CJS `package.json`（防外层 ESM 配置波及 require）
- baseline 和 verbal 两个对照臂的会话流若出现 FlowNeo 字样，该格标为错误。这个检查可能误判模型主动提到插件名的情况。
- 分页探测在独立进程内把被测 HTTP 服务绑定到 `127.0.0.1` 的动态端口，等到开始监听后再请求。旧任务中写死的端口也会被替换。测试不会按端口查找或结束进程。

## 任务卡

13 张（10 重 + 3 轻），每张含：brief（工单口吻，不显式罗列全部需求点）、seed（种子工作区）、hiddenChecks（heavy 6~8 / light 2~3，合计 72）、good/bad 参照。

重任务要求抽出模块或补验证脚本。工件数只统计同一个任务目录中 01 至 05 与 status.md 的文件数量，上限为 6。它无法验证文档质量、确认记录或执行顺序。

先统计交付时的 Git 增删行数，再在一次性副本上执行检查，避免评分产生的文件污染原始工作区。排除 `.flow-neo/`，将 `test.js`、`*.test.*`、`*.spec.*` 和测试目录等单列为 testLoc，其余计入 srcLoc。

## 用法

```bash
npm run bench -- --selftest                      # 评分器与隔离断言（无 API，先跑这个）
npm run bench -- --dry --task cli-subcommand --arm flowneo   # 单格干跑：打印隔离参数/命令
npm run bench -- --run --runs 3 --workers 4 --stamp sample   # 真实模型，会产生费用
npm run bench -- --rescore --stamp sample        # 离线重算成功格（不调 API）
npm run bench -- --report --stamp sample         # 重新生成报告
```

`--run` 先执行自测，通过后才会调用本机配置的 Claude CLI。它启用 `bypassPermissions`，临时目录只用于隔离项目文件。请在可丢弃的独立环境中运行真实模型，离线重算也只应处理可信工作区。

同一批次会跳过已有结果，包含既有失败记录。更换模型、升级插件、改变任务定义、重试失败格或遇到不完整记录时使用新的 `--stamp`。每格的 `meta.json` 记录插件版本、任务摘要、指定模型和每段的退出码、超时及结束事件。每段会话必须正常退出且返回成功的 result 事件。超时、工具启动异常、缺少结果、续轮失败或达到上限后仍等待确认均计为失败。批次含失败格时 `--run` 以非零状态退出。

## 停等确认驱动

各臂在 headless 下检测到 `AskUserQuestion` 或停等短语时，通过 `--resume` 注入「确认」或「迁移至 history」。最多续轮 3 次，费用计入相应臂。续轮只是模拟回复。

## 结果

原始工作区、会话流、评分和 `summary.json` 保存在 `~/.flowneo/benchmarks/runs/<stamp>/`。`--run`、`--rescore` 和 `--report` 共用这个目录。同一用户的多个项目副本请使用不同的 `--stamp` 区分批次。若需重用旧数据，请将对应的 `benchmarks/runs/<stamp>/` 整个批次移到新位置。

Markdown 报告仍写入项目内的 `benchmarks/results/`。删除原始批次不影响已生成的报告，但无法再离线重算或重新生成该批次的报告。

报告按成功格的命中数和检查点总数计算命中率，失败格单列。每格成本按所有会话段的 `total_cost_usd` 求和。比较不同实验臂的成本时，仅在同档成功格按任务与轮次配对且基线均值大于零时展示倍数。失败格仍有可能产生费用。

`--rescore` 保留失败记录，已有成功格必须有完整的会话流才能重算。重算后执行 `--report` 更新表格，已有「分析与局限」章节会保留，请核对人工结论是否仍适用。2026-11-20 的历史报告已从留存 Git 暂存区校正行数，原始运行记录未改动。

## 能与不能（照 ponytail 的诚实原则）

- 能：显示工作流约束下漏需求率/工件完备性/返工代理的臂间差异，及 token/时长/成本代价；轻任务开销如实呈现；结果可能是「FlowNeo 不划算」——基准设计为可证伪
- 不能：13 张卡不覆盖所有任务类型；隐藏检查点是需求命中下界而非质量上界；无 LLM 盲评（二期）；单模型单机运行，方差只在 3 轮内估计
