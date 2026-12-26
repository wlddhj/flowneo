import { it, expect } from 'vitest'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { rmSync, statSync, readdirSync, readFileSync } from 'node:fs'
import { fixture, doc, manifest } from './flow-fixture.ts'
import { hash, put, read, load } from '../src/lib/workflow-store.ts'
import { inspect, refresh, command, execute } from '../src/lib/engine.ts'
import { code } from '../src/lib/approval.ts'
import { queueStop, stopPreview, reconcileStop } from '../src/lib/claims.ts'
import { preTool } from '../src/lib/guard.ts'
import { reserve } from '../src/lib/input-receipts.ts'
import { runWorkflow } from '../src/cli/workflow.ts'
const send = (cwd: string, prompt: string, turn_id?: string) =>
  execFileSync(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], {
    cwd,
    input: JSON.stringify({ session_id: 's1', prompt, turn_id }),
    encoding: 'utf8',
  })
const write = (file_path: string, tool_use_id = 'test') => ({
  tool_name: 'Write',
  tool_input: { file_path },
  tool_use_id,
})
const view = (f: ReturnType<typeof fixture>) => inspect(f.cwd, f.current())
const proposal = '先给我看完整方案，确认后再开发'
const strong = '请先不要修改任何文件'
const waiver = () => {
  const f = fixture({ config: { stages: { skipDesign: true } } })
  f.write(1, doc(1, { ...manifest, questions: [] }))
  return f
}
function busy(cwd: string, name: string, run: () => string) {
  const path = '.flow-neo/runtime/' + name + '.lock'
  put(cwd, path, JSON.stringify({ pid: process.pid }))
  try {
    return run()
  } finally {
    rmSync(join(cwd, path))
  }
}
it.each(['collision', 'lock', 'corrupt'])('有效批准在投递登记失败后不可重送 %s', (kind) => {
  const f = fixture(),
    w = f.pending(),
    message = '按推荐批准并开工 ' + code(w)
  const ref = hash(['s1', 'dup'])
  if (kind === 'collision') send(f.cwd, '暂停 FFFFFFFFFF', 'dup')
  if (kind === 'corrupt') put(f.cwd, '.flow-neo/runtime/inputs/' + hash('s1') + '/' + ref + '.json', '{')
  const run = () => send(f.cwd, message, 'dup')
  const result = kind === 'lock' ? busy(f.cwd, 'input-' + hash(ref), run) : run()
  expect(result).toMatch(/ACTION_CONFLICT|LOCK_BUSY|SyntaxError|INVALID_STATE/)
  send(f.cwd, message, 'other')
  send(f.cwd, message)
  expect(f.current().state).toBe('pending')
  refresh(f.cwd, f.current())
  expect(code(f.current())).not.toBe(code(w))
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
  send(f.cwd, '按推荐批准并开工 ' + code(f.current()), 'fresh')
  expect(f.current().batches).toHaveLength(1)
})
it('先预留的请求保留处理权，过期号的异文冲突不消耗当前号', () => {
  const f = fixture(),
    w = f.pending()
  const c = command(w, { action: 'approve', request: code(w), recommend: true }, { source: 'host_input', ref: 'first' })
  c.reservation = reserve(f.cwd, w, c, c.actionId)
  const next = code(f.current())
  send(f.cwd, '暂停 FFFFFFFFFF', 'dup')
  send(f.cwd, '按推荐批准 ' + code(w), 'dup')
  expect(code(f.current())).toBe(next)
  expect(execute(f.cwd, w.slug, c).state).toBe('approved')
})
it.each(['task', 'session'])('强停写队列阻止跨会话取得范围 %s', (type) => {
  const a = fixture()
  a.run()
  const paused = a.step('pause')
  if (type === 'task') queueStop(a.cwd, paused, 's1', 'queued', 'all-files')
  else {
    const path = '.flow-neo/sessions/s1.md',
      binding = read(a.cwd, path)!
    rmSync(join(a.cwd, path))
    send(a.cwd, strong)
    put(a.cwd, path, binding)
  }
  const b = fixture({ cwd: a.cwd, name: 'b', sid: 's2' })
  b.pending({ ...manifest, scope: ['SRC/a'] })
  b.step('approve', { recommend: true })
  expect(() => b.step('start')).toThrow(/OUT_OF_SCOPE/)
  const c = fixture({ cwd: a.cwd, name: 'c', sid: 's3' })
  c.pending({ ...manifest, scope: ['lib/'] })
  c.step('approve-start', { recommend: true })
  expect(preTool(a.cwd, 's3', write('lib/a'))).toBeUndefined()
})
it('全文件登记立即阻断已取得范围的任务写入和送审', () => {
  const a = fixture()
  a.run()
  const paused = a.step('pause')
  const b = fixture({ cwd: a.cwd, name: 'b', sid: 's2' })
  b.run()
  expect(view(b).canImplement).toBe(true)
  queueStop(a.cwd, paused, 's1', 'pending', 'all-files')
  expect(preTool(a.cwd, 's2', write('src/a'))).toMatch(/OUT_OF_SCOPE/)
  expect(() => b.finish()).toThrow(/OUT_OF_SCOPE/)
  expect(view(b).canImplement).toBe(false)
})
it.each([strong + '，' + proposal, proposal + '，' + strong])('混合指令恢复后仍须提交方案 %s', (text) => {
  const f = waiver()
  send(f.cwd, text)
  expect(f.current().stopLevel).toBe('all-files')
  expect(f.current().policy.designMode).toBe('required')
  f.step('resume')
  expect(() => f.step('start')).toThrow()
  expect(f.step('finish').state).toBe('draft')
})
it('免设计任务锁忙重启后不能恢复旧豁免', () => {
  const f = waiver()
  expect(busy(f.cwd, 'task-demo', () => send(f.cwd, proposal, 'one'))).toContain('已登记停写')
  const w = load(f.cwd, 'demo')
  refresh(f.cwd, w)
  expect(f.current().policy.designMode).toBe('required')
  expect(view(f).executableActions).not.toContain('start')
  expect(() => f.step('start')).toThrow()
  expect(f.step('finish').state).toBe('draft')
})
it('会话核对转存保留混合指令的两项要求', () => {
  const f = waiver(),
    path = '.flow-neo/sessions/s1.md',
    binding = read(f.cwd, path)!
  rmSync(join(f.cwd, path))
  send(f.cwd, strong + '，' + proposal, 'one')
  put(f.cwd, path, binding)
  reconcileStop(f.cwd, 's1', stopPreview(f.cwd, 's1')!.digest, 'demo')
  refresh(f.cwd, f.current())
  expect(f.current()).toMatchObject({ stopLevel: 'all-files', policy: { designMode: 'required' } })
})
it('已批准任务普通恢复也不能复用旧批准，新稿批准后才可开工', () => {
  const f = fixture()
  f.pending()
  f.step('approve', { recommend: true })
  send(f.cwd, proposal)
  if (view(f).executableActions.includes('resume')) f.step('resume')
  expect(view(f).executableActions).not.toContain('start')
  expect(() => f.step('start')).toThrow()
  f.step('revise')
  f.step('submit')
  expect(f.step('approve-start', { recommend: true })).toMatchObject({ state: 'implementing', revision: 2 })
  expect(view(f).canImplement).toBe(true)
})
it('待批只要求查看时换号保留修订，不能使用旧号', () => {
  const f = fixture(),
    old = f.pending()
  send(f.cwd, proposal)
  expect(code(f.current())).not.toBe(code(old))
  expect(view(f).executableActions).toContain('approve')
  send(f.cwd, '按推荐批准 ' + code(old))
  expect(f.current().state).toBe('pending')
  expect(f.step('approve-start', { recommend: true }).revision).toBe(1)
})
it.each([
  '暂停全部文件写入',
  '请停止任何文件修改',
  '先不要对任何文件做修改',
  '不要再修改项目中的任何文件',
  'Please stop editing files.',
  '请不要修改任何文件',
])('全文件停写 %s', (text) => {
  const f = fixture()
  f.run()
  send(f.cwd, text)
  expect(f.current().stopLevel).toBe('all-files')
  expect(preTool(f.cwd, 's1', write('src/a'))).toMatch(/PAUSED/)
  expect(() => f.step('revise')).toThrow()
})
it.each([
  '如果暂停开发，如何恢复？',
  '“请暂停开发”是什么意思？',
  '不要暂停开发',
  '暂停开发后如何恢复？',
  '假设需要先看方案，确认后再开发',
  '请解释“全部停写 1234567890”',
  '只看方案可以吗？',
])('讨论不改变权限 %s', (text) => {
  const f = fixture(),
    w = f.run()
  send(f.cwd, text)
  expect(f.current()).toEqual(w)
})
it('只看方案时停止实施，必须退回重新提交', () => {
  const f = fixture()
  f.run()
  send(f.cwd, '只看方案')
  expect(view(f).canImplement).toBe(false)
  expect(() => f.step('resume')).toThrow()
  expect(f.step('revise').state).toBe('draft')
})
it('精确全部停写只接受当前号，重送仅回放', () => {
  const f = fixture(),
    w = f.run()
  send(f.cwd, '全部停写 FFFFFFFFFF')
  expect(f.current()).toEqual(w)
  const message = '全部停写 ' + code(w)
  send(f.cwd, message, 'one')
  expect(f.current().stopLevel).toBe('all-files')
  const first = f.current()
  expect(send(f.cwd, message, 'one')).toContain('replayed')
  expect(f.current()).toEqual(first)
})
it('只读状态不修改文件、时间、序号和编号，默认查询仍刷新', async () => {
  const f = fixture(),
    w = f.pending()
  put(f.cwd, 'src/a', 'external')
  const snapshot = (path: string): unknown => {
    const st = statSync(path)
    return [
      st.mtimeMs,
      st.isDirectory() ? readdirSync(path).map((p) => [p, snapshot(join(path, p))]) : hash(readFileSync(path)),
    ]
  }
  const before = snapshot(f.cwd)
  const query = (...args: string[]) => runWorkflow(f.cwd, 'task', ['status', 'demo', '--session', 's1', ...args])
  expect(await query('--read-only')).toMatchObject({
    seq: w.seq,
    requestId: code(w),
    readOnly: true,
    refreshRequired: true,
    blockers: expect.arrayContaining(['STALE_REQUEST']),
  })
  await expect(query('--read-only', '--repair-summary')).rejects.toThrow()
  expect(snapshot(f.cwd)).toEqual(before)
  expect(await query()).toMatchObject({ seq: w.seq + 1, blockers: expect.arrayContaining(['unverified-write']) })
})

