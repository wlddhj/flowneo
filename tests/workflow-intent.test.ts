import { constraints } from '../src/lib/session-constraints.ts'
import { archive } from '../src/lib/archive.ts'
import { it, expect } from 'vitest'
import { execFile, execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { existsSync, rmSync } from 'node:fs'
import { fixture, manifest } from './flow-fixture.ts'
import { code } from '../src/lib/approval.ts'
import { stopPreview, reconcileStop } from '../src/lib/claims.ts'
import { receiveInput, reserve } from '../src/lib/input-receipts.ts'
import { resultHolds, resultPreview, reconcileResult } from '../src/lib/observations.ts'
import { auditWorkflow } from '../benchmarks/src/workflow.ts'
import { hash } from '../src/lib/workflow-store.ts'
import { command, execute, inspect } from '../src/lib/engine.ts'
import { preTool, postTool } from '../src/lib/guard.ts'
import { read, put } from '../src/lib/workflow-store.ts'
import { runWorkflow } from '../src/cli/workflow.ts'

const send = (cwd: string, prompt: string, turn_id?: string, session_id = 's1') =>
  execFileSync(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], {
    cwd,
    encoding: 'utf8',
    input: JSON.stringify({ session_id, prompt, turn_id }),
  })
const write = (file_path = 'src/a', tool_use_id = 'a') => ({
  tool_name: 'Write',
  tool_input: { file_path },
  tool_use_id,
})
const binding = '.flow-neo/sessions/s1.md'

