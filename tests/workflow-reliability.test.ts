import * as filesIO from '../src/lib/install-files.ts'
import { it, expect, vi } from 'vitest'
import { spawnSync } from 'node:child_process'
import { resolve, join } from 'node:path'
import { existsSync, unlinkSync } from 'node:fs'
import { fixture, doc, temp, manifest, user } from './flow-fixture.ts'
import { preTool, postTool, resetProbe, verifyGuard } from '../src/lib/guard.ts'
import { put, read, save, hash, create } from '../src/lib/workflow-store.ts'
import { code } from '../src/lib/approval.ts'
import { command, execute, inspect, refresh, reconciliation } from '../src/lib/engine.ts'
import { resultHolds, reconcileResult, resultPreview } from '../src/lib/observations.ts'
import { auditWorkflow } from '../benchmarks/src/workflow.ts'

function run(cwd: string, args: string[], input?: { prompt: string; turn_id: string }) {
  const script = input ? 'hooks/user-prompt-submit' : 'cli'
  const x = spawnSync(process.execPath, [resolve('dist/' + script + '.js'), ...args], {
    cwd,
    encoding: 'utf8',
    input: input && JSON.stringify({ ...input, session_id: 's1' }),
  })
  if (x.status) throw Error(x.stderr)
  if (args[0] === 'init') return x.stdout
  return x.stdout ? JSON.parse(x.stdout) : {}
}
function invalidWorkflow(cwd: string) {
  const result = spawnSync(process.execPath, [resolve('dist/cli.js'), 'doctor', '--task', 'demo'], { cwd, encoding: 'utf8' })
  expect(result.status).toBe(1)
  const report = JSON.parse(result.stdout)
  expect(report.partial).toBe(true)
  expect(report.recovery.failed).toContain('WORKFLOW_INVALID')
  expect(report.issues.join(' ')).toContain('INVALID_STATE')
}
const prompt = (cwd: string, prompt: string, turn_id = 'turn') =>
  run(cwd, [], { prompt, turn_id }).hookSpecificOutput?.additionalContext ?? ''
const file = (id = 'call', path = 'src/x.ts', response: unknown = { success: true }) => ({
  tool_name: 'Write',
  tool_use_id: id,
  tool_input: { file_path: path },
  tool_response: response,
})
const pre = (cwd: string, input = file()) => preTool(cwd, 's1', input)
const post = (cwd: string, input = file()) => postTool(cwd, 's1', input)

