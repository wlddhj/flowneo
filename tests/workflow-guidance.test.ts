import { it, expect } from 'vitest'
import { fixture, manifest, doc } from './flow-fixture.ts'
import { resolve } from 'node:path'
import { execFileSync } from 'node:child_process'
import { runWorkflow } from '../src/cli/workflow.ts'
import { create, load, put, read, bindingFile } from '../src/lib/workflow-store.ts'
import { inspect } from '../src/lib/engine.ts'
import { buildSessionContext, buildTurnReminder } from '../src/lib/router.ts'
import { queueStop } from '../src/lib/claims.ts'
import { code } from '../src/lib/approval.ts'
import { observeInput } from '../src/lib/input-receipts.ts'
import type { Action } from '../src/lib/workflow.ts'
it.each(['queued', 'stale', 'other', 'changed'])('启动时只给核对提示 %s', (mode) => {
  const f = fixture(),
    w = mode === 'changed' ? f.pending() : f.run()
  if (mode === 'queued') queueStop(f.cwd, w, 's1', 'a'.repeat(64), 'all-files')
  if (mode === 'stale') put(f.cwd, bindingFile('s1'), read(f.cwd, bindingFile('s1'))!.replace('epoch: 1', 'epoch: 2'))
  if (mode === 'other') put(f.cwd, bindingFile('s2'), read(f.cwd, bindingFile('s1'))!)
  if (mode === 'changed') put(f.cwd, 'src/a', 'new')
  const context = buildSessionContext(f.cwd, undefined, mode === 'other' ? 's2' : 's1')
  expect(context).not.toContain(code(w))
  expect(context).not.toMatch(/只在授权范围实施|等待用户明确批准/)
  expect(context).toMatch(/核对|停写/)
  expect(f.current()).toEqual(w)
})
it.each(['submit', 'approve', 'approve-start', 'resume', 'pass', 'finish'] as Action[])(
  '配置无效时不建议 %s',
  (action) => {
    const f = fixture()
    if (action === 'submit') {
      f.write(1, doc(1))
      f.step('finish')
      f.write(2, doc(2, manifest))
    } else if (action === 'finish' || action === 'pass') {
      f.run()
      if (action === 'pass') f.finish()
    } else {
      f.pending()
      if (action === 'resume') f.step('pause')
    }
    put(f.cwd, '.flow-neo/config/plugin.config.json', '{"workflow":{"guard":"oops"}}')
    const v = inspect(f.cwd, f.current())
    expect(v.executableActions).not.toContain(action)
    expect(v.terminalAction).toBeUndefined()
    expect(v.resumeOptions).toEqual([])
    expect(v.nextAction).toContain('workflow.guard')
    expect(v.executableActions).toContain('cancel')
    expect(() => f.step(action, { recommend: true })).toThrow('INVALID_CONFIG')
  },
)
it('已有输入观测时优先回答手选题的前置项', () => {
  const f = fixture()
  f.pending({
    ...manifest,
    questions: [manifest.questions[0], { ...manifest.questions[1], manual: true, depends: ['Q1'] }],
  })
  observeInput(f.cwd, 's1')
  expect(inspect(f.cwd, f.current()).nextAction).toContain('Q1')
  f.step('answer', { answers: { Q1: 'B' } })
  const v = inspect(f.cwd, f.current())
  expect(v.nextAction).toContain('Q2')
  expect(v.executableActions).not.toContain('approve')
  expect(buildTurnReminder(f.cwd, 's1')).toContain('Q2')
})

it.each(['暂停', '取消', '撤回', '按推荐批准', '按推荐批准并开工', 'Q1 选 A', '恢复'])(
  '错误配置的实际投递 %s',
  (verb) => {
    const f = fixture()
    if (verb === '撤回') f.run()
    else f.pending()
    if (verb === '恢复') f.step('pause')
    const w = f.current()
    put(f.cwd, '.flow-neo/config/plugin.config.json', '{"workflow":{"guard":"oops"}}')
    const message = execFileSync(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], {
      cwd: f.cwd,
      encoding: 'utf8',
      input: JSON.stringify({ session_id: 's1', prompt: verb + ' ' + code(w), turn_id: 'config' }),
    })
    const end = f.current()
    const restrict = ['暂停', '取消', '撤回'].includes(verb)
    expect(end.seq !== w.seq).toBe(restrict)
    if (!restrict) expect(message).toContain('INVALID_CONFIG')
    expect(code(end)).not.toBe(code(w))
  },
)
it('未绑定手选题先提示在独立终端回答，再提示绑定', async () => {
  const f = fixture()
  const w = create(f.cwd, 'another', null)
  const path = '.flow-neo/tasks/another/'
  put(f.cwd, path + '01-need-explore.md', doc(1))
  await runWorkflow(f.cwd, 'task', ['finish', w.slug])
  put(
    f.cwd,
    path + '02-design-plan.md',
    doc(2, { ...manifest, questions: manifest.questions.map((q) => ({ ...q, manual: true })) }),
  )
  await runWorkflow(f.cwd, 'design', ['submit', w.slug])
  const v = inspect(f.cwd, load(f.cwd, 'another'), 's1')
  expect(v.nextAction).toContain('design answer another')
  expect(v.nextAction).toContain('暂不可切换')
  expect(v.executableActions).not.toContain('bind')
  f.step('pause')
  expect(inspect(f.cwd, load(f.cwd, 'another'), 's1').nextAction).toContain('task bind another')
  expect(v.terminalAction).toBe('flowneo design answer another')
  expect(v.executableActions).not.toContain('approve-start')
})
