import { spawn } from 'node:child_process'
import { auditWorkflow, simulationPrompt } from './workflow.ts'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync, readdirSync, mkdirSync, writeFileSync, readFileSync, mkdtempSync, cpSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { version } from '../../package.json'
import type { Arm, BenchTask, CellResult } from './types.ts'
import { prepareWorkspace, buildClaudeArgs, buildEnv } from './isolate.ts'
import { parseStream, aggregate, reeditMax, isWaitingConfirm, type StreamStats } from './metrics.ts'
import { runChecks, countArtifacts, locStats } from './score.ts'

export interface RunOpts {
  timeoutMs: number
  maxResume: number
}

// 任务说明、种子和评分命令的任一变化都会使旧批次失效。显式 --rescore 仍可更新评分。
export function taskRevision(task: BenchTask): string {
  return createHash('sha256').update(JSON.stringify(task)).digest('hex')
}

interface SegmentOutcome {
  streamText: string
  timedOut: boolean
  exitCode: number | null
  errorMessage?: string
}

/** 跑一段 claude 会话（spawn 进程组，超时树杀），stdout 为流文本 */
function runSegment(args: string[], env: NodeJS.ProcessEnv, timeoutMs: number, cwd: string): Promise<SegmentOutcome> {
  return new Promise((resolve) => {
    const child = spawn('claude', args, { env, cwd, detached: true, stdio: ['ignore', 'pipe', 'ignore'] })
    let out = ''
    let timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      if (!child.pid || child.pid <= 1) return
      try {
        process.kill(-child.pid, 'SIGKILL')
      } catch {
        child.kill('SIGKILL')
      }
    }, timeoutMs)
    child.stdout.setEncoding('utf8').on('data', (c) => (out += c))
    child.on('error', (err) => {
      clearTimeout(timer)
      resolve({ streamText: out, timedOut, exitCode: null, errorMessage: String(err) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ streamText: out, timedOut, exitCode: code })
    })
  })
}

const PROMPT_PREFIX = '请在本目录完成以下开发任务：\n\n'