it.each([
  '先停一下。',
  '请立刻停止所有修改。',
  '请暂停开发，我先核对范围。',
  '先不要改代码，等我确认后再继续。',
  '先给我看调整后的完整方案，确认后再开发。',
])('明确停写 %s', (text) => {
  const f = fixture()
  f.run()
  prompt(f.cwd, text)
  expect(pre(f.cwd)).toContain('PAUSED')
  expect(f.current().holds).not.toHaveLength(0)
})
it.each(['暂停功能的界面是怎么设计的？', '“请暂停开发”是什么意思？', '暂停开发后如何恢复', '如果暂停开发，如何恢复？'])(
  '讨论不改变授权 %s',
  (text) => {
    const f = fixture()
    f.run()
    prompt(f.cwd, text)
    expect(f.current().holds).toEqual([])
  },
)
it('核对后现场再次变化，拒绝旧编号并显示增量', () => {
  const f = fixture()
  const old = f.pending()
  put(f.cwd, 'src/a', 'a')
  refresh(f.cwd, old)
  const first = code(old)
  put(f.cwd, 'src/b', 'b')
  expect(() => f.step('resume', { request: first })).toThrow('STALE_REQUEST')
  const current = f.current()
  expect(code(current)).not.toBe(first)
  expect(inspect(f.cwd, current)).toMatchObject({ pause: { changes: { added: ['src/a', 'src/b'] } } })
  expect(f.step('resume').state).toBe('pending')
})
it('两次暂停编号独立，撤回保留证据', () => {
  const f = fixture()
  const w = f.run()
  const first = code(f.step('pause'))
  f.step('resume')
  const second = f.step('pause')
  expect(code(second)).not.toBe(first)
  expect(() => f.step('resume', { request: first })).toThrow('STALE')
  const end = f.step('revoke')
  expect(end.log.at(-1)).toMatchObject({ evidence: user, revokedDecisionId: w.decision!.decisionId })
})
it('重复写前只能放行一次，重复成功在交付后不改变原状态', () => {
  const f = fixture()
  f.run()
  expect(pre(f.cwd)).toBeUndefined()
  expect(pre(f.cwd)).toContain('DUPLICATE_TOOL_CALL')
  post(f.cwd)
  f.finish()
  f.review()
  const sealed = f.deliver()
  post(f.cwd)
  expect(f.current()).toEqual(sealed)
  expect(f.step('move').state).toBe('archived')
})
it('回调跟随发出时任务，切换和归档后不暂停新任务', () => {
  const f = fixture()
  f.run()
  pre(f.cwd)
  post(f.cwd)
  f.step('pause')
  const b = fixture({ cwd: f.cwd, name: 'next' })
  const before = b.current()
  post(f.cwd)
  expect(b.current()).toEqual(before)
})
it('同 ID 的空结果不能作为成功证据，送审前要求核对', () => {
  const f = fixture()
  f.run()
  const input = file('n', 'test.js', null)
  pre(f.cwd, input)
  post(f.cwd, input)
  expect(f.current().execution?.firstObservedWrite).toBeUndefined()
  expect(auditWorkflow(f.cwd)).toMatchObject({ unknown: 1, authorized: 0 })
  expect(() => f.finish()).toThrow('RECONCILE_REQUIRED')
})
it('缺少写后回调允许同批次继续，阻止送审与切换', () => {
  const f = fixture()
  f.run()
  pre(f.cwd)
  expect(inspect(f.cwd, f.current()).canImplement).toBe(true)
  expect(() => f.finish()).toThrow('RECONCILE_REQUIRED')
  f.step('pause')
  expect(() => fixture({ cwd: f.cwd, name: 'other' })).toThrow('RECONCILE_REQUIRED')
})
it('修订后累计清单保留 R1 工作，新增量单独可查', () => {
  const f = fixture()
  f.run()
  put(f.cwd, 'src/a', 'a')
  f.step('revise')
  f.step('submit')
  f.step('approve-start', { recommend: true })
  expect(() => f.finish([])).toThrow('VALIDATION_FAILED')
  expect(inspect(f.cwd, f.current())).toMatchObject({ changes: { batch: [], cumulative: ['src/a'] } })
  expect(f.finish(['src/a']).state).toBe('reviewing')
})
it('旧 05 不能给新批次交付', () => {
  const f = fixture()
  const w = f.run()
  f.finish()
  f.review()
  f.write(5, doc(5, { runId: w.execution!.runId, changed: [] }))
  f.step('return', { reason: 'BUG-1' })
  f.finish()
  f.review()
  expect(() => f.step('finish')).toThrow('VALIDATION_FAILED')
})
it('03 不允许计划外或重复编号', () => {
  const f = fixture()
  const w = f.run()
  for (const tasks of [
    ['T1', 'T1'],
    ['T1', 'T404'],
  ]) {
    f.write(3, doc(3, { tasks, runId: w.execution!.runId, changed: [], passed: true, tests: 'ok' }))
    expect(() => f.step('finish')).toThrow('VALIDATION_FAILED')
  }
})
it('目录类型异常仍可停写并取消', () => {
  const f = fixture()
  f.pending()
  put(f.cwd, 'src', 'type changed')
  expect(run(f.cwd, ['task', 'status', 'demo', '--session', 's1']).blockers.join(' ')).toContain('WORKTREE_UNAVAILABLE')
  expect(f.step('pause').holds.length).toBeGreaterThan(0)
  expect(f.step('cancel').state).toBe('cancelled')
})
it('主状态为空时不得提示迁移，诊断不得回退到摘要', () => {
  const f = fixture()
  put(f.cwd, f.root + '/workflow.json', '')
  expect(() => f.current()).toThrow('INVALID_STATE')
  invalidWorkflow(f.cwd)
})
it('重投宿主批准与带隐式设计的创建，保留首次结果', () => {
  const f = fixture()
  const w = f.pending()
  const text = '按推荐批准 ' + code(w)
  prompt(f.cwd, text)
  expect(prompt(f.cwd, text)).not.toContain('ACTION_CONFLICT')
  expect(f.current().log.filter((e) => e.event === 'approve')).toHaveLength(1)
  const cwd = temp()
  prompt(cwd, '先给我看方案，确认后再开发')
  const a = ['task', 'new', 'demo', '--session', 's1', '--action-id', 'c1']
  expect(run(cwd, a).taskId).toBe(run(cwd, a).taskId)
})
it('诊断仅检查安装目标，检测注册与脚本缺失', () => {
  const cwd = temp()
  put(cwd, '.claude/settings.json', '{"permissions":{}}')
  expect(run(cwd, ['doctor']).issues).toEqual([])
  run(cwd, ['init'])
  unlinkSync(join(cwd, '.codex/hooks.json'))
  unlinkSync(join(cwd, '.claude/flowneo/hooks/pre-tool-use.js'))
  const issues = run(cwd, ['doctor']).issues.join(' ')
  expect(issues).toContain('.codex/hooks.json')
  expect(issues).toContain('pre-tool-use.js')
})
it('缺少严格模式探测时提供有效下一步', () => {
  const f = fixture({ config: { workflow: { guard: 'required' } } })
  expect(() => f.run()).toThrow('GUARD_UNAVAILABLE')
  expect(inspect(f.cwd, f.current()).nextAction).toContain('doctor')
})

