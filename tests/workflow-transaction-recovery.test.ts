import { expect, it, vi } from 'vitest'
import { join, resolve } from 'node:path'
import { rmSync } from 'node:fs'
import { execFileSync, spawnSync } from 'node:child_process'
import { temp, fixture, doc, manifest, user } from './flow-fixture.ts'
import * as files from '../src/lib/install-files.ts'
import {
  create,
  put,
  read,
  load,
  hash,
  bindingFile,
  names,
  taskRoot,
  summary,
  json,
} from '../src/lib/workflow-store.ts'
import { creationPreview, recoverCreation } from '../src/lib/creation-recovery.ts'
import { stopPreview, reconcileStop } from '../src/lib/claims.ts'
import { command, execute, inspect } from '../src/lib/engine.ts'
import { code } from '../src/lib/approval.ts'
import { listTasks } from '../src/lib/tasks.ts'
import { diagnose } from '../src/lib/diagnostics.ts'
import { preTool } from '../src/lib/guard.ts'
import { runWorkflow } from '../src/cli/workflow.ts'

const runtime = '.flow-neo/runtime/'
const tasks = '.flow-neo/tasks'
const root = taskRoot('alpha')
const send = (cwd: string, prompt: string, turn_id = 'first') =>
  execFileSync(process.execPath, [resolve('dist/hooks/user-prompt-submit.js')], {
    cwd,
    encoding: 'utf8',
    input: JSON.stringify({ session_id: 's1', prompt, turn_id }),
  })
