import { creationPreview, recoverCreation } from '../src/lib/creation-recovery.ts'
import { legacyReview, reviewLegacyStop } from '../src/lib/input-receipts.ts'
import { retainConstraint } from '../src/lib/session-constraints.ts'
import { it, expect, vi } from 'vitest'
import { join, resolve } from 'node:path'
import { rmSync, cpSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { temp, fixture } from './flow-fixture.ts'
import * as files from '../src/lib/install-files.ts'
import { create, bindingFile, load, put, read, hash } from '../src/lib/workflow-store.ts'
import { inspect, refresh } from '../src/lib/engine.ts'
import { stopPreview, reconcileStop } from '../src/lib/claims.ts'
import { constraints, releaseConstraint } from '../src/lib/session-constraints.ts'
import { preTool } from '../src/lib/guard.ts'
import { diagnose } from '../src/lib/diagnostics.ts'
import { runWorkflow } from '../src/cli/workflow.ts'

const config = '.flow-neo/config/plugin.config.json'
const setup = () => {
  const cwd = temp()
  put(cwd, config, '{"stages":{"skipDesign":true}}')
  return cwd
}
const send = (cwd: string, prompt: string, turn_id = 'first') =>
  execFileSync(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], {
    cwd,
    input: JSON.stringify({ session_id: 's1', prompt, turn_id }),
    encoding: 'utf8',
  })
const check = (cwd: string, tool_name = 'Write', sid = 's1', file_path = 'src/a') =>
  preTool(cwd, sid, {
    tool_name,
    tool_input:
      tool_name === 'apply_patch'
        ? { patch: '*** Begin Patch\n*** Add File: ' + file_path + '\n+ok\n*** End Patch' }
        : { file_path },
  })
const design = '先给我看完整方案，确认后再开发'
const freeze = '全部停写'
const draft = '方案先别动'
const combined = '先给我看方案，方案先别改'
const compound =
  '接下来详细分析一下 v0.9.7 版本还有哪些问题和可以优化的地方，给出下一版本的迭代建议，先给我看完整方案，确认后再开发。'
const isDesign = (s: string) => [design, '只看方案', combined, compound].includes(s)
const primary = '.flow-neo/runtime/inputs/' + hash('s1') + '/' + hash(['s1', 'first']) + '.json'
const original = (cwd: string) => constraints(cwd, 's1')!
const index = bindingFile('s1')
const doc = '.flow-neo/tasks/next/01-need-explore.md'
for (const other of [true, false])
  it.each([design, '只看方案', '请暂停开发', draft, freeze, combined, '简单介绍一下项目'])(
    '创建前后写入 other=' + other + ' %s',
    (text) => {
      const cwd = setup()
      if (other) create(cwd, 'other', 's2')
      send(cwd, text)
      const restricted = text !== '简单介绍一下项目'
      for (const k of ['Write', 'Edit', 'apply_patch', 'Bash', 'Unknown'])
        expect(Boolean(check(cwd, k))).toBe(restricted)
      expect(check(cwd, 'Write', 's3')).toBeUndefined()
      expect(preTool(cwd, 's1', { tool_name: 'Read' })).toBeUndefined()
      expect(
        preTool(cwd, 's1', { tool_name: 'Bash', tool_input: { command: 'flowneo task new next --session s1' } }),
      ).toBeUndefined()
      const w = create(cwd, 'next', 's1')
      expect(w.policy.designMode).toBe(isDesign(text) ? 'required' : 'waiver')
      expect(check(cwd)).toBeTruthy()
      expect(Boolean(check(cwd, 'Write', 's1', doc))).toBe(restricted && (!isDesign(text) || text === combined))
    },
  )
