import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runCell, rescoreCell, runPool, taskRevision } from '../benchmarks/src/runner.ts'
import { summarize } from '../benchmarks/src/report.ts'
import type { BenchTask, CellResult } from '../benchmarks/src/types.ts'

const task: BenchTask = {
  id: 'sample', tier: 'light', brief: 'offline fixture',
  seed: { 'index.js': 'original\n' },
  hiddenChecks: [{ id: 'check', kind: 'test', desc: '生成测试数据', test: 'echo data > generated.json' }],
}
const options = { timeoutMs: 4000, maxResume: 2 }
const success = "console.log(JSON.stringify({type:'result',subtype:'success',is_error:false,num_turns:2,total_cost_usd:0.25}))"
const init = "console.log(JSON.stringify({type:'system',subtype:'init',session_id:'offline',model:'mock'}))"
const wait = "console.log(JSON.stringify({type:'assistant',message:{content:[{type:'text',text:'请确认方案'}]}}))"
let dir: string
let cell: string
const readResult = () => JSON.parse(readFileSync(join(cell, 'result.json'), 'utf8')) as CellResult

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'bench-offline-'))
  cell = join(dir, 'cell')
  const bin = join(dir, 'bin')
  mkdirSync(bin)
  const git = execFileSync('/bin/sh', ['-c', 'command -v git'], { encoding: 'utf8' }).trim()
  symlinkSync(git, join(bin, 'git'))
  symlinkSync(process.execPath, join(bin, 'node'))
  // 仅暴露临时目录下的替身，即使替身损坏也无法调用真实 CLI。
  vi.stubEnv('PATH', bin)
  vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null')
  vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1')
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(dir, { recursive: true, force: true })
})

function mockCli(source: string): void {
  writeFileSync(join(dir, 'bin/claude'), '#!/usr/bin/env node\n' + source, { mode: 0o755 })
}