function doctor(cwd: string, repair = false) {
  const p = spawnSync(
    process.execPath,
    [resolve('dist/cli.js'), 'doctor', '--session', 's1', ...(repair ? ['--task', 'alpha', '--repair-summary'] : [])],
    { cwd, encoding: 'utf8' },
  )
  return { ...JSON.parse(p.stdout || p.stderr), exit: p.status }
}
function cut(point: string, fn: () => unknown) {
  const replace = files.replaceFile
  const spy = vi.spyOn(files, 'replaceFile').mockImplementation((p, d, m) => {
    replace(p, d, m)
    if (p.includes(point)) throw Error('interrupted')
  })
  try {
    expect(fn).toThrow('interrupted')
  } finally {
    spy.mockRestore()
  }
}
function interrupted(point: string, sid: string | null = 's1') {
  const cwd = temp()
  put(cwd, '.flow-neo/config/plugin.config.json', '{}')
  if (sid) send(cwd, '先给我看方案')
  cut(point, () => create(cwd, 'alpha', sid, false, 'same'))
  return cwd
}
for (const point of [
  '/creation-actions/',
  '/.creating.json',
  '/creating/',
  '/workflow.json',
  '/status.md',
  '/sessions/s1.md',
  '/receipts/',
]) {
  it.each(['skip', 's1', 's2', null])('创建唯一性 ' + point + ' %s', (other) => {
    const cwd = interrupted(point)
    const before = creationPreview(cwd, 's1')!
    if (other !== 'skip') expect(() => create(cwd, 'beta', other, false, 'same')).toThrow('ACTION_CONFLICT')
    const w = create(cwd, 'alpha', 's1', false, 'same')
    expect(w.slug).toBe('alpha')
    expect(w.taskId).toBe(before.taskId)
    expect(w.policy.designMode).toBe('required')
    expect(names(cwd, tasks)).toEqual(['alpha'])
    expect(names(cwd, runtime + 'creation-actions')).toEqual([])
    expect(read(cwd, root + '/.creating.json')).toBeUndefined()
    expect(creationPreview(cwd, 's1')).toBeUndefined()
  })
}
for (const point of ['/creating/', '/workflow.json', '/creation-actions/']) {
  it.each(['s2', null])('显式恢复不允许同号两个身份 ' + point + ' %s', (other) => {
    const cwd = interrupted(point)
    expect(() => create(cwd, 'beta', other, false, 'same')).toThrow('ACTION_CONFLICT')
    const v = creationPreview(cwd, 's1')!
    recoverCreation(cwd, 's1', 'alpha', v.digest)
    expect(load(cwd, 'alpha').taskId).toBe(v.taskId)
    expect(names(cwd, tasks)).toEqual(['alpha'])
  })
}
it.each(['/creation-actions/', '/workflow.json', '/status.md'])('无绑定中断 %s', (point) => {
  const cwd = interrupted(point, null)
  expect(() => create(cwd, 'alpha', 's2', false, 'same')).toThrow('ACTION_CONFLICT')
  if (point !== '/creation-actions/') {
    const w = load(cwd, 'alpha')
    expect(inspect(cwd, w, 's1').executableActions).toEqual([])
    expect(() => execute(cwd, 'alpha', { ...command(w, { action: 'bind' }, user), session: 's1' })).toThrow(
      'RECOVERY_REQUIRED',
    )
  }
  const w = create(cwd, 'alpha', null, false, 'same')
  expect(w.slug).toBe('alpha')
  expect(read(cwd, root + '/status.md')).toBe(summary(w))
  expect(names(cwd, runtime + 'creation-actions')).toEqual([])
})
it('已发布的多个身份不得按目录排序选择', () => {
  const cwd = temp()
  create(cwd, 'alpha', 's1', false, 'same')
  const b = create(cwd, 'beta', 's2')
  b.log[0].actionId = 'same'
  put(cwd, taskRoot('beta') + '/workflow.json', json(b))
  expect(() => create(cwd, 'alpha', 's1', false, 'same')).toThrow('ACTION_CONFLICT')
})
it('孤立旧暂存需保留核实', () => {
  const cwd = interrupted('/.creating.json')
  rmSync(join(cwd, runtime + 'creation-actions'), { recursive: true, force: true })
  expect(() => create(cwd, 'alpha', 's1', false, 'same')).toThrow('RECOVERY_REQUIRED')
  expect(() => create(cwd, 'alpha', 's1')).toThrow('RECOVERY_REQUIRED')
  expect(doctor(cwd).issues.join()).toMatch(/RECOVERY_REQUIRED|CREATION_INVALID/)
  expect(names(cwd, tasks)).toEqual(['alpha'])
})
function queued(msg: string) {
  const f = fixture()
  const path = join(f.cwd, bindingFile('s1')),
    idx = read(f.cwd, bindingFile('s1'))!
  rmSync(path)
  send(f.cwd, msg)
  put(f.cwd, bindingFile('s1'), idx)
  return f
}
function confirm(cwd: string) {
  return reconcileStop(cwd, 's1', stopPreview(cwd, 's1')!.digest, '*')
}
for (const msg of ['全部停写', '先给我看方案', '暂停开发']) {
  it.each(['before', 'retry', 'cancel'])('停写核对 ' + msg + ' %s', (when) => {
    const f = queued(msg)
    if (when === 'before') f.step('cancel')
    cut('/stop-receipts/', () => confirm(f.cwd))
    if (when === 'cancel') f.step('cancel')
    const v = stopPreview(f.cwd, 's1')!
    const before = f.current()
    expect(v.dispositions[0].disposition).toBe('cleanupOnly')
    const result = confirm(f.cwd)
    expect(result).toMatchObject({ cleanupOnly: [v.pending[0].ref], paused: [] })
    expect(f.current()).toEqual(before)
    expect(stopPreview(f.cwd, 's1')).toBeUndefined()
    if (when === 'cancel') {
      expect(create(f.cwd, 'beta', 's1').holds).toEqual([])
      expect(send(f.cwd, msg)).toContain('replayed')
      expect(load(f.cwd, 'beta').holds).toEqual([])
    }
  })
}
it('清理前目标证据消失必须保留原队列', () => {
  const f = queued('全部停写')
  cut('/stop-receipts/', () => confirm(f.cwd))
  rmSync(join(f.cwd, runtime + 'stops', f.current().taskId), { recursive: true })
  expect(() => confirm(f.cwd)).toThrow('RECOVERY_REQUIRED')
  expect(stopPreview(f.cwd, 's1')).toBeTruthy()
})
it('混合新事件与已提交决定，旧号失效且独立收尾', () => {
  const f = queued('先给我看方案')
  cut('/stop-receipts/', () => confirm(f.cwd))
  const v = stopPreview(f.cwd, 's1')!
  rmSync(join(f.cwd, bindingFile('s1')))
  send(f.cwd, '全部停写', 'later')
  expect(() => reconcileStop(f.cwd, 's1', v.digest, '*')).toThrow('STALE_REQUEST')
  expect(confirm(f.cwd)).toMatchObject({ cleanupOnly: [v.pending[0].ref], paused: ['demo'] })
  expect(inspect(f.cwd, f.current()).effectiveStopLevel).toBe('all-files')
})
const faults = ['normal', 'session-stops', 'workflow', 'creating', 'constraints']
function broken(fault: string, n = 1) {
  const cwd = temp()
  create(cwd, 'alpha', 's1')
  for (let i = 2; i <= n; i++) create(cwd, 't' + i, 's' + i)
  const key = hash('s1'),
    file = 'a'.repeat(64) + '.json'
  if (fault !== 'normal')
    put(
      cwd,
      fault === 'workflow'
        ? root + '/workflow.json'
        : runtime +
            (fault === 'creating'
              ? 'creating/' + key + '.json'
              : fault === 'constraints'
                ? 'constraints/' + key + '/pending/' + file
                : 'session-stops/' + file),
      '{',
    )
  return cwd
}
for (const n of [1, 3])
  it.each(faults)('分区诊断 ' + n + ' %s', (fault) => {
    const cwd = broken(fault, n)
    const d = doctor(cwd)
    expect(d.exit).toBe(fault === 'normal' ? 0 : 1)
    expect(!!d.partial).toBe(fault !== 'normal')
    expect(d.tasks.filter((x: { group: string }) => x.group !== 'invalid')).toHaveLength(
      n - Number(fault === 'workflow'),
    )
    if (fault !== 'workflow') expect(d.bindingStatus).toBe('matched')
    if (fault !== 'normal')
      expect(
        preTool(cwd, 's1', { tool_name: 'Write', tool_input: { file_path: root + '/01-need-explore.md' } }),
      ).toBeTruthy()
  })
