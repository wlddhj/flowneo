import * as files from '../src/lib/install-files.ts'
import { it, expect, vi } from 'vitest'
import { fixture, temp } from './flow-fixture.ts'
import { join, resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { rmSync, cpSync } from 'node:fs'
import { constraints, releaseConstraint } from '../src/lib/session-constraints.ts'
import { create, put, read, bindingFile, load, hash } from '../src/lib/workflow-store.ts'
import { code, restrictions } from '../src/lib/approval.ts'
import { preTool } from '../src/lib/guard.ts'
import { inspect, refresh } from '../src/lib/engine.ts'
import { stopPreview, reconcileStop } from '../src/lib/claims.ts'
import { diagnose } from '../src/lib/diagnostics.ts'
import { runWorkflow } from '../src/cli/workflow.ts'
const send = (cwd: string, prompt: string, turn_id = 'a', session_id = 's1') =>
  execFileSync(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], {
    cwd,
    input: JSON.stringify({ prompt, session_id, turn_id }),
    encoding: 'utf8',
  })
const pre = (cwd: string, sid = 's1', file_path = 'src/test') =>
  preTool(cwd, sid, { tool_name: 'Write', tool_input: { file_path }, tool_use_id: 'fixture' })
const setup = () => {
  const cwd = temp()
  put(cwd, '.flow-neo/config/plugin.config.json', '{"stages":{"skipDesign":true}}')
  return cwd
}
for (const verb of ['撤回', '取消'])
  it.each(['missing', 'stale', 'invalid'])('%s 索引 ' + verb + ' 仅停写，恢复索引和重送不执行决定', (fault) => {
    const f = fixture(),
      w = f.run(),
      path = bindingFile('s1'),
      raw = read(f.cwd, path)!
    if (fault === 'missing') rmSync(join(f.cwd, path))
    else put(f.cwd, path, fault === 'invalid' ? 'broken' : raw.replace('epoch: 1', 'epoch: 2'))
    const msg = verb + ' ' + code(w)
    expect(send(f.cwd, msg)).toContain('临时停写')
    const first = stopPreview(f.cwd, 's1')!
    expect(first.targets.map((t) => t.slug)).toEqual(['demo'])
    put(f.cwd, path, raw)
    expect(pre(f.cwd)).toBeTruthy()
    expect(() => create(f.cwd, 'next', 's1')).toThrow(/STOP_PENDING/)
    const v = stopPreview(f.cwd, 's1')!
    reconcileStop(f.cwd, 's1', v.digest, 'demo')
    refresh(f.cwd, f.current())
    send(f.cwd, msg)
    send(f.cwd, msg, 'other')
    const after = f.current()
    expect(after.holds).toContain('paused')
    expect(after.decision).toEqual(w.decision)
    expect(after.execution).toEqual(w.execution)
    expect(after.log.filter((e) => e.event === 'pause')).toHaveLength(1)
    expect(code(after)).not.toBe(code(w))
  })
it.each(['取消', '撤回'])('过期或异会话的%s不转投', (verb) => {
  const f = fixture(),
    w = f.run()
  rmSync(join(f.cwd, bindingFile('s1')))
  send(f.cwd, verb + ' 0000000000')
  send(f.cwd, verb + ' ' + code(w), 'other', 's2')
  for (const sid of ['s1', 's2']) expect(stopPreview(f.cwd, sid)).toBeUndefined()
})
for (const existing of [true, false])
  it.each(['请先不要修改任何文件', '先不要修改方案', '先不要改动方案，先给我看方案', '先给我看方案，确认后再开发'])(
    '任务前限制 existing=' + existing + ' %s',
    async (text) => {
      const cwd = setup()
      if (existing) create(cwd, 'other', 's2')
      const pure = text.startsWith('先给')
      send(cwd, text)
      if (!pure) expect(pre(cwd)).toBeTruthy()
      expect(pre(cwd, 's3')).toBeUndefined()
      const args = ['new', 'demo', '--session', 's1', '--action-id', 'first']
      await runWorkflow(cwd, 'task', args)
      const w = load(cwd, 'demo')
      const v = inspect(cwd, w)
      expect(v.effectiveDraftFrozen).toBe(!pure)
      if (text.includes('看')) expect(w.policy.designMode).toBe('required')
      expect(!!pre(cwd, 's1', '.flow-neo/tasks/demo/01-need-explore.md')).toBe(!pure)
      await runWorkflow(cwd, 'task', args)
      send(cwd, text)
      expect(load(cwd, 'demo').seq).toBe(w.seq)
    },
  )