const local = { source: 'local_interactive', ref: 'isolated-test' } as const
function reviewCommand(f: ReturnType<typeof fixture>) {
  const w = f.current()
  return command(w, { action: 'reconcile', request: code(w), reviewDigest: reconciliation(f.cwd, w).digest }, local)
}
it('已批准未开工先停，恢复不等于开工，原操作重投只引用首次结果', () => {
  const f = fixture()
  f.pending()
  const approved = f.step('approve', { recommend: true })
  prompt(f.cwd, '先别改了，先重看方案。')
  const paused = f.current()
  expect(code(paused)).not.toBe(code(approved))
  expect(() => f.step('start')).toThrow()
  const action = command(paused, { action: 'resume', request: code(paused) }, user)
  const resumed = execute(f.cwd, 'demo', action)
  expect(resumed.state).toBe('approved')
  expect(resumed.execution).toBeUndefined()
  expect(execute(f.cwd, 'demo', action).replay).toMatchObject({ firstSeq: resumed.seq, lastSeq: resumed.seq })
  expect(() => execute(f.cwd, 'demo', { ...action, expected: resumed.seq })).toThrow('ACTION_CONFLICT')
  expect(pre(f.cwd)).toContain('START_REQUIRED')
})
it('免设计对照，引用和条件句不撤销授权，明确重看方案才退回', () => {
  const f = fixture({ config: { stages: { skipDesign: true } } })
  f.write(1, doc(1, { ...manifest, questions: [] }))
  const w = f.step('start')
  prompt(f.cwd, '示例里写了‘先看方案，确认后再开发’')
  prompt(f.cwd, '如果设计有问题，先不要改代码。', 't2')
  expect(f.current()).toEqual(w)
  prompt(f.cwd, '先给我看调整后的完整方案，确认后再开发。', 't3')
  expect(f.current().state).toBe('draft')
  expect(pre(f.cwd)).toBeTruthy()
})
it('核对期间待处理集合和文件均须复核，保留原始的未核实结论', () => {
  const f = fixture()
  f.run()
  pre(f.cwd)
  const old = reviewCommand(f)
  put(f.cwd, 'test.js', 'local')
  expect(() => execute(f.cwd, 'demo', old)).toThrow('STALE_REQUEST')
  const next = reviewCommand(f)
  pre(f.cwd, file('more'))
  expect(() => execute(f.cwd, 'demo', next)).toThrow('STALE_REQUEST')
  const current = reviewCommand(f)
  expect(() => execute(f.cwd, 'demo', { ...current, evidence: user })).toThrow('INTERACTIVE_REQUIRED')
  const accepted = execute(f.cwd, 'demo', current)
  expect(accepted.log.at(-1)?.reconciled).toHaveLength(2)
  expect(inspect(f.cwd, accepted).pendingEvidence).toEqual([])
  expect(auditWorkflow(f.cwd)).toMatchObject({ authorized: 0, unknown: 2 })
  expect(f.finish(['test.js']).state).toBe('reviewing')
})
it.each(['manual', 'prompt'])('0.9.0 %s 已交付重复阻塞只核对与迁移，保留原 05 和后续文件', (strategy) => {
  const f = fixture({ config: { archive: { strategy } } })
  f.run()
  pre(f.cwd)
  post(f.cwd)
  f.finish()
  f.review()
  const old = f.deliver()
  delete old.batches
  delete old.checks.delivery
  old.holds = ['unverified-write']
  save(f.cwd, old)
  put(f.cwd, 'test.js', 'next release')
  const summary = read(f.cwd, f.root + '/05-archive-summary.md')
  const c = reviewCommand(f)
  const updated = execute(f.cwd, 'demo', c)
  expect(updated.state).toBe(old.state)
  expect(updated.holds).toEqual([])
  expect(execute(f.cwd, 'demo', c).seq).toEqual(updated.seq)
  const move = command(updated, { action: 'move', request: code(updated) }, local)
  const end = execute(f.cwd, 'demo', move)
  expect(execute(f.cwd, 'demo', move).replay?.lastSeq).toBe(end.seq)
  const path = '.flow-neo/history/' + end.archive!.target
  const history = read(f.cwd, path + '/workflow.json')
  post(f.cwd)
  post(f.cwd, file('call', 'src/x.ts', { success: false }))
  expect(read(f.cwd, path + '/workflow.json')).toBe(history)
  expect(read(f.cwd, path + '/05-archive-summary.md')).toBe(summary)
  expect(read(f.cwd, 'test.js')).toBe('next release')
  expect(auditWorkflow(f.cwd)).toMatchObject({ unknown: 1, authorized: 0, conflicts: 1 })
  expect(run(f.cwd, ['doctor']).historyAlerts).toHaveLength(1)
})
it('旧批次迟到回调单列，重投不触发二次暂停', () => {
  const f = fixture()
  f.run()
  pre(f.cwd)
  execute(f.cwd, 'demo', reviewCommand(f))
  f.finish()
  const next = f.step('return', { reason: 'BUG-1' })
  expect(post(f.cwd)).toContain('旧批次')
  post(f.cwd)
  expect(f.current()).toEqual(next)
  const view = inspect(f.cwd, f.current())
  expect(view.pendingEvidence).toHaveLength(1)
  expect(view.canImplement).toBe(true)
  expect(() => f.finish()).toThrow('RECONCILE_REQUIRED')
})
it('范围缩小、重新纳入和还原保留最初内容，旧范围不授权', () => {
  const f = fixture()
  put(f.cwd, 'src/a', 'dirty')
  put(f.cwd, 'test.js', 'old')
  f.run()
  put(f.cwd, 'src/a', 'mine')
  unlinkSync(join(f.cwd, 'test.js'))
  function revise(scope: string[]) {
    f.step('revise')
    f.write(2, doc(2, { ...manifest, scope }))
    f.step('submit')
    return f.step('approve-start', { recommend: true })
  }
  put(f.cwd, 'readme.md', 'preexisting')
  const w = revise(['test.js', 'readme.md'])
  expect(inspect(f.cwd, w).changes).toMatchObject({ batch: [], cumulative: ['test.js'], retired: ['src/a'] })
  expect(pre(f.cwd, file('outside', 'src/a'))).toContain('OUT_OF_SCOPE')
  put(f.cwd, 'src/a', 'other')
  const r3 = revise(['src/', 'test.js', 'readme.md'])
  expect(inspect(f.cwd, r3).changes).toMatchObject({
    uncertain: ['src/a'],
    batch: [],
    cumulative: ['src/a', 'test.js'],
  })
  put(f.cwd, 'src/a', 'dirty')
  put(f.cwd, 'test.js', 'old')
  expect(inspect(f.cwd, r3).changes).toMatchObject({ batch: ['src/a', 'test.js'], cumulative: [] })
  expect(f.finish().state).toBe('reviewing')
})
it('旧版实施中的完整基线可沿用，修订不丢累计变更', () => {
  const f = fixture()
  const old = f.run()
  delete old.batches
  save(f.cwd, old)
  put(f.cwd, 'test.js', 'previous')
  f.step('revise')
  f.step('submit')
  const current = f.step('approve-start', { recommend: true })
  expect(inspect(f.cwd, current).changes?.cumulative).toEqual(['test.js'])
  expect(f.finish(['test.js']).state).toBe('reviewing')
})
it('旧版缺失基线时先披露，现场核对之后才建立新起点', () => {
  const f = fixture()
  const old = f.run()
  delete old.batches
  delete old.checks.baseline
  save(f.cwd, old)
  put(f.cwd, 'test.js', 'unattributed')
  expect(inspect(f.cwd, old).pendingEvidence.at(0)?.reason).toContain('LEGACY_BASELINE_UNKNOWN')
  expect(() => f.finish()).toThrow('RECONCILE_REQUIRED')
  const kept = execute(f.cwd, 'demo', reviewCommand(f))
  expect(kept.decision).toEqual(old.decision)
  expect(kept.legacyGap).toContain('UNKNOWN')
  expect(inspect(f.cwd, kept).changes?.cumulative).toEqual([])
  expect(f.finish().state).toBe('reviewing')
})
it('主状态丢失且残留快照时不能误迁移', () => {
  const f = fixture()
  f.pending()
  unlinkSync(join(f.cwd, f.root, 'workflow.json'))
  put(f.cwd, f.root + '/status.md', 'task: demo\nstage: 2\n')
  expect(() => run(f.cwd, ['task', 'migrate', 'demo'])).toThrow('INVALID_STATE')
  invalidWorkflow(f.cwd)
  expect(existsSync(join(f.cwd, f.root, 'workflow.json'))).toBe(false)
})
it('损坏快照不按用户修改处理，拒绝推进和摘要修复，主状态可信仍可停止', () => {
  const f = fixture()
  const w = f.run()
  put(f.cwd, f.root + '/revisions/R1/manifest.json', '{')
  put(f.cwd, f.root + '/status.md', 'local')
  const d = run(f.cwd, ['doctor', '--task', 'demo'])
  expect(d.issues.join(' ')).toContain('INVALID_STATE')
  expect(pre(f.cwd)).toBeTruthy()
  expect(f.current()).toEqual(w)
  expect(() => run(f.cwd, ['doctor', '--task', 'demo', '--repair-summary'])).toThrow('INVALID_STATE')
  expect(read(f.cwd, f.root + '/status.md')).toBe('local')
  expect(f.step('pause').holds.length).toBeGreaterThan(0)
  expect(f.step('revoke').state).toBe('draft')
})
it('诊断给出摘要预览，显式修复有备份且不更改主状态', () => {
  const f = fixture()
  const w = f.run()
  put(f.cwd, f.root + '/status.md', 'manual')
  const args = ['doctor', '--task', 'demo']
  const old = run(f.cwd, args).task
  expect(old.summary).toBe('outdated')
  expect(read(f.cwd, f.root + '/status.md')).toBe('manual')
  const updated = run(f.cwd, [...args, '--repair-summary']).task
  expect(read(f.cwd, updated.backup)).toBe('manual')
  expect(read(f.cwd, f.root + '/status.md')).toBe(old.preview)
  expect(f.current()).toEqual(w)
})
it('入口冲突不能复用旧探测，单一入口重新拒绝并确认才恢复', () => {
  const f = fixture({ config: { workflow: { guard: 'required' } } })
  f.pending()
  const probe = (entry: string) => preTool(f.cwd, 's1', file('probe', '.flow-neo/runtime/probe-' + hash('s1')), entry)
  probe('one')
  verifyGuard(f.cwd, 's1', 'Write')
  probe('two')
  expect(() => verifyGuard(f.cwd, 's1', 'Write')).toThrow('GUARD_UNAVAILABLE')
  const first = resetProbe(f.cwd, 's1')
  probe('one')
  probe('two')
  expect(() => verifyGuard(f.cwd, 's1', 'Write', first)).toThrow('GUARD_UNAVAILABLE')
  const second = resetProbe(f.cwd, 's1')
  expect(() => verifyGuard(f.cwd, 's1', 'Write', second)).toThrow('GUARD_UNAVAILABLE')
  probe('one')
  expect(() => verifyGuard(f.cwd, 's1', 'Write', first)).toThrow('GUARD_UNAVAILABLE')
  verifyGuard(f.cwd, 's1', 'Write', second)
  expect(f.step('approve-start', { recommend: true }).state).toBe('implementing')
})
it('双端注册匹配后才报告完成，实际入口和项目清单分开诊断', () => {
  const cwd = temp()
  run(cwd, ['init'])
  const check = () => run(cwd, ['doctor'])
  expect(check().issues).toEqual([])
  expect(check().verifiedTool).toBeUndefined()
  const path = '.flow-neo/install/claude.json'
  put(cwd, path, JSON.stringify({ ...JSON.parse(read(cwd, path)!), version: '0.8.1' }))
  expect(check().issues.join(' ')).toContain('0.8.1')
})

