import { it, expect } from 'vitest'
import { utimesSync, renameSync, existsSync, mkdirSync, symlinkSync } from 'node:fs'
import { join } from 'node:path'
import { readBinding, cleanSessions, writeBinding } from '../src/lib/tasks.ts'
import { archive } from '../src/lib/archive.ts'
import { command, execute } from '../src/lib/engine.ts'
import { migrate } from '../src/lib/migrate.ts'
import { create, put, read, json } from '../src/lib/workflow-store.ts'
import { code } from '../src/lib/approval.ts'
import { doc, fixture, temp, user } from './flow-fixture.ts'
import { safeSessionContext, safeTurnReminder } from '../src/lib/router.ts'

it('旧任务预览只读，变更后重新确认，留下完整迁移备份', () => {
  const cwd = temp()
  const root = '.flow-neo/tasks/old/'
  put(cwd, root + 'status.md', 'task: old\nstage: 3\n')
  put(cwd, root + '01-need-explore.md', doc(1))
  put(cwd, root + '02-design-plan.md', '## 确认记录')
  const first = migrate(cwd, 'old')
  expect(read(cwd, root + 'workflow.json')).toBeUndefined()
  put(cwd, root + '03-task-record.md', '已有执行结果')
  expect(() => migrate(cwd, 'old', 'token' in first ? first.token : '')).toThrow('STALE_REQUEST')
  const preview = migrate(cwd, 'old')
  const result = migrate(cwd, 'old', 'token' in preview ? preview.token : '')
  expect(result).toMatchObject({ state: 'draft', legacy: { stage: 3 } })
  if ('legacy' in result)
    expect(read(cwd, root + result.legacy!.backup + '/03-task-record.md')).toBe('已有执行结果')
  expect('decision' in result).toBe(false)
})
it('旧绑定续期、相邻任务损坏及跨会话接管', () => {
  const f = fixture()
  const orig = f.pending()
  const old = new Date(Date.now() - 8 * 86400000)
  utimesSync(join(f.cwd, '.flow-neo/sessions/s1.md'), old, old)
  cleanSessions(f.cwd, 7 * 86400000, 's1')
  expect(readBinding(f.cwd, 's1')).toBe('demo')
  put(f.cwd, '.flow-neo/tasks/bad/workflow.json', '{')
  expect(safeSessionContext(f.cwd, undefined, 's1')).toContain('pending')
  expect(safeTurnReminder(f.cwd, 's1')).toContain('Q1,Q2')
  const c = { ...command(orig, { action: 'bind' }), session: 's2' }
  expect(() => execute(f.cwd, orig.slug, c)).toThrow('APPROVAL_REQUIRED')
  const next = execute(f.cwd, orig.slug, { ...c, evidence: user })
  expect(next.bindingEpoch).toBe(2)
  expect(code(next)).not.toBe(code(orig))
  expect(readBinding(f.cwd, 's1')).toBeNull()
  expect(() => f.step('approve', { recommend: true }, orig)).toThrow('STALE_REQUEST')
})
it('无会话不推断执行权，拒绝非法会话名和链接目录', () => {
  const cwd = temp()
  const a = create(cwd, 'task', null)
  expect(a.ownerSession).toBeNull()
  expect(create(cwd, 'task', null).slug).toBe('task-2')
  expect(() => create(cwd, 'x', 'unknown')).toThrow()
  expect(() => writeBinding(cwd, 's', '../bad')).toThrow()
  const bad = temp()
  symlinkSync(temp(), join(bad, '.flow-neo'), 'dir')
  expect(() => create(bad, 'x', 's')).toThrow()
})
it.each(['before', 'after', 'conflict'])('归档中断恢复 %s，历史同名不覆盖，其他绑定不清理', (mode) => {
  const f = fixture()
  f.run()
  f.finish()
  f.review()
  const final = f.deliver()
  const date = new Date()
  const day = new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10).replaceAll('-', '')
  const prior = '.flow-neo/history/' + day + '-demo'
  put(f.cwd, prior + '/keep', 'existing')
  const c = command(final, { action: 'move', request: code(final) }, user)
  expect(() =>
    archive(f.cwd, 'demo', c, () => {
      throw Error('interrupt')
    }),
  ).toThrow('interrupt')
  const tx = f.current().archive!
  const target = '.flow-neo/history/' + tx.target
  expect(target).toBe(prior + '-2')
  writeBinding(f.cwd, 's1', 'different')
  if (mode === 'after') renameSync(join(f.cwd, f.root), join(f.cwd, target))
  if (mode === 'conflict') {
    put(f.cwd, target + '/other', 'conflict')
    expect(() => archive(f.cwd, 'demo')).toThrow('RECOVERY_REQUIRED')
    expect(existsSync(join(f.cwd, f.root))).toBe(true)
  } else {
    expect(archive(f.cwd, 'demo').state).toBe('archived')
    expect(read(f.cwd, target + '/status.md')).toContain('archived')
    expect(existsSync(join(f.cwd, f.root))).toBe(false)
  }
  expect(readBinding(f.cwd, 's1')).toBe('different')
  expect(read(f.cwd, prior + '/keep')).toBe('existing')
})
it('重放必须有相同序号与参数，主状态损坏不得退化到摘要', () => {
  const f = fixture()
  const current = f.pending()
  const stale = command(current, { action: 'answer', request: code(current), answers: { Q1: 'B' } }, user)
  f.step('answer', { answers: { Q1: 'A' } })
  expect(() => execute(f.cwd, 'demo', stale)).toThrow('STALE_REQUEST')
  put(f.cwd, f.root + '/workflow.json', json({ ...current, seq: 0 }))
  expect(() => f.current()).toThrow('INVALID_STATE')
  expect(safeSessionContext(f.cwd, undefined, 's1')).toContain('FLOWNEO_ROUTER')
})

it('交付保留后可以归档旧任务，不依赖后续任务正在编辑的工作树', () => {
  const f = fixture({ config: { archive: { strategy: 'manual' } } })
  f.run()
  f.finish()
  f.review()
  const retained = f.deliver()
  put(f.cwd, 'test.js', 'work on next release')
  const move = command(
    retained,
    { action: 'move', request: code(retained) },
    { source: 'local_interactive', ref: 'local' },
  )
  expect(execute(f.cwd, retained.slug, move).state).toBe('archived')
  expect(read(f.cwd, 'test.js')).toBe('work on next release')
})

it('交付时仍要核对执行批次快照，不能接受被替换的测试记录', () => {
  const f = fixture()
  const run = f.run()
  f.finish()
  put(f.cwd, f.root + '/runs/' + run.execution!.runId + '/03-task-record.md', 'changed')
  expect(() => f.review()).toThrow('VALIDATION_FAILED')
})

it('迁移不能覆盖已存在但为空的主状态文件', () => {
  const cwd = temp()
  const root = '.flow-neo/tasks/old/'
  put(cwd, root + 'status.md', 'task: old\nstage: 3\n')
  put(cwd, root + 'workflow.json', '')
  expect(() => migrate(cwd, 'old')).toThrow('ALREADY_MANAGED')
  expect(read(cwd, root + 'workflow.json')).toBe('')
})