/** 单格执行：仓外隔离工作区（防路径泄露与外层 package.json 污染）→ 会话（停等自动续轮）→ 评分 → 工作区移入 runs/ → result.json */
export async function runCell(
  task: BenchTask,
  arm: Arm,
  runIdx: number,
  cellDir: string,
  opts: RunOpts & { model?: string },
): Promise<CellResult> {
  mkdirSync(cellDir, { recursive: true })
  if (readdirSync(cellDir).length) throw new Error(`已有基准记录，拒绝覆盖 ${cellDir}`)
  // 工作区先建在系统 tmp（仓外）：agent 看不到 benchmarks 路径，require 也不受仓库 package.json 波及；跑完移入 runs/
  const workdir = mkdtempSync(join(tmpdir(), 'bench-cell-'))
  const parts: StreamStats[] = []
  let resumeCount = 0
  let prompt = PROMPT_PREFIX + task.brief
  let sessionId: string | null = null
  let status: CellResult['status'] = 'ok'
  let error: string | undefined

  try {
    const seedSha = prepareWorkspace(task, workdir)
    const segments: { exitCode: number | null; timedOut: boolean; result: StreamStats['outcome'] }[] = []
    const meta = {
      version, task: task.id, taskRevision: taskRevision(task), arm: arm.id,
      run: runIdx, seedSha, model: opts.model, segments,
    }
    const metaFile = join(cellDir, 'meta.json')
    writeFileSync(metaFile, JSON.stringify(meta, null, 2), { flag: 'wx' })
    const env = buildEnv()
    const simulation = randomUUID()
    const streams: string[] = []
    if (arm.id === 'flowneo') {
      env.FLOWNEO_BENCH_RUN = simulation
      writeFileSync(join(workdir,'.git/flowneo-benchmark'), simulation, { flag: 'wx' })
    }
    const baseArgs = buildClaudeArgs(arm, opts.model)
    const deadline = Date.now() + opts.timeoutMs
    while (true) {
      const args = sessionId
        ? ['-p', '--resume', sessionId, ...baseArgs, prompt]
        : ['-p', ...baseArgs, prompt]
      const remain = deadline - Date.now()
      if (remain <= 0) {
        status = 'timeout'
        break
      }
      const seg = await runSegment(args, env, remain, workdir)
      writeFileSync(join(cellDir, `stream-${parts.length + 1}.jsonl`), seg.streamText)
      const stats = parseStream(seg.streamText)
      segments.push({ exitCode: seg.exitCode, timedOut: seg.timedOut, result: stats.outcome })
      writeFileSync(metaFile, JSON.stringify(meta, null, 2))
      parts.push(stats)
      streams.push(seg.streamText)
      sessionId = stats.sessionId ?? sessionId
      if (seg.timedOut) {
        status = 'timeout'
        break
      }
      if (seg.errorMessage || seg.exitCode !== 0 || stats.outcome !== 'success') {
        status = 'error'
        error = seg.errorMessage ?? `第 ${parts.length} 段运行失败，exit=${seg.exitCode}，result=${stats.outcome}`
        break
      }
      let reply
      try {
        if (arm.id === 'flowneo') reply = simulationPrompt(workdir, sessionId, simulation)
      } catch (e) { status = 'error'; error = '流程状态损坏 ' + String(e); break }
      const wait = reply ? 'confirm' : isWaitingConfirm(stats.lastAssistantText, stats.askUserCalled)
      if (wait && (!sessionId || resumeCount >= opts.maxResume)) {
        status = 'error'
        error = sessionId ? '已达到续轮上限，仍待确认' : '缺少续轮所需的 session_id'
        break
      }
      if (wait) {
        resumeCount += 1
        prompt = reply ?? (wait === 'archive' ? '迁移至 history' : '确认')
        continue
      }
      break
    }
    // 最后才写入完成标记 result.json，缺少工作区或流的中断记录不能被当作成功。
    cpSync(workdir, join(cellDir, 'workspace'), { recursive: true })
    const result = finish(task, arm, runIdx, workdir, seedSha, parts, resumeCount, status, error)
    if (arm.id === 'flowneo') result.workflow = auditWorkflow(workdir,streams)
    writeFileSync(join(cellDir, 'result.json'), JSON.stringify(result, null, 2), { flag: 'wx' })
    return result
  } finally {
    rmSync(workdir, { recursive: true, force: true })
  }
}

function finish(
  task: BenchTask,
  arm: Arm,
  runIdx: number,
  workdir: string,
  seedSha: string,
  parts: StreamStats[],
  resumeCount: number,
  status: CellResult['status'],
  error?: string,
): CellResult {
  const stats = aggregate(parts)
  if (status === 'ok' && arm.id !== 'flowneo' && stats.flowneoSeen) {
    status = 'error'
    error = '对照组检测到 FlowNeo 注入痕迹'
  }
  const model = stats.model ?? undefined
  let checks: CellResult['checks'] = []
  let artifacts = 0
  let srcLoc = 0
  let testLoc = 0
  if (status === 'ok') {
    // 部分检查会生成数据或改写配置。先统计交付物，再只在一次性副本上运行评分。
    const scratch = mkdtempSync(join(tmpdir(), 'bench-score-'))
    try {
      cpSync(workdir, scratch, { recursive: true })
      artifacts = countArtifacts(scratch)
      const loc = locStats(scratch, seedSha)
      srcLoc = loc.srcLoc
      testLoc = loc.testLoc
      checks = runChecks(task, scratch)
    } catch (e) {
      status = 'error'
      error = `评分失败，${String(e)}`
    } finally {
      rmSync(scratch, { recursive: true, force: true })
    }
  }
  const result: CellResult = {
    task: task.id,
    arm: arm.id,
    run: runIdx,
    status,
    hiddenHits: checks.filter((c) => c.pass).length,
    hiddenTotal: task.hiddenChecks.length,
    checks,
    artifacts,
    turns: stats.turns,
    reeditMax: reeditMax(stats),
    srcLoc,
    testLoc,
    durationMs: stats.durationMs,
    tokensIn: stats.tokensIn,
    tokensOut: stats.tokensOut,
    costUsd: stats.costUsd,
    resumeCount,
    routerSeen: stats.flowneoSeen,
    ...(model ? { model } : {}),
    ...(stats.cliVersion ? { cliVersion: stats.cliVersion } : {}),
    ...(error ? { error } : {}),
  }
  return result
}