it('提前开工被拒后，只批准，重投不能启动', () => {
  const f = fixture(),
    id = code(f.pending())
  const old = '开工 ' + id
  send(f.cwd, old, 'early')
  const current = code(f.current())
  expect(current).not.toBe(id)
  send(f.cwd, '按推荐批准 ' + current, 'approve')
  const approved = f.current()
  expect(approved.state).toBe('approved')
  expect(code(approved)).not.toBe(current)
  expect(approved.decision?.requestId).toBe(current)
  expect(send(f.cwd, old, 'early')).toContain('replayed')
  expect(f.current()).toEqual(approved)
  send(f.cwd, '开工 ' + code(approved), 'new')
  expect(f.current().state).toBe('implementing')
})
it.each(['same', undefined])('同阶段解除阻塞后必须重新开工 %s', (id) => {
  const a = fixture()
  a.run()
  const b = fixture({ cwd: a.cwd, name: 'b', sid: 's2' })
  b.pending()
  const old = '开工 ' + code(b.step('approve', { recommend: true }))
  send(a.cwd, old, id, 's2')
  a.step('pause')
  send(a.cwd, old, id, 's2')
  expect(b.current().state).toBe('approved')
  send(a.cwd, '开工 ' + code(b.current()), 'new', 's2')
  expect(b.current().state).toBe('implementing')
})
it('暂停前的开工号和交付前的归档号过期', () => {
  const f = fixture()
  const archive = '归档 ' + code(f.pending())
  send(f.cwd, archive, 'move')
  const id = code(f.step('approve', { recommend: true }))
  f.step('pause')
  f.step('resume')
  send(f.cwd, '开工 ' + id, 'start')
  expect(f.current().state).toBe('approved')
  f.step('start')
  f.finish()
  f.review()
  f.deliver()
  send(f.cwd, archive, 'move')
  expect(existsSync(join(f.cwd, f.root))).toBe(true)
  send(f.cwd, '归档 ' + code(f.current()), 'now')
  expect(existsSync(join(f.cwd, f.root))).toBe(false)
})
it('原任务停写重投不会转投新任务，同号不同内容停写优先', () => {
  const f = fixture()
  f.run()
  send(f.cwd, '请暂停开发', 'a')
  const b = fixture({ cwd: f.cwd, name: 'b' })
  const pending = b.pending()
  send(f.cwd, '按推荐批准并开工 ' + code(pending), 'b')
  send(f.cwd, '请暂停开发', 'a')
  expect(b.current().holds).toEqual([])
  send(f.cwd, '请暂停开发', 'b')
  expect(b.current().holds).toContain('paused')
})
it.each(['missing', 'stale', 'multiple'])('索引%s时登记的停写在恢复后仍有效', (mode) => {
  const a = fixture()
  a.run()
  if (mode === 'multiple') a.step('pause')
  const f = mode === 'multiple' ? fixture({ cwd: a.cwd, name: 'b' }) : a
  if (f !== a) f.run()
  const original = read(f.cwd, binding)!
  if (mode === 'stale') put(f.cwd, binding, original.replace('epoch: 1', 'epoch: 2'))
  else rmSync(join(f.cwd, binding))
  send(f.cwd, '先别修改代码', 'stop')
  put(f.cwd, binding, original)
  expect(preTool(f.cwd, 's1', write())).toMatch(/PAUSED|STOP_PENDING/)
  expect(inspect(f.cwd, f.current()).canImplement).toBe(false)
  expect(
    preTool(f.cwd, 's1', {
      tool_name: 'apply_patch',
      tool_input: { patch: '*** Begin Patch\n*** Add File: src/b\n+x\n*** End Patch' },
    }),
  ).toBeTruthy()
})
it('两个路径字段和补丁正文须各自一致', () => {
  const f = fixture()
  f.run()
  const pre = (filePath: string) =>
    preTool(f.cwd, 's1', { ...write('src/a', filePath), tool_input: { file_path: 'src/a', filePath } })
  expect(pre(join(f.cwd, 'src/a'))).toBeUndefined()
  expect(pre('outside')).toBeTruthy()
  const patch = '*** Begin Patch\n*** Add File: src/a\n+x\n*** End Patch'
  expect(
    preTool(f.cwd, 's1', {
      tool_name: 'apply_patch',
      tool_input: { patch, command: patch.replace('+x', '+y') },
    }),
  ).toBeTruthy()
})
it('回传输入异常时保留原调用和返回范围', () => {
  const f = fixture()
  f.run()
  preTool(f.cwd, 's1', write())
  postTool(f.cwd, 's1', { ...write('bad?name'), tool_response: { success: true, filePath: 'other' } })
  const state = inspect(f.cwd, f.current())
  expect(state.pendingEvidence[0].paths).toEqual(['src/a', 'other'])
  expect(state.canImplement).toBe(false)
})
it('无归属结果只限制涉及的文件及阶段流转', () => {
  const f = fixture()
  f.run()
  const input = { ...write('other', 'lost'), tool_response: { success: true, filePath: 'src/a' } }
  postTool(f.cwd, 's1', input)
  expect(preTool(f.cwd, 's1', write())).toContain('UNASSIGNED_RESULT')
  expect(preTool(f.cwd, 's1', { tool_name: 'Bash', tool_input: { command: 'make' } })).toBeTruthy()
  expect(() => f.finish()).toThrow('UNASSIGNED_RESULT')
  expect(preTool(f.cwd, 's1', write('src/b', 'b'))).toBeUndefined()
  expect(f.current().holds).toEqual([])
})
it('迟到仅计一次调用，保留两份证据', () => {
  const f = fixture()
  f.run()
  preTool(f.cwd, 's1', write())
  f.step('cancel')
  const op = { ...write(), tool_response: { success: true } }
  postTool(f.cwd, 's1', op)
  postTool(f.cwd, 's1', op)
  const view = inspect(f.cwd, f.current())
  expect(view.pendingEvidence).toHaveLength(2)
  expect(view).toMatchObject({ pendingCalls: [{ paths: ['src/a'], evidenceCount: 2 }] })
})
it('历史只读查询不刷新工作流', async () => {
  const f = fixture()
  f.pending(manifest)
  f.write(2, 'edited')
  const before = f.current()
  const result = await runWorkflow(f.cwd, 'design', ['show', 'demo', '--read-only', '--session', 's1'])
  expect(result).toMatchObject({
    integrity: 'verified',
    current: { verificationScope: 'content-only', blockers: expect.arrayContaining(['STALE_REQUEST']) },
  })
  expect(f.current()).toEqual(before)
})

