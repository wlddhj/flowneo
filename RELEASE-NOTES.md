# Release Notes

## v0.9.7（2026-12-27） — 停写保护连续性与操作指引

本版修复任务尚未建立、绑定索引异常和请求重投时的停写问题。启动摘要、状态查询和独立终端会根据当前可执行的操作给出下一步。批准与开工仍需明确授权。

### 绑定异常时保留停写

- 撤回或取消命中当前操作号，但绑定索引丢失、损坏或代次不符时，先让原候选任务临时停写。修复索引后限制仍然有效。过期号和其他会话的编号不会转给新任务。
- 在独立终端执行 `flowneo task reconcile-stop --session SID`，核对原任务后重新查询状态。核对不会自动撤回或取消。如仍需终止，请核实目标并使用新操作号。

### 任务创建前也能登记限制

- 在已启用的项目中，若有可信会话且没有旧候选，限制按工作区和会话单独保存。全文件停写会阻止本会话后续受控写入，单独要求先审设计仍可准备文稿。
- `flowneo doctor --session SID` 会显示 `sessionConstraints`。使用 `flowneo task new NAME --session SID --action-id ID` 显式创建时，新任务承接原限制。创建中断请用相同参数和动作编号重试。重放旧创建不会在索引缺失时抢占后续活跃任务的绑定。
- 保留限制可直接退出核对。确需解除时，由用户在独立终端执行 `flowneo task reconcile-stop --session SID`，输入“解除 核对编号 事件序号”，序号从 1 开始。每次只处理一项，新事件到达后须重新核对。已关联任务仍走原恢复流程。
- 主回执丢失或损坏时，已解除的旧限制不会因可靠重投再次冻结新任务。待处理记录损坏时，不会以该记录为依据报告登记成功。

### 明确停写与文稿冻结

- 支持无编号的“全部停写”“请全部停写”“所有文件都不要改”和“请先不要对项目里的任何文件做修改”。引用中的旧编号不会因去除引文被当成无号全停指令。
- “方案先别动”会冻结文稿。“先给我看方案，方案先别改”同时保留先审和冻结要求。自然语言限权不会授予批准或开工权限。

### 操作指引与终端核对

- 启动时给出轻量核对入口，不扫描整个产品范围或展示尚未核实的操作号。状态查询保留两次现场读取。
- `answerableQuestions` 优先给出手选题及其前置问题。可在独立终端执行 `flowneo design answer SLUG`，再单独批准。未绑定文稿须在开工前绑定。会话有未核对限制时，先提示检查限制。
- 配置错误时提示修正字段，隐藏不可执行的操作。仍可按原阶段和操作号规则暂停、撤回或取消。

### 升级和恢复

要求 Node.js 18 或更高版本。升级前备份工作区和完整的 `.flow-neo` 目录。每个客户端只保留一个生效入口，项目安装与插件版本保持一致。项目模式可执行以下命令，将 SID 和 SLUG 换成实际值。

~~~sh
npx flowneo@0.9.7 init --all --project
node .flow-neo/runtime/flowneo.mjs doctor --session SID
node .flow-neo/runtime/flowneo.mjs task status SLUG --session SID --read-only
~~~

插件模式请更新市场与插件，重启客户端后核对入口和版本。旧版先审标记只表示先审。若要回退，先停止写入并核对所有待处理限制。旧版本无法识别新限制时保持只读，保留原始回执和任务记录。

停写无法撤回已经发出的调用，也不能约束未接入钩子的外部写入。缺少可信会话、项目尚未启用或登记失败时，请立即人工停手并核对入口、管理目录和在途调用。

### 验证范围

覆盖 Node.js 18、20、22，全量自动化测试、离线基准、安装卸载，以及从 v0.8.0、v0.8.1 和 v0.9.0 至 v0.9.6 共九个版本升级。另验证停写并发、任务交接、核对期间新增事件及终端菜单。Codex CLI 和 Claude Code 的项目、插件入口使用隔离环境与固定本地模型响应测试。

