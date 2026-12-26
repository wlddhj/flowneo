import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { rmSync, existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fixture, manifest } from './flow-fixture.ts'
import { receiveInput, reserve } from '../src/lib/input-receipts.ts'
import { code } from '../src/lib/approval.ts'
import { command, execute, inspect, refresh } from '../src/lib/engine.ts'
import { postTool, preTool } from '../src/lib/guard.ts'
import { stopPreview, reconcileStop, queueStop } from '../src/lib/claims.ts'
import { resultHolds, resultPreview, reconcileResult } from '../src/lib/observations.ts'
import { read, put, create, hash, attemptFile } from '../src/lib/workflow-store.ts'

const binding = '.flow-neo/sessions/s1.md'
const send = (cwd: string, prompt: string, turn_id?: string) =>
  execFileSync(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], {
    cwd,
    input: JSON.stringify({ session_id: 's1', prompt, turn_id }),
    encoding: 'utf8',
  })
const write = (file_path = 'src/a', tool_use_id = 't1') => ({
  tool_name: 'Write',
  tool_input: { file_path },
  tool_use_id,
})
function removeBinding(cwd: string) {
  const saved = read(cwd, binding)!
  rmSync(join(cwd, binding))
  return () => put(cwd, binding, saved)
}
it.each(['按推荐批准', '按推荐批准并开工', '开工', '恢复', '归档', 'Q1 选 A', '取消', '退回'])(
  '恢复原绑定后，缺少可靠编号的旧指令不能生效 %s',
  (action) => {
    const f = fixture()
    f.pending()
    if (['恢复', '归档', '开工'].includes(action)) f.step('approve', { recommend: true })
    if (action === '恢复' || action === '归档') f.step('start')
    if (action === '恢复') f.step('pause')
    if (action === '归档') {
      f.finish()
      f.review()
      f.deliver()
    }
    const initial = f.current(),
      old = action + ' ' + code(initial)
    const restore = removeBinding(f.cwd)
    expect(send(f.cwd, old)).toContain('BINDING_CONFLICT')
    restore()
    expect(inspect(f.cwd, f.current()).blockers).toContain('REJECTED_REQUEST')
    send(f.cwd, old, 'different')
    expect(existsSync(join(f.cwd, f.root))).toBe(true)
    const w = f.current()
    refresh(f.cwd, w)
    expect(w.seq).toBe(initial.seq)
    expect(code(w)).not.toBe(code(initial))
    expect(w.holds).toEqual(initial.holds)
    send(f.cwd, action + ' ' + code(w), 'fresh')
    if (action === '归档') expect(existsSync(join(f.cwd, f.root))).toBe(false)
    else expect(f.current().seq).toBeGreaterThan(initial.seq)
  },
)
it('绑定异常不消耗无关编号，可靠重投仅回放，独立终端同样拒绝旧号', () => {
  const f = fixture(),
    w = f.pending(),
    restore = removeBinding(f.cwd)
  send(f.cwd, '开工 FFFFFFFFFF')
  expect(code(f.current())).toBe(code(w))
  const prompt = '按推荐批准 ' + code(w)
  send(f.cwd, prompt, 'a')
  restore()
  expect(send(f.cwd, prompt, 'a')).toContain('replayed')
  expect(() =>
    execute(
      f.cwd,
      w.slug,
      command(
        w,
        { action: 'approve', request: code(w), recommend: true },
        { source: 'local_interactive', ref: 'local' },
      ),
    ),
  ).toThrow(/STALE_REQUEST/)
})
it('索引丢失时精确暂停只冻结有效目标，过期编号不会改投', () => {
  const f = fixture(),
    w = f.run(),
    restore = removeBinding(f.cwd)
  send(f.cwd, '暂停 FFFFFFFFFF')
  expect(stopPreview(f.cwd, 's1')).toBeUndefined()
  send(f.cwd, '暂停 ' + code(w), 'stop')
  restore()
  expect(preTool(f.cwd, 's1', write())).toMatch(/PAUSED|STOP_PENDING/)
  const view = stopPreview(f.cwd, 's1')!
  reconcileStop(f.cwd, 's1', view.digest, 'demo')
  expect(preTool(f.cwd, 's1', write('src/b', 't2'))).toContain('PAUSED')
})
it('全文件停写不能通过退回解除，独立终端可只改稿', () => {
  const f = fixture()
  f.run()
  send(f.cwd, '请不要再修改任何文件')
  const w = f.current()
  expect(inspect(f.cwd, w).stopLevel).toBe('all-files')
  expect(() => create(f.cwd, 'side', 's1')).toThrow('BINDING_CONFLICT')
  expect(() => f.step('revise')).toThrow(/INVALID_TRANSITION/)
  expect(() => f.step('rescope')).toThrow(/INVALID_TRANSITION/)
  expect(preTool(f.cwd, 's1', write(f.root + '/02-design-plan.md'))).toContain('PAUSED')
  const c = command(
    w,
    { action: 'resume', request: code(w), designOnly: true },
    { source: 'local_interactive', ref: 'local' },
  )
  expect(execute(f.cwd, w.slug, c).state).toBe('draft')
  expect(preTool(f.cwd, 's1', write(f.root + '/02-design-plan.md', 't2'))).toBeUndefined()
  expect(preTool(f.cwd, 's1', write('src/a', 't3'))).toContain('START_REQUIRED')
})
it('仅要求先看设计仍可退回编辑文稿', () => {
  const f = fixture()
  f.run()
  send(f.cwd, '先给我看完整方案，确认后再开发')
  expect(inspect(f.cwd, f.current()).executableActions).not.toContain('resume')
  expect(() => f.step('resume')).toThrow('APPROVAL_REQUIRED')
  f.step('revise')
  expect(preTool(f.cwd, 's1', write(f.root + '/02-design-plan.md'))).toBeUndefined()
  expect(preTool(f.cwd, 's1', write('src/a', 't2'))).toContain('START_REQUIRED')
})
it.each(['Read', 'Bash', 'Write', undefined])('原始写入回调改名 %s 仍保护结果路径', (tool_name) => {
  const f = fixture()
  f.run()
  const b = fixture({ cwd: f.cwd, name: 'beta', sid: 's2' })
  b.pending({ ...manifest, scope: ['lib/'] })
  b.step('approve-start', { recommend: true })
  preTool(f.cwd, 's1', write())
  postTool(f.cwd, 's1', { ...write('src/c'), tool_name, tool_response: { filePath: 'lib/b', success: true } })
  expect(inspect(f.cwd, f.current()).pendingEvidence[0].paths.sort()).toEqual(['lib/b', 'src/a', 'src/c'])
  expect(preTool(f.cwd, 's2', write('lib/b', 't2'))).toContain('OUT_OF_SCOPE')
})
it('归档后追加的目标独立核对，重复不重新冻结，新证据使旧核对失效', () => {
  const f = fixture()
  f.run()
  preTool(f.cwd, 's1', write())
  const report = (filePath: string) => postTool(f.cwd, 's1', { ...write(), tool_response: { success: true, filePath } })
  report('src/a')
  f.finish()
  f.review()
  f.deliver()
  f.step('move')
  report('lib/b')
  report('lib/b')
  const rows = resultHolds(f.cwd)
  expect(rows).toHaveLength(1)
  expect(rows[0].paths).toEqual(['lib/b'])
  const id = rows[0].record,
    old = resultPreview(f.cwd, id)
  report('lib/c')
  expect(() => reconcileResult(f.cwd, id, old.digest)).toThrow(/STALE_REQUEST/)
  reconcileResult(f.cwd, id, resultPreview(f.cwd, id).digest)
  report('lib/c')
  expect(resultHolds(f.cwd)).toEqual([])
  expect(existsSync(join(f.cwd, f.root))).toBe(false)
})
it('过期设计不建议回答，匿名任务不展示立即实施', () => {
  const f = fixture()
  f.pending()
  f.write(2, 'edited')
  expect(inspect(f.cwd, f.current()).executableActions).not.toContain('answer')
  const w = create(f.cwd, 'solo', null)
  expect(inspect(f.cwd, w).nextAction).toContain('bind')
})

