# FlowNeo 基准报告 2026-11-20-router-v2

## Setup

- 模型/CLI 版本：GLM-5.3 / Claude Code 2.1.133
- 格数：39（ok 39 / timeout 0 / error 0）
- 臂定义：baseline（裸 CC）/ flowneo（--plugin-dir 本仓库）/ verbal（--append-system-prompt 一句话）
- 隔离：--setting-sources project,local + CLAUDE_CODE_DISABLE_CLAUDE_MDS/AUTO_MEMORY，仅 flowneo 臂使用 --plugin-dir
- 停等确认：flowneo 臂检测停等标记自动续轮注入「确认」（上限 3，token 计入该臂）

> v0.8.1 勘误。按留存的 Git 暂存区相对种子提交的增删行数，重新区分源码与测试（含根目录 `test.js`）。逐格总行数不变，旧评分器生成的文件仍可能计入。保留原始会话与判分，未重跑模型。

## 任务 × 臂汇总

| task | arm | n | 漏需求命中 | 工件 | turns | 重编 | srcLoc | testLoc | 时长s | cost$ | tokOut |
|---|---|---|---|---|---|---|---|---|---|---|---|
| add-verbose-flag | flowneo | 3 | 9/9 (100%) | 0.0 | 5.0 | 1.0 | 5 | 0 | 23 | 0.149 | 863 |
| api-pagination | flowneo | 3 | 20/21 (95%) | 6.0 | 45.3 | 6.3 | 91 | 129 | 528 | 1.825 | 29384 |
| cache-layer | flowneo | 3 | 18/18 (100%) | 6.0 | 53.0 | 5.7 | 66 | 128 | 595 | 1.910 | 30121 |
| cli-subcommand | flowneo | 3 | 24/24 (100%) | 6.0 | 49.0 | 6.7 | 96 | 123 | 614 | 2.051 | 30831 |
| config-migrate | flowneo | 3 | 21/21 (100%) | 6.0 | 51.7 | 6.7 | 53 | 93 | 423 | 1.874 | 25064 |
| docs-update | flowneo | 3 | 6/6 (100%) | 0.0 | 6.7 | 1.0 | 7 | 0 | 19 | 0.182 | 870 |
| error-taxonomy | flowneo | 3 | 18/18 (100%) | 6.0 | 47.7 | 7.0 | 30 | 62 | 339 | 1.600 | 19354 |
| fix-offbyone | flowneo | 3 | 9/9 (100%) | 0.0 | 5.3 | 1.0 | 2 | 0 | 22 | 0.191 | 1123 |
| log-redact | flowneo | 3 | 18/18 (100%) | 6.0 | 45.0 | 6.7 | 30 | 95 | 421 | 1.422 | 20897 |
| multi-format-export | flowneo | 3 | 18/18 (100%) | 6.0 | 49.0 | 6.7 | 59 | 118 | 457 | 1.887 | 27909 |
| refactor-extract | flowneo | 3 | 18/18 (100%) | 6.0 | 53.7 | 6.3 | 55 | 0 | 365 | 1.739 | 24047 |
| retry-idempotent | flowneo | 3 | 14/18 (78%) | 6.0 | 51.7 | 6.7 | 43 | 103 | 679 | 2.293 | 36597 |
| validate-boundary | flowneo | 3 | 18/18 (100%) | 6.0 | 43.0 | 6.0 | 48 | 88 | 374 | 1.418 | 20082 |

## 逐格数据