it('无任务时，限制先于异常工具分类，不将未知目标按只读处理', () => {
  const cwd = setup()
  send(cwd, design)
  expect(preTool(cwd, 's1', { tool_name: 'Write' })).toBeTruthy()
  expect(preTool(cwd, 's1', { tool_name: 'apply_patch', tool_input: { patch: 'bad' } })).toBeTruthy()
})
function boundary(phase: string) {
  const f = fixture(),
    idx = read(f.cwd, index)!
  f.run()
  if (phase.startsWith('cancelled')) {
    f.step('cancel')
    if (phase === 'cancelled-index') put(f.cwd, index, idx)
  } else if (phase !== 'active') {
    f.finish()
    f.review()
    f.deliver()
    if (phase === 'retained') f.step('keep')
  }
  return f
}
for (const phase of ['active', 'archive_pending', 'retained', 'cancelled', 'cancelled-index']) {
  it.each([freeze, draft, design])('交付边界 ' + phase + ' %s', (text) => {
    const f = boundary(phase),
      before = f.current()
    const msg = send(f.cwd, text)
    if (phase === 'active') {
      expect(inspect(f.cwd, f.current()).effectiveStopLevel).toBe(
        text === design ? 'design' : text === freeze ? 'all-files' : 'development',
      )
      return
    }
    expect(msg).toContain('已登记')
    expect(f.current()).toEqual(before)
    expect(original(f.cwd).requireDesign).toBe(isDesign(text))
    expect(send(f.cwd, text)).toContain('replayed')
    if (phase === 'archive_pending') {
      expect(inspect(f.cwd, f.current()).executableActions).toContain('keep')
      f.step('keep')
    }
    const next = create(f.cwd, 'next', 's1')
    expect(Boolean(next.designReview)).toBe(isDesign(text))
    expect(Boolean(check(f.cwd, 'Write', 's1', doc))).toBe(text !== design)
  })
  if (phase !== 'active')
    it.each([design, compound])('免设计不能覆盖显式先审 ' + phase + ' %s', (text) => {
      const f = boundary(phase)
      put(f.cwd, config, '{"stages":{"skipDesign":true}}')
      send(f.cwd, text)
      if (phase === 'archive_pending') f.step('keep')
      expect(create(f.cwd, 'next', 's1').policy.designMode).toBe('required')
    })
}
function empty(kind: string, text: string) {
  const cwd = setup()
  create(cwd, 'other', 's2')
  if (kind === 'invalid-index') put(cwd, index, 'broken')
  const path = '.flow-neo/tasks/other/workflow.json',
    raw = read(cwd, path)!
  if (kind === 'other-broken') put(cwd, path, 'broken')
  send(cwd, text)
  if (kind === 'other-broken') put(cwd, path, raw)
  return cwd
}
const confirm = (cwd: string) => reconcileStop(cwd, 's1', stopPreview(cwd, 's1')!.digest, '*')
for (const kind of ['normal', 'invalid-index', 'other-broken', 'closed-index']) {
  it.each([freeze, design])('无目标保留 ' + kind + ' %s', (text) => {
    const cwd = kind === 'closed-index' ? boundary('cancelled-index').cwd : empty(kind, text)
    if (kind === 'closed-index') {
      put(cwd, config, '{"stages":{"skipDesign":true}}')
      send(cwd, text)
    }
    if (stopPreview(cwd, 's1')) expect(confirm(cwd)).toMatchObject({ paused: [], retained: expect.any(Array) })
    expect(original(cwd).level).toBe(text === freeze ? 'all-files' : 'design')
    const w = create(cwd, 'next', 's1')
    expect(text === freeze ? w.stopLevel : w.policy.designMode).toBe(text === freeze ? 'all-files' : 'required')
  })
  if (kind !== 'closed-index')
    it.each(['intact', 'missing', 'broken'])('转存或解除后重投 ' + kind + ' %s', (fault) => {
      const cwd = empty(kind, freeze)
      if (stopPreview(cwd, 's1')) confirm(cwd)
      const v = original(cwd)
      if (v) releaseConstraint(cwd, 's1', v.digest, v.events[0].ref)
      create(cwd, 'next', 's1')
      if (fault === 'missing') rmSync(join(cwd, primary))
      if (fault === 'broken') put(cwd, primary, '{')
      const msg = send(cwd, freeze)
      refresh(cwd, load(cwd, 'next'))
      expect(load(cwd, 'next').holds).toEqual([])
      expect(msg).toContain('replayed')
    })
}
const store = '.flow-neo/runtime/constraints/' + hash('s1')
it.each(['normal', 'fields', 'json', 'copy'])('分区诊断 %s', (fault) => {
  let cwd = setup()
  send(cwd, freeze)
  const p = store + '/pending/' + original(cwd).events[0].ref + '.json'
  if (fault === 'fields' || fault === 'json') put(cwd, p, fault === 'fields' ? '{}' : '{')
  if (fault === 'copy') {
    const other = temp()
    cpSync(join(cwd, '.flow-neo'), join(other, '.flow-neo'), { recursive: true })
    cwd = other
  }
  const r = spawnSync(process.execPath, [resolve('dist/cli.js'), 'doctor', '--session', 's1'], {
    cwd,
    encoding: 'utf8',
  })
  expect(r.status).toBe(fault === 'normal' ? 0 : 1)
  const v = JSON.parse(r.stdout || r.stderr)
  expect(v.version).toBeTruthy()
  expect(v.tasks).toEqual([])
  if (fault !== 'normal') {
    expect(v.partial).toBe(true)
    expect(v.issues.join()).toContain('SESSION_CONSTRAINT_INVALID')
    expect(v.recovery.writeBlocked).toBe(true)
  }
  expect(check(cwd)).toBeTruthy()
})
function crash(point: string, text: string, explicit = false) {
  const cwd = setup()
  if (text) send(cwd, text)
  const ref = constraints(cwd, 's1')?.events[0].ref
  const part =
    point === 'journal'
      ? '.flow-neo/runtime/creating/' + hash('s1') + '.json'
      : point === 'workflow'
        ? '.flow-neo/tasks/next/workflow.json'
        : point === 'binding'
          ? index
          : store + '/receipts/' + ref + '.json'
  const replace = files.replaceFile
  const spy = vi.spyOn(files, 'replaceFile').mockImplementation((p, data, mode) => {
    replace(p, data, mode)
    if (p === join(cwd, part)) throw Error('interrupt')
  })
  try {
    expect(() => create(cwd, 'next', 's1', false, explicit ? 'same' : undefined)).toThrow('interrupt')
  } finally {
    spy.mockRestore()
  }
  return cwd
}
for (const point of ['workflow', 'binding', 'receipt'])
  for (const explicit of [true, false])
    it.each([freeze, design])('创建收尾 ' + point + ' explicit=' + explicit + ' %s', (text) => {
      const cwd = crash(point, text, explicit),
        before = load(cwd, 'next')
      if (explicit) expect(create(cwd, 'next', 's1', false, 'same').taskId).toBe(before.taskId)
      else {
        const v = diagnose(cwd, 's1')
        expect(v.creationRecovery?.recoverable).toBe(true)
        recoverCreation(cwd, 's1', 'next', v.creationRecovery!.digest)
      }
      expect(read(cwd, index)).toContain(before.taskId)
      expect(load(cwd, 'next')).toEqual(before)
      expect(constraints(cwd, 's1')).toBeUndefined()
      expect(check(cwd)).toBeTruthy()
    })