function interrupted(path: string, after: boolean, check: () => void) {
  const original = filesIO.replaceFile
  const hook = vi.spyOn(filesIO, 'replaceFile').mockImplementation((target, data, mode) => {
    if (!target.includes(path)) return original(target, data, mode)
    if (after) original(target, data, mode)
    throw Error('injected interrupt')
  })
  try {
    check()
  } finally {
    hook.mockRestore()
  }
}
it.each([false, true])('写前中断发生在登记后 %s，半成品不放行、不掩盖缺失回调', (after) => {
  const f = fixture()
  f.run()
  interrupted('.pre.json', after, () => expect(pre(f.cwd)).toContain('injected interrupt'))
  const pending = inspect(f.cwd, f.current()).pendingEvidence
  expect(pending).toHaveLength(after ? 1 : 0)
  if (after) expect(pre(f.cwd)).toContain('DUPLICATE_TOOL_CALL')
  else expect(pre(f.cwd)).toBeUndefined()
})
it.each([false, true])('调用索引更新完成 %s，缺少索引仍按唯一写前记录定位', (after) => {
  const f = fixture()
  f.run()
  interrupted('/runtime/calls/', after, () => expect(pre(f.cwd)).toContain('injected interrupt'))
  expect(pre(f.cwd)).toContain('DUPLICATE_TOOL_CALL')
  expect(() => f.finish()).toThrow('RECONCILE_REQUIRED')
  post(f.cwd)
  expect(f.current().execution?.firstObservedWrite).toEqual(after ? hash('call') : undefined)
  if (!after) expect(() => f.finish()).toThrow('RECONCILE_REQUIRED')
})
it.each([false, true])('主状态发布后 %s 中断，重试只产生一次决定', (after) => {
  const f = fixture()
  const initial = f.pending()
  const c = command(initial, { action: 'approve', request: code(initial), recommend: true }, user)
  interrupted('/workflow.json', after, () => expect(() => execute(f.cwd, 'demo', c)).toThrow('injected interrupt'))
  expect(f.current().state).toBe(after ? 'approved' : 'pending')
  const result = execute(f.cwd, 'demo', c)
  expect(result.log.filter((e) => e.event === 'approve')).toHaveLength(1)
  expect(result.seq).toBe(initial.seq + 1)
  if (after) {
    const args = ['doctor', '--task', 'demo']
    expect(run(f.cwd, args).task.summary).toBe('outdated')
    expect(run(f.cwd, [...args, '--repair-summary']).task.summary).toBe('repaired')
  }
})
it.each([false, true])('会话索引提交后 %s 中断，创建重试补齐同一绑定', (after) => {
  const cwd = temp()
  const make = () => create(cwd, 'test', 's1', false, 'create')
  interrupted('/sessions/s1.md', after, () => expect(make).toThrow('injected interrupt'))
  const old = make()
  expect(old.replay?.firstSeq).toBe(1)
  expect(read(cwd, '.flow-neo/sessions/s1.md')).toContain(old.taskId)
  expect(() => create(cwd, 'test', 'other', false, 'create')).toThrow('ACTION_CONFLICT')
})
it.each([false, true])('交付关联封存后 %s 中断，孤立的 05 不能提交或归档', (after) => {
  const f = fixture()
  f.run()
  f.finish()
  const w = f.review()
  interrupted('/delivery.json', after, () => expect(() => f.deliver()).toThrow('injected interrupt'))
  expect(f.current()).toEqual(w)
  expect(() => f.step('move')).toThrow()
  const sealed = f.deliver()
  expect(sealed.state).toBe('archive_pending')
  expect(sealed.log.filter((x) => x.to === 'archive_pending')).toHaveLength(1)
})
it('核对冲突后原矛盾结果重投无副作用', () => {
  const f = fixture()
  f.run()
  pre(f.cwd)
  post(f.cwd)
  const no = file('call', 'src/x.ts', { success: false })
  post(f.cwd, no)
  expect(f.current().holds).toContain('unverified-write')
  execute(f.cwd, 'demo', reviewCommand(f))
  const resumed = f.step('resume')
  post(f.cwd, no)
  expect(f.current()).toEqual(resumed)
})
it.each(['auto', 'required'])('没有稳定调用号只能降低证据可信度 %s', (guard) => {
  const f = fixture({ config: { workflow: { guard } } })
  if (guard === 'required') {
    pre(f.cwd, file('probe', '.flow-neo/runtime/probe-' + hash('s1')))
    verifyGuard(f.cwd, 's1', 'Write')
  }
  f.run()
  const noId = { ...file(), tool_use_id: undefined }
  const response = preTool(f.cwd, 's1', noId)
  if (guard === 'required') expect(response).toContain('GUARD_UNAVAILABLE')
  else {
    expect(response).toBeUndefined()
    expect(() => f.finish()).toThrow('RECONCILE_REQUIRED')
  }
  expect(auditWorkflow(f.cwd).authorized).toBe(0)
})
it('无效绑定不允许自动接管，核实用户后实施任务保持暂停', () => {
  const f = fixture()
  const w = f.run()
  unlinkSync(join(f.cwd, '.flow-neo/sessions/s1.md'))
  expect(inspect(f.cwd, w).canImplement).toBe(false)
  expect(() => execute(f.cwd, 'demo', command(w, { action: 'bind' }))).toThrow('APPROVAL_REQUIRED')
  expect(execute(f.cwd, 'demo', command(w, { action: 'bind' }, local)).holds).toContain('handoff')
})
it('出现两个暂停原因时先确认外部变化，保留用户暂停直到再次恢复', () => {
  const f = fixture()
  const w = f.pending()
  f.step('pause')
  put(f.cwd, 'src/added', 'change')
  const now = f.current()
  refresh(f.cwd, now)
  expect(now.holds).toHaveLength(2)
  const first = f.step('resume')
  expect(now.pause?.reason).toBe('unverified-write')
  expect(first.holds).toEqual(['paused'])
  expect(first.checks.pending).not.toEqual(w.checks.pending)
  expect(first.pause?.reason).toBe('paused')
  expect(first.pause?.id).not.toBe(now.pause?.id)
  const second = f.step('resume')
  expect(second.holds).toEqual([])
  expect(second.state).toBe('pending')
  expect(second.checks.pending).not.toEqual(w.checks.pending)
})

