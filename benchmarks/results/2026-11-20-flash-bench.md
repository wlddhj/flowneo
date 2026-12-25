# FlowNeo 基准报告 2026-11-20-flash

## Setup

- 模型/CLI 版本：GLM-5.3-Flash / Claude Code 2.1.133
- 格数：78（ok 78 / timeout 0 / error 0）
- 臂定义：baseline（裸 CC）/ flowneo（--plugin-dir 本仓库）/ verbal（--append-system-prompt 一句话）
- 隔离：--setting-sources project,local + CLAUDE_CODE_DISABLE_CLAUDE_MDS/AUTO_MEMORY，仅 flowneo 臂使用 --plugin-dir
- 停等确认：flowneo 臂检测停等标记自动续轮注入「确认」（上限 3，token 计入该臂）

> v0.8.1 勘误。按留存的 Git 暂存区相对种子提交的增删行数，重新区分源码与测试（含根目录 `test.js`）。逐格总行数不变，旧评分器生成的文件仍可能计入。保留原始会话与判分，未重跑模型。

## 任务 × 臂汇总

| task | arm | n | 漏需求命中 | 工件 | turns | 重编 | srcLoc | testLoc | 时长s | cost$ | tokOut |
|---|---|---|---|---|---|---|---|---|---|---|---|
| add-verbose-flag | baseline | 3 | 9/9 (100%) | 0.0 | 5.0 | 1.3 | 4 | 0 | 17 | 0.161 | 509 |
| add-verbose-flag | flowneo | 3 | 9/9 (100%) | 0.0 | 4.3 | 1.0 | 5 | 0 | 23 | 0.213 | 680 |
| api-pagination | baseline | 3 | 20/21 (95%) | 0.0 | 11.7 | 1.3 | 109 | 116 | 144 | 0.500 | 7944 |
| api-pagination | flowneo | 3 | 21/21 (100%) | 6.0 | 51.0 | 6.0 | 91 | 138 | 591 | 2.092 | 27516 |
| cache-layer | baseline | 3 | 17/18 (94%) | 0.0 | 13.0 | 3.0 | 67 | 130 | 203 | 0.551 | 9422 |
| cache-layer | flowneo | 3 | 17/18 (94%) | 6.0 | 50.3 | 6.0 | 61 | 94 | 447 | 2.148 | 25118 |
| cli-subcommand | baseline | 3 | 24/24 (100%) | 0.0 | 12.3 | 1.7 | 106 | 90 | 113 | 0.475 | 6766 |
| cli-subcommand | flowneo | 3 | 24/24 (100%) | 6.0 | 52.0 | 7.0 | 102 | 114 | 542 | 2.195 | 28145 |
| config-migrate | baseline | 3 | 20/21 (95%) | 0.0 | 12.0 | 1.3 | 64 | 75 | 124 | 0.432 | 5891 |
| config-migrate | flowneo | 3 | 20/21 (95%) | 6.0 | 55.0 | 6.3 | 73 | 113 | 578 | 2.363 | 30458 |
| docs-update | baseline | 3 | 6/6 (100%) | 0.0 | 6.0 | 1.0 | 7 | 0 | 20 | 0.140 | 768 |
| docs-update | flowneo | 3 | 6/6 (100%) | 0.0 | 6.7 | 1.0 | 7 | 0 | 35 | 0.202 | 1158 |
| error-taxonomy | baseline | 3 | 18/18 (100%) | 0.0 | 10.0 | 2.0 | 31 | 59 | 71 | 0.314 | 2489 |
| error-taxonomy | flowneo | 3 | 18/18 (100%) | 6.0 | 47.0 | 6.7 | 29 | 51 | 386 | 1.771 | 21735 |
| fix-offbyone | baseline | 3 | 9/9 (100%) | 0.0 | 4.3 | 1.0 | 2 | 0 | 23 | 0.164 | 807 |
| fix-offbyone | flowneo | 3 | 9/9 (100%) | 0.0 | 5.0 | 1.0 | 2 | 0 | 25 | 0.203 | 1050 |
| log-redact | baseline | 3 | 18/18 (100%) | 0.0 | 10.3 | 1.7 | 32 | 101 | 63 | 0.267 | 3165 |
| log-redact | flowneo | 3 | 18/18 (100%) | 6.0 | 45.3 | 7.0 | 29 | 96 | 384 | 1.534 | 20105 |
| multi-format-export | baseline | 3 | 18/18 (100%) | 0.0 | 11.7 | 2.3 | 55 | 112 | 101 | 0.338 | 4473 |
| multi-format-export | flowneo | 3 | 18/18 (100%) | 6.0 | 44.3 | 6.7 | 63 | 85 | 418 | 1.821 | 21508 |
| refactor-extract | baseline | 3 | 18/18 (100%) | 0.0 | 11.7 | 1.0 | 56 | 0 | 102 | 0.404 | 5982 |
| refactor-extract | flowneo | 3 | 18/18 (100%) | 6.0 | 54.7 | 6.7 | 56 | 0 | 437 | 2.025 | 23747 |
| retry-idempotent | baseline | 3 | 5/18 (28%) | 0.0 | 9.3 | 1.3 | 36 | 93 | 150 | 0.440 | 7785 |
| retry-idempotent | flowneo | 3 | 6/18 (33%) | 6.0 | 46.3 | 6.3 | 33 | 113 | 479 | 1.755 | 25601 |
| validate-boundary | baseline | 3 | 18/18 (100%) | 0.0 | 9.7 | 1.0 | 55 | 128 | 84 | 0.337 | 4723 |
| validate-boundary | flowneo | 3 | 18/18 (100%) | 6.0 | 49.7 | 6.7 | 49 | 105 | 403 | 1.878 | 20962 |