it.each(['implementing', 'reviewing', 'delivering'])('重审保护 %s 的执行证据和修订门槛', (stage) => {
  const f = fixture(),
    w = f.run()
  if (stage !== 'implementing') f.finish()
  if (stage === 'delivering') f.review()
  send(f.cwd, proposal, 'once')
  const stopped = f.current()
  expect(stopped.execution).toEqual(w.execution)
  expect(stopped.designReview?.minimumRevision).toBe(2)
  expect(view(f).executableActions).not.toContain('resume')
  expect(() => f.step('resume')).toThrow()
  send(f.cwd, proposal, 'once')
  expect(f.current()).toEqual(stopped)
  f.step('revise')
  expect(f.current().designReview?.minimumRevision).toBe(2)
  f.step('submit')
  expect(f.step('approve-start', { recommend: true }).designReview).toBeUndefined()
  expect(f.current().execution?.runId).not.toBe(w.execution?.runId)
})
it('精确强停写绑定丢失后按登记时任务转存，回放不会改投', () => {
  const f = fixture(),
    w = f.run(),
    path = '.flow-neo/sessions/s1.md',
    binding = read(f.cwd, path)!
  rmSync(join(f.cwd, path))
  send(f.cwd, '全部停写 FFFFFFFFFF', 'stale')
  expect(stopPreview(f.cwd, 's1')).toBeUndefined()
  send(f.cwd, '全部停写 ' + code(w), 'once')
  put(f.cwd, path, binding)
  expect(view(f)).toMatchObject({ refreshRequired: true, effectiveStopLevel: 'all-files', canImplement: false })
  reconcileStop(f.cwd, 's1', stopPreview(f.cwd, 's1')!.digest, 'demo')
  refresh(f.cwd, f.current())
  expect(f.current().stopLevel).toBe('all-files')
})
it('主状态已写但清理前中断，重新合并不重复记账', () => {
  const f = fixture(),
    w = f.run()
  queueStop(f.cwd, w, 's1', 'saved', 'all-files', true)
  const path = '.flow-neo/runtime/stops/' + w.taskId + '/' + hash('saved') + '.json',
    raw = read(f.cwd, path)!
  refresh(f.cwd, w)
  const after = f.current()
  put(f.cwd, path, raw)
  refresh(f.cwd, f.current())
  expect(f.current()).toEqual(after)
  expect(read(f.cwd, path)).toBeUndefined()
  expect(view(f).nextAction).toContain('仅改方案')
  expect(() => f.step('resume')).toThrow()
  const local = command(
    after,
    { action: 'resume', request: code(after), designOnly: true },
    { source: 'local_interactive', ref: 'local' },
  )
  expect(execute(f.cwd, 'demo', local).state).toBe('draft')
  expect(f.current().designReview?.minimumRevision).toBe(2)
  expect(preTool(f.cwd, 's1', write('src/a'))).toContain('START_REQUIRED')
})
it('全文件冻结不会因撤回批准提前让出原执行范围', () => {
  const a = fixture()
  a.run()
  send(a.cwd, strong)
  a.step('revoke')
  const b = fixture({ cwd: a.cwd, name: 'b', sid: 's2' })
  expect(() => b.run()).toThrow(/OUT_OF_SCOPE/)
})
it('两项限制分开到达，批量合并不提前退回并丢失范围', () => {
  const a = waiver(),
    w = a.step('start')
  queueStop(a.cwd, w, 's1', 'd', 'design')
  queueStop(a.cwd, w, 's1', 's', 'all-files')
  refresh(a.cwd, w)
  expect(a.current()).toMatchObject({
    state: 'implementing',
    stopLevel: 'all-files',
    designReview: { minimumRevision: 2 },
  })
  const b = fixture({ cwd: a.cwd, name: 'b', sid: 's2' })
  expect(() => b.run()).toThrow(/OUT_OF_SCOPE/)
})
it('停写事件损坏时拒绝处理，不能放行原范围', () => {
  const a = fixture()
  a.run()
  const w = a.step('pause')
  queueStop(a.cwd, w, 's1', 'x', 'all-files')
  const path = '.flow-neo/runtime/stops/' + w.taskId + '/' + hash('x') + '.json'
  put(a.cwd, path, JSON.stringify({ ...JSON.parse(read(a.cwd, path)!), requireDesign: 'no' }))
  expect(() => refresh(a.cwd, w)).toThrow(/INVALID_STATE/)
  const b = fixture({ cwd: a.cwd, name: 'b', sid: 's2' })
  expect(() => b.run()).toThrow(/OUT_OF_SCOPE/)
})
it('投递并发，重复批准 20 轮均最多一次开工', async () => {
  const { execFile } = await import('node:child_process')
  const { promisify } = await import('node:util')
  for (let i = 0; i < 20; i++) {
    const f = fixture(),
      w = f.pending()
    const sendAsync = (turn_id: string) => {
      const child = promisify(execFile)(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], { cwd: f.cwd })
      child.child.stdin!.end(JSON.stringify({ session_id: 's1', prompt: '按推荐批准并开工 ' + code(w), turn_id }))
      return child
    }
    await Promise.all([sendAsync('first'), sendAsync(i % 2 ? 'first' : 'second')])
    const current = f.current()
    expect(current.log.filter((e) => e.event === 'approve')).toHaveLength(1)
    expect(current.log.filter((e) => e.event === 'start')).toHaveLength(1)
  }
}, 30000)