it('中断前只登记不代办，主日志已落盘则恢复回执', () => {
  for (const commit of [false, true]) {
    const f = fixture(),
      w = f.pending(),
      request = code(w),
      prompt = '按推荐批准 ' + request
    const receipt = receiveInput(f.cwd, 's1', 'turn', prompt, 'approve', w)
    const c = command(w, { action: 'approve', request, recommend: true }, { source: 'host_input', ref: receipt.ref })
    c.actionId = receipt.ref
    c.reservation = reserve(f.cwd, w, c, receipt.ref)
    if (commit) execute(f.cwd, 'demo', c)
    const before = f.current()
    expect(code(before)).not.toBe(request)
    expect(send(f.cwd, prompt, 'turn')).toContain(commit ? 'applied' : 'pending')
    expect(f.current()).toEqual(before)
  }
})
it('组合命令部分成功不补执行，重复成功不增加执行批次', () => {
  const a = fixture()
  a.run()
  const b = fixture({ cwd: a.cwd, sid: 's2', name: 'b' }),
    pending = b.pending()
  const prompt = '按推荐批准并开工 ' + code(pending)
  expect(send(b.cwd, prompt, 'first', 's2')).toContain('已批准')
  a.step('pause')
  expect(send(b.cwd, prompt, 'first', 's2')).toContain('partial')
  expect(b.current().state).toBe('approved')
  const start = '开工 ' + code(b.current())
  send(a.cwd, start, 'next', 's2')
  const running = b.current()
  expect(send(a.cwd, start, 'next', 's2')).toContain('replayed')
  expect(b.current()).toEqual(running)
  expect(running.batches).toHaveLength(1)
  expect(send(a.cwd, '撤回 ' + code(running), 'next', 's2')).toContain('ACTION_CONFLICT')
  expect(b.current()).toEqual(running)
})
it('锁忙后即使缺少投递编号也不能重开工', () => {
  const f = fixture()
  f.pending()
  const msg = '开工 ' + code(f.step('approve', { recommend: true }))
  const lock = '.flow-neo/runtime/project.lock'
  put(f.cwd, lock, JSON.stringify({ pid: process.pid }))
  expect(send(f.cwd, msg)).toContain('LOCK_BUSY')
  rmSync(join(f.cwd, lock))
  send(f.cwd, msg)
  expect(f.current().state).toBe('approved')
  send(f.cwd, '开工 ' + code(f.current()))
  expect(f.current().state).toBe('implementing')
}, 10000)
it('停写只冻结相关候选，核对拒绝变化现场，用户明确恢复后才能续写', () => {
  const a = fixture()
  a.run()
  const b = fixture({ cwd: a.cwd, sid: 's2', name: 'b' })
  b.pending({ ...manifest, scope: ['lib/'] })
  b.step('approve-start', { recommend: true })
  const original = read(a.cwd, binding)!
  rmSync(join(a.cwd, binding))
  send(a.cwd, '请暂停开发', 'no-binding')
  put(a.cwd, binding, original)
  const preview = stopPreview(a.cwd, 's1')!
  expect(preTool(a.cwd, 's2', write('lib/b'))).toBeUndefined()
  put(a.cwd, 'src/a', 'x')
  expect(() => reconcileStop(a.cwd, 's1', preview.digest, 'demo')).toThrow('STALE_REQUEST')
  expect(() => reconcileStop(a.cwd, 's1', stopPreview(a.cwd, 's1')!.digest, 'b')).toThrow('INVALID_ARGUMENT')
  reconcileStop(a.cwd, 's1', stopPreview(a.cwd, 's1')!.digest, 'demo')
  expect(preTool(a.cwd, 's1', write())).toContain('PAUSED')
  a.step('resume')
  expect(preTool(a.cwd, 's1', write('src/a', 'new'))).toBeUndefined()
})
it('新证据、文件变化、占用与核对后重投分别判定', () => {
  const a = fixture()
  a.run()
  const input = { ...write('outside', 'orphan'), tool_response: { success: true, file_path: 'src/a' } }
  postTool(a.cwd, 's1', input)
  const id = resultHolds(a.cwd)[0].record
  const view = resultPreview(a.cwd, id)
  put(a.cwd, 'src/a', 'data')
  expect(() => reconcileResult(a.cwd, id, view.digest)).toThrow('STALE_REQUEST')
  const current = resultPreview(a.cwd, id)
  const different = { ...input, tool_response: { success: false, file_path: 'src/b' } }
  postTool(a.cwd, 's1', different)
  expect(() => reconcileResult(a.cwd, id, current.digest)).toThrow('STALE_REQUEST')
  expect(preTool(a.cwd, 's1', write('src/b'))).toContain('UNASSIGNED_RESULT')
  expect(resultPreview(a.cwd, id).entry.evidenceCount).toBe(2)
  reconcileResult(a.cwd, id, resultPreview(a.cwd, id).digest)
  postTool(a.cwd, 's1', input)
  expect(resultHolds(a.cwd)).toHaveLength(0)
  postTool(a.cwd, 's1', { ...input, tool_response: { success: true, filePath: 'src/c' } })
  expect(resultHolds(a.cwd)[0].paths).toContain('src/c')
  expect(auditWorkflow(a.cwd)).toMatchObject({ unknown: 1, authorized: 0 })
})
it('输入无法解析的补丁不被当作普通缺失，写后结果仍纳入核对', () => {
  const f = fixture()
  f.run()
  const patch = '*** Begin Patch\n*** Add File: src/a\n+x\n*** End Patch'
  const input = {
    tool_name: 'apply_patch',
    tool_use_id: 'patch',
    tool_input: { patch, command: patch.replace(/\n/g, '\r\n') },
  }
  expect(preTool(f.cwd, 's1', input)).toBeUndefined()
  postTool(f.cwd, 's1', {
    ...input,
    tool_input: { patch: '' },
    tool_response: 'Exit code: 0\nWall time: 0.1 seconds\nOutput:\nSuccess. Updated the following files:\nA src/b\n',
  })
  expect(inspect(f.cwd, f.current()).pendingEvidence[0]).toMatchObject({
    paths: ['src/a', 'src/b'],
    reason: 'INVALID_CALLBACK_INPUT',
  })
  expect(auditWorkflow(f.cwd)).toMatchObject({ conflicts: 1, unknown: 1 })
  expect(preTool(f.cwd, 's1', write())).toContain('PAUSED')
})
it('独立用户核对拒绝非交互管道，纯查询参数不得用于写操作', async () => {
  const f = fixture()
  f.run()
  postTool(f.cwd, 's1', write('test.js'))
  const id = resultHolds(f.cwd)[0].record
  for (const args of [
    ['reconcile-stop', '--session', 's1'],
    ['reconcile-result', '--record', id],
  ])
    await expect(runWorkflow(f.cwd, 'task', args)).rejects.toThrow('INTERACTIVE_REQUIRED')
  await expect(runWorkflow(f.cwd, 'task', ['status', 'demo', '--read-only'])).resolves.toMatchObject({readOnly:true})
  for(const action of ['finish','pause','bind','cancel'])
    await expect(runWorkflow(f.cwd,'task',[action,'demo','--read-only'])).rejects.toThrow('INVALID_ARGUMENT')
})
it('设计差异查询不刷新状态，错误旧编号不消耗当前编号', async () => {
  const f = fixture()
  f.pending()
  f.step('revise')
  const w = f.step('submit')
  f.write(2, 'revised')
  expect(
    await runWorkflow(f.cwd, 'design', ['diff', 'demo', '--revision', '1', '--read-only', '--session', 's1']),
  ).toMatchObject({ from: 1, to: 2, status: { blockers: expect.arrayContaining(['STALE_REQUEST']) } })
  expect(f.current()).toEqual(w)
  const g = fixture(),
    s = g.pending()
  send(g.cwd, '开工 0000000000', 'stale')
  expect(code(g.current())).toEqual(code(s))
  const receipt = read(g.cwd, '.flow-neo/runtime/inputs/' + hash('s1') + '/' + hash(['s1', 'stale']) + '.json')!
  expect(receipt).not.toContain('开工 0000000000')
  expect(JSON.parse(receipt).outcome).toBe('rejected')
})

