import { it, expect } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { command, execute, inspect } from '../src/lib/engine.ts'
import { code, parseIntent } from '../src/lib/approval.ts'
import { actions, stages, transitions } from '../src/lib/workflow.ts'
import { preTool, verifyGuard } from '../src/lib/guard.ts'
import { create, put, hash } from '../src/lib/workflow-store.ts'
import { fixture, user, manifest, doc } from './flow-fixture.ts'

it('阶段及合法动作穷举：未列出的操作不生效', () => {
  const { current } = fixture()
  const w = current()
  for (const state of Object.keys(stages) as (keyof typeof stages)[]) {
    w.state = state
    const allowed = actions(w)
    for (const a of Object.values(transitions).flat()) {
      expect(allowed.includes(a)).toBe(
        (transitions[state] as readonly string[]).includes(a) && !(state === 'exploring' && a === 'start'),
      )
    }
  }
})

it('逐项作答、过期请求、批准后等待、明确开工、撤回与新版本', () => {
  const f = fixture()
  const v1 = f.pending()
  const a = f.step('answer', { answers: { Q1: 'B' } })
  expect(code(a)).not.toBe(code(v1))
  expect(inspect(f.cwd, a).openQuestions).toEqual(['Q2'])
  expect(() => f.step('approve', { request: code(v1) })).toThrow('STALE')
  expect(() => f.step('approve')).toThrow('APPROVAL_REQUIRED')
  const approved = f.step('approve', { recommend: true })
  expect(approved.design?.answers).toEqual({ Q1: 'B', Q2: 'A' })
  expect(inspect(f.cwd, approved).canImplement).toBe(false)
  expect(() =>
    execute(f.cwd, approved.slug, command(approved, { action: 'start', request: code(approved) })),
  ).toThrow('APPROVAL_REQUIRED')
  const started = f.step('start')
  expect(inspect(f.cwd, started).canImplement).toBe(true)
  expect(f.step('revoke').state).toBe('draft')
  const v2 = f.step('submit')
  expect(v2.revision).toBe(2)
  expect(v2.design?.answers).toEqual({ Q1: 'B', Q2: 'A' })
  expect(() => f.step('approve', { request: code(v1) })).toThrow('STALE')
})

it.each(['继续', '好的', '用户说批准', '批准并开工 1234567890，先等等', '“批准 1234567890”', '确认'])(
  '含糊或非完整输入 %s',
  (input) => {
    expect(parseIntent(input)).toBeUndefined()
  },
)
it('合并指令有两个事件，模拟来源不可进入普通任务', () => {
  const f = fixture()
  const w = f.pending()
  const input = parseIntent('按推荐批准并开工 ' + code(w))!
  expect(() => execute(f.cwd, w.slug, command(w, input, { source: 'simulation', ref: 'bench' }))).toThrow(
    'APPROVAL_REQUIRED',
  )
  const c = command(w, input, user)
  const run = execute(f.cwd, w.slug, c)
  expect(run.log.slice(-2).map((e) => e.event)).toEqual(['approve', 'start'])
  expect(execute(f.cwd, w.slug, c).seq).toBe(run.seq)
  expect(() => execute(f.cwd, w.slug, { ...c, reason: 'new' })).toThrow('ACTION_CONFLICT')
})

