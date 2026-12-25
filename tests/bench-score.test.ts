import { describe, expect, it, beforeEach } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { runChecks } from '../benchmarks/src/score.ts'
import { REFS } from '../benchmarks/src/refs.ts'
import { TASKS } from '../benchmarks/src/tasks/index.ts'
import { API_PAGINATION } from '../benchmarks/src/tasks/heavy.ts'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'flowneo-bench-score-'))
  return () => rmSync(dir, { recursive: true, force: true })
})

function putFiles(files: Record<string, string>) {
  for (const [rel, content] of Object.entries(files)) {
    const file = join(dir, rel)
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, content)
  }
}

/** 参照环境 = 种子 + 参照产出（模拟真实格工作区） */
function putRefWithSeed(seed: Record<string, string>, files: Record<string, string>) {
  putFiles({ ...seed, ...files })
}

it('两个分页探测并行执行，旧脚本写死的端口即使被占用也不访问、不关闭已有服务', async () => {
  let requests = 0
  const existing = createServer((_, res) => { requests++; res.end('unrelated') })
  await new Promise<void>((resolve, reject) => {
    existing.once('error', reject).listen(0, '127.0.0.1', resolve)
  })
  try {
    const address = existing.address()
    if (!address || typeof address === 'string') throw new Error('无 TCP 端口')
    const source = REFS['api-pagination'].good['server.js']
    expect(source).toContain("server.listen(0, '127.0.0.1')")
    putFiles({ 'server.js': source.replace("server.listen(0, '127.0.0.1')",
      `if (require.main === module) server.listen(${address.port}, '127.0.0.1')`) })
    for (const check of API_PAGINATION.hiddenChecks) expect(check.test).not.toMatch(/lsof|kill |\b3000\b/)
    await Promise.all(['page2-slices', 'limit-invalid-fallback'].map((id) => {
      const command = API_PAGINATION.hiddenChecks.find((check) => check.id === id)!.test!
      return promisify(execFile)('/bin/bash', ['-c', command], { cwd: dir, timeout: 6000 })
    }))
    expect(existing.listening).toBe(true)
    expect(requests).toBe(0)
  } finally {
    existing.close()
  }
}, 10_000)

describe('参照自测（good 必全过 / bad 精确 miss）', () => {
  for (const task of TASKS) {
    const ref = REFS[task.id]
    if (!ref) continue
    it(`${task.id}: good 全过`, { timeout: 30_000 }, () => {
      putRefWithSeed(task.seed, ref.good)
      const results = runChecks(task, dir)
      const miss = results.filter((r) => !r.pass).map((r) => r.id)
      expect(miss).toEqual([])
    })
    it(`${task.id}: bad 实际 miss 集 === expectedMiss`, { timeout: 30_000 }, () => {
      putRefWithSeed(task.seed, ref.bad)
      const results = runChecks(task, dir)
      const miss = results.filter((r) => !r.pass).map((r) => r.id).sort()
      expect(miss).toEqual([...ref.expectedMiss].sort())
    })
  }
})

describe('检查点数量门槛（heavy 6~8 / light 2~3，合计 ≥60 为任务 8 后达成）', () => {
  it('先行 3 卡检查点数量在档位区间', () => {
    const heavy = TASKS.filter((t) => t.tier === 'heavy')
    const light = TASKS.filter((t) => t.tier === 'light')
    for (const t of heavy) expect(t.hiddenChecks.length).toBeGreaterThanOrEqual(6)
    for (const t of light) expect(t.hiddenChecks.length).toBeGreaterThanOrEqual(2)
    expect(TASKS.every((t) => REFS[t.id])).toBe(true)
  })
})