it.each(['请先不要修改任何文件', '请不要再修改任何文件，先给我看方案', 'Do not edit any files.', '禁止改动所有文件'])(
  '强停写优先且不会被较弱的请求覆盖 %s',
  (text) => {
    const f = fixture()
    f.run()
    send(f.cwd, text, 'hard')
    send(f.cwd, '请暂停开发', 'normal')
    expect(f.current().stopLevel).toBe('all-files')
    f.step('revoke')
    expect(f.current().stopLevel).toBe('all-files')
    expect(preTool(f.cwd, 's1', write(f.root + '/02-design-plan.md'))).toContain('PAUSED')
    f.step('cancel')
    expect(f.current().state).toBe('cancelled')
  },
)
it('停写候选核对后保留全文件限制，来自独立会话的普通读取不产生占用', () => {
  const f = fixture()
  f.run()
  const restore = removeBinding(f.cwd)
  send(f.cwd, '不要再修改任何文件')
  restore()
  reconcileStop(f.cwd, 's1', stopPreview(f.cwd, 's1')!.digest, 'demo')
  const w = f.current()
  refresh(f.cwd, w)
  expect(w.stopLevel).toBe('all-files')
  postTool(f.cwd, 's2', {
    tool_name: 'Read',
    tool_input: { file_path: 'lib/x' },
    tool_use_id: 'never',
    tool_response: { filePath: 'lib/z' },
  })
  expect(resultHolds(f.cwd)).toEqual([])
})
it('错代绑定时只保护原会话带号暂停的对应候选', () => {
  const a = fixture()
  a.pending()
  a.step('pause')
  const b = fixture({ cwd: a.cwd, name: 'second' })
  const w = b.run(),
    saved = read(a.cwd, binding)!
  put(a.cwd, binding, saved.replace('epoch: 1', 'epoch: 2'))
  send(a.cwd, '暂停 ' + code(w), 'exact')
  put(a.cwd, binding, saved)
  const view = stopPreview(a.cwd, 's1')!
  expect(view.targets.map((t) => t.slug)).toEqual(['second'])
  expect(() => reconcileStop(a.cwd, 's1', view.digest, 'demo')).toThrow()
  expect(inspect(a.cwd, a.current()).blockers).not.toContain('STOP_PENDING')
  expect(inspect(a.cwd, b.current()).blockers).toContain('STOP_PENDING')
})
it.each(['Read', undefined, 'Write'])('已登记补丁回调为 %s 也核对补丁清单和输入别名', (tool_name) => {
  const f = fixture()
  f.run()
  const patch = (file: string) => '*** Begin Patch\n*** Add File: ' + file + '\n+hi\n*** End Patch'
  preTool(f.cwd, 's1', { tool_name: 'apply_patch', tool_input: { command: patch('src/a') }, tool_use_id: 'p' })
  postTool(f.cwd, 's1', {
    tool_name,
    tool_input: { command: patch('src/b') },
    tool_use_id: 'p',
    tool_response: 'Exit code: 0\nWall time: 0.1 seconds\nOutput:\nSuccess. Updated the following files:\nA lib/x',
  })
  expect(inspect(f.cwd, f.current()).pendingEvidence[0].paths.sort()).toEqual(['lib/x', 'src/a', 'src/b'])
})
it('已归档的新目标阻止冲突写入，核对期间现场变化需重新取号', () => {
  const a = fixture()
  a.run()
  preTool(a.cwd, 's1', write())
  postTool(a.cwd, 's1', { ...write(), tool_response: { success: true } })
  a.finish()
  a.review()
  a.deliver()
  a.step('move')
  const b = fixture({ cwd: a.cwd, name: 'beta', sid: 's2' })
  b.pending({ ...manifest, scope: ['lib/'] })
  b.step('approve-start', { recommend: true })
  postTool(a.cwd, 's1', { ...write(), tool_name: 'Read', tool_response: { filePath: 'lib/b' } })
  const [item] = resultHolds(a.cwd)
  expect(item.origin?.slug).toBe('demo')
  expect(preTool(a.cwd, 's2', write('lib/b', 'blocked'))).toContain('UNASSIGNED_RESULT')
  const view = resultPreview(a.cwd, item.record)
  put(a.cwd, 'lib/b', 'changed')
  expect(() => reconcileResult(a.cwd, item.record, view.digest)).toThrow('STALE_REQUEST')
  reconcileResult(a.cwd, item.record, resultPreview(a.cwd, item.record).digest)
  expect(preTool(a.cwd, 's2', write('lib/b', 'new'))).toBeUndefined()
})

