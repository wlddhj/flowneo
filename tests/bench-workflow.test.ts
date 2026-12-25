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
      unknownReasons: { MISSING_RESULT: 1 },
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
        JSON.stringify({
          message: { content: [{ type: 'tool_result', tool_use_id: 'e1', is_error: false, content: 'written' }] },
        }),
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

it('同一调用的结果冲突进入未知，失败和空结果不因原始流重投而重复统计', () => {
  const f = fixture()
  f.run()
  const streams: string[] = []
  for (const [id, response] of [
    ['failure', { success: false }],
    ['empty', null],
    ['ok', { success: true }],
    ['conflict', { success: true }],
  ] as const) {
    const tool = {
      tool_name: 'Write',
      tool_input: { file_path: 'test.js' },
      tool_response: response,
      tool_use_id: id,
    }
    expect(preTool(f.cwd, 's1', tool)).toBeUndefined()
    postTool(f.cwd, 's1', tool)
    postTool(f.cwd, 's1', tool)
    if (id === 'conflict') postTool(f.cwd, 's1', { ...tool, tool_response: { success: false } })
    streams.push(
      JSON.stringify({
        message: {
          content: [
            { type: 'tool_use', name: 'Write', id },
            { type: 'tool_result', tool_use_id: id, is_error: false },
          ],
        },
      }),
    )
  }
  expect(auditWorkflow(f.cwd, [...streams, ...streams])).toMatchObject({
    authorized: 1,
    unknown: 2,
    failed: 1,
    conflicts: 1,
    unknownReasons: { CONFLICTING_RESULT: 1, EMPTY_RESULT: 1 },
    early: 0,
    noWrite: 0,
  })
})
it('只有未闭合的流记录时，空结果和缺失响应不作成功证据', () => {
  const f = fixture()
  f.pending()
  const stream = JSON.stringify({
    message: {
      content: [
        { type: 'tool_use', name: 'Write', id: 'x' },
        { type: 'tool_result', tool_use_id: 'x' },
        { type: 'tool_use', name: 'Edit', id: 'y' },
      ],
    },
  })
  expect(auditWorkflow(f.cwd, [stream, stream])).toMatchObject({ unknown: 2, authorized: 0, early: 0, noWrite: 0 })
})

it('写前已拒绝的调用收到宿主失败通知时只计一次拒绝', () => {
  const f = fixture()
  f.pending()
  const action = {
    tool_name: 'Write',
    tool_use_id: 'denied',
    tool_input: { file_path: 'test.js' },
    tool_response: { success: false },
  }
  expect(preTool(f.cwd, 's1', action)).toContain('START_REQUIRED')
  postTool(f.cwd, 's1', action)
  expect(auditWorkflow(f.cwd)).toMatchObject({ denied: 1, unknown: 0, failed: 0, authorized: 0 })
})
