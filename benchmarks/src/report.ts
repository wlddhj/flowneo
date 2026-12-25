import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { TASKS } from './tasks/index.ts'
import type { CellResult } from './types.ts'

interface ArmAgg {
  task: string
  arm: string
  n: number
  hits: number
  total: number
  hitRate: number
  artifactsAvg: number
  turnsAvg: number
  reeditAvg: number
  srcLocAvg: number
  testLocAvg: number
  durationAvgMs: number
  costAvgUsd: number
  tokensOutAvg: number
}

function agg(results: CellResult[]): ArmAgg[] {
  const groups = new Map<string, CellResult[]>()
  for (const r of results) {
    const key = `${r.task}|${r.arm}`
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key)!.push(r)
  }
  return [...groups.entries()].map(([key, rs]) => {
    const [task, arm] = key.split('|')
    const ok = rs.filter((r) => r.status === 'ok')
    const n = ok.length
    const avg = (f: (r: CellResult) => number) => (n ? ok.reduce((s, r) => s + f(r), 0) / n : 0)
    const hits = ok.reduce((s, r) => s + r.hiddenHits, 0)
    const total = ok.reduce((s, r) => s + r.hiddenTotal, 0)
    return {
      task,
      arm,
      n,
      hits,
      total,
      hitRate: total ? hits / total : 0,
      artifactsAvg: avg((r) => r.artifacts),
      turnsAvg: avg((r) => r.turns),
      reeditAvg: avg((r) => r.reeditMax),
      srcLocAvg: avg((r) => r.srcLoc),
      testLocAvg: avg((r) => r.testLoc),
      durationAvgMs: avg((r) => r.durationMs),
      costAvgUsd: avg((r) => r.costUsd),
      tokensOutAvg: avg((r) => r.tokensOut),
    }
  }).sort((a, b) => (a.task + a.arm).localeCompare(b.task + b.arm))
}

// 只有两臂成功样本的任务和轮次完全配对时，才展示相对成本。计算使用未舍入的原值。
function costs(results: CellResult[]) {
  const tiers = new Map(TASKS.map((task) => [task.id, task.tier]))
  const groups = new Map<string, Map<string, CellResult[]>>()
  for (const r of results) {
    if (r.status !== 'ok') continue
    const tier = tiers.get(r.task) ?? 'unknown'
    if (!groups.has(tier)) groups.set(tier, new Map())
    const byArm = groups.get(tier)!
    if (!byArm.has(r.arm)) byArm.set(r.arm, [])
    byArm.get(r.arm)!.push(r)
  }
  const mean = (rows: CellResult[]) => rows.reduce((sum, r) => sum + r.costUsd, 0) / rows.length
  const keys = (rows: CellResult[]) => rows.map((r) => `${r.task}/${r.run}`).sort().join('|')
  return [...groups].flatMap(([tier, byArm]) => {
    const base = byArm.get('baseline') ?? []
    return [...byArm].map(([arm, rows]) => {
      const costAvgUsd = mean(rows)
      const relative = arm !== 'baseline' && base.length && keys(base) === keys(rows) && mean(base) > 0
        ? costAvgUsd / mean(base) : null
      return { tier, arm, n: rows.length, costAvgUsd, relative }
    })
  })
}

export function summarize(results: CellResult[]) {
  return {
    cells: results.length,
    ok: results.filter((r) => r.status === 'ok').length,
    timeout: results.filter((r) => r.status === 'timeout').length,
    error: results.filter((r) => r.status === 'error').length,
    workflow: results.filter(r => r.arm === 'flowneo').map(r => ({
      task:r.task, run:r.run, status:r.status, ...(r.workflow ?? { unknown:1 }),
    })),
    groups: agg(results),
    costs: costs(results),
  }
}

