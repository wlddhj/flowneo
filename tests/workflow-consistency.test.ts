import { spawnSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { renameSync, rmSync, symlinkSync, readdirSync } from 'node:fs'
import { expect, test, vi } from 'vitest'
import { fixture, doc, temp } from './flow-fixture.ts'
import { queueSessionStop, stopPreview } from '../src/lib/claims.ts'
import { create, hash, json, read, put } from '../src/lib/workflow-store.ts'
import { diagnose } from '../src/lib/diagnostics.ts'
import { inspect } from '../src/lib/engine.ts'
import * as files from '../src/lib/install-files.ts'

test.each(['.DS_Store', 'notes.txt', 'beta'])('普通文件只占名 %s', (name) => {
  const f = fixture()
  const file = '.flow-neo/tasks/' + name
  put(f.cwd, file, 'keep')
  if (name === 'beta') expect(create(f.cwd, 'beta', null).slug).not.toBe(name)
  f.run()
  queueSessionStop(f.cwd, 's1', hash('stop'))
  expect(stopPreview(f.cwd, 's1')).toMatchObject({ invalid: [], dispositions: [{ disposition: 'pause' }] })
  expect(read(f.cwd, file)).toBe('keep')
})
test('停写已记录的身份不能随目录消失', () => {
  const f = fixture(),
    id = f.current().taskId
  queueSessionStop(f.cwd, 's1', hash('stop'))
  renameSync(join(f.cwd, f.root), join(f.cwd, 'saved'))
  put(f.cwd, f.root, 'keep')
  expect(stopPreview(f.cwd, 's1')?.missing).toContain(id)
})
test('链接仍是异常条目', () => {
  const f = fixture()
  symlinkSync(temp(), join(f.cwd, '.flow-neo/tasks/link'), 'dir')
  queueSessionStop(f.cwd, 's1', hash('stop'))
  expect(stopPreview(f.cwd, 's1')?.invalid).toContain('link')
  expect(diagnose(f.cwd, null).tasks).toContainEqual(expect.objectContaining({ slug: 'link', group: 'invalid' }))
})
function interrupted(point: string) {
  const f = fixture(),
    path = f.root + '/status.md',
    journal = '.flow-neo/runtime/summary-repairs/' + hash(f.current().taskId) + '.json'
  put(f.cwd, path, 'original')
  const replace = files.replaceFile
  const spy = vi.spyOn(files, 'replaceFile').mockImplementation((p, d, m) => {
    replace(p, d, m)
    if (
      point === 'verified'
        ? p.includes('/summary-repairs/') && JSON.parse(d!.toString()).backupVerified
        : p.includes(point)
    )
      throw Error('模拟退出')
  })
  const check = (repair = false) => diagnose(f.cwd, 's1', 'demo', repair)
  try {
    expect(check(true).partial).toBe(true)
  } finally {
    spy.mockRestore()
  }
  return { f, path, journal, check, record: JSON.parse(read(f.cwd, journal)!) }
}
for (const point of ['/summary-repairs/', '/repairs/', 'verified', '/demo/status.md']) {
  test.each(['pause', 'draft', 'external', 'delete', 'same'])('修复中断 ' + point + ' 后 %s', (mode) => {
    const { f, path, journal, check } = interrupted(point)
    if (mode === 'pause') f.step('pause')
    if (mode === 'draft') {
      f.write(1, doc(1))
      f.step('finish')
    }
    if (mode === 'external') put(f.cwd, path, 'external')
    if (mode === 'delete') rmSync(join(f.cwd, path))
    const snapshot = () => [read(f.cwd, path), read(f.cwd, journal)]
    const before = snapshot()
    const valid = mode === 'pause' || mode === 'draft'
    if (valid)
      expect(check()).toMatchObject({
        lastRepair: { resolution: 'superseded', status: 'unknown', currentSummary: 'current' },
      })
    const result = check(true)
    expect(!!result.partial).toBe(!valid && mode !== 'same')
    expect(!!check().partial).toBe(!!result.partial)
    if (mode !== 'same') expect(snapshot()).toEqual(before)
    else expect(readdirSync(join(f.cwd, f.root, 'repairs'))).toHaveLength(1)
  })
}
test.each(['missing', 'conflict', 'legacy', 'workspace', 'logPrefixDigest', 'after'])(
  '摘要修复保留未证实的凭据 %s',
  (mode) => {
    const { f, path, journal, check, record } = interrupted('/demo/status.md')
    f.step('pause')
    if (mode === 'missing') rmSync(join(f.cwd, record.backup))
    else if (mode === 'conflict') put(f.cwd, record.backup, 'other')
    else {
      if (mode === 'legacy')
        for (const key of ['baseSeq', 'workspace', 'logPrefixDigest', 'backupVerified', 'evidenceDigest'])
          delete record[key]
      else record[mode] = hash('other')
      put(f.cwd, journal, json(record))
    }
    const old = read(f.cwd, path)
    expect(check().partial).toBe(true)
    expect(check(true).partial).toBe(true)
    expect(read(f.cwd, path)).toBe(old)
  },
)
function doctor(cwd: string, ...args: string[]) {
  return spawnSync(process.execPath, [resolve('dist/cli.js'), 'doctor', '--check-create', ...args], {
    cwd,
    encoding: 'utf8',
  })
}
test('创建检查不初始化项目，完整业务拒绝不算数据缺失', () => {
  const cwd = temp()
  expect(doctor(cwd).status).toBe(0)
  expect(readdirSync(cwd)).toEqual([])
  fixture({ cwd })
  const busy = doctor(cwd, '--session', 's1')
  expect(busy.status).toBe(1)
  const report = JSON.parse(busy.stdout)
  expect(report.creationHealth.blocked).toBe(true)
  expect(report.partial).toBeFalsy()
  expect(doctor(cwd, '--session', 's2').status).toBe(0)
})
test('历史异常保留正常分区，严格检查阻止新建', () => {
  const f = fixture()
  put(f.cwd, '.flow-neo/history/bad/workflow.json', '{secret')
  expect(diagnose(f.cwd, 's1', 'demo')).toMatchObject({
    taskHealth: { workflow: 'valid' },
    creationHealth: {
      blocked: true,
      issues: expect.arrayContaining([expect.objectContaining({ code: 'HISTORY_INVALID' })]),
    },
  })
  const r = doctor(f.cwd)
  expect(r.status).toBe(1)
  expect(JSON.parse(r.stdout).partial).toBe(true)
  expect(r.stdout + r.stderr).not.toContain('secret')
  expect(() => create(f.cwd, 'other', null)).toThrow()
})
test('交接预览及诊断分列目标与请求方', () => {
  const f = fixture(),
    w = f.current()
  expect(diagnose(f.cwd, 's2', 'demo')).toMatchObject({
    taskHealth: { targetBinding: 'matched', sessionBinding: 'unbound', viewerRole: inspect(f.cwd, w, 's2').viewer },
  })
  expect(inspect(f.cwd, w, 's2').bindingReadiness).toMatchObject({ canBind: true, requiresConfirmation: true })
  fixture({ cwd: f.cwd, name: 'busy', sid: 's2' })
  expect(inspect(f.cwd, w, 's2').bindingReadiness.canBind).toBe(false)
})

test.each([
  ['--task', 'demo'],
  ['--verify-tool', 'Write'],
  ['--repair-summary'],
  ['--revision', '1'],
  ['--read-only'],
  ['--action-id', 'new'],
  ['--session', '../other'],
])('创建检查拒绝混用 %s', (...args) => {
  const cwd = temp()
  expect(doctor(cwd, ...args).status).toBe(1)
  expect(readdirSync(cwd)).toEqual([])
})
test('完成的独立修复保留上次操作和实际备份', () => {
  const f = fixture(),
    path = f.root + '/status.md'
  put(f.cwd, path, 'one')
  const run = () => diagnose(f.cwd, 's1', 'demo', true)
  expect(run().partial).toBeFalsy()
  const first = diagnose(f.cwd, 's1', 'demo')
  const key = '.flow-neo/runtime/summary-repairs/' + hash(f.current().taskId)
  const audit = read(f.cwd, key + '.json')!
  put(f.cwd, path, 'two')
  expect(run().partial).toBeFalsy()
  const { operationId, backup } = JSON.parse(audit)
  expect(first).toMatchObject({ lastRepair: { operationId, status: 'committed', backupState: 'verified' } })
  expect(read(f.cwd, backup)).toBe('one')
  expect(read(f.cwd, key + '/' + operationId + '.json')).toBe(audit)
  expect(JSON.parse(read(f.cwd, key + '.json')!).operationId).not.toBe(operationId)
})
test('创建检查后发生同号占用仍在锁内拒绝', () => {
  const f = fixture()
  expect(doctor(f.cwd, '--session', 's2').status).toBe(0)
  create(f.cwd, 'other', null, false, 'same')
  expect(() => create(f.cwd, 'target', 's2', false, 'same')).toThrow('ACTION_CONFLICT')
})
test('损坏在途凭据保留目标事实，主状态不等于可写', () => {
  const f = fixture()
  put(f.cwd, '.flow-neo/runtime/creation-actions/broken.json', '{"private":')
  const report = diagnose(f.cwd, 's1', 'demo')
  expect(report).toMatchObject({
    partial: true,
    verifiedTask: { taskId: f.current().taskId, state: 'exploring', slug: 'demo' },
    taskHealth: { writeBlocked: true, dependencies: 'incomplete' },
  })
  expect(JSON.stringify(report)).not.toContain('private')
})
test('相同创建编号的历史任务与当前任务分别定位', () => {
  const f = fixture(),
    w = f.current()
  put(f.cwd, '.flow-neo/history/copy/workflow.json', json({ ...w, taskId: create(f.cwd, 'beta', null).taskId }))
  const result = doctor(f.cwd)
  expect(result.status).toBe(1)
  expect(JSON.parse(result.stdout).creationHealth.issues).toContainEqual(
    expect.objectContaining({ code: 'ACTION_CONFLICT', path: '.flow-neo/history/copy/workflow.json' }),
  )
})
test('损坏归档指针不能视为已完成', () => {
  const f = fixture()
  put(f.cwd, '.flow-neo/runtime/archive-demo.json', '{}')
  expect(JSON.parse(doctor(f.cwd).stdout).creationHealth.issues).toContainEqual(
    expect.objectContaining({ code: 'ARCHIVE_INVALID' }),
  )
})

test('只读诊断和无需重做的修复保留失主锁原件', () => {
  const { f, check } = interrupted('/demo/status.md')
  f.step('pause')
  const file = '.flow-neo/runtime/task-demo.lock'
  const raw = json({ pid: 2147483647, id: 'old' })
  put(f.cwd, file, raw)
  expect(check().partial).toBeFalsy()
  expect(read(f.cwd, file)).toBe(raw)
  expect(check(true).partial).toBeFalsy()
  expect(read(f.cwd, file)).toBe(raw)
})

test.each(['null', '{}', '{"design":"wrong"}', '', '{'])('创建预检及锁内执行保留损坏的先审标记 %s', (raw) => {
  const cwd = temp()
  const marker = '.flow-neo/runtime/input-' + hash('s1') + '.json'
  put(cwd, marker, raw)
  const result = doctor(cwd, '--session', 's1')
  expect(result.status).toBe(1)
  expect(JSON.parse(result.stdout)).toMatchObject({
    partial: true,
    creationHealth: {
      issues: expect.arrayContaining([expect.objectContaining({ code: 'SESSION_CONSTRAINT_INVALID', path: marker })]),
    },
  })
  for (const args of [[], ['--design']]) {
    const cli = spawnSync(
      process.execPath,
      [resolve('dist/cli.js'), 'task', 'new', 'alpha', '--session', 's1', ...args],
      { cwd, encoding: 'utf8' },
    )
    expect(cli.status).toBe(1)
    expect(cli.stderr).toContain('INVALID_STATE')
    expect(read(cwd, marker)).toBe(raw)
    expect(read(cwd, '.flow-neo/tasks/alpha/workflow.json')).toBeUndefined()
  }
})
test('历史先审标记在实际创建时承接，重放不能清掉新标记', () => {
  const cwd = temp(),
    file = '.flow-neo/runtime/input-' + hash('s1') + '.json'
  put(cwd, '.flow-neo/config/plugin.config.json', '{"stages":{"skipDesign":true}}')
  expect(doctor(cwd, '--session', 's1').status).toBe(0)
  put(cwd, file, '{"design":true}')
  expect(create(cwd, 'alpha', 's1', false, 'original').policy.designMode).toBe('required')
  expect(read(cwd, file)).toBeUndefined()
  put(cwd, file, '{"design":true}')
  expect(create(cwd, 'alpha', 's1', false, 'original').replay).toBeTruthy()
  expect(read(cwd, file)).toBe('{"design":true}')
})
test.each([false, true])('摘要查询结束前有外部编辑时不能返回健康状态 repair=%s', (repair) => {
  const f = fixture()
  const path = f.root + '/status.md'
  const readFile = files.readProjectFile
  let changed = false
  const spy = vi.spyOn(files, 'readProjectFile').mockImplementation((cwd, file) => {
    if (!changed && file.includes('/summary-repairs/')) {
      changed = true
      put(cwd, path, 'external')
    }
    return readFile(cwd, file)
  })
  try {
    const result = diagnose(f.cwd, 's1', 'demo', repair)
    expect(changed).toBe(true)
    expect(result.partial).toBe(true)
    expect(result.issues.join()).toContain('STALE_REQUEST')
    expect(read(f.cwd, path)).toBe('external')
  } finally {
    spy.mockRestore()
  }
})