it('冻结全文，换行差异可忽略，已作废请求不能恢复', () => {
  const f = fixture()
  const w = f.run()
  f.write(2, doc(2, manifest).replaceAll('\n', '\r\n'))
  expect(inspect(f.cwd, w).canImplement).toBe(true)
  f.write(2, doc(2, manifest) + ' ')
  expect(() => f.step('finish')).toThrow('STALE')
  f.write(2, doc(2, manifest))
  expect(f.current().state).toBe('draft')
  expect(f.current().decision).toBeUndefined()
})
it('退回 03 复测，交付时校验业务文件未变化', () => {
  const f = fixture()
  const run = f.run()
  expect(f.finish().state).toBe('reviewing')
  const again = f.step('return', { reason: 'BUG-1' })
  expect(again.execution!.runId).not.toBe(run.execution!.runId)
  expect(again.decision).toEqual(run.decision)
  put(f.cwd, 'src/a.ts', 'OK')
  expect(() => f.finish()).toThrow('VALIDATION_FAILED')
  f.finish(['src/a.ts'])
  f.review()
  put(f.cwd, 'src/a.ts', 'changed')
  expect(() => f.deliver()).toThrow('成果改变')
  expect(f.step('rescope').state).toBe('exploring')
})
it('拒绝空章节、未覆盖验收、环、越界和强制用户选项', () => {
  const f = fixture()
  f.write(1, doc(1).replace('具体内容', '~~~md\n## 确认记录\n~~~'))
  expect(() => f.step('finish')).toThrow('空章节')
  f.write(1, doc(1))
  f.step('finish')
  for (const m of [
    { ...manifest, scope: ['../file'] },
    { ...manifest, tasks: [] },
    { ...manifest, tasks: [{ id: 'T1', checks: ['A1'], needs: ['T1'] }] },
    { ...manifest, tasks: [{ id: 'T1', checks: ['A2'], needs: [] }] },
  ]) {
    f.write(2, doc(2, m))
    expect(() => f.step('submit')).toThrow()
  }
  f.write(2, doc(2, { ...manifest, questions: [{ ...manifest.questions[0], manual: true }] }))
  f.step('submit')
  expect(() => f.step('approve-start', { recommend: true })).toThrow('APPROVAL_REQUIRED')
})

for (const guard of ['auto', 'required'])
  for (const skipDesign of [true, false])
    for (const skipReview of [true, false])
      for (const strategy of ['auto', 'manual', 'prompt'])
        it('组合 ' + [guard, skipDesign, skipReview, strategy], () => {
          const f = fixture({
            config: { workflow: { guard }, stages: { skipDesign, skipReview }, archive: { strategy } },
          })
          if (guard === 'required') {
            expect(
              preTool(f.cwd, 's1', {
                tool_name: 'Write',
                tool_input: { file_path: '.flow-neo/runtime/probe-' + hash('s1') },
              }),
            ).toContain('FLOWNEO_PROBE')
            verifyGuard(f.cwd, 's1', 'Write')
          }
          if (skipDesign) {
            f.write(1, doc(1, { ...manifest, questions: [] }))
            expect(f.step('start').decision?.kind).toBe('policy_waiver')
          } else f.run()
          expect(f.finish().state).toBe(skipReview ? 'delivering' : 'reviewing')
          if (!skipReview) f.review()
          const end = f.deliver()
          if (strategy === 'auto') {
            expect(end.state).toBe('archived')
            expect(existsSync(f.cwd + '/' + f.root)).toBe(false)
            expect(
              readFileSync(f.cwd + '/.flow-neo/history/' + end.archive!.target + '/status.md', 'utf8'),
            ).toContain('archived')
          } else if (strategy === 'manual') expect(end.state).toBe('retained')
          else expect(f.step('keep').state).toBe('retained')
        })
it('配置豁免不能越过单任务约束或非法配置', () => {
  const f = fixture({ config: { stages: { skipDesign: true } } })
  expect(create(f.cwd, 'protected', 's2', true).policy.designMode).toBe('required')
  put(f.cwd, '.flow-neo/config/plugin.config.json', '{"stages":{"skipDesign":"true"}}')
  expect(() => create(f.cwd, 'invalid', 's3')).toThrow('INVALID_CONFIG')
})
it('路径互斥，开工受阻仍保留批准', () => {
  const f = fixture()
  f.run()
  const other = fixture({ cwd: f.cwd, sid: 's2', name: 'other' })
  expect(() => other.run()).toThrow('OUT_OF_SCOPE')
  expect(other.current().state).toBe('approved')
  f.step('pause')
  expect(other.step('start').state).toBe('implementing')
})