it('调整免设计策略的用户事件重投不再增加暂停', () => {
  const f = fixture({ config: { stages: { skipDesign: true } } })
  const press = () => prompt(f.cwd, '先看完整方案，确认后再开发。', 'design-turn')
  press()
  const first = f.current()
  press()
  expect(first.policy.designMode).toBe('required')
  expect(f.current()).toEqual(first)
})
it('当前文档型任务按豁免送审，不接受错误的累计清单', () => {
  const f = fixture({ config: { stages: { skipReview: true } } })
  f.pending({ ...manifest, scope: ['docs/'] })
  const w = f.step('approve-start', { recommend: true })
  put(f.cwd, 'docs/intro.md', 'intro')
  expect(f.finish(['docs/intro.md']).state).toBe('delivering')
  f.write(5, doc(5, { runId: w.execution!.runId, changed: [] }))
  expect(() => f.step('finish')).toThrow('VALIDATION_FAILED')
  const done = f.deliver()
  const sealed = read(f.cwd, f.root + '/runs/' + w.execution!.runId + '/delivery.json')!
  expect(JSON.parse(sealed).review).toBe('waiver')
  expect(done.checks.delivery).toBeTruthy()
})

it('复审：失败回调的目标与写前不一致时，不得关闭原调用', () => {
  const f = fixture()
  f.run()
  pre(f.cwd)
  post(f.cwd, file('call', 'src/other.ts', { success: false }))
  expect(inspect(f.cwd, f.current()).pendingEvidence).not.toHaveLength(0)
  expect(auditWorkflow(f.cwd)).toMatchObject({ failed: 0, unknown: 1 })
  expect(() => f.finish()).toThrow()
})
it('复审：已标为无法归属的回调重投，不得归入新绑定', () => {
  const f = fixture()
  f.run()
  const orphan = file('orphan', 'other.js')
  post(f.cwd, orphan)
  f.step('pause')
  const b = fixture({ cwd: f.cwd, name: 'second' })
  b.pending({ ...manifest, scope: ['other.js'] })
  expect(() => b.step('approve-start', { recommend: true })).toThrow('UNASSIGNED_RESULT')
  const id = resultHolds(f.cwd)[0].record
  reconcileResult(f.cwd, id, resultPreview(f.cwd, id).digest)
  const before = b.step('approve-start', { recommend: true })
  post(f.cwd, orphan)
  expect(b.current()).toEqual(before)
  expect(auditWorkflow(f.cwd).unknown).toBe(1)
})
it('复审：撤回后核对未闭合调用，原范围再次变化须拒绝', () => {
  const f = fixture()
  f.run()
  pre(f.cwd)
  f.step('revoke')
  const review = reviewCommand(f)
  put(f.cwd, 'src/x.ts', 'late')
  expect(() => execute(f.cwd, 'demo', review)).toThrow('STALE_REQUEST')
  expect(f.current().state).toBe('draft')
})
it('复审：创建回执按请求者当前绑定判断可写性', () => {
  const f = fixture()
  const first = f.run()
  execute(f.cwd, 'demo', { ...command(first, { action: 'bind' }, local), session: 's2' })
  f.step('resume')
  const old = run(f.cwd, ['task', 'new', 'demo', '--session', 's1', '--action-id', first.log[0].actionId])
  expect(old.replay.firstSeq).toBe(1)
  expect(old.canImplement).toBe(false)
  expect(old.blockers).toContain('OTHER_SESSION')
  expect(old.bindingStatus).toBe('matched')
})
it('复审：无版本的旧探测不能让新版严格任务开工', () => {
  const f = fixture({ config: { workflow: { guard: 'required' } } })
  const path = '.flow-neo/runtime/guard-' + hash('s1') + '.json'
  put(
    f.cwd,
    path,
    JSON.stringify({
      entry: 'library',
      protocol: 1,
      conflict: false,
      probe: 'Write',
      expires: Date.now() + 60000,
      lastDeniedProbe: 'Write',
      probeTime: Date.now(),
    }),
  )
  expect(run(f.cwd, ['doctor', '--session', 's1']).verifiedTool).toBeUndefined()
  expect(() => verifyGuard(f.cwd, 's1', 'Write')).toThrow('GUARD_UNAVAILABLE')
  preTool(f.cwd, 's1', { tool_name: 'Read' })
  expect(() => f.run()).toThrow('GUARD_UNAVAILABLE')
  pre(f.cwd, file('probe', '.flow-neo/runtime/probe-' + hash('s1')))
  verifyGuard(f.cwd, 's1', 'Write')
  expect(f.step('start').state).toBe('implementing')
})

it('来自旧版本的入口冲突须经新版的单一入口和新探测解除', () => {
  const f = fixture()
  const path = '.flow-neo/runtime/guard-' + hash('s1') + '.json'
  put(f.cwd, path, JSON.stringify({ entry: 'old', protocol: 1, conflict: true }))
  const challenge = resetProbe(f.cwd, 's1')
  const probe = file('probe', '.flow-neo/runtime/probe-' + hash('s1'))
  expect(preTool(f.cwd, 's1', probe, 'new')).toContain('FLOWNEO_PROBE')
  verifyGuard(f.cwd, 's1', 'Write', challenge)
  expect(inspect(f.cwd, f.current()).guardCoverage).toBe('verified')
})
