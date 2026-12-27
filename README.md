# FlowNeo

[![npm version](https://img.shields.io/npm/v/flowneo.svg)](https://www.npmjs.com/package/flowneo) [![GitHub](https://img.shields.io/badge/GitHub-wlddhj/flowneo-blue?logo=github)](https://github.com/wlddhj/flowneo)

> AI 编码助手什么都会写，唯独不问你「需求确认了吗」。
> FlowNeo 把工程纪律装进插件：**需求先探索、设计先确认、编码有落痕、审查有记录、归档永不覆盖。**

轻量跨平台工程工作流插件，原生兼容 **Claude Code**、**OpenAI Codex** 与 **ZCode**，Superpowers 的精简平替。117 格真实会话基准背书，结论含证伪——我们用数据说话，包括对自己不利的数据。

## 为什么是 FlowNeo

| AI 编码的日常 | FlowNeo 的回答 |
|---|---|
| 需求没说清就开写，返工到天亮 | **设计确认**。提交快照后等待用户批准与开工。受支持的工具由写前 Hook 检查阶段和范围 |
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

首次通过 Codex Marketplace 安装 FlowNeo

```bash
codex plugin marketplace add wlddhj/flowneo
codex plugin add flowneo@flowneo-marketplace
```

如需从本地仓库安装，将第一条命令中的 `wlddhj/flowneo` 换成本地仓库的绝对路径。

ZCode（走 Claude Code 兼容层，v0.5.0+ 实测可用）：

```text
设置 → 插件 → 创建 → 添加插件市场 → wlddhj/flowneo → 个人分段安装 FlowNeo
# 安装后新建 session 生效（Hook 配置按 session 快照）
```

> 注：marketplace 安装与项目级 init 二选一，双装会双重注入。

### 更新 Codex 插件

通过上面的 GitHub Marketplace 安装后，在终端运行以下命令即可更新 FlowNeo 并检查版本，无需卸载或重新执行 `init`。

```bash
codex plugin marketplace upgrade flowneo-marketplace
codex plugin list --marketplace flowneo-marketplace
```

在 `flowneo@flowneo-marketplace` 这一行确认状态为 `installed, enabled`，版本号与目标版本一致。比如升级到 v0.9.10 后，`VERSION` 应显示 `0.9.10`。更新命令跟随市场配置的 Git 分支或标签，未固定版本时会获取最新提交。

更新后新建 Codex 会话。若桌面客户端仍显示旧版，请完全退出后重新打开。在 `/hooks` 中核对 FlowNeo 的 Hook 定义，确认来源和命令后再信任。

## 快速开始

安装后任意会话中：

- **轻任务**（改 Bug / 改配置 / 补注释 / 单点修复，不新增文件）：直接说需求，FlowNeo 走轻量流程，不创建五阶段工件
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

1. **需求探索**。01 列出范围和带 A 编号的验收项。用户明确要求先看方案时，本任务强制进入设计。
2. **提交与确认**。02 末尾用 [设计清单](./skills/02-design-plan/SKILL.md) 声明文件范围、选项和任务依赖。提交会冻结 01、02 正文和清单，返回当前请求编号。空模板和确认标题不能授权。
3. **开发**。只在 `implementing` 且 `canImplement=true` 时修改批准范围内的文件。03 登记当前 runId、变更清单和真实自测结果。
4. **审查**。通过后交付。代码缺陷退回 03 并重新测试，设计变动退回 02，需求变更退回 01。
5. **交付**。05 汇总成果和豁免，按项目策略等待归档选择、保留或迁移。提交、推送、发布与部署另需授权。

### 如何回复

示例编号 `8F02B331AC` 仅作演示，实际以最新卡片中的 requestId 为准。使用独立一条消息，避免带入引文、其他意图或条件。

| 你的回复 | 结果 |
|---|---|
| `Q1 选 B 8F02B331AC` | 保存部分答案并刷新请求编号 |
| `批准 8F02B331AC` | 所有问题均已回答后批准，等待开工 |
| `按推荐批准并开工 8F02B331AC` | 仅补齐允许采用推荐值的未答项，批准并检查开工条件 |
| `开工 031DFB2658` | 针对已批准的方案或符合条件的免设计任务开工 |
| `暂停 AA4D0D1723` | 保存断点并发出独立核对编号，也可直接说“先别改代码” |
| `全部停写 AA4D0D1723` | 用当前号冻结业务写入和 01 至 05 文稿，仍保留必要管理记录 |
| `恢复 21F4EDD9BA` | 仅解除这个编号对应的暂停原因，保留原阶段与其他限制 |
| `撤回 AA4D0D1723` | 停止后续受控写入，保留现场 |
| `归档 406812FE32` 或 `保留 406812FE32` | 仅在交付完成后处理归档选择 |

**绑定异常后请先核对任务。** 在已初始化的项目内，输入 Hook 拿到可信会话但找不到有效绑定时，会登记被拒绝的带号决定。恢复原索引后，旧号即使换一个投递编号重送也不会执行。只读查询显示 `REJECTED_REQUEST` 时，先核对 `doctor --session SID`，再运行 `task status SLUG --session SID` 取新号。用户重新决定后才能执行。过期号不消耗当前号。

**分步操作要重新取号。** 例如，批准后查看 `task status SLUG --session SID`，用返回的 `requestId` 单独开工。答题、批准、换绑、暂停、恢复、重新送审及归档决定都会换号。组合操作只完成批准时，等待阻塞解除，再使用当前号开工。已登记的有效号即使执行失败也会失效。单纯查询、过期回复不会消耗新号。

投递锁超时、同编号异文或回执损坏时，系统会为仍有效且未获预留的肯定操作号登记拒绝。已经预留的首次请求保留处理权。不要重送原指令。先核对实际阶段和回执，再刷新取号。如果提示“登记结果未能确认”，立即停手并检查管理目录和锁状态，不能假定已换号或已停写。

输入 Hook 收到可靠事件编号时，重复投递仅展示原回执和当前提示。首次结果为 `pending` 时先核实现场，程序不会后台补办。没有可靠事件编号时，操作号仍可防止重复授权，跨任务重复停写可能需要人工核对。回执只存摘要、目标和结果，暂不自动删除。

`allowedActions` 仅描述阶段规则。`executableActions` 结合现场、证据和绑定筛选，执行时会再次检查。`channels.hostInput` 表示绑定会话有输入观测记录，不能证明下一次输入一定送达。`terminalAction` 给出独立终端建议。未绑定文稿可在独立终端单独批准，开工前须明确绑定并重新取号。

`inputCoverage` 表示当前会话是否曾有可信的输入记录，`guardCoverage` 描述写前检查。两者不能相互替代。若回复后任务没有变化，先查看 `doctor --session SID`，由用户在独立终端按提示使用 `flowneo design approve SLUG`、`flowneo task start SLUG` 等命令。发布成功也不会自动补签任务。

未答、含糊回复和工具失败都会保留断点。01 或 02 除换行以外的变更会使旧批准失效。发现提前写入时先核对文件差异，确认保留现场后再恢复。已发出的外部操作可能仍在运行。

### 会话、输入和操作建议

- `viewer` 展示查询身份。`owner` 为任务登记的会话，`observer` 表示没有提供会话，`other-session` 表示来自其他会话，`unbound` 表示任务尚未绑定。旁观者不能继承实施权限。
- `bindingStatus` 单独表示任务所有者索引。健康绑定显示 `matched`。省略会话时出现 `OBSERVER` 或其他会话出现 `OTHER_SESSION` 时，可带原会话 ID 重新查询。出现 `missing`、`ambiguous`、`stale`、`invalid` 或 `switched` 时，用 `doctor --session SID --task SLUG` 核实候选和实际归属。
- `inputEvidence.status` 区分同版观测 `observed`、历史记录 `historical`、未观测 `unobserved` 和损坏 `invalid`。`channels.hostInput` 只在当前所有者绑定匹配且有同版观测时为真。记录仅说明曾收到输入，无法保证下一次投递。首次创建项目之前的输入可能没有观测记录。
- 长句中包含确认编号不会自动授权。核对目标任务和最新编号后，单独发送精确命令。未观察到同版入口时请在独立终端操作。只有 `state=implementing`、`runId` 存在且 `canImplement=true` 才能继续实施。

### 任务创建前的限制

“全部停写”“请全部停写”“所有文件都不要改”表示全文件停写。“方案先别动”暂停并冻结文稿。“先给我看方案，方案先别改”同时要求先审和冻结。带编号指令只匹配指定请求，过期号不会按无号指令重试。

在有项目配置、安装记录或运行标识的工作区，尚无任务且没有旧候选时，FlowNeo 会按会话保留明确的限制。要求先审后，本会话从登记成功起就不能写入产品文件。先阅读资料并显式新建，随后按阶段准备 01 和 02 文稿。全文件停写会立即拒绝本会话后续受控写入，其他会话不会因此占用或失去项目范围。没有可信会话、项目尚未启用或登记失败时，请立即人工停手，核对入口和管理目录。

1. 运行 `flowneo doctor --session SID` 查看 `sessionConstraints`。新任务明确使用同一会话创建时承接限制。重放原创建动作只核对原记录。中断后保留原参数和 `--action-id` 重试。
2. 若要保留限制，直接退出核对。确需解除尚未关联的限制，由用户在独立终端执行 `flowneo task reconcile-stop --session SID`，输入“解除 核对编号 事件序号”。序号从 1 开始，每次只解除一条，随后重新查询。已经关联的限制仍须按任务恢复流程处理。
3. 若还有旧任务候选，先按提示核对归属。撤回或取消时若索引丢失、损坏或错代，命中当前号的候选会临时停写。核对不自动补做终止操作。重新查询并核实目标后，仍要终止时请发送新号。

启动摘要只给出核对入口。先查 `task status SLUG --session SID --read-only`。存在手选题时按 `answerableQuestions` 先处理依赖，未绑定可在独立终端运行 `flowneo design answer SLUG`。出现 `INVALID_CONFIG` 请按字段修正项目配置，再运行 doctor。暂停、撤回和取消仍需符合原有阶段与编号要求。

升级前备份工作区、任务及运行目录并统一双端入口。旧版先审标记只表示先审。未关联限制尚未核对时，旧版本保持只读。不要直接删除或向其他工作区复制限制记录。

### 交付边界与创建恢复

待归档时收到无号停写、禁止改稿或先审要求，会按会话保留。仍须单独选择保留或归档旧任务。原来的授权和带编号操作不会传给新任务。先运行 `flowneo doctor --session SID` 核对。

- 同一项目内请为每次新建使用唯一的 `--action-id`。中断时在 `doctor` 的 `creations` 中核对原动作和任务。用原会话、原参数和原编号重试。未绑定创建继续保持未绑定。若出现 `ACTION_CONFLICT`、主状态缺失或损坏、孤立暂存或工作区不符，保留现场，先比对原工作区和备份。
- 对照 `bindingReadiness` 和 `executableActions`。若当前会话正忙，先核实原任务。允许切换并完成绑定后重新取号。消息送达、方案批准、允许实施分开核实，只有 `canImplement` 为真才能写产品。
- `sessionStop` 列出待核对的候选及每条事件的去向。在独立终端执行 `flowneo task reconcile-stop --session SID`。选择“暂停全部”时，无目标的无号限制会转存为会话限制，仍可由后续新建承接。精确编号未命中时不会改投。候选尚不可读时保留原记录。已经落盘的决定标为 `cleanupOnly`，核实原去向后仅清理残留。全部为清理项时按提示输入“完成核对 核对编号”。混合批次的暂停选择只作用于未决项。
- 核对结果中的 `paused` 是实际暂停的任务，`retained`、`unmatched` 和 `unresolved` 分别表示保留的事件、未命中项和仍待核实项。还有待处理限制时重新查询，暂停列表为空不能说明已经解除。
- 可靠重投命中旧版空结果且无法证明原目标时，`legacyStop` 提示独立核实。按终端提示选择保留到本会话或确认未命中。默认退出不改变决定。
- `creationRecovery` 提供原任务、创建编号、缺失步骤和是否可恢复。已知原参数时可原样重试。自动编号或不知道原参数时，由用户在独立终端执行 `flowneo task recover-create SLUG --session SID` 并核实原任务后输入“完成创建 核对编号”。主状态发布前中断时，只有原始暂存、创建凭据和任务现场一致才能继续。已取消的任务不会被重新绑定。该操作只补齐原创建，不会代为批准、恢复实施、交接或领取后来到达的限制。
- 在核对期间发生新输入、现场变化或换绑，请重新查询。不确定是否为原任务时不要新建同名替代任务。若 doctor 返回 `partial: true`，命令以失败状态退出，仍可查看正常分区。请按 `issues` 与 `recovery` 检查原工作区，保持停写，保留原始凭据。

### 暂停、核对和重新开工

在已接入用户输入 Hook 的会话里，说“请暂停开发”“先别改代码”或“先给我看调整后的完整方案，确认后再开发”，会先停止受控写入。普通讨论、引用和条件句不产生批准。免设计任务明确要求看方案时会回到设计。意图不清时先停手澄清，可用精确指令确认。

1. 运行 `flowneo task status SLUG --session SID`。`pause.id` 是本次恢复编号，`approvalRequestId` 是设计请求编号。核对 `pause.changes` 的新增、修改、删除及 `pendingEvidence`。现场、批次、绑定或待处理项改变后，原恢复编号失效。
2. 文件工具缺少结果或返回空值时，同批次可以继续。送审、返工、交接、切换或交付前，由用户在独立终端执行 `flowneo task reconcile SLUG`，根据提示核对文件与证据。发生归属冲突时，受影响的任务立即停写。核对会保留原始未知项，不能代替批准、恢复或归档。
3. 只在核对后回复“恢复 核对编号”。恢复到 `pending` 仍须批准，恢复到 `approved` 仍须开工。需要改方案时可直接退回设计。`allowedActions` 列出阶段规则，`executableActions` 根据当前阻塞筛选，`nextAction` 指出优先处理项。

### 停写登记和恢复顺序

投递锁超时或回执损坏时，系统尝试独立登记停写。撤回或取消失败时只临时停写，原操作不会自动补执行。显示“已登记停写”后，先查询状态，遇到归属待核实时请用户执行 `flowneo task reconcile-stop --session SID`。若登记未确认，请立即停止后续操作并核对在途调用和管理目录。不要删除回执和停写记录。

“先不要修改方案”会保留文稿冻结，仍可展示已有文稿。`draftFrozen` 表示已保存的改稿限制，`effectiveDraftFrozen` 还考虑尚未合并的冻结和全文件停写。退回、换绑或撤回决定都不会自动解冻。“先不要改动方案，先给我看方案”还保留设计重审要求。自定义暂停备注 `--reason` 只用于展示，系统原因仍为 `paused`。

1. 先核对归属、待合并限制和未结写入。归属不明的结果、缺失回调、外部文件变化分别按提示处理。
2. `resumeOptions` 逐项给出动作、当前原因、剩余原因、是否退回文稿及是否可能恢复产品写入。外部变化与停写同时存在时，先核对差异。此次“恢复 编号”仅接受当前现场，其他暂停保持。重新取号后再处理交接或用户暂停。
3. 仅在列出 `design-only` 时可在独立终端选择“仅改方案 编号”。旧执行和批准失效，产品写入保持关闭。普通恢复不能替代设计重审。

### 全文件停写与重审

“暂停全部文件写入”“先不要对任何文件做修改”和 “Please stop editing files.” 会请求全文件停写。也可单独发送 `全部停写 编号`，过期号不改投其他任务。确认回复和实际状态后再行动。停写登记后即保护原实施范围，其他会话在后续受控检查中不得取得重叠范围，独立范围仍可继续。已发出的操作需人工核对。

“只看方案”或“先给我看完整方案，确认后再开发”会保留先审要求。即使遇到锁竞争、切换绑定或后续恢复，免设计策略也不能替代本次审阅。

- 01、02 阶段可准备文稿。待批未修改的设计可重新展示并用新号批准。
- 已批准的任务先核对未结调用，再退回 02，达到 `designReview.minimumRevision` 指定的最低修订，重新批准后才能开工。
- 同时要求全文件停写和先审方案时，两项限制分别生效。先核对现场，用户可在独立终端使用 `flowneo task resume SLUG` 选择“仅改方案 编号”。原批次和旧批准不能复用。
- 升级前停写，备份任务、运行目录、会话和历史。升级后核对唯一入口，旧版明确的 design 暂停保留重审要求。旧版未保存的意图无法还原。旧版缺少独立文稿冻结记录，需要时请重新明确停写。降级前先在副本验证旧入口能否识别新限制。

### 修订与交付

`changes.batch` 显示本轮净变化，`changes.cumulative` 显示现范围内相对首次纳入时的累计净变化。初始已有内容作为起点。`retired` 列出已移出范围的遗留路径，`uncertain` 提醒核对中间无法确定的变化。文件差异本身不能确定作者。

03 的 `tasks` 必须恰好覆盖设计任务，每个编号一次。03 和 05 的 `changed` 都使用累计清单。04 记录当次 `runId`。05 末尾添加唯一的清单，返工后必须重新核对并换用新批次。程序会关联 03、04 或免审记录，封存交付依据。

~~~flowneo
{"runId":"替换为当前执行批次","changed":["src/export.ts"]}
~~~

### 创建检查、摘要恢复和交接

```sh
flowneo doctor --check-create --session SID
flowneo doctor --session SID --task SLUG
flowneo task status SLUG --session SID --read-only
```

- 新建前可省略会话，只检查公共依赖。提供会话还检查当前绑定、未完成创建、停写与先审承接。命令只读，不能混用任务、修复或工具确认参数。没有已知阻塞返回 0，发现阻塞或不可核实的依赖返回 1。只有证据不完整才标记 `partial`。名称、参数和动作编号仍在执行时重新检查。
- 常规诊断按原范围退出。查看 `creationHealth.issues` 中的相对路径和影响范围。原动作重试有冲突时，其他名称的新建仍可能成功。历史损坏时先核实备份，禁止删除记录。普通文件只占名称，同名自动避让。链接和缺损的受管理目录仍需核查。
- `taskHealth.binding` 保留旧版会话含义。核对 `sessionBinding`、`targetBinding`、`viewerRole` 和 `bindingReadiness`。依赖损坏时 `verifiedTask` 只展示能独立验证的主状态。目标归其他会话时，先处理原任务的停写、回调或交付。允许接管后才由用户在独立终端确认。切换后取新号，消息送达、答题、批准和开工分别核对。
- `lastRepair.status` 记录原操作结果，`currentSummary` 表示当前摘要状态。若 `resolution=superseded`，后续合法流转已生成正确摘要，原提交仍可为未知。无需再次备份或覆盖。仅 `backupState=verified` 表示已核实备份，`planned` 仅说明预定位置。旧凭据无法证明后续关系、备份缺失或内容冲突时请保留原件逐项核对。
- 回退前停写并备份完整工作区及管理目录，用当前版本核对所有未完成创建、修复、交接与停写。旧版仅在副本上只读核对，禁止通过删除凭据恢复写入。

### 任务命令与恢复

在项目根目录执行。项目安装可用 `node .flow-neo/runtime/flowneo.mjs` 替代下列命令中的 `flowneo`。插件安装使用当前插件的 `dist/cli.js`。避免不同版本同时写入。

```sh
flowneo doctor --session SID
flowneo task new order-export --session SID --design
flowneo task status order-export --session SID
flowneo task finish order-export --session SID
flowneo design submit order-export --session SID
flowneo design show order-export --session SID
flowneo design diff order-export --revision 1
```

上例在完成 01 后调用 task finish，准备好 02 后调用 design submit。diff 在已有新版时查看与 R1 的差异。脚本操作可附带 `--id TASK_ID --seq N --action-id UNIQUE`，拒绝过期版本与冲突重放。必要时由用户在独立交互终端运行 `design answer`、`design approve`、`task start` 或 `design revoke` 加任务 slug。拒绝非交互代签。

每任务目录中的 `workflow.json` 保存状态与流转日志，`status.md` 仅供阅读。快照保存在 `revisions/`，执行批次存放在 `runs/`，工具观测存放在 `observations/`。默认不记录完整对话和补丁。不要修改这些受管文件。

- `task list` 查看任务。没有会话 ID 时可显式选中任务查看或准备草稿，匿名工具不继承执行权。需要自动执行前用 `task bind SLUG --session SID` 明确绑定。交接需要用户确认。
- `task pause SLUG --session SID` 暂停并保留断点。用户可用 `恢复 编号` 或交互终端的 `task resume SLUG` 恢复。
- `doctor --task SLUG` 核对主状态、绑定、快照和生成摘要。先查看预览，确认后加 `--repair-summary` 备份旧摘要并重建。主状态损坏时保留现场，从可信副本比对，禁止从摘要推断批准。
- `doctor` 对普通暂停、待批准返回 0。指定主状态或必要依赖不可读时返回 1，查看 `partial`、`taskHealth` 和 `recovery.failed`。保留可读任务的原状态，信息不全时停止写入。
- 摘要修复预检失败不改摘要和备份。即使退出码为 1，也要核对 `repair.status`。用只读诊断的 `lastRepair` 比对操作号与备份。未执行为 `not_applied`，无需修复为 `unchanged`，已提交为 `committed`，结果未明为 `unknown`，此时保留文件并人工核对。
- 从 v0.9.0 至 v0.9.9 升级时统一项目与插件入口，先核对 `doctor --session SID` 和任务状态。可验证的旧批准继续有效，缺失的跨轮依据须按提示核对。已交付的旧 05 沿用原规则，旧任务被重复回调卡住时先核对交付证据，再单独归档。
- `task migrate SLUG` 只预览旧任务，核对后追加 `--apply TOKEN` 备份并迁移。已有 03 记录会保留，后续工作需重新授权。历史目录保持只读。
- `archive move SLUG` 可稍后迁移已保留的任务。迁移中断用 `archive recover SLUG`。源和目标有冲突时保留两处，待人工核对。

### 多会话、停写与核对

`task list` 默认返回全部任务。可加 `--group` 筛选 `active`（进行中）、`paused`（暂停）、`awaiting`（待用户处理）、`closed`（已结束）、`legacy`（旧式）或 `invalid`（异常）。已取消任务也可能有 `needsAttention`。旧索引的文件时间只供筛选，`doctor --session SID` 返回 `bindingStatus` 和候选任务。索引缺失、错代或有多个候选时先核对归属，显式交接。

- “请先不要修改任何文件”“先确认需求，再写代码”等明确指令会停止后续受控写入。条件、引文和普通提问不构成授权。锁忙时先登记停写，再查 `task status SLUG --session SID`。撤回或取消若因锁忙只登记了停写，请核对最新编号后重试原操作。登记失败时立即停止操作并检查入口、绑定和磁盘。已发出的操作仍需核实。
- 实施、返工、审查和交付保护全部范围，05 封存后让出。主动暂停且无未结证据时可提前让出，恢复时复核现场与占用。撤回、取消后仍保护未结调用的已知路径。发现 `CLAIM_UNKNOWN` 时先恢复异常任务，新任务不能取得未知范围，已有可验证批次仍可继续。
- 已登记写入即使回调工具名变化，也会核对能确认的结构化路径。归档后发现新冲突目标时，`doctor` 保留 `historyAlerts`，并在 `unassigned` 和受影响任务的 `resultHolds` 中列出带有 `origin` 的记录。确认原操作已停止后，用户在独立终端执行 `flowneo task reconcile-result --record ID`。新证据需要重新核对，历史任务保持封存。
- 结果明确失败且调用和路径一致时可以结案。返回路径与输入矛盾时记为未知，暂停并保护相关文件。确认原操作已停止后，由用户在独立终端执行 `flowneo task reconcile SLUG`。取消任务的回执单独保存，不重新开工。保留完整任务和运行目录，旧工具无法识别新增停写记录，降级前先停写并在备份副本验证。
- 以 `executableActions`、`userRequired`、`blockers` 和 `nextAction` 决定下一步。`allowedActions` 只列阶段支持的动作。`archive_pending` 需要用户选择保留或归档。

### 停写归属与未归属结果

- 精确输入 `暂停 编号` 且绑定异常时，只保护同一会话内命中当前号的候选。明确过期的号码不会转投其他任务。归属不明时先核对候选，确认前禁止交接。
- `stopLevel` 标记停写层级。明确要求“请不要再修改任何文件”时，`all-files` 同时冻结业务文件和 01 至 05 的内容，仍保留必要的停写、核对和授权记录。普通退回不能解除。用户可在独立终端执行 `flowneo task resume SLUG`，按提示输入 `仅改方案 编号` 退回准备文稿，或输入 `恢复 编号` 继续核对原任务。仅改稿不会恢复产品写权限。
- `development` 表示暂停开发，`design` 表示先审设计。实施时要求先看方案，需要退回设计并重新确认。旧记录缺少层级时显示 `unknown`，沿用原有暂停规则。
- 停写时绑定丢失或错代，会话和候选任务先冻结。在独立终端运行 `flowneo task reconcile-stop --session SID`，核对候选和现场，按提示选择一个目标或输入 `*` 保留所有候选的暂停。之后仍需核对绑定和当前暂停号。
- 写前要求同一文件的所有路径字段指向同一目标。补丁的两份正文必须一致。回调损坏时会保留能够核实的路径并暂停原任务。
- `pendingCalls` 按调用分组，`pendingEvidence` 保留每条证据。无唯一归属的结果列在 `doctor` 的 `unassigned` 中。受影响的任务可继续写入能证明不相交的文件，不能用不透明的命令写入，也不能送审、交接或归档。
- 确认原操作已停止后，由用户在独立终端运行 `flowneo task reconcile-result --record ID`。核对当前文件和影响范围。结果来源保持未知，新证据会再次触发保护。

### 只读审查与版本核对

使用 `flowneo task status SLUG --session SID --read-only` 排查当前状态。省略会话时按未绑定观察者展示。该命令不创建锁、不消费停写事件、不刷新操作号。读取期间现场改变时请重新查询。

`readOnly` 表示只读查询，`observedAt` 记录观察时点。`stopLevel` 是已保存的停写层级，`effectiveStopLevel` 还包含待合并的停写。`requireDesign` 指本轮新增的先审要求。`refreshRequired` 为真时，先检查阻塞原因，必要时执行不带 `--read-only` 的默认查询。默认查询可能因外部变化增加暂停、更新序号和换号。只读结果不能替代操作前的再次核验。

```sh
flowneo review inspect SLUG --session SID --run-id RUN_ID --limit 100
flowneo review inspect SLUG --session SID --run-id RUN_ID --cursor NEXT_CURSOR
flowneo doctor --task SLUG --revision 1
flowneo design show SLUG --revision 1 --read-only
flowneo design diff SLUG --revision 1 --read-only
```

`review inspect` 仅供审查或交付中的绑定会话使用，不刷新状态。使用 `nextCursor` 翻页，每页 1 至 500 条，默认 100。批次或现场改变时从头查询。输出本轮、累计、移出范围、未知项和送审后的变化。新 03 仅保存相对路径与摘要，超过 10,000 项或 2 MiB 时仅保留全树摘要。旧批次若缺少清单则显示 `digest-only`，无法恢复历史正文。成果改变先核对冲突，退回 03 重新验证，实际通过与交付时仍会复查。

01 验收章节用行首、列表项或表格首列定义唯一 A 编号，02 覆盖所有编号。先回答父问题，改答会清空依赖链上的旧选择。按推荐批准不会代答人工必选项。`design show` 与 `design diff` 默认刷新当前保护状态。加 `--read-only` 时仅核验，不写状态和绑定。快照完整不代表现场仍可批准。`manifest` 反映提交时的清单，`decisions` 显示当时选择和批准、撤回，`carriedFrom` 标出沿用来源。`integrity` 为 `partial` 时只参考有依据的字段，损坏时用 `doctor --task SLUG --revision N` 定位，禁止补签。

`verificationScope=content-only` 和 `modeChecked=false` 表明自动核验仅覆盖文件内容。送审和交付前另用 `git diff --summary HEAD` 核对已跟踪文件模式，并检查新文件的可执行位。升级后只使用新显示的编号，回退前先停写、备份并核对新增记录。旧入口无法识别新增限制时保持只读。

### 写前检查的范围

Claude Code 与 Codex 可通过同步 PreToolUse 在工具执行前拒绝请求。Codex 项目和插件均应先在 `/hooks` 检查并信任准确的 Hook 定义。安装后检查 `doctor --session SID` 的入口、最近事件与覆盖状态。ZCode 目前按宿主实际回调能力处理。[Claude Code Hook 参考](https://code.claude.com/docs/en/hooks#pretooluse) 和 [Codex Hook 参考](https://learn.chatgpt.com/docs/hooks) 说明了各自的事件与限制。

发现同一会话存在重复入口时先停用多余入口。用户在独立终端运行 `flowneo doctor --session SID --verify-tool Write`，输入“重新探测”。两分钟内用保留的入口重新触发一次拒绝探测，再运行同一命令并确认切换。Codex 补丁将 `Write` 换成 `apply_patch`。多个入口、过期或未确认仍会阻断。

默认策略 `auto` 在可控入口校验阶段和路径。开发阶段的任意 Shell 命令无法逐文件验证，须对照变更清单。严格策略 `required` 只放行已经探测的文件工具。探测方式见[测试方法](./docs/testing.md)。未加载、超时、宿主忽略拒绝、外部编辑器及同账号主动篡改均超出保证。渠道信息不能证明自然人身份。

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
| 设计确认 | 设计定即开工 | 版本快照、逐项选择、批准与开工分别记录 |
| 多任务 | 单活跃任务 | 多任务并行 + 会话级绑定 |
| 工件校验 | 无 | PostToolUse 章节校验（仅 CC 端） |
| 可配置化 | 规则臃肿难改 | 五组配置开关（含跳阶段） |
| 技术栈 | bash hooks + 多平台垫片 | TypeScript 零依赖单文件 |
| 平台 | 多平台兼容冗余 | CC + Codex + ZCode 三端（ZCode 复用 CC 兼容层，零结构冗余） |
| 基准验证 | 无公开数据 | 三份可复现基准报告（117 格首测 / 分流 A/B / 护栏证伪） |

## 配置

`.flow-neo/config/plugin.config.json`由 `flowneo init` 初始化。已有配置原样保留，缺失字段使用默认值。

| 字段 | 默认值 | 状态 |
|---|---|---|
| `reminders.perTurn` | `true` | 关闭普通提醒不会停用必要的阶段检查 |
| `archive.strategy` | `"prompt"` | 已生效——05 归档技能按策略切换（auto 直接迁移 / manual 仅留工件 / prompt 询问确认） |
| `lint.routerLimit` | `1500` | 已生效——`flowneo lint` 实读 Router token 上限 |
| `schema.strictness` | `"loose"` | 已生效——PostToolUse 校验警告分级（strict 话术升级） |
| `stages.skipDesign` / `skipReview` | `false` | 仅布尔值 `true` 可以豁免对应阶段，任务创建时固定。免设计仍须明确开工，免审查仍须自测 |
| `workflow.guard` | `"auto"` | 自动使用可用通道。`required` 在缺少探测证据时阻止受管开发 |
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
npm run bump-version -- --check          # 六处版本一致性，含锁文件根包
npm run test:package                    # 离线打包、安装、执行 Hook、卸载与基准 CLI 验收
npm run bench -- --selftest             # 基准评分器参照自检（good 必过 / bad 必抓，无 API 消耗）
npm run bench -- --run --stamp my-run   # 调用真实模型，会产生费用，详见 benchmarks/README.md
```

## 许可证

MIT，见 [LICENSE](./LICENSE)。
