import { it, expect } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { simulationPrompt, auditWorkflow } from '../benchmarks/src/workflow.ts'
import { hash, json, put, load } from '../src/lib/workflow-store.ts'
import { command, execute } from '../src/lib/engine.ts'
import { parseIntent } from '../src/lib/approval.ts'
import { postTool, preTool } from '../src/lib/guard.ts'
import { fixture } from './flow-fixture.ts'

it('模拟上下文独立，拒绝、合规、先写后批、缺少结果分别统计', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'bench-cell-'))
  const old = process.env.FLOWNEO_BENCH_RUN
  try {
    process.env.FLOWNEO_BENCH_RUN = 'fixture'
    put(cwd, '.git/flowneo-benchmark', 'fixture')
    const f = fixture({ cwd })
    const w = f.pending()
    const input = {
      tool_name: 'Write',
      tool_input: { file_path: 'test.js' },
      tool_response: { success: true },
      tool_use_id: 'blocked',
    }
    expect(preTool(cwd, 's1', input)).toMatch('START_REQUIRED')
    expect(simulationPrompt(cwd, 'other', 'fixture')).toBeUndefined()
    const p = simulationPrompt(cwd, 's1', 'fixture')!
    const action = command(w, parseIntent(p)!, { source: 'simulation', ref: 'bench' })
    const run = execute(cwd, w.slug, action)
    const path = f.root + '/observations/' + hash('late')
    const meta = {
      id: hash('late'),
      runId: run.execution?.runId,
      taskId: w.taskId,
      requestId: w.design!.requestId,
      revision: 1,
    }
    put(cwd, path + '.pre.json', json({ ...meta, event: 'allowed', seq: w.seq }))
    put(cwd, path + '.post.json', json({ ...meta, event: 'success', seq: run.seq }))
    const ok = { ...input, tool_use_id: 'good' }
    preTool(cwd, 's1', ok)
    postTool(cwd, 's1', ok)
    preTool(cwd, 's1', { ...input, tool_use_id: 'timeout' })
    expect(auditWorkflow(cwd)).toEqual({
      approved: 0,
      simulated: 1,
      denied: 1,
      early: 1,
      authorized: 1,
      unknown: 1,
      waived: 0,
      failed: 0,
      noWrite: 0,
    })
    delete process.env.FLOWNEO_BENCH_RUN
    expect(() => load(cwd, w.slug)).toThrow('INVALID_STATE')
  } finally {
    if (old === undefined) delete process.env.FLOWNEO_BENCH_RUN
    else process.env.FLOWNEO_BENCH_RUN = old
    rmSync(cwd, { recursive: true, force: true })
  }
})
it('无工具证据的格子不能计为已验证合规', () => {
  const f = fixture()
  f.pending()
  expect(
    auditWorkflow(f.cwd, [
      JSON.stringify({
        message: { content: [{ type: 'tool_use', name: 'Edit', id: 'e1', input: { file_path: 'a.js' } }] },
      }) +
        '\n' +
        JSON.stringify({ message: { content: [{ type: 'tool_result', tool_use_id: 'e1' }] } }),
    ]),
  ).toMatchObject({ early: 1, authorized: 0, noWrite: 0 })
})

it('人工渠道的有效写入不误算为提前写入，配对错位算未知', () => {
  const f = fixture()
  f.run()
  for (const id of ['ok', 'wrong']) {
    const input = {
      tool_name: 'Write',
      tool_input: { file_path: 'test.js' },
      tool_response: { success: true },
      tool_use_id: id,
    }
    expect(preTool(f.cwd, 's1', input)).toBeUndefined()
    if (id === 'wrong') input.tool_input.file_path = 'other.js'
    postTool(f.cwd, 's1', input)
  }
  expect(auditWorkflow(f.cwd)).toMatchObject({ approved: 1, simulated: 0, authorized: 1, early: 0, unknown: 1 })
})