it('拒绝凭证已落盘后回执写入失败，恢复仍要求新号', () => {
  const f = fixture(),
    w = f.pending(),
    restore = removeBinding(f.cwd)
  const dir = '.flow-neo/runtime/inputs/' + hash('s1')
  put(f.cwd, dir + '/observed.json', '{}')
  const bad = join(f.cwd, dir, hash(['s1', 'lost']) + '.json')
  mkdirSync(bad)
  expect(send(f.cwd, '按推荐批准并开工 ' + code(w), 'lost')).toContain('未自动放行')
  restore()
  rmSync(bad, { recursive: true })
  send(f.cwd, '按推荐批准并开工 ' + code(w))
  expect(f.current().state).toBe('pending')
  expect(code(f.current())).not.toBe(code(w))
})
it('拒绝后换号写入失败不得放行，恢复目录后可以重新取号', () => {
  const f = fixture(),
    w = f.pending(),
    restore = removeBinding(f.cwd)
  const prompt = '按推荐批准并开工 ' + code(w)
  send(f.cwd, prompt)
  restore()
  const file = join(f.cwd, attemptFile(w))
  mkdirSync(file, { recursive: true })
  expect(send(f.cwd, prompt)).not.toContain('用户操作结果')
  rmSync(file, { recursive: true })
  expect(inspect(f.cwd, f.current()).blockers).toContain('REJECTED_REQUEST')
  refresh(f.cwd, w)
  expect(code(f.current())).toBe(code(w))
  expect(w.state).toBe('pending')
})
it('只读查询不会轮换被拒绝的旧号，刷新后才提供新的决定', () => {
  const f = fixture(),
    w = f.pending(),
    restore = removeBinding(f.cwd)
  send(f.cwd, '按推荐批准 ' + code(w))
  restore()
  const s = JSON.parse(
    execFileSync(
      process.execPath,
      [resolve('dist/cli.js'), 'design', 'show', 'demo', '--revision', '1', '--read-only', '--session', 's1'],
      { cwd: f.cwd, encoding: 'utf8' },
    ),
  ).current
  expect(s.blockers).toContain('REJECTED_REQUEST')
  expect(s.executableActions).not.toContain('approve')
  expect(f.current()).toEqual(w)
  refresh(f.cwd, w)
  expect(code(w)).not.toEqual(s.requestId)
})