it('未启用项目或会话缺失，不能报告已经成功停写', () => {
  const cwd = temp()
  expect(send(cwd, '请先不要修改任何文件')).toContain('未能登记')
  expect(send(cwd, '请先不要修改任何文件', 'x', 'unknown')).toContain('未能登记')
  expect(read(cwd, '.flow-neo/runtime/project-id')).toBeUndefined()
})
it.each(['全部停写', '请全部停写', '所有文件都不要改', '请先不要对项目里的任何文件做修改'])(
  '明确的全文件停写 %s',
  (text) => {
    expect(restrictions(text).level).toBe('all-files')
  },
)
it.each(['方案先别动', '先给我看方案，方案先别改', '方案先别改，先给我看方案'])('保留文稿冻结 %s', (text) => {
  expect(restrictions(text)).toMatchObject({ stop: true, draftFrozen: true, design: text.includes('看') })
})
it.each([
  '全部停写 0000000000',
  '全部停写 A12',
  '全部停写 `0000000000`',
  '全部停写 “A12”',
  '请分析“全部停写”的含义',
  '方案先别动是什么意思？',
  '如果所有文件都不要改，我怎么办？',
  '先不要看方案',
  '全部停写后如何恢复',
])('不按无号指令执行 %s', (text) => expect(restrictions(text).stop).toBe(false))
it('doctor 展示未关联限制，不消费事件', () => {
  const cwd = setup()
  send(cwd, '先不要修改方案')
  const get = () => diagnose(cwd, 's1')
  expect(get()).toMatchObject({ sessionConstraints: { draftFrozen: true } })
  expect(get().issues).toEqual(get().issues)
})

it('逐项核对未关联限制，旧核对号和重复投递不能解除新限制', () => {
  const cwd = setup()
  send(cwd, '先不要修改方案')
  const old = constraints(cwd, 's1')!
  send(cwd, '全部停写', 'b')
  expect(() => releaseConstraint(cwd, 's1', old.digest, old.events[0].ref)).toThrow('STALE_REQUEST')
  const next = constraints(cwd, 's1')!
  expect(next.events).toHaveLength(2)
  expect(releaseConstraint(cwd, 's1', next.digest, old.events[0].ref).remaining).toBe(1)
  expect(pre(cwd)).toContain('STOP_PENDING')
  const last = constraints(cwd, 's1')!
  releaseConstraint(cwd, 's1', last.digest, last.events[0].ref)
  send(cwd, '全部停写', 'b')
  expect(constraints(cwd, 's1')).toBeUndefined()
  expect(create(cwd, 'new', 's1').holds).toEqual([])
})
it('创建前的冻结不允许绑定到已有任务，其他会话和无会话创建不消费', async () => {
  const cwd = setup()
  const w = create(cwd, 'existing', null)
  send(cwd, '全部停写')
  await expect(runWorkflow(cwd, 'task', ['bind', w.slug, '--session', 's1'])).rejects.toThrow('STOP_PENDING')
  expect(create(cwd, 'other', 's2').holds).toEqual([])
  expect(create(cwd, 'anon', null).holds).toEqual([])
  expect(create(cwd, 'new', 's1').stopLevel).toBe('all-files')
})
it('工作区副本不得承接未关联限制', () => {
  const cwd = setup(),
    other = temp()
  send(cwd, '全部停写')
  cpSync(join(cwd, '.flow-neo'), join(other, '.flow-neo'), { recursive: true })
  expect(() => create(other, 'new', 's1')).toThrow('INVALID_STATE')
  expect(pre(other)).toContain('INVALID_STATE')
})
it('旧的先审标记与新冻结兼容', async () => {
  const cwd = setup()
  put(cwd, '.flow-neo/runtime/input-' + hash('s1') + '.json', '{"design":true}')
  send(cwd, '全部停写')
  await runWorkflow(cwd, 'task', ['new', 'demo', '--session', 's1'])
  expect(load(cwd, 'demo')).toMatchObject({ policy: { designMode: 'required' }, stopLevel: 'all-files' })
})
it.each(['before', 'workflow', 'binding', 'receipt'])('创建中断后按原动作恢复 %s', (at) => {
  const cwd = setup()
  send(cwd, '先不要修改方案')
  const dir = '.flow-neo/runtime/constraints/' + hash('s1')
  const ref = constraints(cwd, 's1')!.events[0].ref
  const path = {
    before: '.flow-neo/runtime/project-id',
    workflow: '.flow-neo/tasks/demo/workflow.json',
    binding: bindingFile('s1'),
    receipt: dir + '/receipts/' + ref + '.json',
  }[at]!
  const start = () => create(cwd, 'demo', 's1', false, 'same')
  const replace = files.replaceFile
  const interrupt = vi.spyOn(files, 'replaceFile').mockImplementation((p, data, mode) => {
    replace(p, data, mode)
    if (p === join(cwd, path)) throw Error('interrupted')
  })
  try {
    expect(start).toThrow('interrupted')
  } finally {
    interrupt.mockRestore()
  }
  if (at === 'workflow' || at === 'binding') {
    expect(load(cwd, 'demo').draftFrozen).toBe(true)
    expect(() => create(cwd, 'another', 's1')).toThrow('RECOVERY_REQUIRED')
  }
  const first = start()
  expect(first.draftFrozen).toBe(true)
  expect(start().taskId).toBe(first.taskId)
  expect(constraints(cwd, 's1')).toBeUndefined()
  expect(pre(cwd)).toBeTruthy()
})
it('损坏的原任务恢复后先核对原号，再处理撤回', () => {
  const f = fixture(),
    w = f.run(),
    path = f.root + '/workflow.json',
    raw = read(f.cwd, path)!
  put(f.cwd, path, 'broken')
  send(f.cwd, '撤回 ' + code(w))
  put(f.cwd, path, raw)
  refresh(f.cwd, f.current())
  const preview = stopPreview(f.cwd, 's1')!
  expect(preview.targets.map((t) => t.taskId)).toEqual([w.taskId])
  reconcileStop(f.cwd, 's1', preview.digest, '*')
  expect(pre(f.cwd)).toBeTruthy()
  expect(f.current().decision).toEqual(w.decision)
})
it('管理目录故障不报告虚假的登记成功', () => {
  const cwd = setup()
  put(cwd, '.flow-neo/runtime/constraints', 'broken')
  const message = send(cwd, '全部停写')
  expect(message).toContain('未能登记')
  expect(message).not.toContain('已登记本会话')
})