it('显式收尾入口不接受管道代答', async () => {
  await expect(runWorkflow(setup(), 'task', ['recover-create', 'next', '--session', 's1'])).rejects.toThrow(
    'INTERACTIVE_REQUIRED',
  )
})

it.each(['new-event', 'other-binding', 'epoch', 'wrong-id', 'different-session'])(
  '创建预览过期或原始身份不匹配 %s',
  (fault) => {
    const cwd = crash('workflow', freeze),
      v = creationPreview(cwd, 's1')!
    const p = '.flow-neo/tasks/next/workflow.json'
    if (fault === 'new-event') retainConstraint(cwd, 's1', hash('later'), 'design', true, false)
    if (fault === 'other-binding') put(cwd, index, 'task: another\n')
    if (fault === 'epoch' || fault === 'wrong-id') {
      const w = load(cwd, 'next')
      if (fault === 'epoch') w.bindingEpoch++
      else w.taskId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'
      put(cwd, p, JSON.stringify(w))
    }
    const before = read(cwd, index)
    expect(() => recoverCreation(cwd, fault === 'different-session' ? 's2' : 's1', 'next', v.digest)).toThrow()
    expect(read(cwd, index)).toBe(before)
    expect(original(cwd).level).toBe('all-files')
    if (fault === 'new-event') {
      const current = creationPreview(cwd, 's1')!
      expect(recoverCreation(cwd, 's1', 'next', current.digest).remaining).toBe(1)
      expect(original(cwd).level).toBe('design')
      expect(load(cwd, 'next').stopLevel).toBe('all-files')
    }
  },
)
it.each(['workflow', 'binding'])('旧创建日志能够独立证明承接 %s', (point) => {
  const cwd = crash(point, design)
  rmSync(join(cwd, '.flow-neo/runtime/creating', hash('s1') + '.json'))
  const v = creationPreview(cwd, 's1')!
  expect(inspect(cwd, load(cwd, 'next')).creationRecovery?.creationId).toBe(v.creationId)
  recoverCreation(cwd, 's1', 'next', v.digest)
  expect(creationPreview(cwd, 's1')).toBeUndefined()
  expect(() => recoverCreation(cwd, 's1', 'next', v.digest)).toThrow('STALE_REQUEST')
  expect(check(cwd)).toBeTruthy()
})
it('原凭据已经提交时只清理对应的残留文件', () => {
  const cwd = crash('receipt', freeze),
    v = creationPreview(cwd, 's1')!
  const path = store + '/pending/' + v.originalRefs[0] + '.json'
  expect(read(cwd, path)).toBeTruthy()
  recoverCreation(cwd, 's1', 'next', v.digest)
  expect(read(cwd, path)).toBeUndefined()
})
it('无先审的普通创建也可核实收尾', () => {
  const cwd = crash('workflow', '')
  const v = creationPreview(cwd, 's1')!
  expect(check(cwd)).toContain('RECOVERY_REQUIRED')
  expect(v.gaps).toEqual(['summary', 'binding', 'cleanup'])
  recoverCreation(cwd, 's1', 'next', v.digest)
  expect(load(cwd, 'next').seq).toBe(1)
})
it('创建收尾不接管后续活跃绑定', () => {
  const cwd = crash('binding', freeze),
    v = creationPreview(cwd, 's1')!
  put(cwd, index, 'task: next\ntaskId: ' + v.taskId + '\nepoch: 2\n')
  expect(creationPreview(cwd, 's1')?.recoverable).toBe(false)
  expect(() => recoverCreation(cwd, 's1', 'next', v.digest)).toThrow()
})
it.each([true, false])('旧版暂停全部空凭据需要用户单独核对 retain=%s', (retain) => {
  const cwd = empty('invalid-index', freeze),
    v = stopPreview(cwd, 's1')!
  const event = v.pending[0],
    ref = event.ref
  put(
    cwd,
    '.flow-neo/runtime/stop-receipts/' + ref + '.json',
    JSON.stringify({ event, target: '*', source: 'local_interactive', digest: v.digest }),
  )
  rmSync(join(cwd, '.flow-neo/runtime/session-stops', ref + '.json'))
  rmSync(join(cwd, primary))
  create(cwd, 'next', 's1')
  expect(send(cwd, freeze)).toContain('旧核对未证实')
  const old = legacyReview(cwd, 's1')!
  expect(diagnose(cwd, 's1').legacyStop?.digest).toBe(old.digest)
  expect(load(cwd, 'next').holds).toEqual([])
  reviewLegacyStop(cwd, 's1', old.digest, retain)
  expect(Boolean(constraints(cwd, 's1'))).toBe(retain)
  expect(send(cwd, freeze)).toContain('replayed')
  expect(legacyReview(cwd, 's1')).toBeUndefined()
})
it('核对前有新增限制，旧号失效，未处理事件不丢失', () => {
  const cwd = empty('invalid-index', freeze),
    v = stopPreview(cwd, 's1')!
  send(cwd, design, 'two')
  expect(() => reconcileStop(cwd, 's1', v.digest, '*')).toThrow('STALE_REQUEST')
  const r = confirm(cwd)
  expect(r.retained).toHaveLength(2)
  expect(original(cwd).requireDesign).toBe(true)
  expect(original(cwd).level).toBe('all-files')
})
it.each(['pending', 'stop-receipts'])('转存中断重试只保留一条 %s', (where) => {
  const cwd = empty('invalid-index', freeze)
  const replace = files.replaceFile
  const spy = vi.spyOn(files, 'replaceFile').mockImplementation((p, data, mode) => {
    replace(p, data, mode)
    if (p.includes('/' + where + '/')) throw Error('interrupted')
  })
  try {
    expect(() => confirm(cwd)).toThrow('interrupted')
  } finally {
    spy.mockRestore()
  }
  expect(check(cwd)).toBeTruthy()
  confirm(cwd)
  expect(original(cwd).events.length).toBe(1)
  expect(stopPreview(cwd, 's1')).toBeUndefined()
})
it('未命中的精确指令不能随无号停写交给新任务', () => {
  const cwd = setup()
  create(cwd, 'other', 's2')
  const path = '.flow-neo/tasks/other/workflow.json',
    raw = read(cwd, path)!
  put(cwd, path, 'broken')
  send(cwd, '全部停写 FFFFFFFFFF')
  send(cwd, design, 'other')
  expect(() => confirm(cwd)).toThrow('RECOVERY_REQUIRED')
  put(cwd, path, raw)
  const r = confirm(cwd)
  expect(r.unmatched.length).toBe(1)
  expect(r.retained.length).toBe(1)
  expect(original(cwd).level).toBe('design')
  const next = create(cwd, 'next', 's1')
  expect(next.holds).toEqual([])
  expect(next.policy.designMode).toBe('required')
})
it('旧任务归档后保留先审，不给新任务附加旧操作号', () => {
  const f = boundary('archive_pending')
  const v = inspect(f.cwd, f.current())
  send(f.cwd, design)
  f.step('move')
  send(f.cwd, '暂停 ' + v.requestId, 'stale')
  const next = create(f.cwd, 'next', 's1')
  expect(next.holds).toEqual([])
  expect(next.designReview).toBeTruthy()
})