it('发布复审：暂停后文件变化，只读查询不推荐已过期的恢复操作', async () => {
  const f = fixture()
  f.run()
  const paused = f.step('pause')
  put(f.cwd, 'src/late.txt', 'late')
  const status = await runWorkflow(f.cwd, 'task', ['status', 'demo', '--session', 's1', '--read-only'])
  expect(f.current()).toEqual(paused)
  expect(status).toMatchObject({ refreshRequired: true, blockers: expect.arrayContaining(['STALE_REQUEST']) })
  expect(view(f).executableActions).not.toContain('resume')
  refresh(f.cwd, f.current())
  expect(view(f).refreshRequired).toBe(false)
  expect(view(f).pause?.changes?.added).toContain('src/late.txt')
  expect(code(f.current())).not.toBe(code(paused))
})
it.each(['先不要修改方案', '请先别改设计'])('发布复审：明确暂停文稿编辑不能被先审意图抵消 %s', (text) => {
  const f = fixture()
  f.write(1, doc(1))
  f.step('finish')
  send(f.cwd, text)
  expect(preTool(f.cwd, 's1', write(f.root + '/02-design-plan.md'))).toMatch(/PAUSED/)
})
it.each(['请先不要看方案', '如果要开发，请先看设计', '“先看设计”是什么意思？'])(
  '发布复审：否定重审或讨论不强制退回 %s',
  (text) => {
    const f = waiver()
    const before = f.step('start')
    send(f.cwd, text)
    expect(f.current()).toEqual(before)
  },
)
it('发布复审：暂停时重审只要求阅读，不解除已有停写', () => {
  const f = fixture()
  f.pending()
  f.step('pause')
  send(f.cwd, proposal)
  expect(view(f).blockers).toContain('paused')
  expect(view(f).executableActions).not.toContain('approve')
})

it('发布复审：同一消息同时要求查看和停止编辑时，保留文稿暂停', () => {
  const f = fixture()
  f.write(1, doc(1))
  f.step('finish')
  send(f.cwd, '先不要改动方案，先给我看方案')
  expect(view(f).requireDesign).toBe(true)
  expect(preTool(f.cwd, 's1', write(f.root + '/02-design-plan.md'))).toMatch(/PAUSED/)
})