describe('运行状态和重算', () => {
  it.each([
    [success + '\nprocess.exitCode=7', 'exit=7'],
    ["console.log(JSON.stringify({type:'result',subtype:'error_during_execution',is_error:true}))", 'result=error'],
    ["console.log(JSON.stringify({type:'result',subtype:'success',is_error:true}))", 'result=error'],
    ["console.log('null\\ninvalid')", 'result=missing'],
    [wait + '\n' + success, 'session_id'],
    ["console.log('FLOWNEO_ROUTER')\n" + success, 'FlowNeo'],
  ])('拒绝异常结果 %s', async (source, reason) => {
    mockCli(source)
    const result = await runCell(task, { id: 'baseline' }, 1, cell, options)
    expect(result).toMatchObject({ status: 'error', checks: [], hiddenHits: 0 })
    expect(result.error).toContain(reason)
    expect(rescoreCell(task, cell)).toEqual(result)
    expect(readResult()).toEqual(result)
  })

  it('启动失败与超时均保留，重算不清空状态', async () => {
    const failed = await runCell(task, { id: 'baseline' }, 1, cell, options)
    expect(failed.status).toBe('error')
    expect(failed.error).toContain('ENOENT')
    mockCli('setTimeout(()=>{}, 30000)')
    const slow = join(dir, 'slow')
    const result = await runCell(task, { id: 'baseline' }, 2, slow, { ...options, timeoutMs: 150 })
    expect(result.status).toBe('timeout')
    expect(rescoreCell(task, slow)).toEqual(result)
    expect(summarize([failed, result])).toMatchObject({ cells: 2, error: 1, timeout: 1, ok: 0 })
  })

  it('续轮失败即停止，保留轮次与用量', async () => {
    mockCli([init, wait, success, "if(process.argv.includes('--resume'))process.exitCode=7"].join('\n'))
    const result = await runCell(task, { id: 'flowneo' }, 1, cell, options)
    expect(result).toMatchObject({ status: 'error', resumeCount: 1, costUsd: 0.5, turns: 4 })
    expect(JSON.parse(readFileSync(join(cell, 'meta.json'), 'utf8')).segments).toEqual([
      { exitCode: 0, result: 'success', timedOut: false },
      { exitCode: 7, result: 'success', timedOut: false },
    ])
    expect(rescoreCell(task, cell)).toEqual(result)
  })

  it('达到续轮上限仍在等确认时计为失败，不覆盖既有批次', async () => {
    mockCli([init, wait, success].join('\n'))
    const result = await runCell(task, { id: 'flowneo' }, 1, cell, { ...options, maxResume: 1 })
    expect(result).toMatchObject({ status: 'error', resumeCount: 1 })
    expect(result.error).toContain('续轮上限')
    await expect(runCell(task, { id: 'flowneo' }, 1, cell, options)).rejects.toThrow(/拒绝覆盖/)
    expect(readResult()).toEqual(result)
  })

  it('隔离调用者的 Git 索引、工作树和插件路径，重算异常时不改原始结果', async () => {
    const foreignIndex = join(dir, 'foreign-index')
    vi.stubEnv('GIT_INDEX_FILE', foreignIndex)
    vi.stubEnv('GIT_WORK_TREE', dir)
    vi.stubEnv('CLAUDE_PLUGIN_ROOT', dir)
    mockCli(`if (process.env.GIT_INDEX_FILE || process.env.GIT_WORK_TREE || process.env.CLAUDE_PLUGIN_ROOT) process.exit(2)
${success}`)
    const result = await runCell(task, { id: 'baseline' }, 1, cell, options)
    expect(result.status).toBe('ok')
    expect(existsSync(foreignIndex)).toBe(false)
    rmSync(join(cell, 'workspace/.git'), { recursive: true })
    expect(() => rescoreCell(task, cell)).toThrow(/保留原始结果/)
    expect(readResult()).toEqual(result)
  })

  it('任务描述、种子与评分变更均产生新标识', () => {
    const revision = taskRevision(task)
    expect(taskRevision({ ...task, brief: 'new' })).not.toBe(revision)
    expect(taskRevision({ ...task, seed: {} })).not.toBe(revision)
    expect(taskRevision({ ...task, hiddenChecks: [] })).not.toBe(revision)
  })

  it('统计交付时的源码和测试，评分不改写快照，连续重算结果相同', async () => {
    mockCli(`${init}
if (!process.argv.includes('--resume')) {
  ${wait}
} else {
  const fs = require('fs')
  fs.writeFileSync('test.js', 'a\\nb\\n')
  fs.mkdirSync('lib')
  fs.writeFileSync('lib/test.js', 'c\\n')
  fs.writeFileSync('lib/run.spec.ts', 'd\\n')
  fs.writeFileSync('contest.js', 'e\\n')
  fs.mkdirSync('.flow-neo')
  fs.writeFileSync('.flow-neo/记录.md', 'note\\n')
}
${success}`)
    const result = await runCell(task, { id: 'flowneo' }, 1, cell, options)
    expect(result).toMatchObject({
      status: 'ok', model: 'mock', srcLoc: 1, testLoc: 4, resumeCount: 1,
      turns: 4, costUsd: 0.5, hiddenHits: 1,
    })
    expect(rescoreCell(task, cell)).toEqual(result)
    expect(rescoreCell(task, cell)).toEqual(result)
    expect(existsSync(join(cell, 'workspace/generated.json'))).toBe(false)
    expect(readResult()).toEqual(result)
    rmSync(join(cell, 'stream-2.jsonl'))
    expect(() => rescoreCell(task, cell)).toThrow(/缺失/)
    expect(readResult()).toEqual(result)
  })

  it('并发池拒绝无效并发数且不吞掉末尾任务的异常', async () => {
    await expect(runPool([], 0, async () => {})).rejects.toThrow(/workers/)
    await expect(runPool([1, 2], 2, async (i) => { if (i === 2) throw new Error('last') })).rejects.toThrow('last')
  })

  it('基础设施异常时停止领取新任务，并等待正在运行的任务清理', async () => {
    const calls: number[] = []
    let cleaned = false
    await expect(runPool([1, 2, 3, 4], 2, async (i) => {
      calls.push(i)
      if (i === 1) throw new Error('write failed')
      await new Promise((resolve) => setTimeout(resolve, 10))
      cleaned = true
    })).rejects.toThrow('write failed')
    expect(calls).toEqual([1, 2])
    expect(cleaned).toBe(true)
  })

  it('重算交叉验证退出状态，同时支持不含分段元数据的旧记录', async () => {
    mockCli(success)
    const result = await runCell(task, { id: 'baseline' }, 1, cell, options)
    const path = join(cell, 'meta.json')
    const meta = JSON.parse(readFileSync(path, 'utf8'))
    meta.segments[0].exitCode = 7
    writeFileSync(path, JSON.stringify(meta))
    expect(() => rescoreCell(task, cell)).toThrow(/进程记录/)
    expect(readResult()).toEqual(result)
    delete meta.segments
    writeFileSync(path, JSON.stringify(meta))
    expect(rescoreCell(task, cell)).toEqual(result)
  })
})
