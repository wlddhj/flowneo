import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { version } from '../../package.json'
import { ARMS, repoRoot } from './arms.ts'
import { TASKS, findTask } from './tasks/index.ts'
import { REFS } from './refs.ts'
import { runChecks } from './score.ts'
import { buildClaudeArgs, buildEnv, prepareWorkspace } from './isolate.ts'
import { runCell, runPool, rescoreCell, taskRevision } from './runner.ts'
import { writeReport } from './report.ts'
import type { CellResult } from './types.ts'

const RUNS_DIR = join(homedir(), '.flowneo', 'benchmarks', 'runs')
const RESULTS_DIR = join(repoRoot, 'benchmarks', 'results')

function arg(name: string, fallback: string): string
function arg(name: string): string | undefined
function arg(name: string, fallback?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`)
  if (i < 0) return fallback
  const value = process.argv[i + 1]
  if (!value || value.startsWith('--')) fail(`--${name} 缺少参数值`)
  return value
}

function runStamp(fallback = ''): string {
  const stamp = arg('stamp', fallback)
  if (!stamp || stamp === '.' || stamp === '..' || /[\\/]/.test(stamp)) fail('需要有效的 --stamp <批次名>')
  return stamp
}

function fail(msg: string): never {
  console.error(msg)
  process.exit(1)
}

function selftest(): void {
  let bad = 0
  // 1) 参照自测：good 全过 / bad 精确 miss
  for (const task of TASKS) {
    const ref = REFS[task.id]
    if (!ref) {
      console.error(`缺参照：${task.id}`)
      bad++
      continue
    }
    for (const [kind, files] of [['good', ref.good], ['bad', ref.bad]] as const) {
      const dir = mkdtempSync(join(tmpdir(), `flowneo-selftest-`))
      try {
        // 参照环境 = 种子 + 参照产出（模拟真实格工作区：seed 之上是 agent 的实现）
        for (const [rel, content] of Object.entries({ ...task.seed, ...files })) {
          const file = join(dir, rel)
          mkdirSync(join(file, '..'), { recursive: true })
          writeFileSync(file, content)
        }
        const miss = runChecks(task, dir).filter((r) => !r.pass).map((r) => r.id).sort()
        const expected = kind === 'good' ? [] : [...ref.expectedMiss].sort()
        if (JSON.stringify(miss) !== JSON.stringify(expected)) {
          console.error(`${task.id} ${kind}: 实际 miss ${JSON.stringify(miss)} ≠ 期望 ${JSON.stringify(expected)}`)
          bad++
        }
      } finally {
        rmSync(dir, { recursive: true, force: true })
      }
    }
  }
  // 2) 检查点门槛
  const totalChecks = TASKS.reduce((s, t) => s + t.hiddenChecks.length, 0)
  for (const t of TASKS.filter((t) => t.tier === 'heavy')) {
    if (t.hiddenChecks.length < 6 || t.hiddenChecks.length > 8) {
      console.error(`${t.id}: heavy 检查点 ${t.hiddenChecks.length} 不在 6~8`)
      bad++
    }
  }
  // 3) 隔离断言：baseline/verbal 无 plugin-dir，flowneo 有；隔离环境变量齐备
  const env = buildEnv()
  if (env.CLAUDE_CODE_DISABLE_CLAUDE_MDS !== '1' || env.CLAUDE_CODE_DISABLE_AUTO_MEMORY !== '1') {
    console.error('隔离环境变量缺失')
    bad++
  }
  if (buildClaudeArgs(ARMS.baseline).includes('--plugin-dir')) {
    console.error('baseline 臂不应有 --plugin-dir')
    bad++
  }
  if (!buildClaudeArgs(ARMS.flowneo).includes('--plugin-dir')) {
    console.error('flowneo 臂缺 --plugin-dir')
    bad++
  }
  if (!buildClaudeArgs(ARMS.verbal).includes('--append-system-prompt')) {
    console.error('verbal 臂缺 --append-system-prompt')
    bad++
  }
  if (bad > 0) fail(`selftest 失败：${bad} 项`)
  console.log(`selftest 通过：${TASKS.length} 任务 / ${totalChecks} 检查点 / 隔离断言全过`)
}

/** 遍历某 stamp 下全部格目录（task/cell 两级，均只取目录，跳过 summary.json 等文件） */
function eachCellDir(stamp: string, cb: (taskId: string, cellDir: string) => void): void {
  const root = join(RUNS_DIR, stamp)
  if (!existsSync(root)) fail(`不存在 ${root}`)
  for (const task of readdirSync(root, { withFileTypes: true })) {
    if (!task.isDirectory()) continue
    for (const cell of readdirSync(join(root, task.name), { withFileTypes: true })) {
      if (!cell.isDirectory()) continue
      cb(task.name, join(root, task.name, cell.name))
    }
  }
}

function loadResults(stamp: string): CellResult[] {
  const results: CellResult[] = []
  eachCellDir(stamp, (taskId, cellDir) => {
    const file = join(cellDir, 'result.json')
    if (!existsSync(file)) fail(`批次不完整，缺少 ${file}`)
    const result: CellResult = JSON.parse(readFileSync(file, 'utf8'))
    if (result.task !== taskId || !['ok', 'error', 'timeout'].includes(result.status)) fail(`无效基准结果 ${file}`)
    results.push(result)
  })
  if (!results.length) fail(`批次 ${stamp} 没有可报告的数据`)
  return results
}

async function main(): Promise<void> {
  const mode = process.argv[2]
  if (mode === '--selftest') return selftest()
  if (mode === '--dry') {
    const task = findTask(arg('task', ''))
    const armId = arg('arm', 'baseline')
    if (!Object.hasOwn(ARMS, armId)) fail(`未知臂 ${armId}`)
    const arm = ARMS[armId]
    const model = arg('model')
    const dir = mkdtempSync(join(tmpdir(), 'flowneo-dry-'))
    const seedSha = prepareWorkspace(task, dir)
    console.log('工作区：', dir)
    console.log('seed commit：', seedSha)
    if (model) console.log('--model：', model)
    console.log('将执行：claude', JSON.stringify(['-p', ...buildClaudeArgs(arm, model), '<brief>']).slice(1, -1))
    console.log('brief：', task.brief.slice(0, 80) + '…')
    console.log('（dry 不调 API；工作区保留供检查）')
    return
  }
  if (mode === '--report') {
    const stamp = runStamp()
    const out = writeReport(stamp, loadResults(stamp), join(RUNS_DIR, stamp), RESULTS_DIR)
    return console.log('报告已生成：', out)
  }
  if (mode === '--rescore') {
    const stamp = runStamp()
    let n = 0
    let skipped = 0
    eachCellDir(stamp, (taskId, cellDir) => {
      const result = rescoreCell(findTask(taskId), cellDir)
      if (result.status === 'ok') n++
      else skipped++
    })
    console.log(`rescore 重算 ${n} 格，保留失败记录 ${skipped} 格（未调 API）`)
    return
  }
  if (mode === '--run') {
    // 避免参数拼写错误（如 --task）意外触发整批付费会话。
    const seen = new Set<string>()
    for (let i = 3; i < process.argv.length; i += 2) {
      const option = process.argv[i]
      if (!['--stamp', '--tasks', '--arms', '--runs', '--workers', '--timeout-min', '--model'].includes(option)
        || seen.has(option)) fail(`未知或重复参数 ${option}`)
      seen.add(option)
    }
    const stamp = runStamp(new Date().toISOString().slice(0, 10))
    const taskIds = new Set(arg('tasks', TASKS.map((t) => t.id).join(',')).split(','))
    const armIds = new Set(arg('arms', 'baseline,flowneo,verbal').split(','))
    for (const id of taskIds) findTask(id)
    for (const id of armIds) if (!Object.hasOwn(ARMS, id)) fail(`未知臂 ${id}`)
    const runs = Number(arg('runs', '3'))
    const workers = Number(arg('workers', '4'))
    const timeoutMs = Number(arg('timeout-min', '15')) * 60_000
    const model = arg('model')
    if (!Number.isSafeInteger(runs) || runs < 1 || !Number.isSafeInteger(workers) || workers < 1) {
      fail('--runs 和 --workers 必须为正整数')
    }
    if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) fail('--timeout-min 超出有效范围')
    const batchDir = join(RUNS_DIR, stamp)
    if (existsSync(batchDir)) {
      eachCellDir(stamp, (task, dir) => {
        if (!existsSync(join(dir, 'result.json')) || !existsSync(join(dir, 'meta.json'))) {
          fail(`批次中存在未完成的记录 ${dir}，请使用新的 --stamp`)
        }
        const meta = JSON.parse(readFileSync(join(dir, 'meta.json'), 'utf8'))
        if (meta.model !== model) {
          fail('本批次的 --model 不一致，请使用新的 --stamp')
        }
        if (meta.version !== version || meta.task !== task || meta.taskRevision !== taskRevision(findTask(task))) {
          fail('基准版本或任务定义已变更，请使用新的 --stamp')
        }
      })
    }
    selftest()
    mkdirSync(batchDir, { recursive: true, mode: 0o700 })
    const cells: Array<{ taskId: string; armId: string; runIdx: number }> = []
    for (const taskId of taskIds) for (const armId of armIds) for (let i = 1; i <= runs; i++) cells.push({ taskId, armId, runIdx: i })
    console.log(`运行 ${cells.length} 格（workers=${workers}，timeout=${timeoutMs / 60000}min${model ? `，model=${model}` : ''}）→ ${batchDir}`)
    let done = 0
    await runPool(cells, workers, async ({ taskId, armId, runIdx }) => {
      const cellDir = join(batchDir, taskId, `${armId}-${runIdx}`)
      if (existsSync(join(cellDir, 'result.json'))) {
        done++
        return console.log(`[跳过已存在] ${taskId}/${armId}-${runIdx}`)
      }
      const r = await runCell(findTask(taskId), ARMS[armId], runIdx, cellDir, { timeoutMs, maxResume: 3, model })
      done++
      const rate = r.hiddenTotal ? `${r.hiddenHits}/${r.hiddenTotal}` : '-'
      console.log(`[${done}/${cells.length}] ${taskId}/${armId}-${runIdx} ${r.status} hits=${rate} turns=${r.turns} resume=${r.resumeCount}`)
    })
    const results = loadResults(stamp)
    const out = writeReport(stamp, results, batchDir, RESULTS_DIR)
    console.log(`完成：ok ${results.filter((r) => r.status === 'ok').length} / 共 ${results.length}，报告：${out}`)
    if (results.some((r) => r.status !== 'ok')) process.exitCode = 1
    return
  }
  fail('用法：bench --selftest | --dry --task <id> --arm <id> | --run [--tasks][--arms][--runs][--workers][--timeout-min][--stamp] | --rescore --stamp <s> | --report --stamp <s>')
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error))
  process.exitCode = 1
})