it('共享队列损坏时保留一百个可读任务的主状态', () => {
  const cwd = broken('session-stops', 100)
  expect(listTasks(cwd).filter((x) => x.state === 'exploring' && x.needsAttention)).toHaveLength(100)
})
it.each(faults)('摘要修复预检 %s', (fault) => {
  const cwd = broken(fault)
  put(cwd, root + '/status.md', 'local')
  const d = doctor(cwd, true)
  const ok = fault === 'normal'
  expect(d.exit).toBe(ok ? 0 : 1)
  expect(read(cwd, root + '/status.md') !== 'local').toBe(ok)
  expect(names(cwd, root + '/repairs')).toHaveLength(ok ? 1 : 0)
  expect(d.repair?.status).toBe(ok ? 'committed' : 'not_applied')
  if (ok) {
    expect(read(cwd, d.repair.backup)).toBe('local')
    expect(doctor(cwd, true).repair.status).toBe('unchanged')
    expect(names(cwd, root + '/repairs')).toHaveLength(1)
  }
})
for (const mode of ['matched', 'unbound', 'busy', 'paused', 'frozen']) {
  it.each(['normal', 'approve', 'start', 'quoted'])('审批渠道 ' + mode + ' %s', async (phrase) => {
    const cwd = temp()
    if (['busy', 'paused', 'frozen'].includes(mode)) {
      const old = fixture({ cwd })
      if (mode === 'paused') old.step('pause')
      if (mode === 'frozen') send(cwd, '全部停写', 'freeze')
    }
    const sid = mode === 'matched' ? 's1' : null
    let w = create(cwd, 'alpha', sid, true)
    put(cwd, root + '/01-need-explore.md', doc(1))
    w = execute(cwd, 'alpha', command(w, { action: 'finish' }, user))
    put(cwd, root + '/02-design-plan.md', doc(2, manifest))
    w = execute(cwd, 'alpha', command(w, { action: 'submit' }, user))
    const view = inspect(cwd, w, 's1'),
      id = code(w)
    const blocked = mode === 'busy' || mode === 'frozen'
    expect(view.executableActions.includes('bind')).toBe(!blocked)
    if (blocked) expect(view.nextAction).not.toContain('task bind alpha')
    const msg =
      phrase === 'normal'
        ? '确认 R1（' + id + '），四项按照建议开始开发'
        : phrase === 'approve'
          ? '按推荐批准 ' + id
          : phrase === 'start'
            ? '按推荐批准并开工 ' + id
            : '“按推荐批准并开工 ' + id + '”'
    const response = send(cwd, msg)
    const current = load(cwd, 'alpha')
    expect(current.state).toBe(
      mode === 'matched' && phrase === 'approve'
        ? 'approved'
        : mode === 'matched' && phrase === 'start'
          ? 'implementing'
          : 'pending',
    )
    if (phrase === 'normal') expect(response).toMatch(/未生效|未匹配/)
    if (mode !== 'matched') {
      const attempt = runWorkflow(cwd, 'task', ['bind', 'alpha', '--session', 's1'])
      if (blocked) await expect(attempt).rejects.toThrow('BINDING_CONFLICT')
      else await expect(attempt).resolves.toMatchObject({ bindingStatus: 'matched' })
    }
  })
}

