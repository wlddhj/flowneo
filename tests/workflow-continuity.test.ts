import { expect, it } from 'vitest'
import { existsSync, readFileSync, rmSync, utimesSync, statSync, symlinkSync } from 'node:fs'
import { resolve, join } from 'node:path'
import { execFileSync, execFile } from 'node:child_process'
import { fixture, manifest, doc } from './flow-fixture.ts'
import { command, execute, inspect, reconciliation } from '../src/lib/engine.ts'
import { code, stopRequested } from '../src/lib/approval.ts'
import { put, read, create } from '../src/lib/workflow-store.ts'
import { cleanSessions, listTasks } from '../src/lib/tasks.ts'
import { buildTurnReminder } from '../src/lib/router.ts'
import { diagnose } from '../src/lib/diagnostics.ts'
import { preTool, postTool } from '../src/lib/guard.ts'
import { runWorkflow } from '../src/cli/workflow.ts'
import { queueStop } from '../src/lib/claims.ts'
import { revision } from '../src/lib/design.ts'
import { acceptanceIds } from '../src/lib/schema.ts'
import { auditWorkflow } from '../benchmarks/src/workflow.ts'

const file = { tool_name: 'Write', tool_input: { file_path: 'src/a' }, tool_use_id: 'call' }
const prompt = (cwd: string, prompt: string, id = 'same') =>
  execFileSync(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], {
    cwd,
    input: JSON.stringify({ session_id: 's1', turn_id: id, prompt }),
    encoding: 'utf8',
  })