it.each(['missing', 'broken'])('已人工解除的会话限制遇主回执 %s 不投到后续任务', (fault) => {
  const cwd = setup()
  send(cwd, '全部停写')
  const v = constraints(cwd, 's1')!
  releaseConstraint(cwd, 's1', v.digest, v.events[0].ref)
  create(cwd, 'next', 's1')
  const receipt = '.flow-neo/runtime/inputs/' + hash('s1') + '/' + hash(['s1', 'a']) + '.json'
  if (fault === 'missing') rmSync(join(cwd, receipt))
  else put(cwd, receipt, '{')
  const replay = send(cwd, '全部停写')
  refresh(cwd, load(cwd, 'next'))
  expect(load(cwd, 'next').holds).toEqual([])
  expect(replay).toContain('replayed')
})

it('未关联限制未核对前不建议绑定旧文稿', () => {
  const cwd = setup()
  const w = create(cwd, 'draft', null)
  send(cwd, '全部停写')
  const v = inspect(cwd, w, 's1')
  expect(v.executableActions).not.toContain('bind')
  expect(v.nextAction).toContain('doctor --session s1')
})

it('原回执缺失且待处理限制损坏时不报告成功', () => {
  const cwd = setup()
  send(cwd, '全部停写')
  const ref = constraints(cwd, 's1')!.events[0].ref
  rmSync(join(cwd, '.flow-neo/runtime/inputs', hash('s1'), hash(['s1', 'a']) + '.json'))
  put(cwd, '.flow-neo/runtime/constraints/' + hash('s1') + '/pending/' + ref + '.json', '{}')
  expect(send(cwd, '全部停写')).toContain('未能登记')
  expect(pre(cwd)).toBeTruthy()
})

it('重放旧创建不能在索引丢失时覆盖后续活跃任务', () => {
  const cwd = setup()
  send(cwd, '先不要修改方案')
  const start = () => create(cwd, 'first', 's1', false, 'original')
  start()
  create(cwd, 'second', 's1')
  rmSync(join(cwd, bindingFile('s1')))
  start()
  expect(read(cwd, bindingFile('s1'))).toBeUndefined()
})