it.each([true, false])('主状态发布前退出只提交原始暂存 explicit=%s', (explicit) => {
  const cwd = crash('journal', design, explicit)
  const v = diagnose(cwd, 's1').creationRecovery!
  expect(v.workflowSaved).toBe(false)
  expect(read(cwd, '.flow-neo/tasks/next/workflow.json')).toBeUndefined()
  if (explicit) {
    expect(() => create(cwd, 'other', 's1', false, 'same')).toThrow('ACTION_CONFLICT')
    create(cwd, 'next', 's1', false, 'same')
  } else recoverCreation(cwd, 's1', 'next', v.digest)
  const w = load(cwd, 'next')
  expect(w.taskId).toBe(v.taskId)
  expect(w.policy.designMode).toBe('required')
  expect(read(cwd, '.flow-neo/tasks/next/.creating.json')).toBeUndefined()
  expect(creationPreview(cwd, 's1')).toBeUndefined()
})
it.each(['missing', 'changed', 'traces'])('创建暂存不可核实不得补写 %s', (fault) => {
  const cwd = crash('journal', freeze)
  const root = '.flow-neo/tasks/next/'
  const v = creationPreview(cwd, 's1')!
  if (fault === 'missing') rmSync(join(cwd, root, '.creating.json'))
  if (fault === 'changed')
    put(cwd, root + '.creating.json', read(cwd, root + '.creating.json')!.replace('"all-files"', '"development"'))
  if (fault === 'traces') put(cwd, root + 'status.md', 'old')
  expect(() => recoverCreation(cwd, 's1', 'next', v.digest)).toThrow()
  expect(read(cwd, root + 'workflow.json')).toBeUndefined()
  expect(check(cwd)).toBeTruthy()
})
it('中断后明确取消任务，未承接的先审仍交给下一任务', () => {
  const cwd = crash('binding', design)
  send(cwd, '取消 ' + inspect(cwd, load(cwd, 'next')).requestId, 'cancel')
  expect(load(cwd, 'next').state).toBe('cancelled')
  expect(creationPreview(cwd, 's1')).toBeUndefined()
  expect(create(cwd, 'another', 's1').policy.designMode).toBe('required')
  expect(load(cwd, 'next').state).toBe('cancelled')
})