it.each(['/summary-repairs/', '/repairs/', '/alpha/status.md', 'external'])(
  '摘要替换中断后按实际落盘结果核验 %s',
  (point) => {
    const cwd = broken('normal')
    const path = root + '/status.md'
    put(cwd, path, 'local')
    const replace = files.replaceFile
    const spy = vi.spyOn(files, 'replaceFile').mockImplementation((p, d, m) => {
      replace(p, d, m)
      if (point === 'external' && p.includes('/repairs/')) put(cwd, path, 'external')
      if (p.includes(point) && point !== 'external') throw Error('interrupted')
    })
    const status = point === 'external' ? 'unknown' : point === '/alpha/status.md' ? 'committed' : 'not_applied'
    try {
      expect(diagnose(cwd, 's1', 'alpha', true)).toMatchObject({ partial: true, repair: { status } })
    } finally {
      spy.mockRestore()
    }
    const report = doctor(cwd)
    expect(report.lastRepair.status).toBe(status)
    expect(report.exit).toBe(point === 'external' ? 1 : 0)
    const retry = doctor(cwd, true)
    expect(retry.exit).toBe(report.exit)
    expect(read(cwd, path)).toBe(point === 'external' ? 'external' : summary(load(cwd, 'alpha')))
    expect(names(cwd, root + '/repairs')).toHaveLength(1)
    expect(read(cwd, retry.repair.backup)).toBe('local')
  },
)
it('新预检失败不沿用已结束的修复结果', () => {
  const cwd = broken('normal')
  put(cwd, root + '/status.md', 'one')
  expect(doctor(cwd, true).repair.status).toBe('committed')
  put(cwd, root + '/status.md', 'two')
  put(cwd, runtime + 'session-stops/' + 'a'.repeat(64) + '.json', '{')
  expect(doctor(cwd, true).repair.status).toBe('not_applied')
  expect(read(cwd, root + '/status.md')).toBe('two')
  expect(names(cwd, root + '/repairs')).toHaveLength(1)
})
it.each(['old', 'foreign', 'epoch'])('停写已提交的凭据兼容与冲突 %s', (kind) => {
  const f = queued('暂停开发')
  cut('/stop-receipts/', () => confirm(f.cwd))
  const dir = runtime + 'stop-receipts'
  const path = dir + '/' + names(f.cwd, dir)[0]
  const receipt = JSON.parse(read(f.cwd, path)!)
  if (kind === 'old') delete receipt.workspace
  if (kind === 'foreign') receipt.workspace = hash('foreign')
  if (kind === 'epoch') receipt.targets[0].epoch++
  put(f.cwd, path, json(receipt))
  if (kind === 'old') {
    expect(confirm(f.cwd).cleanupOnly).toEqual([receipt.event.ref])
    expect(() => reconcileStop(f.cwd, 's1', receipt.digest, '*')).toThrow('STALE_REQUEST')
    expect(stopPreview(f.cwd, 's1')).toBeUndefined()
  } else {
    expect(() => confirm(f.cwd)).toThrow('RECOVERY_REQUIRED')
    expect(stopPreview(f.cwd, 's1')).toBeTruthy()
  }
})

it.each(['active', 'missing', 'history', 'history-missing', 'archiving'])(
  '重试不能绕过不可验证的创建身份 %s',
  (fault) => {
    const cwd = temp()
    const w = create(cwd, 'alpha', null, false, 'same')
    const path = root + '/workflow.json'
    if (fault === 'active') put(cwd, path, '{')
    else if (fault === 'missing') rmSync(join(cwd, path))
    else {
      const archived = '.flow-neo/history/previous'
      put(cwd, archived + '/status.md', summary(w))
      if (fault !== 'history-missing')
        put(
          cwd,
          archived + '/workflow.json',
          fault === 'archiving' ? json({ ...w, state: 'archiving', log: [{ ...w.log[0], to: 'archiving' }] }) : '{',
        )
      rmSync(join(cwd, root), { recursive: true })
    }
    const before = names(cwd, tasks)
    expect(() => create(cwd, 'alpha', null, false, 'same')).toThrow('RECOVERY_REQUIRED')
    expect(names(cwd, tasks)).toEqual(before)
    expect(names(cwd, runtime + 'creation-actions')).toEqual([])
  },
)
it('目录中的普通文件和旧版摘要不代表已用的创建动作', () => {
  const cwd = temp()
  put(cwd, tasks + '/.DS_Store', 'metadata')
  put(cwd, tasks + '/legacy/status.md', 'task: legacy\nstage: 2\n')
  put(cwd, '.flow-neo/history/.DS_Store', 'metadata')
  const w = create(cwd, 'alpha', null, false, 'same')
  expect(create(cwd, 'alpha', null, false, 'same').taskId).toBe(w.taskId)
  expect(doctor(cwd).exit).toBe(0)
})
it('成功替换后外部改动不能被末次诊断标成已修好', () => {
  const cwd = broken('normal')
  const path = root + '/status.md'
  put(cwd, path, 'old')
  const replace = files.replaceFile
  const spy = vi.spyOn(files, 'replaceFile').mockImplementation((p, d, m) => {
    replace(p, d, m)
    if (p.includes('/summary-repairs/') && JSON.parse(d!.toString()).completed) put(cwd, path, 'external')
  })
  try {
    const result = diagnose(cwd, 's1', 'alpha', true)
    expect(result).toMatchObject({ partial: true, task: { summary: 'outdated' }, repair: { status: 'committed' } })
    expect(read(cwd, path)).toBe('external')
  } finally {
    spy.mockRestore()
  }
})
