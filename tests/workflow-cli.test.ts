import { it, expect } from 'vitest'
import { execFile, execFileSync, spawnSync } from 'node:child_process'
import { promisify } from 'node:util'
import { join, resolve } from 'node:path'
import { writeFileSync } from 'node:fs'
import { doc, temp, manifest } from './flow-fixture.ts'
import { files } from '../src/lib/design.ts'
import { load, put } from '../src/lib/workflow-store.ts'
const bin = resolve('dist/cli.js')
const node = process.execPath
const env = { ...process.env, CLAUDE_PLUGIN_ROOT: '', PLUGIN_ROOT: '' }
function sandbox() {
  const cwd = temp()
  const cli = (...args: string[]) =>
    JSON.parse(execFileSync(node, [bin, ...args], { cwd, env, encoding: 'utf8', stdio: 'pipe' }))
  const hook = (name: string, data: unknown) => {
    const raw = execFileSync(node, [resolve('dist/hooks/' + name + '.js')], {
      cwd,
      env,
      input: JSON.stringify(data),
      encoding: 'utf8',
    })
    return raw ? JSON.parse(raw).hookSpecificOutput : {}
  }
  const sid = 'test-host'
  const prompt = (prompt: string, turn_id?: string) => hook('user-prompt-submit', { session_id: sid, prompt, turn_id })
  const write = (n: number, content: string) => put(cwd, '.flow-neo/tasks/demo/' + files[n - 1], content)
  return { cwd, cli, hook, sid, prompt, write }
}
it('独立 Node 进程实际执行 CLI 和四个 Hook，批准、开工和归档独立', () => {
  const { cwd, cli, sid, prompt, write, hook } = sandbox()
  put(cwd, '.flow-neo/config/plugin.config.json', '{"stages":{"skipDesign":true},"reminders":{"perTurn":false}}')
  prompt('先给我看完整设计，确认后再开发')
  const fresh = cli('task', 'new', 'demo', '--session', sid)
  expect(fresh.policy.designMode).toBe('required')
  const status = () => cli('task', 'status', 'demo', '--session', sid)
  const finish = () => cli('task', 'finish', 'demo', '--session', sid)
  write(1, doc(1))
  finish()
  write(2, doc(2, manifest))
  let state = cli('design', 'submit', 'demo', '--session', sid)
  expect(hook('session-start', { session_id: sid }).additionalContext).toContain('pending')
  const tool = {
    session_id: sid,
    tool_name: 'Write',
    tool_input: { file_path: 'test.js' },
    tool_use_id: 'pre',
  }
  expect(hook('pre-tool-use', tool).permissionDecision).toBe('deny')
  expect(prompt('继续').additionalContext).toContain('APPROVAL_REQUIRED')
  const old = state.requestId
  prompt('Q1 选 B ' + old, 't1')
  state = status()
  prompt('按推荐批准并开工 ' + old, 't2')
  expect(status().state).toBe('pending')
  expect(() => cli('design', 'approve', 'demo', '--yes')).toThrow(/INVALID_ARGUMENT/)
  const pipe = spawnSync(node, [bin, 'design', 'approve', 'demo'], {
    cwd,
    encoding: 'utf8',
    input: '批准 ' + state.requestId,
  })
  expect(pipe.stderr).toContain('INTERACTIVE_REQUIRED')
  prompt('按推荐批准 ' + state.requestId, 't3')
  expect(status().state).toBe('approved')
  const startId = status().requestId
  expect(startId).not.toBe(state.requestId)
  prompt('开工 ' + startId, 't4')
  state = status()
  expect(state.canImplement).toBe(true)
  expect(cli('task', 'status', 'demo', '--session', 'other').canImplement).toBe(false)
  expect(cli('design', 'show', 'demo', '--session', 'other').current.canImplement).toBe(false)
  expect(cli('design', 'show', 'demo', '--session', sid).current.canImplement).toBe(true)
  expect(state.answers).toEqual({ Q1: 'B', Q2: 'A' })
  tool.tool_use_id = 'write-1'
  expect(hook('pre-tool-use', tool).permissionDecision).toBeUndefined()
  writeFileSync(join(cwd, 'test.js'), 'export {}')
  hook('post-tool-use', { ...tool, tool_response: { success: true } })
  expect(load(cwd, 'demo').execution?.firstObservedWrite).toBeTruthy()
  write(3, doc(3, { runId: state.runId, tasks: ['T1'], changed: ['test.js'], tests: 'smoke passed', passed: true }))
  expect(finish().state).toBe('reviewing')
  write(4, doc(4) + '\nrunId: ' + state.runId)
  expect(cli('review', 'pass', 'demo', '--session', sid).state).toBe('delivering')
  write(5, doc(5, { runId: state.runId, changed: ['test.js'] }))
  expect(finish().state).toBe('archive_pending')
  expect(prompt('归档 ' + status().requestId, 't5').additionalContext).toContain('archived')
  expect(cli('task', 'list')).toEqual([])
}, 15000)

it('两个并发进程在同一序号提交，只接受一个版本', async () => {
  const { cwd, cli, sid, write } = sandbox()
  cli('task', 'new', 'demo', '--session', sid)
  write(1, doc(1))
  const state = cli('task', 'finish', 'demo', '--session', sid)
  write(2, doc(2, manifest))
  const args = [bin, 'design', 'submit', 'demo', '--session', sid, '--id', state.taskId, '--seq', String(state.seq)]
  const results = await Promise.allSettled([1, 2].map(() => promisify(execFile)(node, args, { cwd, env })))
  expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
  expect(load(cwd, 'demo').log.filter((e) => e.event === 'submit')).toHaveLength(1)
}, 10000)

it('创建后提出先设计会收紧本任务，无法通过换会话或改默认值放宽', () => {
  const { cwd, cli, sid, prompt } = sandbox()
  put(cwd, '.flow-neo/config/plugin.config.json', '{"stages":{"skipDesign":true}}')
  expect(cli('task', 'new', 'demo', '--session', sid).policy.designMode).toBe('waiver')
  prompt('先看方案，确认后再开发')
  expect(load(cwd, 'demo').policy.designMode).toBe('required')
  expect(cli('doctor').config.stages.skipDesign).toBe(true)
})

it('两个独立进程重试同一个 action-id 返回原始创建与暂停结果，不复用变更参数', async () => {
  const { cwd, sid, cli } = sandbox()
  const parallel = async (args: string[]) =>
    Promise.all(
      [1, 2].map(async () => JSON.parse((await promisify(execFile)(node, [bin, ...args], { cwd, env })).stdout)),
    )
  const args = ['task', 'new', 'demo', '--session', sid, '--action-id', 'same-create']
  const result = await parallel(args)
  expect(new Set(result.map((w) => w.taskId)).size).toBe(1)
  expect(result.filter((w) => w.replay)).toHaveLength(1)
  expect(() => cli(...args, '--design')).toThrow('ACTION_CONFLICT')
  const pause = ['task', 'pause', 'demo', '--session', sid, '--seq', '1', '--action-id', 'same-pause']
  const calls = await parallel(pause)
  expect(new Set(calls.map((w) => w.requestId)).size).toBe(1)
  expect(calls.filter((w) => w.replay)).toHaveLength(1)
  expect(load(cwd, 'demo').seq).toBe(2)
  expect(() => cli(...pause.map((x) => (x === '1' ? '2' : x)))).toThrow('ACTION_CONFLICT')
}, 10000)
