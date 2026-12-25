import { mkdtempSync, readFileSync, rmSync, appendFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { summarize, writeReport } from '../benchmarks/src/report.ts'
import type { CellResult } from '../benchmarks/src/types.ts'

const sample: CellResult = {
  task: 'api-pagination', arm: 'baseline', run: 1, status: 'ok',
  hiddenHits: 3, hiddenTotal: 5, checks: [], artifacts: 0, turns: 2, reeditMax: 0,
  srcLoc: 10, testLoc: 5, durationMs: 2100, tokensIn: 200, tokensOut: 123,
  costUsd: 0.405577, resumeCount: 0, routerSeen: false, model: 'mock', cliVersion: '1.2',
}

describe('基准报告', () => {
  it('汇总成功格的实际分母，不将失败格用量混进均值', () => {
    const summary = summarize([
      sample,
      { ...sample, run: 2, hiddenHits: 1, hiddenTotal: 3 },
      { ...sample, run: 3, status: 'error', costUsd: 10 },
      { ...sample, run: 4, status: 'timeout', costUsd: 8 },
    ])
    expect(summary).toMatchObject({ cells: 4, ok: 2, error: 1, timeout: 1 })
    expect(summary.groups[0]).toMatchObject({ n: 2, hits: 4, total: 8, hitRate: 0.5, costAvgUsd: sample.costUsd })
    expect(summary.costs[0]).toMatchObject({ tier: 'heavy', n: 2, relative: null })
  })

  it('同档任务和轮次不配对或基线为零时不计算成本倍数', () => {
    for (const change of [{ task: 'cli-subcommand' }, { run: 2 }, { costUsd: 0 }, { task: 'docs-update' }]) {
      const { costs } = summarize([{ ...sample, ...change }, { ...sample, arm: 'flowneo' }])
      expect(costs.find((r) => r.arm === 'flowneo')?.relative).toBeNull()
    }
  })

  it('报告使用原始成本计算倍数和增幅，失败组显示缺测，保留人工分析', () => {
    const dir = mkdtempSync(join(tmpdir(), 'bench-report-'))
    try {
      const results: CellResult[] = [
        sample, { ...sample, arm: 'flowneo', costUsd: 1.958349 },
        { ...sample, arm: 'verbal', status: 'timeout' },
      ]
      const path = writeReport('run', results, dir, dir)
      appendFileSync(path, '定性分析\n')
      writeReport('run', results, dir, dir)
      const report = readFileSync(path, 'utf8')
      expect(report).toContain('定性分析')
      expect(report).toContain('未知 | 其中冲突 | 工具失败')
      expect(report).toContain('4.83×（+382.9%）')
      expect(report).toContain('mock，CLI 版本为 1.2')
      expect(report).toContain('verbal | 0 | —')
      expect(report).not.toMatch(/0\/0|NaN|Infinity/)
      expect(JSON.parse(readFileSync(join(dir, 'summary.json'), 'utf8')).costs[1].relative)
        .toBeCloseTo(1.958349 / 0.405577, 7)
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