it('主状态中的先审策略被改写时不补绑定', () => {
  const cwd = crash('workflow', design)
  const w = load(cwd, 'next')
  w.policy.designMode = 'waiver'
  put(cwd, '.flow-neo/tasks/next/workflow.json', JSON.stringify(w))
  const v = creationPreview(cwd, 's1')!
  expect(v.recoverable).toBe(false)
  expect(() => recoverCreation(cwd, 's1', 'next', v.digest)).toThrow('RECOVERY_REQUIRED')
  expect(read(cwd, index)).toBeUndefined()
})

it.each(['workflow', 'binding', 'receipt'])('发布复审 创建中断后收到新停写仍可收尾 %s', (point) => {
  const cwd = crash(point, design)
  const stale = creationPreview(cwd, 's1')!
  send(cwd, freeze, 'later')
  if (point === 'workflow') expect(confirm(cwd).paused).toEqual(['next'])
  const w = load(cwd, 'next')
  refresh(cwd, w)
  expect(inspect(cwd, w).effectiveStopLevel).toBe('all-files')
  expect(() => recoverCreation(cwd, 's1', 'next', stale.digest)).toThrow('STALE_REQUEST')
  const now = creationPreview(cwd, 's1')!
  expect(now.recoverable).toBe(true)
  expect(inspect(cwd, w).nextAction).toContain('recover-create')
  recoverCreation(cwd, 's1', 'next', now.digest)
  const after = load(cwd, 'next')
  expect(after.log).toEqual(w.log)
  expect(check(cwd)).toBeTruthy()
  const latest = load(cwd, 'next')
  expect(latest.stopLevel).toBe('all-files')
  expect(latest.policy.designMode).toBe('required')
  expect(latest.log).toHaveLength(after.log.length + 1)
  expect(creationPreview(cwd, 's1')).toBeUndefined()
})
it('发布复审 中断后原核对凭据冲突不能先转存再报错', () => {
  const cwd = empty('invalid-index', freeze)
  const event = stopPreview(cwd, 's1')!.pending[0]
  put(
    cwd,
    '.flow-neo/runtime/stop-receipts/' + event.ref + '.json',
    JSON.stringify({ event, disposition: 'unmatched', targets: [] }),
  )
  expect(() => confirm(cwd)).toThrow('RECOVERY_REQUIRED')
  expect(constraints(cwd, 's1')).toBeUndefined()
  expect(stopPreview(cwd, 's1')!.pending).toEqual([event])
})

it.each(['paused', 'unmatched'])('发布复审 不能把空目标的无号转存凭据误报为 %s', (disposition) => {
  const cwd = empty('invalid-index', freeze)
  const ref = confirm(cwd).retained[0]
  const file = '.flow-neo/runtime/stop-receipts/' + ref + '.json'
  const item = JSON.parse(read(cwd, file)!)
  put(cwd, file, JSON.stringify({ ...item, disposition }))
  rmSync(join(cwd, primary))
  expect(send(cwd, freeze)).toContain('INVALID_STATE')
  expect(original(cwd).level).toBe('all-files')
})