it('并发重复宿主投递只启动一次，另一进程不会补执行', async () => {
  const f = fixture()
  const prompt = '按推荐批准并开工 ' + code(f.pending())
  const sendOnce = () =>
    new Promise<string>((resolvePromise, reject) => {
      const sub = execFile(
        process.execPath,
        [resolve('dist/hooks/user-prompt-submit.js')],
        { cwd: f.cwd, encoding: 'utf8' },
        (error, output) => (error ? reject(error) : resolvePromise(output)),
      )
      sub.stdin!.end(JSON.stringify({ session_id: 's1', event_id: 'first', prompt }))
    })
  const results = await Promise.all([sendOnce(), sendOnce(), sendOnce()])
  expect(f.current().batches).toHaveLength(1)
  expect(f.current().log.filter((e) => e.event === 'approve')).toHaveLength(1)
  expect(results.filter((v) => v.includes('首次处理结果'))).toHaveLength(2)
})
it('暂停和归档重投均不会影响之后同名任务', () => {
  const a = fixture()
  a.run()
  send(a.cwd, '请暂停开发', 'stop')
  a.step('resume')
  a.finish()
  a.review()
  const move = '归档 ' + code(a.deliver())
  send(a.cwd, move, 'move')
  const b = fixture({ cwd: a.cwd })
  const running = b.run()
  expect(send(a.cwd, '请暂停开发', 'stop')).toContain('replayed')
  expect(send(a.cwd, move, 'move')).toContain('replayed')
  expect(b.current()).toEqual(running)
})
it('重复的拒绝操作不能启动，也不会发布多条核对记录', () => {
  const f = fixture(),
    id = code(f.pending())
  send(f.cwd, '开工 ' + id, 'a')
  const next = code(f.current())
  send(f.cwd, '开工 ' + id, 'a')
  expect(code(f.current())).toBe(next)
  expect(send(f.cwd, '按推荐批准 ' + next, 'a')).toContain('ACTION_CONFLICT')
  expect(f.current().state).toBe('pending')
})
it('无原调用的返回路径也保护另一任务，独立文件可以继续', () => {
  const a = fixture()
  a.run()
  const b = fixture({ cwd: a.cwd, name: 'b', sid: 's2' })
  b.pending({ ...manifest, scope: ['lib/'] })
  b.step('approve-start', { recommend: true })
  postTool(a.cwd, 's1', {
    ...write('src/a', 'lost'),
    tool_response: { success: true, filePath: 'lib/result' },
  })
  expect(preTool(a.cwd, 's2', write('lib/result'))).toContain('UNASSIGNED_RESULT')
  expect(preTool(a.cwd, 's2', write('lib/independent', 'ok'))).toBeUndefined()
  expect(inspect(a.cwd, b.current()).executableActions).not.toContain('finish')
  expect(b.current().holds).toEqual([])
})
it('同一个结果同时声明成功和失败时保留异常', () => {
  const f = fixture()
  f.run()
  preTool(f.cwd, 's1', write())
  postTool(f.cwd, 's1', { ...write(), tool_response: { is_error: true, success: true } })
  expect(f.current().holds).toContain('unverified-write')
  expect(inspect(f.cwd, f.current()).pendingCalls).toHaveLength(1)
})