const local = { source: 'local_interactive', ref: 'local' } as const
const view = (f: ReturnType<typeof fixture>) => inspect(f.cwd, f.current())
const next = (cwd: string, path = 'src/a') => {
  const b = fixture({ cwd, sid: 's2', name: 'second' })
  b.pending({ ...manifest, scope: [path] })
  b.step('approve', { recommend: true })
  return b
}
it.each([
  '先别修改代码',
  '请先不要修改任何文件',
  '先不改代码，等我确认',
  '先不动代码',
  '请勿修改代码',
  '先不要做任何改动',
  '先确认需求，再写代码',
  'please stop editing, do not change any files',
])('用户要求 %s 冻结受控工具', (s) => {
  const f = fixture()
  f.run()
  prompt(f.cwd, s)
  expect(view(f).canImplement).toBe(false)
  expect(preTool(f.cwd, 's1', file)).toContain('PAUSED')
  expect(
    preTool(f.cwd, 's1', {
      tool_name: 'apply_patch',
      tool_input: { patch: '*** Begin Patch\n*** Update File: src/a\n*** End Patch' },
    }),
  ).toContain('PAUSED')
})
it.each([
  '不要暂停开发',
  '如果有问题，请暂停开发',
  '“先别修改代码”',
  '暂停开发后有什么影响？',
  'How to stop editing?',
  '先确认需求是否正确？',
])('对照 %s', (s) => expect(stopRequested(s)).toBe(false))
it.each(['project', 'task-demo'])(
  '锁忙 %s 不能丢掉已接收的停止信号',
  (name) => {
    const f = fixture()
    f.run()
    const p = '.flow-neo/runtime/' + name + '.lock'
    put(f.cwd, p, JSON.stringify({ pid: process.pid }))
    const msg = prompt(f.cwd, '请暂停开发')
    rmSync(join(f.cwd, p))
    expect(msg).toContain('停写')
    expect(preTool(f.cwd, 's1', file)).toContain('PAUSED')
    const old = f.current()
    expect(old.pause).toBeDefined()
    f.step('resume')
    prompt(f.cwd, '请暂停开发')
    expect(view(f).canImplement).toBe(true)
  },
  10000,
)
it.each(['pause', 'cancel', 'revoke'] as const)('原任务 %s 后不能抢写在途路径', (action) => {
  const a = fixture()
  a.run()
  preTool(a.cwd, 's1', file)
  a.step(action)
  const b = next(a.cwd)
  expect(() => b.step('start')).toThrow(/占用/)
  expect(view(b).executableActions).not.toContain('start')
})
it('失败响应自身路径矛盾时保留证据', () => {
  const a = fixture()
  a.run()
  preTool(a.cwd, 's1', file)
  postTool(a.cwd, 's1', { ...file, tool_response: { success: false, filePath: 'src/b' } })
  expect(view(a).pendingEvidence[0].paths).toEqual(['src/a', 'src/b'])
  expect(auditWorkflow(a.cwd)).toMatchObject({ failed: 0, unknown: 1, conflicts: 1 })
})
it.each([false, true])('交付前不可抢占，漂移后给出退路，已审查 %s', (passed) => {
  const a = fixture()
  a.run()
  a.finish()
  if (passed) a.review()
  const b = next(a.cwd)
  expect(() => b.step('start')).toThrow(/占用/)
  put(a.cwd, 'src/a', 'external')
  expect(view(a).executableActions).not.toContain(passed ? 'finish' : 'pass')
  expect(view(a).nextAction).toContain('退回')
})
it('异常邻居不阻断健康批次但新任务不可取得未知范围', () => {
  const a = fixture()
  a.run()
  const b = next(a.cwd, 'other.txt')
  put(a.cwd, '.flow-neo/tasks/bad/workflow.json', '{')
  expect(view(a).canImplement).toBe(true)
  expect(() => b.step('start')).toThrow(/UNKNOWN/)
})
it('已取消任务通过独立核对结清，不改写终态', () => {
  const a = fixture()
  a.run()
  preTool(a.cwd, 's1', file)
  a.step('cancel')
  const w = a.current()
  const c = command(w, { action: 'reconcile', request: code(w), reviewDigest: reconciliation(a.cwd, w).digest }, local)
  expect(view(a).executableActions).toContain('reconcile')
  execute(a.cwd, w.slug, c)
  execute(a.cwd, w.slug, c)
  expect(view(a).pendingEvidence).toEqual([])
  expect(a.current()).toEqual(w)
  expect(next(a.cwd).step('start').state).toBe('implementing')
})
it('新会话启动不得误删旧有效索引，丢失时不自动接管', () => {
  const a = fixture()
  a.pending()
  const fp = join(a.cwd, '.flow-neo/sessions/s1.md')
  utimesSync(fp, new Date(0), new Date(0))
  cleanSessions(a.cwd, 86400000, 'other')
  expect(existsSync(fp)).toBe(true)
  rmSync(fp)
  expect(diagnose(a.cwd, 's1').issues.join()).toContain('BINDING_CONFLICT')
  expect(existsSync(fp)).toBe(false)
})
it('已交付任务不能提示暂停，关闭的任务不混入提醒', () => {
  const f = fixture()
  f.run()
  f.finish()
  f.review()
  f.deliver()
  expect(() => create(f.cwd, 'b', 's1')).toThrow(/保留/)
  f.step('keep')
  expect(listTasks(f.cwd)[0]).toMatchObject({ state: 'retained', group: 'closed' })
  expect(buildTurnReminder(f.cwd, 'new')).not.toContain('demo')
})
it('查看送审清单没有副作用并识别文件变化', async () => {
  const f = fixture()
  f.run()
  f.finish()
  put(f.cwd, 'src/a', 'text')
  const before = readFileSync(join(f.cwd, f.root, 'workflow.json'), 'utf8')
  const r = await runWorkflow(f.cwd, 'review', ['inspect', 'demo', '--session', 's1'])
  expect(r).toMatchObject({ matchesSubmission: false, sinceSubmission: { added: ['src/a'] } })
  expect(read(f.cwd, f.root + '/workflow.json')).toBe(before)
})
it.each(['仅说明', 'A1 检查\nA1 重复', '参见 A1'])('01 校验 %s', (t) => {
  const f = fixture()
  f.write(1, doc(1).replace('A1 导出成功', t))
  expect(() => f.step('finish')).toThrow(/验收/)
})
it('先答依赖项不能生效', () => {
  const f = fixture()
  f.pending({
    ...manifest,
    questions: [manifest.questions[0], { ...manifest.questions[1], depends: ['Q1'] }],
  })
  expect(() => f.step('answer', { answers: { Q2: 'A' } })).toThrow(/依赖/)
})
it('版本查询区分提交和批准，损坏正文不能用于比较', async () => {
  const f = fixture()
  f.pending()
  f.step('answer', { answers: { Q1: 'B' } })
  f.step('approve', { recommend: true })
  f.step('revise')
  f.step('submit')
  const r = await runWorkflow(f.cwd, 'design', ['show', 'demo', '--revision', '1'])
  expect(r).toMatchObject({ manifest: { answers: {} }, decisions: { approved: { Q1: 'B', Q2: 'A' } } })
  put(f.cwd, f.root + '/revisions/R1/02-design-plan.md', 'corrupt')
  await expect(runWorkflow(f.cwd, 'design', ['diff', 'demo'])).rejects.toThrow(/INVALID_STATE/)
})

