import { it, expect } from 'vitest'
import { fixture, doc } from './flow-fixture.ts'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { bindingFile, hash, put, read } from '../src/lib/workflow-store.ts'
import { command, execute, inspect, refresh } from '../src/lib/engine.ts'
import { code } from '../src/lib/approval.ts'
import { runWorkflow } from '../src/cli/workflow.ts'
import { queueStop, stopPreview, reconcileStop } from '../src/lib/claims.ts'
import { diagnose } from '../src/lib/diagnostics.ts'

type F = ReturnType<typeof fixture>
const local = { source: 'local_interactive' as const, ref: 'fixture' }
const view = (f: F) => inspect(f.cwd, f.current())
const hook = (f: F, name: string, input: object) =>
  execFileSync(process.execPath, [resolve('dist/hooks/' + name + '.js')], {
    cwd: f.cwd,
    input: JSON.stringify({ session_id: 's1', ...input }),
    encoding: 'utf8',
  })
const send = (f: F, prompt: string, turn_id = 'test') => hook(f, 'user-prompt-submit', { prompt, turn_id })
const pre = (f: F, file_path = 'src/a') =>
  hook(f, 'pre-tool-use', { tool_name: 'Write', tool_input: { file_path }, tool_use_id: 'new' })
const id = hash(['s1', 'test'])
const path = '.flow-neo/runtime/inputs/' + hash('s1') + '/'
function busy(f: F, msg: string) {
  const file = '.flow-neo/runtime/input-' + hash(id) + '.lock'
  put(f.cwd, file, JSON.stringify({ pid: process.pid }))
  try {
    return send(f, msg)
  } finally {
    rmSync(join(f.cwd, file))
  }
}
function onlyDraft(f: F) {
  const w = f.current()
  return execute(f.cwd, 'demo', command(w, { action: 'resume', request: code(w), designOnly: true }, local))
}
it.each(['暂停', '全部停写', '撤回', '取消', '先给我看完整方案，确认后再开发'])('投递锁忙：%s 持久限权', (verb) => {
  const f = fixture(),
    w = f.run()
  const msg = verb.length > 4 ? verb : verb + ' ' + code(w)
  const result = busy(f, msg)
  expect(result).toContain('已登记停写')
  expect(view(f).canImplement).toBe(false)
  if (verb === '全部停写') expect(view(f).effectiveStopLevel).toBe('all-files')
  if (verb.length > 4) expect(view(f).requireDesign).toBe(true)
  expect(pre(f)).toContain('deny')
  const after = f.current()
  expect(after.execution).toEqual(w.execution)
  expect(after.decision).toEqual(w.decision)
  expect(code(after)).not.toBe(code(w))
  send(f, msg)
  expect(f.current().seq).toBe(after.seq)
})
it('损坏回执不覆盖，解除后重送不会再冻结', () => {
  const f = fixture()
  f.run()
  const bad = path + id + '.json'
  put(f.cwd, bad, '{')
  const msg = '请不要修改任何文件'
  expect(send(f, msg)).toContain('已登记停写')
  expect(pre(f)).toContain('deny')
  expect(read(f.cwd, bad)).toBe('{')
  f.step('resume')
  send(f, msg)
  expect(view(f).canImplement).toBe(true)
})
it('归属异常时独立保留冻结和重审', () => {
  const f = fixture()
  f.run()
  rmSync(join(f.cwd, bindingFile('s1')))
  put(f.cwd, path + id + '.json', '{')
  send(f, '先不要修改方案，先给我看方案')
  const v = stopPreview(f.cwd, 's1')!
  expect(v?.targets).toHaveLength(1)
  reconcileStop(f.cwd, 's1', v.digest, 'demo')
  refresh(f.cwd, f.current())
  expect(view(f)).toMatchObject({ draftFrozen: true, requireDesign: true })
})
it('故障投递不能转投下一任务，过期号无效', () => {
  const a = fixture()
  a.run()
  put(a.cwd, path + id + '.json', '{')
  send(a, '暂停开发')
  refresh(a.cwd, a.current())
  const b = fixture({ cwd: a.cwd, name: 'other' })
  send(b, '暂停开发')
  send(b, '全部停写 FFFFFFFFFF', 'old')
  expect(view(b).blockers).toEqual([])
})
it('停写目录无法登记时禁止声称成功', () => {
  const f = fixture(),
    w = f.run()
  put(f.cwd, '.flow-neo/runtime/stops/' + w.taskId, 'broken')
  put(f.cwd, '.flow-neo/runtime/session-stops', 'broken')
  const out = send(f, '全部停写 ' + code(w))
  expect(out).toContain('未能登记')
  expect(out).not.toContain('已停写')
})
it.each([1, 2, 3, 4, 5])('阶段 %i 的文稿冻结在退回、撤回和重启后仍有效', async (n) => {
  const f = fixture()
  if (n === 2) {
    f.write(1, doc(1))
    f.step('finish')
  }
  if (n >= 3) f.run()
  if (n >= 4) f.finish()
  if (n === 5) f.review()
  send(f, '先不要修改方案')
  expect(view(f)).toMatchObject({ draftFrozen: true, effectiveDraftFrozen: true })
  expect(view(f).executableActions).not.toContain('revise')
  await expect(runWorkflow(f.cwd, 'design', ['revise', 'demo', '--session', 's1'])).rejects.toThrow()
  if (n >= 3) f.step('revoke')
  expect(pre(f, f.root + '/' + (n === 1 ? '01-need-explore.md' : '02-design-plan.md'))).toContain('deny')
  expect(view(f)).toMatchObject({ draftFrozen: true })
  onlyDraft(f)
  expect(view(f)).toMatchObject({ draftFrozen: false, canImplement: false })
  expect(pre(f, f.root + '/' + (n === 1 ? '01-need-explore.md' : '02-design-plan.md'))).toBe('')
})
it('同句要求重审与冻结，不能普通恢复旧决定', () => {
  const f = fixture()
  f.run()
  send(f, '先不要改动方案，先给我看方案')
  expect(view(f)).toMatchObject({ draftFrozen: true, requireDesign: true, resumeOptions: [{ action: 'design-only' }] })
  expect(() => f.step('resume')).toThrow()
  expect(onlyDraft(f).designReview?.minimumRevision).toBe(2)
})
it.each([true, false])('先处理现场变化，不受停写顺序影响 %s', (first) => {
  const f = fixture(),
    start = f.pending()
  if (first) send(f, '请不要修改任何文件')
  put(f.cwd, 'src/external', 'changed')
  refresh(f.cwd, f.current())
  if (!first) send(f, '请不要修改任何文件')
  expect(view(f).nextAction).not.toContain('仅改方案')
  expect(view(f)).toMatchObject({
    resumeOptions: [{ action: 'resume', reason: 'unverified-write', remaining: ['paused'] }],
  })
  expect(() => onlyDraft(f)).toThrow(/RECONCILE_REQUIRED/)
  const w = f.step('resume')
  expect(w.holds).toEqual(['paused'])
  expect(w.checks.pending).not.toBe(start.checks.pending)
  expect(view(f).nextAction).toContain('仅改方案')
  expect(onlyDraft(f).state).toBe('draft')
})
it('暂停备注不能伪造系统原因', async () => {
  const f = fixture()
  f.run()
  await runWorkflow(f.cwd, 'task', ['pause', 'demo', '--session', 's1', '--reason', 'unverified-write'])
  expect(f.current()).toMatchObject({ holds: ['paused'], pauseNote: 'unverified-write', stopLevel: 'development' })
  expect(f.step('resume').pauseNote).toBeUndefined()
})
it('输入观测须可验证，缺损不代表已接入', () => {
  const f = fixture()
  f.pending()
  const p = path + 'observed.json'
  for (const raw of ['{}', '{', '{"at":"bad"}']) {
    put(f.cwd, p, raw)
    expect(view(f)).toMatchObject({
      inputCoverage: 'unobserved',
      inputEvidence: { status: 'invalid' },
      channels: { hostInput: false },
    })
  }
  put(f.cwd, p, '{"at":"2020-01-01T00:00:00.000Z"}')
  expect(view(f)).toMatchObject({ inputEvidence: { status: 'historical' }, channels: { hostInput: false } })
  send(f, '确认 R1（' + code(f.current()) + '），按建议执行，开始开发')
  expect(view(f)).toMatchObject({
    state: 'pending',
    inputEvidence: { status: 'observed' },
    channels: { hostInput: true },
  })
})
it('旁观者不应收到修复健康绑定的建议', () => {
  const f = fixture(),
    w = f.run()
  for (const sid of [null, 's2']) {
    const s = inspect(f.cwd, w, sid)
    expect(s).toMatchObject({
      bindingStatus: 'matched',
      viewer: sid ? 'other-session' : 'observer',
      canImplement: false,
    })
    expect(s.nextAction).not.toContain('失效')
  }
  expect(diagnose(f.cwd, null, 'demo').task?.current).toMatchObject({ viewer: 'observer', canImplement: false })
  rmSync(join(f.cwd, bindingFile('s1')))
  expect(view(f)).toMatchObject({ bindingStatus: 'missing', canImplement: false })
})
it('异常观测标记不阻止撤回失败时的临时保护', () => {
  const f = fixture(),
    w = f.run()
  mkdirSync(join(f.cwd, path, 'observed.json'), { recursive: true })
  put(f.cwd, path + id + '.json', '{')
  send(f, '撤回 ' + code(w))
  expect(pre(f)).toContain('deny')
})
it('全文件停写与外部修改排队中不推荐恢复', () => {
  const f = fixture(),
    w = f.run()
  f.step('pause')
  queueStop(f.cwd, w, 's1', 'extra', 'all-files')
  expect(view(f)).toMatchObject({ resumeOptions: [], effectiveStopLevel: 'all-files' })
})
it('已冻结的文稿在交接后仍受保护，交接和解冻分开确认', () => {
  const f = fixture()
  f.run()
  send(f, '不要修改方案')
  const w = execute(f.cwd, 'demo', { ...command(f.current(), { action: 'bind' }, local), session: 's2' })
  expect(w.holds).toEqual(['paused', 'handoff'])
  expect(view(f)).toMatchObject({ resumeOptions: [{ action: 'resume', reason: 'handoff', remaining: ['paused'] }] })
  f.step('resume')
  expect(view(f)).toMatchObject({ draftFrozen: true, canImplement: false })
  expect(() => f.step('revise')).toThrow()
})
it.each([true, false])('强停写及改稿限制在同批事件中独立生效 %s', (first) => {
  const f = fixture(),
    w = f.run()
  const events = [
    () => queueStop(f.cwd, w, 's1', 'freeze', 'development', true, true),
    () => queueStop(f.cwd, w, 's1', 'stop', 'all-files'),
  ]
  for (const send of first ? events : events.reverse()) send()
  expect(view(f)).toMatchObject({ effectiveDraftFrozen: true, effectiveStopLevel: 'all-files', requireDesign: true })
  refresh(f.cwd, f.current())
  expect(view(f)).toMatchObject({ draftFrozen: true, stopLevel: 'all-files', requireDesign: true })
  expect(onlyDraft(f).designReview?.minimumRevision).toBe(2)
})
it('临时登记在任务合并前后重启均不重复停写', () => {
  const f = fixture(),
    w = f.run()
  put(f.cwd, path + id + '.json', '{')
  const msg = '先不要修改方案'
  send(f, msg)
  const pending = '.flow-neo/runtime/stops/' + w.taskId + '/' + hash(hash([id, 'stop', hash(msg)])) + '.json'
  const saved = read(f.cwd, pending)!
  send(f, msg)
  refresh(f.cwd, f.current())
  const after = f.current()
  expect(after.seq).toBe(w.seq + 1)
  put(f.cwd, pending, saved)
  refresh(f.cwd, f.current())
  expect(f.current()).toEqual(after)
  expect(read(f.cwd, pending)).toBeUndefined()
})
it('首次历史观测及错代、损坏绑定均可诊断', () => {
  const f = fixture()
  f.pending()
  put(
    f.cwd,
    path + 'observed.json',
    JSON.stringify({ at: new Date(0).toISOString(), version: '0.9.0', session: hash('s1') }),
  )
  expect(view(f)).toMatchObject({ inputEvidence: { status: 'historical' }, channels: { hostInput: false } })
  const file = bindingFile('s1')
  put(f.cwd, file, read(f.cwd, file)!.replace('epoch: 1', 'epoch: 5'))
  expect(view(f)).toMatchObject({ bindingStatus: 'stale', canImplement: false })
  put(f.cwd, file, 'broken')
  expect(view(f)).toMatchObject({ bindingStatus: 'invalid', canImplement: false })
})
it.each(['取消', '撤回'])('登记异常到停写合并之间，%s旧号不能换投递重送', (verb) => {
  const f = fixture(),
    w = f.run()
  put(f.cwd, path + id + '.json', '{')
  const msg = verb + ' ' + code(w)
  expect(send(f, msg)).toContain('已登记停写')
  send(f, msg, 'different')
  refresh(f.cwd, f.current())
  expect(f.current().state).toBe('implementing')
  expect(view(f).canImplement).toBe(false)
  expect(code(f.current())).not.toEqual(code(w))
})
it('取消并新建任务后故障投递只读旧回执', () => {
  const f = fixture()
  f.run()
  const msg = '先不要修改方案'
  put(f.cwd, path + id + '.json', '{')
  send(f, msg)
  refresh(f.cwd, f.current())
  f.step('cancel')
  const second = fixture({ cwd: f.cwd, name: 'other' })
  send(second, msg)
  expect(second.current().holds).toEqual([])
})
it.each([true, false])('发布复审：异常回执同号异文仍能升级停写，已合并 %s', (merged) => {
  const f = fixture()
  f.run()
  put(f.cwd, path + id + '.json', '{')
  send(f, '暂停开发')
  if (merged) refresh(f.cwd, f.current())
  send(f, '请不要修改任何文件')
  refresh(f.cwd, f.current())
  expect(view(f).effectiveStopLevel).toBe('all-files')
  expect(() => f.step('revise')).toThrow()
  const seq = f.current().seq
  send(f, '请不要修改任何文件')
  refresh(f.cwd, f.current())
  expect(f.current().seq).toBe(seq)
})
it('发布复审：故障回执丢失后的旧投递不能改投', () => {
  const f = fixture()
  f.run()
  const msg = '暂停开发'
  put(f.cwd, path + id + '.json', '{')
  send(f, msg)
  refresh(f.cwd, f.current())
  const second = fixture({ cwd: f.cwd, name: 'other' })
  rmSync(join(f.cwd, '.flow-neo/runtime/stop-recovery'), { recursive: true })
  rmSync(join(f.cwd, path + id + '.json'))
  send(second, msg)
  expect(second.current().holds).toEqual([])
})
it.each(['broken', 'task: ../bad', ''])('发布复审：doctor 与状态区分索引损坏和缺失 %s', (raw) => {
  const f = fixture()
  f.pending()
  put(f.cwd, bindingFile('s1'), raw)
  expect(view(f).bindingStatus).toBe('invalid')
  expect(diagnose(f.cwd, 's1').bindingStatus).toBe('invalid')
})
it('发布复审：同号损坏回执且登记文件也损坏，仍须停写', () => {
  const f = fixture()
  f.run()
  const msg = '先不要修改方案'
  put(f.cwd, path + id + '.json', '{')
  put(f.cwd, '.flow-neo/runtime/stop-recovery/' + hash([id, hash(msg)]) + '.json', '{')
  send(f, msg)
  expect(pre(f)).toContain('deny')
  expect(view(f).draftFrozen).toBe(true)
})
it('发布复审：首条正常停写后回执损坏，同号更强限制还要执行', () => {
  const f = fixture()
  f.run()
  send(f, '暂停开发')
  put(f.cwd, path + id + '.json', '{')
  send(f, '请不要修改任何文件')
  refresh(f.cwd, f.current())
  expect(view(f).effectiveStopLevel).toBe('all-files')
})