it('旧任务仅留停写日志，升级后重投仍不冻结新任务', () => {
  const a = fixture()
  a.run()
  send(a.cwd, '请暂停开发', 'historical')
  rmSync(join(a.cwd, '.flow-neo/runtime/inputs', hash('s1'), hash(['s1', 'historical']) + '.json'))
  const b = fixture({ cwd: a.cwd, name: 'new-target' })
  const running = b.run()
  expect(send(b.cwd, '请暂停开发', 'historical')).toContain('replayed')
  expect(b.current()).toEqual(running)
  expect(preTool(b.cwd, 's1', write())).toBeUndefined()
})
it('旧任务的肯定日志与新停写同号，仍应收紧权限', () => {
  const a = fixture()
  send(a.cwd, '按推荐批准并开工 ' + code(a.pending()), 'same')
  rmSync(join(a.cwd, '.flow-neo/runtime/inputs', hash('s1'), hash(['s1', 'same']) + '.json'))
  send(a.cwd, '先别写代码', 'same')
  expect(a.current().holds).toContain('paused')
})
it.each([null, 's1'])('缺少有效会话或工具名仍保存能核实的回调路径 %s', (sid) => {
  const f = fixture()
  f.run()
  postTool(f.cwd, sid, {
    ...write('src/x'),
    tool_name: sid ? undefined : 'Write',
    tool_response: { success: true, filePath: 'src/y' },
  })
  expect(resultHolds(f.cwd)[0].paths).toEqual(['src/x', 'src/y'])
  expect(preTool(f.cwd, 's1', write('src/y', 'another'))).toContain('UNASSIGNED_RESULT')
  expect(preTool(f.cwd, 's1', write('src/z', 'independent'))).toBeUndefined()
})