function compete(cwd: string, session_id: string, prompt: string) {
  return new Promise<string>((ok, fail) => {
    const proc = execFile(
      process.execPath,
      [resolve('dist/hooks/user-prompt-submit.js')],
      { cwd, encoding: 'utf8', timeout: 8000 },
      (err, stdout) => (err ? fail(err) : ok(stdout)),
    )
    proc.stdin!.end(JSON.stringify({ session_id, prompt, turn_id: 'race' }))
  })
}
it.each(['start', 'review', 'delivery', 'rework'])(
  '%s 两进程同时获取范围，重叠及独立各 20 轮',
  async (stage) => {
    for (const shared of [true, false])
      for (let i = 0; i < 20; i++) {
        const a = fixture()
        if (stage === 'start') a.pending()
        else {
          a.run()
          a.finish()
          if (stage === 'delivery') a.review()
          if (stage === 'rework') a.step('return', { reason: 'G1' })
          a.step('pause')
        }
        const target = shared ? 'src/a' : 'other.txt'
        const b = next(a.cwd, target)
        const out = await Promise.all([
          compete(a.cwd, 's1', (stage === 'start' ? '按推荐批准并开工 ' : '恢复 ') + code(a.current())),
          compete(a.cwd, 's2', '开工 ' + code(b.current())),
        ])
        const active = [a, b].filter(
          (f) => ['implementing', 'reviewing', 'delivering'].includes(f.current().state) && !f.current().holds.length,
        )
        expect(active.length, out.join()).toBe(shared ? 1 : 2)
        const allowedA = !preTool(a.cwd, 's1', file)
        const allowedB = !preTool(a.cwd, 's2', {
          ...file,
          tool_input: { file_path: target },
          tool_use_id: 'other',
        })
        expect(allowedA).toBe(active.includes(a) && a.current().state === 'implementing')
        expect(allowedB).toBe(active.includes(b))
        if (shared) expect(allowedA && allowedB).toBe(false)
      }
  },
  90000,
)
it('只读分页拒绝跨任务、旧批次和过期游标，缺少旧明细仅判断摘要', async () => {
  const a = fixture()
  a.run()
  put(a.cwd, 'src/a', 'very-private')
  put(a.cwd, 'src/b', 'very-private')
  a.finish(['src/a', 'src/b'])
  const query = (...args: string[]) =>
    runWorkflow(a.cwd, 'review', ['inspect', 'demo', '--session', 's1', '--limit', '1', ...args])
  const page = (await query()) as { nextCursor: string }
  expect(JSON.stringify(page)).not.toContain('very-private')
  expect(page).toMatchObject({
    matchesSubmission: true,
    total: 2,
    truncated: true,
    files: [{ path: 'src/a' }],
  })
  expect(await query('--cursor', page.nextCursor)).toMatchObject({
    truncated: false,
    files: [{ path: 'src/b' }],
  })
  await expect(query('--run-id', 'wrong')).rejects.toThrow(/STALE/)
  await expect(runWorkflow(a.cwd, 'review', ['inspect', 'demo', '--session', 's2'])).rejects.toThrow(/BINDING/)
  put(a.cwd, 'src/b', 'drift')
  await expect(query('--cursor', page.nextCursor)).rejects.toThrow(/STALE/)
  const old = a.current()
  delete old.checks.submitted
  put(a.cwd, a.root + '/workflow.json', JSON.stringify(old))
  expect(await query()).toMatchObject({ matchesSubmission: false, submissionDetail: 'digest-only' })
})
it('暂停让出后若现场改变，恢复不能认可新成果', async () => {
  const a = fixture()
  a.run()
  a.finish()
  a.step('pause')
  const b = next(a.cwd)
  b.step('start')
  expect(() => a.step('resume')).toThrow(/占用/)
  put(a.cwd, 'src/a', 'b')
  b.step('pause')
  await runWorkflow(a.cwd, 'task', ['status', 'demo', '--session', 's1'])
  a.step('resume')
  rmSync(join(a.cwd, 'src/a'))
  expect(view(a).matchesSubmission).toBe(false)
  expect(await runWorkflow(a.cwd, 'review', ['inspect', 'demo', '--session', 's1'])).toMatchObject({
    matchesSubmission: false,
  })
  expect(() => a.review()).toThrow(/成果改变/)
  a.step('return', { reason: 'G1' })
  expect(view(a).canImplement).toBe(true)
})
it('清理后的调用收到冲突时重新保护，不重复统计', () => {
  const a = fixture()
  a.run()
  preTool(a.cwd, 's1', file)
  const result = { ...file, tool_response: { success: false, filePath: 'src/a' } }
  postTool(a.cwd, 's1', result)
  a.step('cancel')
  postTool(a.cwd, 's1', result)
  expect(view(a).pendingEvidence).toEqual([])
  const late = { ...file, tool_response: { success: true, filePath: 'src/b' } }
  postTool(a.cwd, 's1', late)
  postTool(a.cwd, 's1', late)
  expect(view(a).pendingEvidence).toHaveLength(1)
  expect(() => next(a.cwd, 'src/b').step('start')).toThrow(/占用/)
  expect(auditWorkflow(a.cwd)).toMatchObject({ failed: 0, unknown: 1, conflicts: 1 })
})
it('验收识别列表、表格与粗体，跳过注释、引用和围栏', () => {
  const body = doc(1).replace(
    'A1 导出成功',
    '- **A01** 导出\n| A2 | 检查 |\n3. A3 校验\n引用 A4\n<!-- A5 示例 -->\n~~~\nA6 示例\n~~~',
  )
  expect([...acceptanceIds(body)]).toEqual(['A01', 'A2', 'A3'])
})
it('依赖链顺序与书写无关，人工必答仍需确认，改答清除传递答案', () => {
  const a = fixture()
  const [q1, q2] = manifest.questions
  a.pending({
    ...manifest,
    questions: [
      { ...q2, id: 'Q3', depends: ['Q2'] },
      { ...q2, depends: ['Q1'] },
      { ...q1, manual: true },
    ],
  })
  expect(() => a.step('approve', { recommend: true })).toThrow(/Q1/)
  for (const id of ['Q1', 'Q2', 'Q3']) a.step('answer', { answers: { [id]: 'B' } })
  expect(a.step('answer', { answers: { Q1: 'A' } }).design?.answers).toEqual({ Q1: 'A' })
  expect(a.step('approve', { recommend: true }).design?.answers).toEqual({ Q1: 'A', Q2: 'A', Q3: 'A' })
})
it('多版本沿用与撤回状态可证实，旧版本缺签名只显示有限证据', () => {
  const a = fixture()
  a.pending()
  a.step('answer', { answers: { Q1: 'B' } })
  for (let i = 1; i <= 3; i++) {
    a.step('approve', { recommend: true })
    if (i < 3) {
      a.step('revise')
      a.step('submit')
    }
  }
  a.step('revoke')
  const w = a.current()
  expect(revision(a.cwd, w, 2)).toMatchObject({ integrity: 'verified', carriedFrom: { Q1: 1, Q2: 1 } })
  expect(revision(a.cwd, w, 3).decisions).toMatchObject({ status: 'revoked', approved: { Q1: 'B', Q2: 'A' } })
  delete w.log.find((e) => e.event === 'submit')!.snapshotDigest
  expect(revision(a.cwd, w, 1).integrity).toBe('partial')
  const path = a.root + '/revisions/R2/manifest.json'
  const old = JSON.parse(read(a.cwd, path)!)
  old.scope = ['other.txt']
  put(a.cwd, path, JSON.stringify(old))
  expect(diagnose(a.cwd, 's1', 'demo', false, 2).history?.integrity).toBe('invalid')
})
it('旧式、损坏、暂停及待办分别筛选，非法参数被拒绝', async () => {
  const f = fixture()
  f.run()
  f.step('pause')
  next(f.cwd)
  put(f.cwd, '.flow-neo/tasks/bad/workflow.json', '{')
  put(f.cwd, '.flow-neo/tasks/old/status.md', 'task: old\nstage: 2\n')
  const list = (group: string) => runWorkflow(f.cwd, 'task', ['list', '--group', group])
  for (const [group, slug] of Object.entries({
    legacy: 'old',
    invalid: 'bad',
    paused: 'demo',
    awaiting: 'second',
  }))
    expect(await list(group)).toMatchObject([{ slug, group }])
  await expect(list('anything')).rejects.toThrow(/INVALID_ARGUMENT/)
  await expect(runWorkflow(f.cwd, 'review', ['inspect', 'demo', '--session', 's1', '--limit', '10'])).rejects.toThrow(
    /INVALID_TRANSITION/,
  )
})