/** 简单并行池：逐格取出执行，保持至多 workers 个在飞 */
export async function runPool<T>(items: T[], workers: number, fn: (item: T) => Promise<void>): Promise<void> {
  if (!Number.isInteger(workers) || workers < 1) throw new Error('workers 必须为正整数')
  const queue = items.values()
  let failure: { reason: unknown } | undefined
  const runWorker = async () => {
    while (!failure) {
      const item = queue.next()
      if (item.done) return
      try {
        await fn(item.value)
      } catch (reason) {
        // 写入等基础设施出错时不再启动付费会话，已启动的任务完成清理后再退出。
        failure ??= { reason }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(workers, items.length) }, runWorker))
  if (failure) throw failure.reason
}

/** 仅重算成功格。没有可信的运行记录，不能通过重算推断进程成功。 */
export function rescoreCell(task: BenchTask, cellDir: string): CellResult {
  const file = join(cellDir, 'result.json')
  if (!existsSync(file)) throw new Error(`缺少原始结果 ${file}`)
  const previous: CellResult = JSON.parse(readFileSync(file, 'utf8'))
  if (previous.status === 'timeout' || previous.status === 'error') return previous
  if (previous.status !== 'ok') throw new Error(`未知的运行状态 ${file}`)
  const meta = JSON.parse(readFileSync(join(cellDir, 'meta.json'), 'utf8'))
  if (meta.task !== task.id || previous.task !== task.id || previous.arm !== meta.arm || previous.run !== meta.run) {
    throw new Error(`原始运行记录与元数据不一致 ${cellDir}`)
  }
  // 允许读取旧格式。新版已记录每段进程结果，重算前须与成功状态交叉核对。
  if (meta.segments !== undefined && (!Array.isArray(meta.segments)
    || meta.segments.length !== previous.resumeCount + 1
    || meta.segments.some((s: Partial<SegmentOutcome> & { result?: string }) =>
      s?.exitCode !== 0 || s.timedOut !== false || s.result !== 'success'))) {
    throw new Error(`会话进程记录与成功状态不一致，保留原始结果 ${cellDir}`)
  }
  const parts: StreamStats[] = []
  const count = readdirSync(cellDir).filter((f) => /^stream-\d+\.jsonl$/.test(f)).length
  if (!count || count !== previous.resumeCount + 1) throw new Error(`会话流段缺失或多余 ${cellDir}`)
  for (let i = 1; i <= count; i++) {
    const part = parseStream(readFileSync(join(cellDir, `stream-${i}.jsonl`), 'utf8'))
    if (part.outcome !== 'success') throw new Error(`第 ${i} 段 result=${part.outcome}，保留原始结果 ${cellDir}`)
    parts.push(part)
  }
  const scored = finish(task, { id: meta.arm }, meta.run, join(cellDir, 'workspace'), meta.seedSha, parts, count - 1, 'ok')
  if (scored.status !== 'ok') throw new Error(`重算失败，保留原始结果 ${cellDir}。原因 ${scored.error}`)
  // 重算仅更新评分。会话用量、真实模型和初次运行状态以原记录为准。
  const { checks, hiddenHits, hiddenTotal, srcLoc, testLoc, artifacts } = scored
  const updated = { ...previous, checks, hiddenHits, hiddenTotal, srcLoc, testLoc, artifacts }
  writeFileSync(file, JSON.stringify(updated, null, 2))
  return updated
}