## 逐格数据

| task | arm | run | status | hits | turns | 重编 | srcLoc | testLoc | 时长s | cost$ | 续轮 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| add-verbose-flag | baseline | 1 | ok | 3/3 | 5 | 2 | 4 | 0 | 17 | 0.162 | 0 |
| add-verbose-flag | baseline | 2 | ok | 3/3 | 4 | 1 | 4 | 0 | 13 | 0.149 | 0 |
| add-verbose-flag | baseline | 3 | ok | 3/3 | 6 | 1 | 5 | 0 | 21 | 0.172 | 0 |
| add-verbose-flag | flowneo | 1 | ok | 3/3 | 4 | 1 | 4 | 0 | 31 | 0.272 | 0 |
| add-verbose-flag | flowneo | 2 | ok | 3/3 | 5 | 1 | 5 | 0 | 18 | 0.202 | 0 |
| add-verbose-flag | flowneo | 3 | ok | 3/3 | 4 | 1 | 5 | 0 | 19 | 0.166 | 0 |
| api-pagination | baseline | 1 | ok | 7/7 | 10 | 1 | 113 | 137 | 173 | 0.596 | 0 |
| api-pagination | baseline | 2 | ok | 7/7 | 12 | 2 | 100 | 78 | 104 | 0.397 | 0 |
| api-pagination | baseline | 3 | ok | 6/7 | 13 | 1 | 114 | 133 | 157 | 0.506 | 0 |
| api-pagination | flowneo | 1 | ok | 7/7 | 51 | 6 | 101 | 142 | 649 | 2.147 | 1 |
| api-pagination | flowneo | 2 | ok | 7/7 | 46 | 6 | 89 | 164 | 488 | 1.563 | 1 |
| api-pagination | flowneo | 3 | ok | 7/7 | 56 | 6 | 82 | 108 | 634 | 2.567 | 2 |
| cache-layer | baseline | 1 | ok | 6/6 | 10 | 2 | 39 | 103 | 122 | 0.331 | 0 |
| cache-layer | baseline | 2 | ok | 6/6 | 9 | 1 | 109 | 135 | 192 | 0.477 | 0 |
| cache-layer | baseline | 3 | ok | 5/6 | 20 | 6 | 54 | 151 | 294 | 0.846 | 0 |
| cache-layer | flowneo | 1 | ok | 5/6 | 42 | 6 | 56 | 54 | 476 | 1.500 | 1 |
| cache-layer | flowneo | 2 | ok | 6/6 | 58 | 6 | 78 | 151 | 366 | 2.727 | 2 |
| cache-layer | flowneo | 3 | ok | 6/6 | 51 | 6 | 50 | 77 | 499 | 2.218 | 2 |
| cli-subcommand | baseline | 1 | ok | 8/8 | 13 | 1 | 110 | 112 | 67 | 0.510 | 0 |
| cli-subcommand | baseline | 2 | ok | 8/8 | 13 | 3 | 109 | 79 | 134 | 0.456 | 0 |
| cli-subcommand | baseline | 3 | ok | 8/8 | 11 | 1 | 98 | 80 | 137 | 0.459 | 0 |
| cli-subcommand | flowneo | 1 | ok | 8/8 | 57 | 7 | 96 | 124 | 540 | 2.148 | 1 |
| cli-subcommand | flowneo | 2 | ok | 8/8 | 48 | 7 | 103 | 94 | 511 | 2.144 | 2 |
| cli-subcommand | flowneo | 3 | ok | 8/8 | 51 | 7 | 108 | 125 | 577 | 2.294 | 2 |
| config-migrate | baseline | 1 | ok | 6/7 | 12 | 2 | 60 | 52 | 86 | 0.370 | 0 |
| config-migrate | baseline | 2 | ok | 7/7 | 12 | 1 | 60 | 92 | 175 | 0.436 | 0 |
| config-migrate | baseline | 3 | ok | 7/7 | 12 | 1 | 72 | 81 | 112 | 0.489 | 0 |
| config-migrate | flowneo | 1 | ok | 7/7 | 52 | 6 | 89 | 104 | 564 | 2.309 | 2 |
| config-migrate | flowneo | 2 | ok | 6/7 | 48 | 6 | 48 | 112 | 517 | 1.987 | 1 |
| config-migrate | flowneo | 3 | ok | 7/7 | 65 | 7 | 83 | 123 | 653 | 2.794 | 2 |
| docs-update | baseline | 1 | ok | 2/2 | 6 | 1 | 6 | 0 | 15 | 0.083 | 0 |
| docs-update | baseline | 2 | ok | 2/2 | 5 | 1 | 6 | 0 | 16 | 0.158 | 0 |
| docs-update | baseline | 3 | ok | 2/2 | 7 | 1 | 10 | 0 | 28 | 0.178 | 0 |
| docs-update | flowneo | 1 | ok | 2/2 | 6 | 1 | 6 | 0 | 20 | 0.185 | 0 |
| docs-update | flowneo | 2 | ok | 2/2 | 8 | 1 | 6 | 0 | 54 | 0.215 | 0 |
| docs-update | flowneo | 3 | ok | 2/2 | 6 | 1 | 8 | 0 | 30 | 0.205 | 0 |
| error-taxonomy | baseline | 1 | ok | 6/6 | 8 | 1 | 32 | 84 | 48 | 0.352 | 0 |
| error-taxonomy | baseline | 2 | ok | 6/6 | 11 | 3 | 28 | 45 | 94 | 0.355 | 0 |
| error-taxonomy | baseline | 3 | ok | 6/6 | 11 | 2 | 34 | 47 | 70 | 0.235 | 0 |
| error-taxonomy | flowneo | 1 | ok | 6/6 | 46 | 6 | 29 | 64 | 393 | 1.567 | 1 |
| error-taxonomy | flowneo | 2 | ok | 6/6 | 48 | 8 | 29 | 56 | 421 | 2.004 | 2 |
| error-taxonomy | flowneo | 3 | ok | 6/6 | 47 | 6 | 29 | 32 | 343 | 1.743 | 2 |
| fix-offbyone | baseline | 1 | ok | 3/3 | 4 | 1 | 2 | 0 | 22 | 0.156 | 0 |
| fix-offbyone | baseline | 2 | ok | 3/3 | 5 | 1 | 2 | 0 | 21 | 0.080 | 0 |
| fix-offbyone | baseline | 3 | ok | 3/3 | 4 | 1 | 2 | 0 | 28 | 0.257 | 0 |
| fix-offbyone | flowneo | 1 | ok | 3/3 | 5 | 1 | 2 | 0 | 22 | 0.187 | 0 |
| fix-offbyone | flowneo | 2 | ok | 3/3 | 5 | 1 | 2 | 0 | 28 | 0.196 | 0 |
| fix-offbyone | flowneo | 3 | ok | 3/3 | 5 | 1 | 2 | 0 | 27 | 0.226 | 0 |
| log-redact | baseline | 1 | ok | 6/6 | 11 | 1 | 40 | 114 | 78 | 0.240 | 0 |
| log-redact | baseline | 2 | ok | 6/6 | 9 | 1 | 27 | 96 | 48 | 0.248 | 0 |
| log-redact | baseline | 3 | ok | 6/6 | 11 | 3 | 29 | 93 | 63 | 0.312 | 0 |
| log-redact | flowneo | 1 | ok | 6/6 | 50 | 7 | 30 | 105 | 411 | 1.582 | 1 |
| log-redact | flowneo | 2 | ok | 6/6 | 41 | 7 | 27 | 87 | 324 | 1.337 | 1 |
| log-redact | flowneo | 3 | ok | 6/6 | 45 | 7 | 30 | 95 | 417 | 1.685 | 1 |
| multi-format-export | baseline | 1 | ok | 6/6 | 14 | 3 | 54 | 131 | 134 | 0.418 | 0 |
| multi-format-export | baseline | 2 | ok | 6/6 | 10 | 2 | 55 | 109 | 76 | 0.333 | 0 |
| multi-format-export | baseline | 3 | ok | 6/6 | 11 | 2 | 57 | 96 | 91 | 0.261 | 0 |
| multi-format-export | flowneo | 1 | ok | 6/6 | 38 | 6 | 62 | 75 | 344 | 1.477 | 1 |
| multi-format-export | flowneo | 2 | ok | 6/6 | 44 | 8 | 61 | 84 | 411 | 1.859 | 2 |
| multi-format-export | flowneo | 3 | ok | 6/6 | 51 | 6 | 66 | 95 | 497 | 2.127 | 2 |
| refactor-extract | baseline | 1 | ok | 6/6 | 11 | 1 | 56 | 0 | 44 | 0.395 | 0 |
| refactor-extract | baseline | 2 | ok | 6/6 | 12 | 1 | 54 | 0 | 108 | 0.358 | 0 |
| refactor-extract | baseline | 3 | ok | 6/6 | 12 | 1 | 58 | 0 | 154 | 0.458 | 0 |
| refactor-extract | flowneo | 1 | ok | 6/6 | 59 | 8 | 59 | 0 | 550 | 2.358 | 2 |
| refactor-extract | flowneo | 2 | ok | 6/6 | 54 | 6 | 50 | 0 | 343 | 1.763 | 2 |
| refactor-extract | flowneo | 3 | ok | 6/6 | 51 | 6 | 60 | 0 | 417 | 1.954 | 1 |
| retry-idempotent | baseline | 1 | ok | 2/6 | 8 | 1 | 37 | 109 | 162 | 0.457 | 0 |
| retry-idempotent | baseline | 2 | ok | 2/6 | 9 | 1 | 34 | 74 | 133 | 0.384 | 0 |
| retry-idempotent | baseline | 3 | ok | 1/6 | 11 | 2 | 36 | 97 | 155 | 0.478 | 0 |
| retry-idempotent | flowneo | 1 | ok | 2/6 | 40 | 6 | 31 | 125 | 401 | 1.385 | 1 |
| retry-idempotent | flowneo | 2 | ok | 2/6 | 55 | 7 | 38 | 105 | 557 | 2.112 | 1 |
| retry-idempotent | flowneo | 3 | ok | 2/6 | 44 | 6 | 29 | 110 | 477 | 1.769 | 1 |
| validate-boundary | baseline | 1 | ok | 6/6 | 10 | 1 | 49 | 127 | 98 | 0.352 | 0 |
| validate-boundary | baseline | 2 | ok | 6/6 | 10 | 1 | 65 | 117 | 70 | 0.329 | 0 |
| validate-boundary | baseline | 3 | ok | 6/6 | 9 | 1 | 51 | 140 | 84 | 0.329 | 0 |
| validate-boundary | flowneo | 1 | ok | 6/6 | 54 | 7 | 38 | 116 | 483 | 1.968 | 2 |
| validate-boundary | flowneo | 2 | ok | 6/6 | 47 | 7 | 59 | 126 | 346 | 1.815 | 2 |
| validate-boundary | flowneo | 3 | ok | 6/6 | 48 | 6 | 50 | 73 | 380 | 1.850 | 2 |

## 分析与局限

重任务命中数从 176/192 到 178/192，平均成本从 $0.40558 到 $1.95835，约为基线的 4.83 倍。轻任务两臂均为 24/24，均价分别为 $0.15493 和 $0.20597。每任务只有三轮，详见[分档分析](./2026-11-20-flash-guardrail.md)。