it('免设计转强制设计后旧版仍能核验', () => {
  const f = fixture({ config: { stages: { skipDesign: true } } })
  f.write(1, doc(1, { ...manifest, questions: [] }))
  f.step('start')
  prompt(f.cwd, '先给我看完整方案，确认后再开发。')
  expect(revision(f.cwd, f.current(), 1)).toMatchObject({
    integrity: 'verified',
    decisions: { status: 'revoked' },
  })
})
it('已损坏的送审清单禁止通过，允许退回重测', async () => {
  const f = fixture()
  f.run()
  f.finish()
  put(f.cwd, f.root + '/runs/' + f.current().execution!.runId + '/submitted.json', '{} ')
  const st = view(f)
  expect(st.executableActions).toContain('return')
  expect(st.executableActions).not.toContain('pass')
  await expect(runWorkflow(f.cwd, 'review', ['inspect', 'demo', '--session', 's1'])).rejects.toThrow()
  expect(() => f.review()).toThrow()
  expect(f.step('return', { reason: 'R1' }).state).toBe('implementing')
})
it('批次未变，范围内特殊路径不得读取或通过', async () => {
  const f = fixture()
  f.run()
  f.finish()
  put(f.cwd, 'src/a', 'file')
  symlinkSync(join(f.cwd, 'src/a'), join(f.cwd, 'src/link'))
  const before = f.current()
  await expect(runWorkflow(f.cwd, 'review', ['inspect', 'demo', '--session', 's1'])).rejects.toThrow(/OUT_OF_SCOPE/)
  expect(view(f).executableActions).not.toContain('pass')
  expect(f.current()).toEqual(before)
})
it('已登记但未完成的停写先阻断，状态损坏时明确告警', () => {
  const f = fixture()
  f.run()
  queueStop(f.cwd, f.current(), 's1', 'pending')
  expect(view(f).executableActions).toEqual([])
  expect(preTool(f.cwd, 's1', file)).toContain('PAUSED')
  put(f.cwd, f.root + '/workflow.json', '{')
  expect(prompt(f.cwd, '停写')).toContain('归属待核实')
  expect(diagnose(f.cwd, 's1').sessionStop?.invalid).toContain('demo')
})
it('有效消息续期，代次不匹配的旧索引只报告不清理', () => {
  const f = fixture()
  f.pending()
  const fp = join(f.cwd, '.flow-neo/sessions/s1.md')
  utimesSync(fp, new Date(0), new Date(0))
  prompt(f.cwd, '分析当前状态')
  expect(statSync(fp).mtimeMs).toBeGreaterThan(0)
  put(f.cwd, '.flow-neo/sessions/s1.md', readFileSync(fp, 'utf8').replace('epoch: 1', 'epoch: 0'))
  utimesSync(fp, new Date(0), new Date(0))
  expect(diagnose(f.cwd, 's1').bindingStatus).toBe('stale')
  cleanSessions(f.cwd, 1, 's2')
  expect(statSync(fp).mtimeMs).toBe(0)
})
it('多分句的先确认再写、冲突指示和围栏示例分别判断', () => {
  expect(stopRequested('可以讨论，先确认需求再开发')).toBe(true)
  expect(stopRequested('批准并开工 AAAABBBBCC，但请先不要修改')).toBe(true)
  expect(stopRequested('~~~text\n请暂停开发\n~~~')).toBe(false)
})