it.each(['same', 'new', undefined])('预留与发布之间的重复投递不得撤销首次操作 %s', (delivery) => {
  const f = fixture(),
    w = f.pending()
  const request = code(w),
    prompt = '按推荐批准并开工 ' + request
  const entry = receiveInput(f.cwd, 's1', 'same', prompt, 'approve-start', w)
  const c = command(w, { action: 'approve-start', request, recommend: true }, { source: 'host_input', ref: entry.ref })
  c.actionId = entry.ref
  c.reservation = reserve(f.cwd, w, c, c.actionId)
  send(f.cwd, prompt, delivery)
  expect(execute(f.cwd, w.slug, c).batches).toHaveLength(1)
})

it('输入观测标记不可读时，失去绑定的授权也不能在修复后生效', () => {
  const f = fixture()
  const prompt = '按推荐批准并开工 ' + code(f.pending())
  const restore = removeBinding(f.cwd)
  const marker = join(f.cwd, '.flow-neo/runtime/inputs/', hash('s1'), 'observed.json')
  mkdirSync(marker, { recursive: true })
  expect(send(f.cwd, prompt)).toContain('未自动放行')
  rmSync(marker, { recursive: true })
  restore()
  send(f.cwd, prompt)
  expect(f.current().state).toBe('pending')
})
it('全文件停写登记后尚未刷新时不能利用已有暂停切走', () => {
  const f = fixture()
  f.run()
  const paused = f.step('pause')
  queueStop(f.cwd, paused, 's1', 'stop-again', 'all-files')
  expect(() => create(f.cwd, 'side', 's1')).toThrow(/BINDING_CONFLICT|STOP_PENDING/)
})
