# FlowNeo

[![npm version](https://img.shields.io/npm/v/flowneo.svg)](https://www.npmjs.com/package/flowneo) [![GitHub](https://img.shields.io/badge/GitHub-wlddhj/flowneo-blue?logo=github)](https://github.com/wlddhj/flowneo)

> AI 编码助手什么都会写，唯独不问你「需求确认了吗」。
> FlowNeo 把工程纪律装进插件：**需求先探索、设计先确认、编码有落痕、审查有记录、归档永不覆盖。**

轻量跨平台工程工作流插件，原生兼容 **Claude Code**、**OpenAI Codex** 与 **ZCode**，Superpowers 的精简平替。117 格真实会话基准背书，结论含证伪——我们用数据说话，包括对自己不利的数据。

## 为什么是 FlowNeo

| AI 编码的日常 | FlowNeo 的回答 |
|---|---|
| 需求没说清就开写，返工到天亮 | **设计确认**。技能要求 02 方案落盘后列出问题、等待确认并记录结论。当前 Hook 只作提醒，无法阻止提前编码 |
| 「它刚才改了什么？」 | **五阶段工件**：需求 / 设计 / 编码记录 / 审查报告 / 归档总结全程落痕，`.flow-neo/history/` 永不覆盖 |
| 小改一行也要走全流程 | **按需求信号分流**。轻任务可跳过文档，重任务按五阶段处理。会话提醒仍有少量开销 |
| 多个任务改着改着串了 | **会话级绑定**：多任务并行互不干扰，`任务列表` / `继续 <名称>` 断点续作 |
| 工作流插件只会讲故事 | **可复现基准**：三臂对照 + 隐藏检查点 + good/bad 参照评分，报告含证伪结论（详见下文数据） |

## 核心亮点

- **多 Agent 讨论**让独立代理直接交流、质疑提案和复核修订稿。可单独只读讨论，也可在重任务的需求探索结束时运行。
- **五阶段闭环**：需求探索 → 结构化四阶设计（全量/精简档位自适应）→ 确认门禁 → 分任务编码 → 自查审查 → 交付归档，每步可回溯
- **三端零冗余**：CC + Codex + ZCode 共用一套产物（ZCode 走 CC 兼容层），无多平台拷贝
- **精简常驻**：Router ≤1.5K token + 每轮轻提醒，懒加载与轻重分流压低消耗
- **工程自检内建**：`flowneo lint` 校验结构 / Router 上限 / 双端同步 / manifest 一致性，CI 可挂
- **零运行时依赖**：TypeScript 单文件产物，五组配置开关（含跳阶段快速通道）

## 安装

npm 方式（推荐）：

```bash
npx flowneo init --all --project    # 或 --claude / --codex 单端安装
npx flowneo remove --all --project  # 安全卸载
```

项目级安装需要 Node.js 18 或更高版本。支持 `--claude`、`--codex`、`--all` 三选一，默认安装两端。传入 `--user`、未知参数或多个目标会直接退出。

- `init` 先检查两端目标。遇到损坏的 Claude 设置、文件冲突或路径链接会说明位置并停止。项目 Hook 在自己的目录声明 ESM，兼容无 `package.json`、CommonJS 与 ESM 项目。
- 保留 `.flow-neo/install/` 下的安装清单。卸载按清单和内容摘要清理文件，保留改过的文件、其他技能、混合 Hook 中的其他命令、项目配置与任务历史。
- 从旧版升级时先用新版本执行一次 `init`。可识别 npm 已发布的 v0.4.0、v0.4.1、v0.5.0、v0.6.0、v0.7.2、v0.7.3 和本地 v0.8.0 安装。旧版文件和注册信息完整匹配时会建立清单。若缺少清单，直接 `remove` 会跳过该端。遇到自定义文件冲突时先核对差异，避免丢失本地改动。

Claude Code marketplace：

```bash
claude plugin marketplace add wlddhj/flowneo
claude plugin install flowneo@flowneo-marketplace
```

Codex marketplace：

```bash
codex plugin marketplace add wlddhj/flowneo
codex plugin install flowneo@flowneo-marketplace
# 或本地目录安装：codex plugin add <本仓库路径>
```

ZCode（走 Claude Code 兼容层，v0.5.0+ 实测可用）：

```text
设置 → 插件 → 创建 → 添加插件市场 → wlddhj/flowneo → 个人分段安装 FlowNeo
# 安装后新建 session 生效（Hook 配置按 session 快照）
```

> 注：marketplace 安装与项目级 init 二选一，双装会双重注入。

## 快速开始

安装后任意会话中：

- **轻任务**（改 Bug / 改配置 / 补注释 / 单点修复，不新增文件）：直接说需求，FlowNeo 走轻量流——零文件、不留任何痕迹
- **重任务**（新功能 / 命令 / 接口 / 模块重构 / 明言多文件）：说「新任务 <名称>」，FlowNeo 引导走五阶段；**按需求信号判定，不预判文件数，拿不准判重**
- 编码中对实现层的已知限度取舍，写 `flowneo-shortcut: <限制>, <何时升级>` 注释（阶段四审查收割核对）

**多任务并行**：不同会话可各自推进不同任务（会话级绑定互不干扰）：

```
任务列表              # 查看所有进行中任务及阶段
继续 <名称或slug>     # 切换/恢复某任务，从断点续作
```

## 多 Agent 讨论

在当前会话中调用 [flowneo-multi-agent-discussion](./skills/flowneo-multi-agent-discussion/SKILL.md)。例如，先把一个决策交给不同角色核对。

```text
$flowneo-multi-agent-discussion 管理员切换租户后，登录续期应该保留哪个租户？
请架构师、后端和前端直接交换意见，引用现有代码，最多讨论两轮。只讨论，不改文件。
```

也可以直接说「多 Agent 讨论」。独立讨论不创建任务，不改变当前会话的绑定和进度。要把结论带入开发，可以这样发起任务。

```text
新任务 租户切换后保留操作租户。请在需求探索后组织多 Agent 讨论，再给我设计方案。
```

1. 主 Agent 默认邀请架构师、后端、前端。第一轮由架构师提案，评审者查证、质疑并直接对齐共同问题。
2. 第二轮复核修订稿。仍有关键分歧且有新证据时，才开第三轮。每轮报告实际通信方式、意见变化和证据。
3. 在重任务中，主 Agent 把摘要写入 `01-need-explore.md` 的「多 Agent 讨论」节。阶段二将未决问题交给用户确认。代理共识不会自动批准设计。启用 `skipDesign` 时仍可在 01 讨论，编码以 01 的范围和用户裁决为准。

要**自动开启讨论**，在项目 `.flow-neo/config/plugin.config.json` 的现有 `stages` 对象中加入 `"multiAgentDiscussion": true`，仅对新重任务生效。默认关闭，用户可单次指定「跳过讨论」。升级时 `init` 保留已有配置，缺少该字段时仍可手动发起。开启后会增加代理调用和等待时间。

讨论依赖当前会话的子代理和消息工具。无法直连时会标明由主持人转达，无法派发时会说明未开展多 Agent 讨论。不会把单人意见写成多人共识。

## 五阶段工作流（重任务）

1. 需求探索 → 2. 结构化四阶设计（**设计档位：全量/精简按任务类型自适应**——需求规格 / 功能设计 / 架构数据或技术要点 / 任务拆解）→ **用户确认门禁**（02 落盘后停等，统一输出待确认问题清单，用户全部确认并落痕「确认记录」后才进编码；skipDesign 快速通道豁免）→ 3. 分任务编码 → 4. 代码自查 → 5. 交付归档

每任务独立 `.flow-neo/tasks/<slug>/` 目录（status.md + 01～05 工件），会话级绑定 `.flow-neo/sessions/<session-id>.md` 支持多任务并行，交付后迁移 `.flow-neo/history/` 形成永不覆盖的版本快照。CC 端还有 PostToolUse 工件校验：写 01～05 工件缺章节时自动提醒（仅警告不阻断）。

### 设计档位（全量 / 精简）

01 需求探索末尾按信号判定档位（涉及数据表/对外接口/跨模块依赖 → 全量；纯逻辑/算法/UI/重构/脚本 → 精简），用户可显式覆盖；02 按档执行：

- **全量档**：四阶完整（需求规格 / 功能设计 / 架构数据设计 / 任务拆解）
- **精简档**：第三阶降为「技术要点」（关键决策 / 风险与应对 / 复杂度要点），其余三阶不变

## 基准数据（可复现）

基于真实 headless 会话的三臂对照基准（13 任务卡 × 隐藏检查点 × good/bad 参照评分），方法论与逐格数据全部公开：

| 结论 | 数据 |
|---|---|
| 工件文件数 | 调整分流后，30/30 格重任务有六份文件。其中 15 格首段已有业务 JS 写入，文件齐全无法证明已获确认 |
| 检查点命中 | 首轮三组各命中 202/216（93.5%）。分流调整后重任务命中 187/192，期间也修改了缓存任务说明 |
| GLM-5.3 成本 | 重任务均价相对旧分流增加 43.3%（$1.25749 → $1.80205）。首轮轻任务相对基线增加 10.1% |
| GLM-5.3-Flash | 重任务命中从 176/192 到 178/192，均价从 $0.40558 到 $1.95835，约为同批基线的 4.83 倍 |

详见[首轮 117 格](./benchmarks/results/2026-11-20-bench.md)、[分流对照](./benchmarks/results/2026-11-20-router-ab.md)、[Flash 对照](./benchmarks/results/2026-11-20-flash-guardrail.md)和[复现说明](./benchmarks/README.md)。成本为 CLI 上报的估算值。以上是历史会话数据，v0.8.1 校正了统计口径。

## 与 Superpowers 的差异

| 维度 | Superpowers | FlowNeo |
|---|---|---|
| 持续注入 | 重注入，常驻高 | 精简 Router ≤1.5K + 每轮轻提醒 |
| 任务分流 | 一刀切全流程 | 轻重双流，轻任务零文档 |
| 设计 | 规格与设计分离 | 四阶递进单文档 + 全量/精简档位 |
| 设计确认 | 设计定即开工 | 02 落盘停等确认，清单全亮 + 确认记录落痕守门 |
| 多任务 | 单活跃任务 | 多任务并行 + 会话级绑定 |
| 工件校验 | 无 | PostToolUse 章节校验（仅 CC 端） |
| 可配置化 | 规则臃肿难改 | 五组配置开关（含跳阶段） |
| 技术栈 | bash hooks + 多平台垫片 | TypeScript 零依赖单文件 |
| 平台 | 多平台兼容冗余 | CC + Codex + ZCode 三端（ZCode 复用 CC 兼容层，零结构冗余） |
| 基准验证 | 无公开数据 | 三份可复现基准报告（117 格首测 / 分流 A/B / 护栏证伪） |

## 配置

`.flow-neo/config/plugin.config.json`（`flowneo init` 自动生成）五组字段：

| 字段 | 默认值 | 状态 |
|---|---|---|
| `reminders.perTurn` | `true` | 已生效——每轮轻提醒开关 |
| `archive.strategy` | `"prompt"` | 已生效——05 归档技能按策略切换（auto 直接迁移 / manual 仅留工件 / prompt 询问确认） |
| `lint.routerLimit` | `1500` | 已生效——`flowneo lint` 实读 Router token 上限 |
| `schema.strictness` | `"loose"` | 已生效——PostToolUse 校验警告分级（strict 话术升级） |
| `stages.skipDesign` / `skipReview` | `false` | 已生效——Router/技能话术感知跳阶段（与设计档位正交：skipDesign 整段跳过 02；档位是 02 内部裁剪） |
| `stages.multiAgentDiscussion` | `false` | 布尔值 `true` 让新重任务在阶段一收尾时自动讨论一次。轻任务和后续阶段不会自动调用 |

## 文档

- [技术方案 v2.4](./docs/FlowNeo%20%E8%B7%A8%E5%B9%B3%E5%8F%B0AI%E7%BC%96%E7%A0%81%E6%8F%92%E4%BB%B6%E5%AE%8C%E6%95%B4%E6%8A%80%E6%9C%AF%E6%96%B9%E6%A1%88%EF%BC%88Claude%20Code%20_%20Codex%20%E9%80%9A%E7%94%A8%E3%80%81Superpowers%E7%B2%BE%E7%AE%80%E5%A2%9E%E5%BC%BA%E7%89%88%EF%BC%89.md)
- [测试方法](./docs/testing.md)
- [移植到新平台 checklist](./docs/porting-to-a-new-harness.md)
- [发布说明](./RELEASE-NOTES.md)

## 工程自检（贡献者）

```bash
npm run typecheck                       # 插件、基准程序和测试
npm test                                # 离线回归
npm run lint                            # 插件结构、Router 上限、双端同步、manifest URI
npm run bump-version -- --check          # 五处版本一致性
npm run test:package                    # 离线打包、安装、执行 Hook、卸载与基准 CLI 验收
npm run bench -- --selftest             # 基准评分器参照自检（good 必过 / bad 必抓，无 API 消耗）
npm run bench -- --run --stamp my-run   # 调用真实模型，会产生费用，详见 benchmarks/README.md
```

## 许可证

MIT，见 [LICENSE](./LICENSE)。