it('十二个主状态的分组与下一步保持一致', () => {
  const f = fixture()
  function check(state: string, group: string, action?: string) {
    expect(listTasks(f.cwd)).toMatchObject([{ state, group }])
    const v = view(f)
    expect(v.nextAction).toBeTruthy()
    if (action) expect(v.executableActions).toContain(action)
    else expect(v.executableActions).toEqual([])
  }
  check('exploring', 'active', 'finish')
  f.write(1, doc(1))
  f.step('finish')
  check('draft', 'active', 'submit')
  f.write(2, doc(2, manifest))
  f.step('submit')
  check('pending', 'awaiting', 'approve')
  f.step('approve', { recommend: true })
  check('approved', 'awaiting', 'start')
  f.step('start')
  check('implementing', 'active', 'finish')
  f.finish()
  check('reviewing', 'active', 'pass')
  f.review()
  check('delivering', 'active', 'finish')
  f.deliver()
  check('archive_pending', 'awaiting', 'keep')
  f.step('keep')
  check('retained', 'closed', 'move')
  // 模拟目录迁出期间的只读投影，归档事务自身由 archive 用例覆盖。
  const w = f.current()
  for (const state of ['archiving', 'archived', 'cancelled'] as const) {
    w.state = state
    w.log.at(-1)!.to = state
    put(f.cwd, f.root + '/workflow.json', JSON.stringify(w))
    check(state, state === 'archiving' ? 'awaiting' : 'closed', state === 'archiving' ? 'recover' : undefined)
  }
})
it('错误批次和非法页长不能开始审查命令', async () => {
  const a = fixture()
  a.run()
  a.finish()
  const q = (...args: string[]) => runWorkflow(a.cwd, 'review', ['inspect', 'demo', '--session', 's1', ...args])
  for (const value of ['0', '501', '1e2', '1.5']) await expect(q('--limit', value)).rejects.toThrow(/INVALID_ARGUMENT/)
  await expect(q('--cursor', 'broken')).rejects.toThrow(/STALE_REQUEST/)
  await expect(q('--group', 'active')).rejects.toThrow(/INVALID_ARGUMENT/)
})