it('绑定损坏时的拒绝不能在恢复索引后变成开工', () => {
  const a = fixture()
  const prompt = '按推荐批准并开工 ' + code(a.pending())
  const before = read(a.cwd, binding)!
  put(a.cwd, binding, 'task: ../unknown\n')
  expect(send(a.cwd, prompt, 'lost')).toContain('BINDING_CONFLICT')
  put(a.cwd, binding, before)
  expect(send(a.cwd, prompt, 'lost')).toContain('replayed')
  expect(a.current().state).toBe('pending')
})

it('归档事务开始后中断，重投只报告未决，恢复完毕后才显示成功', () => {
  const f = fixture()
  f.run()
  f.finish()
  f.review()
  const w = f.deliver()
  const prompt = '归档 ' + code(w)
  const receive = () => receiveInput(f.cwd, 's1', 'move', prompt, 'move', w)
  const receipt = receive()
  const cmd = command(w, { action: 'move', request: code(w) }, { source: 'host_input', ref: receipt.ref })
  cmd.actionId = receipt.ref
  expect(() =>
    archive(f.cwd, w.slug, cmd, () => {
      throw Error('interrupted')
    }),
  ).toThrow('interrupted')
  expect(receive().replay?.outcome).toBe('pending')
  expect(receipt.finish!(undefined, Error('interrupted')).outcome).toBe('pending')
  expect(f.current().state).toBe('archiving')
  expect(archive(f.cwd, w.slug).state).toBe('archived')
  expect(receive().replay?.outcome).toBe('applied')
})

it('没有绑定也没有候选时仅在会话限制确实落盘后报告排队', () => {
  const f = fixture()
  f.run()
  send(f.cwd, '请暂停开发', 'stop-unbound', 's2')
  const result = send(f.cwd, '请暂停开发', 'stop-unbound', 's2')
  expect(result).toContain('queued')
  expect(constraints(f.cwd, 's2')?.events).toHaveLength(1)
  expect(constraints(f.cwd, 's1')).toBeUndefined()
  expect(stopPreview(f.cwd, 's2')).toBeUndefined()
  expect(f.current().holds).toEqual([])
})