it('提交后发现外部差异，等待用户核对并记录新基线', () => {
  const f = fixture()
  f.pending()
  put(f.cwd, 'test.js', 'external change')
  expect(() => f.step('approve-start', { recommend: true })).toThrow('STALE_REQUEST')
  expect(f.current().holds).toContain('unverified-write')
  const resumed = f.step('resume')
  expect(resumed.log.some((e) => e.event === 'accept_baseline')).toBe(true)
  expect(resumed.state).toBe('pending')
  expect(f.step('approve-start', { recommend: true }).state).toBe('implementing')
})
it('暂停保留断点，恢复前不能开工，之后可切换新任务', () => {
  const f = fixture()
  f.run()
  f.step('pause')
  expect(inspect(f.cwd, f.current()).canImplement).toBe(false)
  expect(f.step('resume').state).toBe('implementing')
  f.step('pause')
  const next = create(f.cwd, 'new', 's1')
  expect(next.ownerSession).toBe('s1')
  expect(() => f.step('resume')).toThrow('BINDING_CONFLICT')
})
it('问题变更会清除所有依赖它的答案', () => {
  const f = fixture()
  const [q1, q2] = manifest.questions
  f.pending({ ...manifest, questions: [q1, { ...q2, depends: ['Q1'] }] })
  f.step('answer', { answers: { Q1: 'A' } })
  f.step('answer', { answers: { Q2: 'B' } })
  const final = f.step('answer', { answers: { Q1: 'B' } })
  expect(final.design?.answers).toEqual({ Q1: 'B' })
})
it('零问题也必须批准，返工旧报告不能复用', () => {
  const f = fixture()
  expect(f.pending({ ...manifest, questions: [] }).state).toBe('pending')
  expect(() => f.step('start')).toThrow('INVALID_TRANSITION')
  f.step('approve-start')
  f.finish()
  f.step('return', { reason: 'issue' })
  expect(() => f.step('finish')).toThrow('VALIDATION_FAILED')
})
it('轻量模板的技术要点可通过正式提交，空表和伪标题不得通过', () => {
  const f = fixture()
  f.write(1, '档位：精简\n' + doc(1))
  f.step('finish')
  const lite = '档位：精简\n' + doc(2, manifest).replace('架构/数据设计', '技术要点')
  f.write(2, lite.replace('具体内容', '|编号|项目|\n|---|---|\n| | |'))
  expect(() => f.step('submit')).toThrow('空章节')
  f.write(2, lite.replace('## 三、技术要点', '~~~md\n## 三、技术要点\n~~~'))
  expect(() => f.step('submit')).toThrow('缺失章节')
  f.write(2, lite)
  expect(f.step('submit').state).toBe('pending')
})

it('嵌套在示例中的清单不能当作正式提交', () => {
  const f = fixture()
  f.write(1, doc(1))
  f.step('finish')
  f.write(2, doc(2) + '\n````md\n~~~flowneo\n' + JSON.stringify(manifest) + '\n~~~\n````')
  expect(() => f.step('submit')).toThrow('VALIDATION_FAILED')
  f.write(2, doc(2, manifest))
  expect(f.step('submit').state).toBe('pending')
})

it('审批结论冲突或批次仅在代码块中出现时不能送交付', () => {
  const f = fixture()
  const run = f.run()
  f.finish()
  const batch = 'runId: ' + run.execution!.runId
  f.write(4, doc(4).replace('结论：通过', '结论：通过\n结论：退回') + '\n' + batch)
  expect(() => f.step('pass')).toThrow('VALIDATION_FAILED')
  f.write(4, doc(4) + '\n~~~\n' + batch + '\n~~~')
  expect(() => f.step('pass')).toThrow('VALIDATION_FAILED')
  expect(f.review().state).toBe('delivering')
})

it('长中文任务名保留完整标题并能完成归档', () => {
  const name = '开发导出模块'.repeat(30)
  const f = fixture({ name, config: { archive: { strategy: 'auto' } } })
  expect(f.current().task).toBe(name)
  f.run()
  f.finish()
  f.review()
  expect(f.deliver().state).toBe('archived')
})