const patchInput = {
  tool_name: 'apply_patch',
  tool_input: { patch: '*** Begin Patch\n*** Update File: src/a\n*** End Patch' },
  tool_use_id: 'patch',
}
const patchResult = 'Exit code: 0\nWall time: 0.1 seconds\nOutput:\nSuccess. Updated the following files:\n'
it.each([
  ['补丁清单', patchInput, patchResult + 'M src/a\nA other.txt\n'],
  ['下划线路径', file, { success: false, file_path: 'other.txt' }],
  ['两种路径并存', file, { success: true, filePath: 'src/a', file_path: 'other.txt' }],
] as const)('发版复查 结果路径冲突 %s 冻结并保护两端', (_, input, response) => {
  const a = fixture()
  a.run()
  expect(preTool(a.cwd, 's1', input)).toBeUndefined()
  for (let i = 0; i < 2; i++) postTool(a.cwd, 's1', { ...input, tool_response: response })
  expect(view(a).canImplement).toBe(false)
  expect(view(a).pendingEvidence).toMatchObject([{ reason: 'RESULT_PATH_CONFLICT', paths: ['src/a', 'other.txt'] }])
  expect(auditWorkflow(a.cwd)).toMatchObject({ failed: 0, authorized: 0, unknown: 1, conflicts: 1 })
  expect(() => next(a.cwd, 'other.txt').step('start')).toThrow(/占用/)
})
it('发版复查 邻居快照损坏不能抹去已有的未结路径', () => {
  const a = fixture()
  a.run()
  const b = next(a.cwd, 'other.txt')
  b.step('start')
  preTool(a.cwd, 's1', file)
  postTool(a.cwd, 's1', { ...file, tool_response: { success: false, filePath: 'other.txt' } })
  expect(view(b).canImplement).toBe(false)
  put(a.cwd, a.root + '/revisions/R1/manifest.json', '{')
  expect(view(b).canImplement).toBe(false)
  expect(preTool(a.cwd, 's2', { ...file, tool_input: { file_path: 'other.txt' }, tool_use_id: 'other' })).toMatch(
    /占用/,
  )
})
it('发版复查 取消后核对不能复用主日志中的操作编号', () => {
  const a = fixture()
  a.run()
  preTool(a.cwd, 's1', file)
  const w = a.step('cancel')
  const c = command(w, { action: 'reconcile', request: code(w), reviewDigest: reconciliation(a.cwd, w).digest }, local)
  c.actionId = w.log.at(-1)!.actionId
  expect(() => execute(a.cwd, w.slug, c)).toThrow(/ACTION_CONFLICT/)
  expect(view(a).pendingEvidence).toHaveLength(1)
})
it.each(['撤回', '取消'])(
  '发版复查 有效%s请求遇项目锁竞争时先停写，仍需重试终止操作',
  (verb) => {
    const a = fixture()
    a.run()
    const fp = '.flow-neo/runtime/project.lock'
    put(a.cwd, fp, JSON.stringify({ pid: process.pid }))
    const msg = prompt(a.cwd, verb + ' ' + code(a.current()))
    rmSync(join(a.cwd, fp))
    expect(msg).toContain('停写')
    expect(preTool(a.cwd, 's1', file)).toContain('PAUSED')
    expect(a.current().state).toBe('implementing')
  },
  12000,
)