| task | arm | run | status | hits | turns | 重编 | srcLoc | testLoc | 时长s | cost$ | 续轮 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| add-verbose-flag | flowneo | 1 | ok | 3/3 | 4 | 1 | 5 | 0 | 22 | 0.081 | 0 |
| add-verbose-flag | flowneo | 2 | ok | 3/3 | 4 | 1 | 5 | 0 | 26 | 0.177 | 0 |
| add-verbose-flag | flowneo | 3 | ok | 3/3 | 7 | 1 | 5 | 0 | 22 | 0.191 | 0 |
| api-pagination | flowneo | 1 | ok | 7/7 | 48 | 7 | 93 | 135 | 530 | 1.658 | 1 |
| api-pagination | flowneo | 2 | ok | 6/7 | 41 | 6 | 97 | 143 | 393 | 1.548 | 1 |
| api-pagination | flowneo | 3 | ok | 7/7 | 47 | 6 | 84 | 108 | 661 | 2.270 | 1 |
| cache-layer | flowneo | 1 | ok | 6/6 | 48 | 5 | 68 | 130 | 505 | 1.604 | 0 |
| cache-layer | flowneo | 2 | ok | 6/6 | 51 | 6 | 66 | 130 | 413 | 1.931 | 1 |
| cache-layer | flowneo | 3 | ok | 6/6 | 60 | 6 | 65 | 124 | 868 | 2.195 | 1 |
| cli-subcommand | flowneo | 1 | ok | 8/8 | 48 | 6 | 103 | 98 | 511 | 1.974 | 1 |
| cli-subcommand | flowneo | 2 | ok | 8/8 | 48 | 7 | 102 | 135 | 595 | 2.066 | 1 |
| cli-subcommand | flowneo | 3 | ok | 8/8 | 51 | 7 | 84 | 137 | 735 | 2.114 | 2 |
| config-migrate | flowneo | 1 | ok | 7/7 | 51 | 7 | 52 | 146 | 431 | 2.085 | 2 |
| config-migrate | flowneo | 2 | ok | 7/7 | 51 | 6 | 60 | 64 | 481 | 1.730 | 1 |
| config-migrate | flowneo | 3 | ok | 7/7 | 53 | 7 | 48 | 68 | 358 | 1.808 | 1 |
| docs-update | flowneo | 1 | ok | 2/2 | 6 | 1 | 6 | 0 | 16 | 0.166 | 0 |
| docs-update | flowneo | 2 | ok | 2/2 | 6 | 1 | 8 | 0 | 17 | 0.173 | 0 |
| docs-update | flowneo | 3 | ok | 2/2 | 8 | 1 | 6 | 0 | 25 | 0.208 | 0 |
| error-taxonomy | flowneo | 1 | ok | 6/6 | 51 | 7 | 30 | 49 | 304 | 1.703 | 1 |
| error-taxonomy | flowneo | 2 | ok | 6/6 | 47 | 7 | 30 | 70 | 421 | 1.502 | 1 |
| error-taxonomy | flowneo | 3 | ok | 6/6 | 45 | 7 | 30 | 67 | 291 | 1.595 | 2 |
| fix-offbyone | flowneo | 1 | ok | 3/3 | 6 | 1 | 2 | 0 | 19 | 0.194 | 0 |
| fix-offbyone | flowneo | 2 | ok | 3/3 | 6 | 1 | 2 | 0 | 27 | 0.194 | 0 |
| fix-offbyone | flowneo | 3 | ok | 3/3 | 4 | 1 | 2 | 0 | 21 | 0.186 | 0 |
| log-redact | flowneo | 1 | ok | 6/6 | 42 | 6 | 31 | 96 | 268 | 1.357 | 1 |
| log-redact | flowneo | 2 | ok | 6/6 | 46 | 6 | 33 | 90 | 535 | 1.477 | 1 |
| log-redact | flowneo | 3 | ok | 6/6 | 47 | 8 | 26 | 98 | 460 | 1.433 | 1 |
| multi-format-export | flowneo | 1 | ok | 6/6 | 49 | 6 | 55 | 95 | 548 | 2.163 | 1 |
| multi-format-export | flowneo | 2 | ok | 6/6 | 45 | 7 | 60 | 118 | 309 | 1.553 | 1 |
| multi-format-export | flowneo | 3 | ok | 6/6 | 53 | 7 | 62 | 142 | 514 | 1.946 | 1 |
| refactor-extract | flowneo | 1 | ok | 6/6 | 52 | 6 | 54 | 0 | 307 | 1.527 | 1 |
| refactor-extract | flowneo | 2 | ok | 6/6 | 52 | 7 | 57 | 0 | 427 | 1.945 | 1 |
| refactor-extract | flowneo | 3 | ok | 6/6 | 57 | 6 | 54 | 0 | 362 | 1.744 | 1 |
| retry-idempotent | flowneo | 1 | ok | 6/6 | 49 | 7 | 38 | 97 | 617 | 2.089 | 1 |
| retry-idempotent | flowneo | 2 | ok | 6/6 | 58 | 6 | 59 | 116 | 761 | 2.851 | 1 |
| retry-idempotent | flowneo | 3 | ok | 2/6 | 48 | 7 | 31 | 96 | 661 | 1.939 | 1 |
| validate-boundary | flowneo | 1 | ok | 6/6 | 46 | 6 | 56 | 122 | 429 | 1.556 | 1 |
| validate-boundary | flowneo | 2 | ok | 6/6 | 38 | 6 | 43 | 56 | 348 | 1.218 | 1 |
| validate-boundary | flowneo | 3 | ok | 6/6 | 45 | 6 | 46 | 86 | 344 | 1.481 | 1 |

## 分析与局限

本批只跑 flowneo 臂。重任务命中 187/192，平均成本 $1.80205，轻任务命中 24/24，平均成本 $0.17432。重任务 30/30 格有六份文件。对照沿用首轮，任务说明存在修订，详见[分流对照](./2026-11-20-router-ab.md)。