[完整变更](https://github.com/wlddhj/flowneo/compare/v0.9.6...v0.9.7) · [使用说明](https://github.com/wlddhj/flowneo/blob/v0.9.7/README.md) · [测试说明](https://github.com/wlddhj/flowneo/blob/v0.9.7/docs/testing.md) · [npm 安装包](https://www.npmjs.com/package/flowneo/v/0.9.7)

## v0.9.6（2026-12-26） — 停写故障保护、文稿冻结与恢复指引

本次修复了回执异常时停写可能丢失、退回设计后文稿限制可能消失，以及多项暂停并存时恢复提示不明确的问题。状态查询现在会区分查询者身份、任务绑定和客户端输入记录。

### 停写与投递故障

- 投递锁超时或回执损坏时，系统尝试独立登记停写。重复投递同一请求不会重复暂停。同一个投递编号下更强的停写要求仍会生效。故障登记文件也损坏时，保留原文件并尝试从任务记录核对。
- 撤回或取消失败时先临时停写，原操作不会自动补执行。若未确认登记成功，请立即停手并核对在途调用和管理目录。已发出的调用和外部写入仍需单独检查。
- 若归属不明，请在独立终端运行 `flowneo task reconcile-stop --session SID` 核对候选任务。保留现有回执和停写记录。

### 文稿冻结与设计重审

- “先不要修改方案”冻结文稿，仍可展示已有内容。退回设计、撤回决定、换绑或重启都不会自动解冻。“先不要改动方案，先给我看方案”还会保留重审要求。
- `draftFrozen` 表示已经保存的文稿限制，`effectiveDraftFrozen` 还包括待合并冻结和全文件停写。如需同时停止产品文件及 01 至 05 文稿的写入，可单独发送“全部停写 编号”。
- 仅在出现 `design-only` 选项时，用户可在独立终端运行 `flowneo task resume SLUG`，按提示输入“仅改方案 编号”。旧执行批次和批准失效，产品写入仍关闭。

### 恢复与排查

- `resumeOptions` 列出每一步将处理的原因、剩余限制及是否可能恢复产品写入。先核对归属和未结回调，再核对现场差异。存在外部变化时，首次恢复只接受当前现场。重新查询并使用新编号，逐项处理交接和暂停。`--reason` 备注单独展示。
- `viewer` 与 `bindingStatus` 分别说明查询身份和所有者绑定。健康绑定下的旁观查询无需修复索引。`doctor` 区分损坏和缺失的索引。
- `inputEvidence.status` 区分同版观测、历史记录、未观测和损坏。旧版输入记录不能证明当前入口可用。核对当前任务与最新编号后，请单独发送精确命令。
- 只读查询在单次观测内复用文件读取结果，保留两次现场核对。1,000 个文件的测试中，读取次数由 4,000 降至 2,000。不同命令之间不共享缓存。

### 升级与验证

升级前请暂停写入，备份任务、运行目录、会话和历史。每个客户端保留一个有效入口，插件用户请通过对应市场更新并重启客户端。项目安装可执行以下命令，将 SID 和 SLUG 替换为实际会话和任务标识。

```sh
npx flowneo@0.9.6 init --all --project
node .flow-neo/runtime/flowneo.mjs doctor --session SID
node .flow-neo/runtime/flowneo.mjs task status SLUG --session SID --read-only
```

若提示需要刷新，请先核对阻塞原因，再去掉 `--read-only` 查询。历史任务的缺失证据仍需核对，升级不会自动批准、恢复或归档。

验证覆盖 Node.js 18、20、22，v0.8.0、v0.8.1 及 v0.9.0 至 v0.9.5 的升级，以及 Codex 和 Claude Code 的项目与插件入口。客户端测试使用本地模拟模型响应。

[使用说明](https://github.com/wlddhj/flowneo/blob/v0.9.6/README.md) · [测试说明](https://github.com/wlddhj/flowneo/blob/v0.9.6/docs/testing.md) · [npm](https://www.npmjs.com/package/flowneo/v/0.9.6) · [完整变更](https://github.com/wlddhj/flowneo/compare/v0.9.5...v0.9.6)

## v0.9.5（2026-12-26） — 停写一致性、设计重审与指令重投保护

v0.9.5 修复了指令登记失败后重送可能意外生效、停写等待合并时其他会话可能取得同一范围、恢复时可能绕过设计重审的问题。新增带编号的全文件停写和只读状态查询。

**升级提醒**　升级前暂停写入并备份任务、运行目录、会话和历史。同步更新项目与插件，每个客户端只保留一个有效入口。旧版无法完整执行新增限制。

### 指令重投与故障恢复

- 投递锁超时、同一投递编号对应不同内容或回执损坏时，独立登记仍有效且尚未预留的肯定操作号为已拒绝。首次已预留的请求保留处理权，重送不能让被拒绝的批准、开工、恢复或归档重新生效。
- 看到 `REJECTED_REQUEST` 或 `STALE_REQUEST` 时，先核对阶段、回执和现场，再运行 `flowneo task status SLUG --session SID` 刷新，由用户用新号决定。若提示登记结果未能确认，请停止操作，检查管理目录与锁状态。

### 全文件停写与跨会话保护

- 可单独发送 `全部停写 编号`，或明确说“暂停全部文件写入”“先不要对任何文件做修改”“Please stop editing files.”。过期编号不会改投其他任务。全文件停写冻结产品文件和 01 至 05 文稿，保留必要的管理记录。
- 全文件停写一经登记，即使仍待合并或原任务已经暂停，其他会话在后续受控检查中也无法取得重叠范围。独立范围可继续工作，未结写入仍需核对。
- “先不要修改方案”会暂停文稿编辑。即使同时要求查看方案，也会保留停写限制。“先不要看方案”不会触发设计重审。

### 设计重审与恢复

- “只看方案”或“先给我看完整方案，确认后再开发”会单独记录先审要求。遇到锁竞争、切换绑定或恢复任务时，旧豁免不能替代本次审阅。
- 待批且未修改的设计可重新展示并使用新号批准。已批准任务须先核对未结调用，再退回 02，达到 `designReview.minimumRevision` 指定的最低修订并重新批准后才能开工。
- 同时要求全文件停写和重审时，两项限制独立生效。要先调整文稿，请用户在独立终端执行 `flowneo task resume SLUG`，按提示输入“仅改方案 编号”。产品写入保持关闭，旧批次和旧批准失效。

### 只读排查与性能

- `flowneo task status SLUG --session SID --read-only` 不创建锁、不消费停写事件、不换号。省略会话时按未绑定观察者展示。`observedAt` 记录查询时点，`effectiveStopLevel` 包含待合并停写，`requireDesign` 表示新增先审要求。
- 暂停后现场变化时，只读查询不再推荐过期恢复号。`refreshRequired` 为真时请核对阻塞原因，必要时去掉 `--read-only` 刷新。默认查询可能更新暂停、序号和操作号。
- 任务列表在一次查询内复用停写索引。在 10 个任务与 40 份会话停写记录的测试中，记录读取次数从 400 降至 40。不同命令之间不共享缓存。

### 安装和兼容性

项目安装可执行以下命令。插件用户请通过各自市场更新，重启客户端并在新会话中核对入口和版本。

```sh
npx flowneo@0.9.5 init --all --project
node .flow-neo/runtime/flowneo.mjs doctor --session SID
node .flow-neo/runtime/flowneo.mjs task status SLUG --session SID --read-only
```

将 `SID` 和 `SLUG` 换成实际会话和任务标识。旧版明确的设计暂停保留重审要求，未记录的意图无法还原。停写无法撤回已发出的操作，绕过钩子的外部写入仍需人工核对。降级前请先在副本中验证旧入口能否识别新限制。

### 验证范围

- Node.js 18.20.8、20.9.0、22.9.0 分别运行 23 个测试文件、492 项测试，以及类型检查、构建一致性、lint 和 13 个任务的 72 个基准检查点。
- 包级验收覆盖 22 个文件、无 package.json、CommonJS、ESM 和从 v0.8.0、v0.8.1、v0.9.0 至 v0.9.4 的升级。
- Codex 与 Claude Code 的项目及插件入口共 12 个场景，覆盖允许、停写和恢复。客户端测试使用本地固定响应，异常投递和并发边界使用模拟事件。

[升级指南](https://github.com/wlddhj/flowneo/blob/v0.9.5/README.md) · [测试说明](https://github.com/wlddhj/flowneo/blob/v0.9.5/docs/testing.md) · [npm](https://www.npmjs.com/package/flowneo/v/0.9.5) · [完整差异](https://github.com/wlddhj/flowneo/compare/v0.9.4...v0.9.5)

## v0.9.4（2026-12-26） — 绑定恢复、全文件停写与历史写入核对

v0.9.4 修复了会话绑定恢复后旧指令可能意外生效、精确暂停可能失效的问题。新增全文件停写和只改方案的选择，完善跨任务与归档后的写入核对。

**升级提醒**　请同步更新项目和插件入口，每个宿主只保留一个有效入口。旧版能看到暂停，但无法完整执行全文件停写限制。遇到绑定异常，请先核对任务并获取新操作号，不要重送旧批准或开工指令。

### 审批、停写与会话恢复

- 绑定丢失时，已拒绝的带号决定会独立登记。恢复原索引后，即使投递编号改变或缺失，旧号也不能批准、开工、恢复或归档。只读查询出现 `REJECTED_REQUEST` 时，运行 `flowneo doctor --session SID` 核对归属，再用 `flowneo task status SLUG --session SID` 取新号，由用户重新决定。
- 带编号的暂停在绑定异常时按原会话和当前操作号核对候选。可确认的过期编号不会改投其他任务。遇到 `STOP_PENDING`，请用户在独立终端运行 `flowneo task reconcile-stop --session SID`，确认后再核对暂停状态。核对不会自动恢复。
- 明确要求“不要再修改任何文件”会进入 `all-files`，同时冻结产品文件和工作流文稿，仍保留必要的管理记录。普通退回、重启或直接新建任务不能解除这项限制。
- 只想调整方案时，请用户运行 `flowneo task resume SLUG`，按提示输入“仅改方案 编号”。旧执行与批准失效，退回文稿阶段，产品写入保持关闭。要继续原任务则选“恢复 编号”，系统会重新检查条件。
- 状态视图增加 `stopLevel` 与 `channels`，分别展示停写层级和输入渠道。未绑定的文稿不再提示立即开工，过期设计不再建议回答或批准。输入未观测时优先展示独立终端操作。

### 写入结果和历史任务

- 已登记写入的回调工具名发生变化或缺失时，仍核对原始目标、可验证的文件字段和补丁清单。矛盾结果按未知处理，相关任务保留冲突路径。普通读取和任意终端文字不会单独触发写入占用。
- 归档后出现新增冲突路径时，原任务保持封存，`doctor` 保留历史告警。通过 `unassigned` 或 `resultHolds` 的 `origin` 核对原任务和调用。
- 确认原操作已停止后，由用户在独立终端运行 `flowneo task reconcile-result --record ID`。相同证据重送不重复冻结，现场变化或新证据需要重新核对。活动任务的未结写入继续使用 `flowneo task reconcile SLUG`。

### 性能与发布质量

- `task list` 在一次查询中复用待核对记录，写前仍重新读取。10 个任务、40 条记录的测试中，同步读取从 400 次降至 40 次。
- 发布前逐项检查 22 个包内文件、6 个构建产物及插件和 Hook 入口。缺少必要资源、额外资源、异常类型及错误引用会导致校验失败。
- Node.js 18、20、22 各通过 22 个测试文件共 445 项测试、类型检查、构建、lint、版本和打包检查，以及 13 个离线任务的 72 个检查点。验证空项目、CommonJS、ESM 和 v0.8.0、v0.8.1、v0.9.0 至 v0.9.3 的升级路径。
- 使用隔离的 Codex CLI 与 Claude Code 客户端、本机固定响应服务，验证项目及插件入口的正常写入、停写和恢复共 12 个场景。异常重送和矛盾回调使用合成事件验证。

### 安装、兼容与回退

项目安装在项目根目录执行以下命令。单端使用时可将 `--all` 换成 `--claude` 或 `--codex`。

```sh
npx flowneo@0.9.4 init --all --project
```

插件安装请通过原市场更新，然后新建会话，核对版本、Hook 来源及信任状态。`SLUG`、`SID`、`ID` 需替换为实际任务名、会话号和记录号。

- 支持 Node.js 18 及以上。旧任务保留原有决定，缺少停写层级时显示 `unknown`，按旧规则核对。回退前先停写、备份任务与运行目录，并在副本确认限制仍能生效。
- 保护范围取决于宿主实际接入并信任的 Hook。已发出的外部写入仍需人工核实。管理目录不可写时应立即停止操作并修复环境。自动审查快照继续核验文件内容，文件模式需另行检查。

[使用与升级说明](https://github.com/wlddhj/flowneo/blob/v0.9.4/README.md) · [测试方法](https://github.com/wlddhj/flowneo/blob/v0.9.4/docs/testing.md) · [npm 包](https://www.npmjs.com/package/flowneo/v/0.9.4) · [全部变更](https://github.com/wlddhj/flowneo/compare/v0.9.3...v0.9.4)

## v0.9.3（2026-12-26） — 操作编号、停写恢复与写入结果核对

v0.9.3 修复了旧指令在条件改变后意外开工、会话索引恢复后丢失停写、写入结果被错误归到当前任务等问题。**升级后分步批准和开工要分别取号。** 已批准的设计继续保留原决定，无需重新批准仍可核验的方案。

### 指令、审批与回执

- 使用 `flowneo task status SLUG --session SID` 查看当前操作号 `requestId` 和用途 `purpose`。历史批准依据见 `approvalRequestId`。例如，回复“按推荐批准 8F02B331AC”后仍未开工。如果最新操作号变成 `031DFB2658`，请用“开工 031DFB2658”。示例编号仅用于演示。
- 仍可一次回复“按推荐批准并开工 编号”。若批准成功但开工受阻，解决占用等问题后再用新号单独开工。已登记的有效号即使执行失败也会失效。过期编号和单纯查询不会消耗当前号。
- 有可靠投递编号时，重复输入仅返回首次结果和当前提示。中断后按任务日志核实，未完成的归档迁移保持未决。出现 `pending` 时核对现场，程序不会补办开工。回执只存摘要、目标与处理结果，不保存原始对话。
- 用 `flowneo doctor --session SID` 分别查看用户输入观测和写前检查。宿主缺少可靠投递编号时，操作号仍限制重复授权，跨任务停写可能需要人工核对。

### 停写与会话恢复

- 明确停写先登记限制。若绑定丢失、错代或有多个候选，先冻结该会话及相关候选。恢复索引不会自动恢复写入。其他可确认独立的会话可继续工作。
- 在独立终端执行 `flowneo task reconcile-stop --session SID`，核对候选与文件变化，选定目标或按提示用 `*` 保留所有候选的暂停。核对后仍需确认绑定，并单独恢复。没有候选且未登记时会明确提示。
- 兼容旧版本仅有任务日志的停写。已处理的旧停写不会转投新任务，重复编号下新的明确停写仍可收紧权限。

### 写入路径与结果核对

- 写前核对文件路径别名和补丁双正文，拒绝目标矛盾或正文不一致的请求。回调异常时保留能核实的输入、返回路径与原因，按原调用核对。状态中的 `pendingCalls` 按调用分组，`pendingEvidence` 保留每条证据。
- 找不到唯一原调用时，结果列在 `doctor` 的 `unassigned` 中。受影响任务不能交接、送审或归档，已开始的任务仍可写入确认不相交的文件。
- 确认原操作已经停止后，在独立终端执行 `flowneo task reconcile-result --record ID`。核对只解除所见证据的限制，结果来源仍为未知。新增冲突会重新触发保护。已知任务的未结调用继续使用 `flowneo task reconcile SLUG`。

### 只读查询与工程检查

```sh
flowneo design show SLUG --revision 1 --read-only
flowneo design diff SLUG --revision 1 --read-only
```

- 只读模式不刷新工作流和绑定，分别显示历史快照完整性与当前是否过期。未加选项时保留原有刷新行为。`verificationScope=content-only` 和 `modeChecked=false` 表示自动快照只核验内容，交付前另查文件可执行位。
- 发布前同步检查 6 个版本字段、6 个构建文件、Git 与 npm 打包清单，拦截额外的未跟踪或忽略文件。基准运行数据移至 `~/.flowneo/benchmarks/runs/`，避免在项目中生成运行副本。

### 升级、兼容与验证

- 继续支持 Node.js 18 及以上。项目安装在根目录执行 `npx flowneo@0.9.3 init --all --project`，单端可将 `--all` 换成 `--claude` 或 `--codex`。插件安装请经原市场更新。每个宿主只保留一个入口，重开会话并核对 Hook 来源、信任和任务状态。
- 旧任务无需批量改写。旧证据不足时按提示核对。降级前先停写并备份任务和运行目录，旧入口无法识别新增限制时保持只读。未接入或未信任的 Hook 无法保证拦截，已发出的外部写入也可能继续运行。
- Node.js 18、20、22 各通过 21 组共 408 项测试、类型检查、构建、lint 和 13 个离线任务的 72 个检查点。覆盖无包声明、CommonJS、ESM，验证 v0.8.0、v0.8.1、v0.9.0、v0.9.1、v0.9.2 历史包升级。
- 开发阶段使用隔离的 Codex 和 Claude Code 客户端及本地固定响应，验证项目与插件入口、允许、拒绝、停写及未信任对照共 21 个场景。12 个同机性能场景达标。重复与中断由独立进程测试构造，实际投递能力以宿主为准。

[使用与升级说明](https://github.com/wlddhj/flowneo/blob/v0.9.3/README.md) · [测试方法](https://github.com/wlddhj/flowneo/blob/v0.9.3/docs/testing.md) · [npm 包](https://www.npmjs.com/package/flowneo/v/0.9.3) · [全部变更](https://github.com/wlddhj/flowneo/compare/v0.9.2...v0.9.3)

## v0.9.2（2026-12-25） — 多任务写入保护、会话恢复与只读审查

v0.9.2 解决多任务并行时可能抢写文件、停写指令遇锁忙丢失、送审后文件变化难以核对等问题。升级后请更新实际使用的 Hook 和运行时，并在新会话中检查入口。已有任务无需批量迁移。

### 停写、撤回与取消

- 接入用户输入 Hook 后，“请先不要修改任何文件”“先确认需求，再写代码”等明确要求会冻结后续受控写入。引文、示例、假设和普通提问不构成批准或开工。
- 锁忙时先登记停写，随后在取得锁时保存任务状态。若撤回或取消仅登记了停写，请等锁释放后运行 `flowneo task status SLUG --session SID`，核对最新编号并重试原操作。若登记失败，请立即停下并检查绑定、入口和磁盘。
- 恢复前核对 `pause.id`、文件变化和未结调用。现场改变会更新核对编号。恢复后仍须遵守当前阶段的批准和开工条件。已经开始的外部操作可能继续运行。

### 多任务文件保护和写入结果

- 实施、返工、审查、交付期间保护任务范围，默认在 05 封存后释放。主动暂停且写入证据已结清时可提前让出。恢复、接管或重新开工前复核占用和文件变化。
- 撤回或取消后仍保护未结写入所涉路径。确认原操作已结束后，由用户在独立终端执行 `flowneo task reconcile SLUG`。已取消任务的核对回执独立保存，任务继续保持取消状态。
- 核对写前目标、回调输入、返回对象的 `filePath` 和 `file_path` 以及补丁结果清单。明确的路径矛盾会暂停并保护相关文件，即使工具报告失败也需要核对。重投按调用去重，离线统计中的冲突计入未知。
- 遇到 `CLAIM_UNKNOWN` 时先核对异常任务并恢复可信状态。无法确定占用范围时阻止取得新范围，保留健康任务原有的可验证批次。已知的未结路径继续受保护。

### 会话和任务状态

- 有效活动会更新会话索引。超过七天的索引须复查属主、绑定代次和任务状态。索引丢失、错代或存在多个候选时，用 `flowneo doctor --session SID` 查看 `bindingStatus` 和候选任务，再明确交接。
- `flowneo task list` 保留原有数组和字段，可加 `--group` 筛选 `active`、`paused`、`awaiting`、`closed`、`legacy` 或 `invalid`。已取消的任务也可能有 `needsAttention`。
- 状态查询提供 `occupation`、`executableActions`、`userRequired` 和 `nextAction`。上一任务处于 `archive_pending` 时，请先选择保留或归档。

### 只读审查与送审变化

在审查或交付阶段，用实际任务名、绑定会话和执行批次替换下面的占位符。

```sh
flowneo review inspect SLUG --session SID --run-id RUN_ID --limit 100
flowneo review inspect SLUG --session SID --run-id RUN_ID --cursor NEXT_CURSOR
```

- 查询显示本轮、累计、移出范围、未知项、送审后的变化和证据摘要，不刷新工作流状态。每页 1 至 500 项，默认 100。用返回的 `nextCursor` 继续，批次或现场改变后从头查询。
- 新 03 快照只增加相对路径和摘要。超过 10,000 个文件或 2 MiB 时仅保留整体摘要。旧记录缺少明细时显示 `digest-only`，无法还原任意历史源码或逐行差异。
- 送审成果改变时不能直接通过或交付。处理占用后退回 03，重新测试并送审。已封存结果仍按当时的证据归档。

### 设计确认与历史

- 01 的验收标准须在行首、列表项或表格首列定义唯一的 A 编号。02 与免设计开工复用校验，检查遗漏或未定义的验收项。
- 先回答上游问题，改答会清除依赖链上的失效选择。按推荐批准只补充允许推荐的选项，仍需用户回答人工必选项。
- `flowneo design show SLUG --revision 1` 和 `flowneo design diff SLUG --revision 1` 展示提交时选择、最后选择、批准、撤回及沿用来源。旧证据不完整时显示 `partial`。损坏历史可用 `flowneo doctor --task SLUG --revision 1` 定位，不能用于可信比较。

### 升级与兼容

- 项目级安装在项目根目录执行 `npx flowneo@0.9.2 init --all --project`。单端安装将 `--all` 改为 `--claude` 或 `--codex`。插件安装通过原市场更新。同一宿主只保留一个入口，更新后新建会话并核对 Hook 来源与信任状态。
- `workflow-only` 表示当前会话尚未观察到有效写前检查。请核对 `doctor --session SID`，必要时由用户在独立终端确认。外部编辑器、宿主未上报的工具和已发出的写入均可能超出拦截范围。
- 保留 Node.js 18 最低要求和原有五阶段流程。v0.9.0 的暂停任务若缺少暂停编号，首次查询会补发一次。旧式任务仍需先预览迁移并明确确认。降级前请先停写，备份完整任务及运行目录，在副本验证，避免与无法识别新停写记录的旧入口混用。

### 发布验证

- Node.js 18、20、22 各自通过 19 组共 373 项测试、类型检查、构建、lint、版本检查和 13 个离线任务的 72 个检查点。六份构建产物逐字节一致。
- 每个环境完成 160 轮双进程竞争与独立路径对照，同一重叠范围没有双放行。覆盖无包声明、CommonJS、ESM，双端项目与插件入口、重复安装和卸载，另用 v0.8.0、v0.8.1、v0.9.0、v0.9.1 历史包检查升级。
- 开发阶段用隔离的 Claude Code 与 Codex 客户端和本地固定响应验证 13 个场景，含未信任对照。ZCode 仅核验清单、安装及注册，实际写前拦截尚未验证。

[使用与升级说明](https://github.com/wlddhj/flowneo/blob/v0.9.2/README.md) · [测试方法](https://github.com/wlddhj/flowneo/blob/v0.9.2/docs/testing.md) · [npm 包](https://www.npmjs.com/package/flowneo/v/0.9.2) · [v0.9.1 至 v0.9.2 的全部变更](https://github.com/wlddhj/flowneo/compare/v0.9.1...v0.9.2)

## v0.9.1（2026-12-25） — 停写与恢复、工具回调和跨轮交付核验

v0.9.1 修复多轮开发中暂停后仍可能写入、工具结果归错任务和交付清单漏掉前几轮修改的问题。升级后请更新实际使用的 Hook 和运行时。正在执行的任务请先检查状态，新交付的 05 需要增加批次和文件清单。

### 暂停与恢复

- 接入用户输入 Hook 后，明确提出“请暂停开发”“先别改代码”或“先看方案，确认后再开发”会立即冻结后续受控写入。引用、条件句和普通讨论不会授予执行权。已经启动的外部操作可能继续运行。
- 运行 `flowneo task status SLUG --session SID` 查看文件增删改、`pendingEvidence`、`executableActions` 和 `nextAction`。恢复使用 `pause.id`，设计确认使用 `approvalRequestId`。现场、批次、会话绑定或待核对证据改变后，旧恢复编号失效。
- 核对后回复“恢复 编号”。回到 `pending` 仍需批准设计，回到 `approved` 仍需开工。撤回设计时保留原实施范围供核对。

### 工具回调与重试

- 按原任务、执行批次、会话绑定及调用信息匹配回调，校验工具和路径。重复投递只记一次，迟到或无归属的结果不会转给新任务。归属冲突会暂停受影响的任务。
- 空结果和缺失回调允许在同一批次集中处理。送审、返工、切换、交接或交付前，如有待核对项，用户需在独立终端执行 `flowneo task reconcile SLUG`。原始未知记录会保留，核对不会补造成功结果。
- 同一 `--action-id` 的重试校验原操作，按发起重试的会话展示当前权限。离线基准区分拒绝、失败、冲突与未知，写前拒绝后收到对应失败回调只计一次拒绝。

### 跨轮变更与交付

- `changes.batch` 显示本轮净变化，`changes.cumulative` 显示当前范围相对首次纳入时的累计净变化。`retired` 单列移出范围的遗留路径，`uncertain` 标明无法确认的区间。已有内容作为基线，文件差异不能证明作者。
- 03 的 `tasks` 必须逐项覆盖设计任务，每个编号一次。03 和 05 的 `changed` 使用累计清单。04 记录当次 `runId`，返工后须更新批次并重新核对。
- 新 05 末尾只放一份以下格式的清单。将示例值替换为当前执行批次和真实路径。交付时关联 03、04 或免审记录，并封存依据。

~~~flowneo
{"runId":"替换为当前执行批次","changed":["src/export.ts"]}
~~~

### 诊断与升级

- `flowneo doctor --task SLUG` 检查主状态、绑定、快照和摘要。预览后加 `--repair-summary` 可备份并重建摘要。主状态损坏时请从可信副本核对，不能通过摘要恢复批准。
- 项目安装在根目录执行 `npx flowneo@0.9.1 init --all --project`，单端安装将 `--all` 换成 `--claude` 或 `--codex`。插件安装通过原市场升级，同一宿主只启用一个入口。更新后新建会话，在 Codex 的 `/hooks` 核对来源与信任状态。
- 已有重复入口冲突时，停用多余入口，在原会话对应的独立终端运行 `flowneo doctor --session SID --verify-tool Write`，选择“重新探测”。两分钟内从保留的入口触发新拒绝，重复命令并确认切换。Codex 补丁使用 `apply_patch`。严格模式需重新验证旧版未标明版本的探测记录。
- 从 v0.9.0 升级保留可核实的批准，只补验缺失的证据。已交付的旧 05 继续按原规则核验。更早的旧式任务可用 `flowneo task migrate SLUG` 预览，确认后加 `--apply TOKEN` 备份迁移，再重新授权。
- 写前检查依赖宿主加载、信任并执行 Hook。外部编辑器、任意 Shell 内部操作及未上报的事件不在完整覆盖范围内。ZCode 已验证安装和清单，实际写入拦截仍待验证。

## v0.9.0（2026-12-25）— 阶段流转与设计确认

- 五个阶段共用任务状态、操作记录与会话绑定。新增 `task`、`design`、`review`、`archive`、`doctor` 命令，支持暂停恢复、审查返工和归档恢复。
- 设计按版本保存需求、方案、选项和实施范围。回答问题、批准设计与开工分别记录。明确批准并开工可以一次完成。过期回复、跨会话确认、需求或方案变化会阻止继续实施。
- Claude Code 与 Codex 增加写前检查，写后核对工具记录。具体覆盖取决于宿主、信任设置和所用工具。通过 `flowneo doctor --session SID` 查看当前会话观测情况。
- 按执行批次核对变更、自测、审查与交付快照。交付后保留的任务可在工作树继续变更后归档。基准报告区分实际观测、模拟记录及缺少证据的情况。
- 项目安装请重新执行 `init` 更新 Hook 和本地运行时。旧任务用 `task migrate SLUG` 预览，确认后带 `--apply TOKEN` 备份并迁移。保留历史记录，继续实施前需重新确认。

## v0.8.1（2026-12-25）— 安装与基准稳定性修复

- 分页测试使用独立进程和系统分配的回环端口。删除按端口查找及终止进程的逻辑，补充端口占用和并发回归。
- 项目级安装先检查冲突，按文件写入，失败时尝试回滚。两端分别记录安装清单，保留已有配置、第三方 Hook、用户文件及本地修改。npm 的六个历史版本和本地 v0.8.0 可通过新版 `init` 迁移完整安装，再使用 `remove`。
- Claude 项目 Hook 独立声明 ESM。无包声明、CommonJS 和 ESM 三种宿主均纳入安装测试。
- 类型检查覆盖完整基准源码。CI 增加 Node 18、20、22 矩阵，离线打包安装并执行 CLI、三个 Hook、卸载和模拟基准。
- 基准检查子进程退出码、会话结束事件、超时与续轮状态。失败记录不会在离线重算时变为成功。评分使用一次性副本，根目录 `test.js` 计入测试行数。
- 校正三批历史报告中的源码与测试行数、成本和结论。Flash 重任务平均成本为同批基线的 4.83 倍，首轮 GLM-5.3 轻任务均价较基线增加 10.1%。工件数量只反映文件是否存在。

## v0.8.0（2026-12-17）— 多 Agent 讨论

- 新增 `flowneo-multi-agent-discussion`，支持独立只读讨论、代理直接互评和最多三轮修订。宿主能力受限时说明实际参与和通信方式。
- 重任务可以在需求探索后组织讨论。摘要沿用 01 工件，未决分歧进入 02 的用户确认清单，五阶段和确认规则保持不变。
- 默认按需调用。需要自动讨论的项目可在现有配置中设置 `stages.multiAgentDiscussion=true`。重复安装保留原有项目配置。

## v0.7.3（2026-12-01）— 02 设计文档格式优化

**02 产物模板重写（可扫读性）**
- 可枚举内容表格化：验收标准（A#）、异常与风险（R#）、模块、输入输出、技术决策；全量档的数据表、接口、组件同样表格化
- 异常与风险合并为「一」中唯一出处的表；删除与之处处重复的「分支与异常处理」「风险与应对」，以及与验证方式重复的「交互闭环」
- 不适用字段由占位行改为删行；标题去掉括号口号；模板整体放入围栏、`## 完成条件` 移出产物（根治归档后复选框永远未勾的泄漏）
- 新增「## 附录」收纳长文本与代码块；确认记录改为表格
- 锚点不变：H2 前缀、`## 确认记录`、任务拆解表；schema 校验与 03/04 技能零改动
- 代价：SKILL.md 估算 token 2006 → 约 2945（两档位模板各自完整），仅阶段二加载

## v0.7.2（2026-11-20）— 弱模型护栏验证（假设证伪）+ bench --model 支持

**bench 框架 --model 支持**
- `--model <id>` 透传 claude CLI；result.json 记录实际生效模型（取自 stream init 服务端确认值，防入参失真）；缺省路径零改动；rescore 时模型随流天然恢复

**弱模型护栏验证（GLM-5.3-Flash，两臂 78 格）——假设证伪，如实呈现**
- Flash 裸跑命中率 91.7% ≈ 强模型 92.7%：本任务集上档位边际差异仅 1pp，不存在「弱模型裸跑很差」的前提
- FlowNeo 在 Flash 上命中率增益 +1pp（噪声级）；确定价值收敛为流程完整性与可审计性（工件 0→6.00 满配），非质量型价值
- 「真弱模型」护栏效应需更弱档位或更难任务集验证，框架可直接复用
- 报告：benchmarks/results/2026-11-20-flash-guardrail.md

## v0.7.1（2026-11-20）— Router 分流信号导向 + 基准 A/B 验证通过

**分流判定改造（基于首轮基准的遵循度发现）**
- 判据从「预判影响 ≤2 个文件」（agent 预判变更面不确定）改为需求信号导向：新增功能/命令/接口、模块重构、数据表/接口设计、明言多文件 → 直接重任务
- 重信号前置、「拿不准判重」保守倾斜、「判重后禁中途降级裸做（降级须落痕）」约束并入重任务条
- 双端同步（router.md / AGENTS-flowneo.md），token ≤1500 lint 通过

**A/B 验证（flowneo 臂 39 格重跑，baseline/verbal 复用首轮）**
- heavy 工件完备度 3.60 → **6.00 满配**（30/30），0 值格 12 → **0**；heavy 命中率 92.7% → **97.4%**
- 轻任务不回退：命中率 100%、工件 0 保持
- 重任务成本 $1.26 → $1.80/格（相对旧分流增加约 43%）。工件数量无法证明确认顺序，详见 benchmarks/results/2026-11-20-router-ab.md

## v0.7.0（2026-11-20）— 基准测试框架与首轮完整基准（117 格）

**benchmarks/ 框架（Node/TS，零新依赖）**
- 三臂对照：baseline（裸 CC）/ flowneo（--plugin-dir）/ verbal（一句话排伪臂）；13 任务卡（10 重+3 轻，72 隐藏检查点全带 good/bad 参照）；`--selftest` 未过禁止真格
- 隔离（防基线污染）：--setting-sources project,local + DISABLE_CLAUDE_MDS/AUTO_MEMORY + 仓外 tmp 工作区（中性前缀）+ 种子自动补 CJS package.json；baseline 臂以 routerSeen=false 断言
- 停等确认驱动：检测 AskUserQuestion 工具调用或强短语 → --resume 注入「确认」续轮（上限 3，token 计入 flowneo 臂）
- 工作区保留 + `--rescore` 离线重算（改口径不重付 API）；命令：`npm run bench -- --selftest|--dry|--run|--rescore|--report`

**首轮完整基准（GLM-5.3 / CC 2.1.133，117/117 零失败）——如实呈现**
- 按留存结果的修订口径，三组各命中 202/216（93.5%）。v0.8.1 将此处与首轮逐格报告对齐。
- flowneo 平均每格 $1.00110，baseline 为 $0.31744，成本约为 3.15 倍，轮次约为 2.77 倍，时长约为 3.01 倍。轻任务三组命中率同为 100%。
- 重任务工件数在 0 至 6 之间，其中 18/30 格有六份文件。
- 方法论教训：确定性检查点会把实现形态多样性与漏需求混同（三臂同向误伤，臂间结论不受影响）
- 完整报告：benchmarks/results/2026-11-20-bench.md；复现：benchmarks/README.md

## v0.6.1（2026-11-20）— 三端同步防线 + 编码守则（借鉴 ponytail 工程实践）

**manifest 一致性校验（防 617ed77 类占位符漏改）**
- `flowneo lint` 新增仓库 URI 同值校验：package.json 与两份 plugin.json 的 homepage/repository 归一化（剥 `git+`/`.git`/尾斜杠）后组内互比，漂移即 lint 红并指明文件字段
- 防绕过：URI 字段全缺的 manifest 报错，防删字段后校验空转；JSON 损坏/文件缺失显式报错
- CI 接入 `npm run bump-version -- --check`：5 个 manifest 版本不一致即失败（版本校验从脚本能力升级为门禁）

**03/04 技能编码守则**
- 03 新增「编码守则」节：最小实现阶梯（复用 → 标准库 → 已装依赖 → 最小新代码）、新依赖须 02 背书、懒于方案不懒于变更、不可削减清单
- 新增 `flowneo-shortcut: <限制>, <何时升级>` 临时取舍注释规范：实现层已知限度写注释并登记 03 记录，与「设计未覆盖回写 02」显式划界
- 04 审查清单新增第 5 项 shortcut 收割：核对变更中 flowneo-shortcut 注释与 03 记录登记闭环，报告模板增「shortcut 收割」小节

## v0.6.0（2026-11-13）— ZCode 三端支持

**零结构改动接入 ZCode**
- ZCode（智谱 AI 编码 Agent）内建 Claude Code 插件兼容层，FlowNeo 现有产物直接可装：`.claude-plugin/plugin.json` 清单识别 + `type: command` hooks 执行器 + `${CLAUDE_PLUGIN_ROOT}` 变量注入 + stdin snake_case alias + `hookSpecificOutput.additionalContext` 输出契约，全项命中
- 不新增 `.zcode-plugin/` 目录、不改 CLI——符合「无冗余」设计理念
- 用户实测 5 项全过：添加市场安装 / SessionStart Router 注入 / UserPromptSubmit 每轮提醒 / 五阶段技能触发（新任务→创建 .flow-neo/ 工件）/ PostToolUse 工件章节校验

**文档**
- README：三端声明（简介/平台差异表）+ ZCode 安装方法（含 session 快照注意事项）

**已知平台差异**
- ZCode 项目级 hooks 配置当前不执行（其安全策略），FlowNeo 走插件分发不受影响

## v0.5.0（2026-11-13）— 阶段二设计确认门禁

**02 设计技能（确认门禁主流程）**
- 02 落盘后不再自动进入编码：统一输出待确认问题清单（编号文本一次全量亮出 + 关键分叉以结构化选择题收答案）停等用户；无疑问/无分叉时同样停等，明示「无疑问，请确认方案」
- 用户全部确认后回写 02「## 确认记录」节落痕（确认时间/逐条结论/最终裁决），确认引发调整的先修订正文再落痕，随后推进 stage: 3 进入编码
- 步骤 1 断点识别：02 已存在且无确认记录 → 直接重新输出清单——会话恢复不绕过门禁
- status 停留 stage: 2 凭「artifacts 含 02 + 无确认记录」识别待确认态，五字段结构零变更

**03 编码技能（开工守门）**
- HARD-GATE 校验 02「确认记录」落痕方可编码；缺失时输出设计要点补确认后继续——升级前进行中的旧任务不硬阻断
- skipDesign=true 快速通道豁免确认守门

**双端同步**
- router.md 与 AGENTS-flowneo.md（Codex 端镜像）三处流转纪律同步：五阶段表、流转纪律第 1 条、上下文纪律断点续作（lint 双端一致性校验通过）
- 结构化选择题话术工具自适应：具备 AskUserQuestion 类工具时用之（每批 ≤4 题、超限分批），无此工具的平台按清单逐条文本回复

**文档**
- README：五阶段流程补「用户确认门禁」环节、差异表加「设计确认」维度

**后续项（不属于本版）**
- marketplace/npm 安装缓存刷新后新门禁才在既有环境生效；确认等待无超时提醒策略（依赖用户主动回复）

## v0.4.1（2026-09-01）— 设计档位制 3 项 Minor 修复

**Schema 校验**
- 档位标注识别正则锚定行首 `/^档位[：:]\s*精简/m`——防正文内联引用「档位：精简」字样误切档（之前子串匹配会误判，现在只在「档位：精简」独占一行时切档）；补防回归测试

**02 设计技能**
- 模板加「第三阶二选一，删除不适用整节」指引——防模型全量/精简两份第三阶标题都写
- 轻量简化启动路径加 02 自判档位（按 01 信号）+ 工件头部标注「02 自判（无 01 判定）」——不再默认全量

**文档**
- README 完善：npm/GitHub 徽章、删过时「待公开」标注、体现设计档位制、差异表与配置表同步
- 仓库地址回填：`huangjian` 占位 → `wlddhj/flowneo` 实际地址（package.json / .codex-plugin / README 三处）

**后续项（不属于本版）**
- CI 自动化、Token A/B 实测（vs Superpowers）、`archive.strategy` 生效（v0.3.0 预留字段）、bump-version 脚本扩展含 package-lock.json

## v0.4.0（2026-08-28）— npm 正式发包 + 设计技能增强

**npm 发包**
- npm 包 `flowneo` 正式可装：`npx flowneo init / lint / remove` 项目级安装与安全卸载
- `files` 白名单——只发布运行所需（dist / skills / hooks / config / 双端清单 / AGENTS），排除 src / tests / docs / scripts
- `prepublishOnly` 复用 `verify`——publish 前强制重建 dist + git diff 卡点，防源码与产物漂移
- `repository` / `homepage` / `license` / `keywords` 元信息补全（GitHub 地址为占位，建仓后回填）

**设计质量增强（02 技能）**
- 自我评审环节：四阶交叉自检清单
- 用户确认门：不确定项一次性确认，避免方案带着未决项进入编码

**后续项（不属于本版）**
- GitHub 仓库创建与双端 marketplace 发布、CI、`npm publish` 实际执行（注意：默认 registry 若为 npmmirror 等镜像，发布须显式指定官方源 `npm login --registry https://registry.npmjs.org/` + `npm publish --registry https://registry.npmjs.org/`）

## v0.3.0（2026-08-28）— 双端分发与可配置化

**Codex 端**
- `.codex-plugin/plugin.json` 官方清单 + `AGENTS-flowneo.md` 标记段源——Codex marketplace 一键安装可用（引导级，无 hooks）
- 版本同步工具扩展到 4 处（含 Codex 清单）

**CLI init/remove**
- `flowneo init --claude/--codex/--all --project` 项目级安装：skills 双端复制 + CC hooks 相对路径注册 + Codex AGENTS.md 标记段 + 初始化 .flow-neo/config
- `flowneo remove` 安全卸载：只删 FlowNeo 技能目录、数组级注销 hooks 保留用户项、AGENTS 标记段移除保留用户内容
- mergeHooksSettings 数组级合并——用户既有同事件 hooks 不丢失

**配置系统**
- `.flow-neo/config/plugin.config.json` 五组配置：reminders.perTurn / archive.strategy / lint.routerLimit / schema.strictness / stages.skipDesign+skipReview
- hook 读 config：每轮提醒可关；Router/技能话术感知跳阶段开关（默认 false 保五阶段纪律）
- lint.routerLimit 与 schema.strictness 已接线生效（lint 命令与 PostToolUse hook 实读配置）；archive.strategy 为预留字段（v0.3.0 暂未生效）

**Schema 校验**
- PostToolUse hook + 章节清单校验（01~05 五工件必填章节，纯 TS 零依赖实现）
- 失败经 `hookSpecificOutput.additionalContext` 注入警告不阻断（exit 0 纪律）——真机验证发现 -p 会话 stderr 不可见，已从 stderr 通道切换

## v0.2.0（2026-08-27）— 多任务并行支持

**多任务模型**
- `.flow-neo/tasks/<slug>/` 取代 `current/` 单活跃区，支持多任务并行
- 会话级绑定 `.flow-neo/sessions/<session-id>.md`，CC 端机制级多会话隔离
- 轻任务零文件化（不入任务系统）；status.md 去 mode 增 slug

**代码层**
- 新增 `src/lib/tasks.ts`：slug 生成 / 绑定读写 / 任务列表 / 7 天清理 / stdin 解析
- `src/lib/router.ts` 重写：按任务寻址、绑定感知注入（有/无绑定/多任务列表三分支）
- 两个 hook 读 stdin session_id；SessionStart 注入 `<FLOWNEO_SESSION>` 块让 01 技能写绑定
- `safe*` 包装兜底 IO 异常；`assertSessionId` 防路径注入

**提示词层**
- Router v2：多任务规则、并行 Red Flags（含「先动手回头再建」「顺手做另一任务」「并行文件冲突」三条）
- 01 技能扩展为任务创建+绑定；05 归档加绑定清理

**文档**
- 技术方案升 v2.2；设计 spec 与实施计划入档

## v0.1.0（2026-08-27）— Claude Code 单端 MVP

**代码层**
- TypeScript 工程（esbuild 零依赖单文件 dist/ 入库）
- `src/lib/{tokens,router,inject,lint}.ts` + `src/hooks/{session-start,user-prompt-submit}.ts`
- `flowneo lint` CLI（Router ≤1500 tokens + 技能 frontmatter 校验）

**提示词层**
- Router 调度核心（分流规则 + 五阶段状态机 + 流转纪律 + Red Flags）
- 5 阶段技能（需求探索 / 四阶设计 / 编码执行 / 代码审查 / 交付归档）
- HARD-GATE 封条（02 设计不齐禁编码、03 表外任务禁实施）

**清单**
- `.claude-plugin/` + `hooks/hooks.json`，本地 marketplace 可安装