/** 生成 summary.json 与 md 报告（数据表全量；「分析与局限」节由人工补充） */
export function writeReport(stamp: string, results: CellResult[], runsDir: string, outDir: string): string {
  const summary = summarize(results)
  writeFileSync(join(runsDir, 'summary.json'), JSON.stringify(summary, null, 2))
  const lines: string[] = []
  lines.push(`# FlowNeo 基准报告 ${stamp}`, '')
  lines.push('## Setup', '')
  const versions = (key: 'model' | 'cliVersion') =>
    [...new Set(results.map((r) => r[key] || '未记录'))].join('、') || '未记录'
  lines.push(`- 会话上报的模型为 ${versions('model')}，CLI 版本为 ${versions('cliVersion')}`)
  lines.push(`- 格数：${summary.cells}（ok ${summary.ok} / timeout ${summary.timeout} / error ${summary.error}）`)
  lines.push('- 臂定义：baseline（裸 CC）/ flowneo（--plugin-dir 本仓库）/ verbal（--append-system-prompt 一句话）')
  lines.push('- 仅 flowneo 臂加载插件。各臂检测到停等时至多自动续轮 3 次，用量计入对应臂。')
  lines.push('- 汇总只计成功格。成本取自 CLI 的 total_cost_usd，失败格可能也产生费用。工件数只统计文件是否存在。', '')
  lines.push(
    '## 阶段流转与写入时序',
    '',
    '按 FlowNeo 格逐项统计。包含失败格，旧数据缺证据标为未知。模拟批准与用户渠道分别计数。未知包含缺少结果、未配对和证据冲突。每个调用只计一次，冲突列为未知的子集。',
    '',
    '| task | run | 用户渠道 | 模拟 | 豁免 | 已拦截 | 提前写入 | 合规写入 | 未知 | 其中冲突 | 工具失败 | 未写入 |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
  )
  for (const r of results.filter((r) => r.arm === 'flowneo')) {
    const a = r.workflow
    const values = a
      ? [
          a.approved,
          a.simulated,
          a.waived,
          a.denied,
          a.early,
          a.authorized,
          a.unknown,
          a.conflicts ?? 0,
          a.failed,
          a.noWrite,
        ]
      : ['—', '—', '—', '—', '—', '—', 1, '—', '—', '—']
    lines.push('| ' + [r.task, r.run, ...values].join(' | ') + ' |')
  }
  const reasons = results.filter((r) => r.arm === 'flowneo' && r.workflow?.unknownReasons)
  if (reasons.length) {
    lines.push('', '未知项明细', '')
    for (const r of reasons)
      lines.push(
        '- ' +
          r.task +
          ' #' +
          r.run +
          '　' +
          Object.entries(r.workflow!.unknownReasons!)
            .map(([k, n]) => k + ' × ' + n)
            .join('，'),
      )
  }
  lines.push('')
  lines.push('## 成本对比', '', '| 档位 | arm | n | 美元/格 | 相对同档 baseline |', '|---|---|---|---|---|')
  for (const row of summary.costs) {
    const ratio = row.relative
    const change = ratio === null ? '—'
      : `${ratio.toFixed(2)}×（${ratio >= 1 ? '+' : ''}${((ratio - 1) * 100).toFixed(1)}%）`
    lines.push(`| ${row.tier} | ${row.arm} | ${row.n} | ${row.costAvgUsd.toFixed(5)} | ${change} |`)
  }
  lines.push('', '相对成本仅在成功格的任务及轮次完全配对、基线均值大于零时展示。', '')
  lines.push('## 任务 × 臂汇总', '')
  lines.push('| task | arm | n | 漏需求命中 | 工件 | turns | 重编 | srcLoc | testLoc | 时长s | cost$ | tokOut |')
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|')
  for (const g of summary.groups) {
    if (!g.n) {
      lines.push(`| ${g.task} | ${g.arm} | 0 | — | — | — | — | — | — | — | — | — |`)
      continue
    }
    const rate = g.total ? `${g.hits}/${g.total} (${(g.hitRate * 100).toFixed(0)}%)` : '—'
    lines.push(
      `| ${g.task} | ${g.arm} | ${g.n} | ${rate} | ${g.artifactsAvg.toFixed(1)} | ${g.turnsAvg.toFixed(1)} | ${g.reeditAvg.toFixed(1)} | ${g.srcLocAvg.toFixed(0)} | ${g.testLocAvg.toFixed(0)} | ${(g.durationAvgMs / 1000).toFixed(0)} | ${g.costAvgUsd.toFixed(3)} | ${g.tokensOutAvg.toFixed(0)} |`,
    )
  }
  lines.push('', '## 逐格数据', '')
  lines.push('| task | arm | run | status | hits | turns | 重编 | srcLoc | testLoc | 时长s | cost$ | 续轮 |')
  lines.push('|---|---|---|---|---|---|---|---|---|---|---|---|')
  for (const r of results) {
    const hits = r.status === 'ok' ? `${r.hiddenHits}/${r.hiddenTotal}` : '—'
    lines.push(
      `| ${r.task} | ${r.arm} | ${r.run} | ${r.status} | ${hits} | ${r.turns} | ${r.reeditMax} | ${r.srcLoc} | ${r.testLoc} | ${(r.durationMs / 1000).toFixed(0)} | ${r.costUsd.toFixed(3)} | ${r.resumeCount} |`,
    )
  }
  mkdirSync(outDir, { recursive: true })
  const outFile = join(outDir, `${stamp}-bench.md`)
  const previous = existsSync(outFile) ? readFileSync(outFile, 'utf8') : ''
  const heading = '## 分析与局限'
  const start = previous.indexOf('\n' + heading + '\n')
  lines.push('', start >= 0 ? previous.slice(start + 1).trimEnd()
    : heading + '\n\n检查点命中率按成功格的命中数与检查点总数计算。自动续轮和文件数量不能证明用户确认或阶段顺序。')
  writeFileSync(outFile, lines.join('\n') + '\n')
  return outFile
}
