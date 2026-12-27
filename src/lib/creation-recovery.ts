import { mkdirSync, realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  designMarker,
  designMarkerPath,
  requireUnclaimed,
  constraints,
  constraintLock,
  completeInheritance,
  claimedTask,
  settledBy,
} from './session-constraints.ts'
import { checkedConfig } from './config.ts'
import { managedTraces, readBinding } from './tasks.ts'
import { sessionPending, stopStatus } from './claims.ts'
import { requireFlow, type Workflow } from './workflow.ts'
import {
  bindingFile,
  bindIndex,
  canSwitch,
  hash,
  json,
  load,
  matches,
  names,
  projectId,
  parseWorkflow,
  workflowDirectories,
  projectLock,
  put,
  read,
  summary,
  taskLock,
  taskRoot,
} from './workflow-store.ts'

const path = (sid: string) => '.flow-neo/runtime/creating/' + hash(sid) + '.json'
const location = (cwd: string) => hash(realpathSync(cwd))
type Waiting = ReturnType<typeof constraints>
const reservations = '.flow-neo/runtime/creation-actions'
const actionPath = (id: string) => reservations + '/' + hash(id) + '.json'
const stagePath = (slug: string) => taskRoot(slug) + '/.creating.json'
function reservation(cwd: string, file: string) {
  const raw = read(cwd, file)
  if (raw === undefined) return
  let payload
  try {
    payload = JSON.parse(raw)
  } catch {
    throw Error('INVALID_STATE 创建动作凭据不可读，请执行 doctor --check-create')
  }
  const { data, record } = payload ?? {}
  requireFlow(
    record?.workspace === location(cwd) && typeof data === 'string' && hash(data) === record.initial,
    'INVALID_STATE 创建动作凭据损坏，请执行 doctor --check-create',
  )
  const w = parseWorkflow(cwd, record.slug, data)
  const action = w.log[0]
  requireFlow(
    action.event === 'create' &&
      w.state === 'exploring' &&
      file === actionPath(action.actionId) &&
      record.session === hash(w.ownerSession) &&
      record.project === w.projectId &&
      record.taskId === w.taskId &&
      record.creation === hash(action) &&
      Array.isArray(record.events),
    'INVALID_STATE 创建动作身份冲突',
  )
  return { w, record, data }
}
// 只共享一次观测中的预留列表和成功读取的凭据。新一轮查询和写入均重新创建读取器。
export function creationReader(cwd: string) {
  let files: string[] | undefined
  const entries = new Map<string, NonNullable<ReturnType<typeof reservation>>>()
  return {
    names: () => (files ??= names(cwd, reservations)),
    get(file: string) {
      const prior = entries.get(file)
      if (prior) return prior
      const entry = reservation(cwd, file)
      requireFlow(entry, 'STALE_REQUEST 创建预留已变化，请执行 doctor --check-create')
      entries.set(file, entry)
      return entry
    },
  }
}
export function reservedCreations(cwd: string, reader = creationReader(cwd)) {
  return reader
    .names()
    .filter((n) => n.endsWith('.json'))
    .flatMap((n) => {
      const entry = reader.get(reservations + '/' + n)
      const { w } = entry
      if (read(cwd, taskRoot(w.slug) + '/workflow.json') !== undefined) {
        const current = load(cwd, w.slug)
        if (
          current.state === 'cancelled' &&
          current.taskId === w.taskId &&
          hash(current.log[0]) === entry.record.creation
        )
          return []
      }
      return [entry]
    })
}
// 创建查重不能像展示历史那样跳过损坏记录，否则同一编号会在别处产生第二个身份。
function creationSource(cwd: string, root: string, slug?: string) {
  try {
    const raw = read(cwd, root + '/workflow.json')
    if (raw === undefined) {
      if (!managedTraces(cwd, root)) return
      throw Error('主状态缺失')
    }
    const w = parseWorkflow(cwd, slug ?? JSON.parse(raw).slug, raw)
    requireFlow(typeof w.log[0].actionId === 'string' && w.log[0].actionId, '创建编号缺失')
    return w
  } catch {
    throw Error('RECOVERY_REQUIRED 无法核实创建身份，请核对 ' + root + ' 的主状态与备份')
  }
}
// 执行在首个不可核实的依赖处停止。诊断按分区继续收集，不能把读取错误当成空目录。
function visitSources(
  cwd: string,
  visit: (w: Workflow, kind: 'active' | 'history' | 'stage', file: string) => void,
  onError?: (code: string, file: string) => void,
) {
  function check<T>(code: string, file: string, fn: () => T) {
    try {
      return fn()
    } catch (e) {
      if (!onError) throw e
      onError(code, file)
    }
  }
  for (const kind of ['active', 'history'] as const) {
    const root = kind === 'active' ? '.flow-neo/tasks' : '.flow-neo/history'
    const code = kind === 'active' ? 'WORKFLOW_INVALID' : 'HISTORY_INVALID'
    for (const name of check(code, root, () => workflowDirectories(cwd, root)) ?? []) {
      const dir = root + '/' + name
      check(code, dir + '/workflow.json', () => {
        const w = creationSource(cwd, dir, kind === 'active' ? name : undefined)
        if (w) visit(w, kind, dir + '/workflow.json')
      })
      if (kind === 'active')
        check('CREATION_INVALID', dir + '/.creating.json', () => {
          const stage = read(cwd, stagePath(name))
          if (stage !== undefined) visit(parseWorkflow(cwd, name, stage), 'stage', stagePath(name))
        })
    }
  }
}
// 查重覆盖已发布任务、历史、在途动作及旧暂存，不能按目录顺序选取同号任务。
export function creationClaims(cwd: string, id: string) {
  const claims = new Map<string, Workflow>()
  const stagedOwners = new Set<string>()
  let published: Workflow | undefined
  const add = (w: Workflow, committed = false) => {
    if (w.log[0].actionId !== id) return
    const key = w.taskId + '@' + w.slug
    requireFlow(!claims.has(key) || hash(claims.get(key)!.log[0]) === hash(w.log[0]), 'ACTION_CONFLICT 创建日志不一致')
    claims.set(key, w)
    if (committed) published = w
  }
  visitSources(cwd, (w, kind) => {
    if (kind === 'stage' && w.ownerSession) stagedOwners.add(w.ownerSession)
    if (kind === 'history' && w.log[0].actionId === id)
      requireFlow(w.state === 'archived', 'RECOVERY_REQUIRED 请先核实归档事务 ' + w.slug)
    add(w, kind !== 'stage')
  })
  const reserved = reservation(cwd, actionPath(id))
  if (reserved) add(reserved.w)
  const conflicts = [...claims.values()].map((w) => ({ slug: w.slug, taskId: w.taskId }))
  return { published, reserved, stagedOwners, conflicts, claimed: claims.size > 0 }
}
export function uniqueCreation(cwd: string, id: string) {
  const result = creationClaims(cwd, id)
  requireFlow(result.conflicts.length <= 1, 'ACTION_CONFLICT 多个创建身份 ' + json(result.conflicts))
  return result
}
function clearReservation(cwd: string, w: Workflow) {
  const file = actionPath(w.log[0].actionId)
  const prior = reservation(cwd, file)
  if (!prior) return
  requireFlow(prior.w.taskId === w.taskId && prior.w.slug === w.slug, 'ACTION_CONFLICT')
  rmSync(join(cwd, file))
}
export function pendingUnbound(cwd: string, w: Workflow) {
  return !w.ownerSession && w.state === 'exploring' && read(cwd, actionPath(w.log[0].actionId)) !== undefined
}
export function finishUnbound(cwd: string, expected: Workflow) {
  return taskLock(cwd, expected.slug, () => {
    const entry = uniqueCreation(cwd, expected.log[0].actionId).reserved
    requireFlow(entry && !entry.w.ownerSession && entry.w.taskId === expected.taskId, 'RECOVERY_REQUIRED')
    const { w, data } = entry
    const root = taskRoot(w.slug)
    const current = read(cwd, root + '/workflow.json'),
      status = read(cwd, root + '/status.md')
    requireFlow(
      current === undefined
        ? names(cwd, root).length === 0
        : current === data && (status === undefined || status === summary(w)),
      'RECOVERY_REQUIRED 请核实未绑定任务',
    )
    if (current === undefined) put(cwd, root + '/workflow.json', data)
    if (status === undefined) put(cwd, root + '/status.md', summary(w))
    clearReservation(cwd, w)
    return w
  })
}
function bySession(cwd: string, sid: string, reader: ReturnType<typeof creationReader>) {
  const matches = reservedCreations(cwd, reader).filter((e) => e.w.ownerSession === sid)
  requireFlow(matches.length <= 1, 'ACTION_CONFLICT 同会话有多次未完成创建')
  return matches[0] as (typeof matches)[number] | undefined
}

export function creationInventory(cwd: string, reader = creationReader(cwd)) {
  const remaining = reservedCreations(cwd, reader)
  const entries = remaining.map(({ w }) => ({
    slug: w.slug,
    taskId: w.taskId,
    creationId: w.log[0].actionId,
    unbound: !w.ownerSession,
    orphan: false,
  }))
  for (const slug of workflowDirectories(cwd, '.flow-neo/tasks')) {
    const raw = read(cwd, stagePath(slug))
    if (raw === undefined) continue
    const w = parseWorkflow(cwd, slug, raw)
    if (entries.some((e) => e.taskId === w.taskId && e.slug === slug)) continue
    const marker = w.ownerSession ? read(cwd, path(w.ownerSession)) : undefined
    const orphan = !marker || JSON.parse(marker).taskId !== w.taskId
    entries.push({ slug, taskId: w.taskId, creationId: w.log[0].actionId, unbound: !w.ownerSession, orphan })
  }
  return entries
}
// 取消可能在写完终态后退出。只有可证实的同一创建才允许被后续创建替换。
function journal(cwd: string, sid: string, reader = creationReader(cwd)) {
  const raw = read(cwd, path(sid))
  if (raw === undefined) {
    const entry = bySession(cwd, sid, reader)
    return entry && json(entry.record)
  }
  try {
    const r = JSON.parse(raw)
    const w = load(cwd, r.slug)
    if (
      w.state === 'cancelled' &&
      w.ownerSession === sid &&
      w.bindingEpoch === 1 &&
      r.workspace === location(cwd) &&
      r.session === hash(sid) &&
      r.project === w.projectId &&
      r.taskId === w.taskId &&
      r.creation === hash(w.log[0])
    )
      return
  } catch {
    // 保留未发布或无法核实的凭据，交由预览校验。
  }
  return raw
}
export const creating = (cwd: string, sid: string, reader = creationReader(cwd)) =>
  journal(cwd, sid, reader) !== undefined

// 已入队的任务停写仍参与写前检查。收尾前不把后到事件合并进原创建快照。
export function awaitingCreation(cwd: string, w: Workflow) {
  if (!w.ownerSession || w.state !== 'exploring') return false
  const raw = journal(cwd, w.ownerSession)
  return raw !== undefined && JSON.parse(raw)?.taskId === w.taskId
}

// 短期创建凭据只存身份和原事件摘要，不存提示词或授权。最后一份承接凭据提交后才清理。
export function publishCreation(cwd: string, w: Workflow, view: Waiting, save: () => void) {
  const sid = w.ownerSession
  const prior = sid ? read(cwd, bindingFile(sid)) : undefined
  const initial = json(w)
  const record = {
    workspace: location(cwd),
    session: hash(sid),
    project: w.projectId,
    taskId: w.taskId,
    slug: w.slug,
    creation: hash(w.log[0]),
    initial: hash(initial),
    prior: hash(prior ?? null),
    events: view?.events.map((e) => ({ ref: e.ref, digest: hash(e) })) ?? [],
  }
  // 第一份原子记录先于任务目录，崩溃后仍可按动作编号找到原始身份。
  const file = actionPath(w.log[0].actionId)
  requireFlow(read(cwd, file) === undefined, 'ACTION_CONFLICT')
  put(cwd, file, json({ record, data: initial }))
  mkdirSync(join(cwd, '.flow-neo/tasks'), { recursive: true })
  mkdirSync(join(cwd, taskRoot(w.slug)))
  if (sid) {
    put(cwd, stagePath(w.slug), initial)
    put(cwd, path(sid), json(record))
  }
  save()
  if (sid) {
    rmSync(join(cwd, stagePath(w.slug)), { force: true })
    bindIndex(cwd, w)
    completeInheritance(cwd, w, view)
    rmSync(join(cwd, path(sid)), { force: true })
  }
  clearReservation(cwd, w)
}

export function creationPreview(
  cwd: string,
  sid: string,
  view: Waiting = constraints(cwd, sid),
  reader = creationReader(cwd),
) {
  const raw = journal(cwd, sid, reader)
  // 旧版本只凭日志和待承接事件的交集识别，不能仅凭同名或索引缺失认领。
  const legacy = raw === undefined && view ? claimedTask(cwd, sid, view) : undefined
  if (!legacy && raw === undefined) return
  const record = raw === undefined ? undefined : JSON.parse(raw)
  if (raw !== undefined)
    requireFlow(
      record?.workspace === location(cwd) && record.session === hash(sid) && Array.isArray(record.events),
      'INVALID_STATE 创建凭据异常',
    )
  const slug: string = legacy?.slug ?? record.slug
  const root = taskRoot(slug)
  const entry = record ? bySession(cwd, sid, reader) : undefined
  if (entry) requireFlow(hash(entry.record) === hash(record), 'INVALID_STATE 创建凭据冲突')
  const staged = record ? read(cwd, stagePath(slug)) : undefined
  const source = staged ?? (read(cwd, path(sid)) === undefined ? entry?.data : undefined)
  const workflowSaved = !!legacy || read(cwd, root + '/workflow.json') !== undefined
  if (staged !== undefined) requireFlow(hash(staged) === record.initial, 'INVALID_STATE 暂存摘要不匹配')
  if (!workflowSaved)
    requireFlow(
      source !== undefined && names(cwd, root).every((n) => n === '.creating.json'),
      'INVALID_STATE 原始暂存无法核实',
    )
  const w = legacy ?? (workflowSaved ? load(cwd, slug) : parseWorkflow(cwd, slug, source!))
  const binding = read(cwd, bindingFile(sid)),
    bound = matches(cwd, w, sid)
  const status = read(cwd, root + '/status.md')
  const action = w.log[0]
  const refs = new Set(
    w.log
      .slice(1)
      .filter((e) => ['stop', 'require-design'].includes(e.fingerprint))
      .map((e) => e.actionId),
  )
  const pending = view?.events.filter((e) => refs.has(e.ref)) ?? []
  if (record) {
    requireFlow(
      w.taskId === record.taskId && w.projectId === record.project && hash(action) === record.creation,
      'INVALID_STATE 创建身份冲突',
    )
    for (const { ref, digest } of record.events) {
      requireFlow(/^[a-f0-9]{64}$/.test(ref) && /^[a-f0-9]{64}$/.test(digest), 'INVALID_STATE 创建事件异常')
      const event = pending.find((e) => e.ref === ref)
      requireFlow(
        refs.has(ref) && (event ? hash(event) === digest : settledBy(cwd, w, ref, digest)),
        'INVALID_STATE 原承接事件缺失或变化',
      )
    }
  }
  const { conflicts } = creationClaims(cwd, action.actionId)
  const gaps = [
    ...(!workflowSaved ? ['workflow'] : []),
    ...(status === undefined ? ['summary'] : []),
    ...(!bound ? ['binding'] : []),
    ...(pending.length ? ['receipts'] : []),
    ...(record ? ['cleanup'] : []),
  ]
  const onlyCreation = w.log.slice(1).every((e) => refs.has(e.actionId))
  const original =
    w.ownerSession === sid &&
    w.bindingEpoch === 1 &&
    action.event === 'create' &&
    w.state === 'exploring' &&
    onlyCreation
  const allowedIndex =
    bound || ((record ? record.prior === hash(binding ?? null) : binding === undefined) && canSwitch(cwd, sid, slug))
  const stops = stopStatus(cwd, w)
  const recoverable =
    original &&
    conflicts.length === 1 &&
    (!record ||
      (record.initial === hash(json(w)) &&
        record.events.length === refs.size &&
        new Set(record.events.map((e: { ref: string }) => e.ref)).size === refs.size)) &&
    (workflowSaved || (!bound && record.prior === hash(binding ?? null))) &&
    allowedIndex &&
    !sessionPending(cwd, sid) &&
    !sessionPending(cwd, sid, w) &&
    (status === undefined || status === summary(w))
  const digest = hash([
    location(cwd),
    sid,
    raw,
    w,
    workflowSaved,
    staged,
    binding,
    status,
    view?.digest,
    stops.digest,
    conflicts,
    !!entry,
    recoverable,
  ])
  return {
    slug,
    taskId: w.taskId,
    creationId: action.actionId,
    creationFingerprint: action.fingerprint,
    originalRefs: record ? (record.events.map((e: { ref: string }) => e.ref) as string[]) : pending.map((e) => e.ref),
    state: 'incomplete',
    phase:
      conflicts.length > 1
        ? 'conflict'
        : !workflowSaved
          ? 'reserved'
          : gaps.length === 1 && gaps[0] === 'cleanup'
            ? 'cleanup'
            : 'published',
    conflicts: conflicts.length > 1 ? conflicts : [],
    sourceDigest: !workflowSaved ? hash(source) : undefined,
    gaps,
    workflowSaved,
    pendingStop: stops.pending,
    stageDigest: staged === undefined ? undefined : hash(staged),
    bindingSaved: bound,
    recoverable,
    digest,
    nextAction: recoverable
      ? '请在独立终端核对 task recover-create ' + slug + ' --session ' + sid
      : 'RECOVERY_REQUIRED 请核对创建记录、原绑定和待处理停写',
  }
}

// 外层已持有项目锁和会话锁。在任务锁内重新比较整份预览。
export function finishCreation(cwd: string, sid: string, slug: string, digest: string) {
  return taskLock(cwd, slug, () => {
    const view = constraints(cwd, sid)
    const preview = creationPreview(cwd, sid, view)
    requireFlow(preview && preview.slug === slug && preview.digest === digest, 'STALE_REQUEST 创建现场变化')
    requireFlow(preview.recoverable, 'RECOVERY_REQUIRED 无法确认原创建')
    const root = taskRoot(slug)
    const stage = root + '/.creating.json'
    if (!preview.workflowSaved) {
      const data = read(cwd, stage) ?? reservation(cwd, actionPath(preview.creationId))?.data
      requireFlow(
        data !== undefined && hash(data) === preview.sourceDigest && read(cwd, root + '/workflow.json') === undefined,
        'STALE_REQUEST 原始暂存已变化',
      )
      put(cwd, root + '/workflow.json', data)
    }
    const w = load(cwd, slug)
    if (preview.gaps.includes('summary')) put(cwd, taskRoot(slug) + '/status.md', summary(w))
    if (preview.stageDigest) {
      const data = read(cwd, stage)
      requireFlow(data !== undefined && hash(data) === preview.stageDigest, 'STALE_REQUEST 原始暂存已变化')
      rmSync(join(cwd, stage))
    }
    if (!preview.bindingSaved) bindIndex(cwd, w)
    completeInheritance(cwd, w, view, preview.originalRefs)
    rmSync(join(cwd, path(sid)), { force: true })
    clearReservation(cwd, w)
    return {
      slug,
      taskId: w.taskId,
      completed: preview.gaps,
      remaining: constraints(cwd, sid)?.events.length ?? 0,
      nextAction: '已完成原创建，请重新查询。未批准、恢复或开工。',
    }
  })
}
export function recoverCreation(cwd: string, sid: string, slug: string, digest: string) {
  return projectLock(cwd, () => constraintLock(cwd, sid, () => finishCreation(cwd, sid, slug, digest)))
}

// 没有名称及动作号时仅检查公共依赖。特定动作的冲突仍由 uniqueCreation 在锁内判定。
export function checkCreation(cwd: string, sid: string | null, reader = creationReader(cwd)) {
  const issues: { code: string; path: string; impact: string; incomplete: boolean }[] = []
  const problem = (code: string, path: string, impact = '新建及重试', incomplete = true) => {
    issues.push({ code, path, impact, incomplete })
  }
  function check<T>(code: string, file: string, fn: () => T, impact?: string) {
    try {
      return fn()
    } catch {
      problem(code, file, impact)
    }
  }
  const runtime = '.flow-neo/runtime/'
  check('INVALID_CONFIG', '.flow-neo/config/plugin.config.json', () => checkedConfig(cwd))
  check('INVALID_PROJECT', runtime + 'project-id', () => {
    if (read(cwd, runtime + 'project-id') !== undefined) projectId(cwd)
  })
  const actions = new Map<string, { identity: string; file: string }>()
  const identities = new Map<string, { identity: string; w: Workflow }>()
  const stagedOwners = new Set<string>()
  const register = (w: Workflow, file: string) => {
    const id = w.log[0].actionId
    const identity = hash([w.slug, w.taskId, w.log[0]])
    const prior = actions.get(id)
    if (
      (prior && prior.identity !== identity) ||
      (identities.has(w.taskId) && identities.get(w.taskId)?.identity !== identity)
    ) {
      if (prior) problem('ACTION_CONFLICT', prior.file, '同号重试')
      problem('ACTION_CONFLICT', file, '同号重试')
    }
    actions.set(id, { identity, file })
    identities.set(w.taskId, { identity, w })
  }
  visitSources(
    cwd,
    (w, kind, file) => {
      register(w, file)
      if (kind === 'stage') {
        if (w.ownerSession) stagedOwners.add(w.ownerSession)
        const marker = w.ownerSession && read(cwd, path(w.ownerSession))
        const reserved = reservation(cwd, actionPath(w.log[0].actionId))
        if (marker ? JSON.parse(marker)?.taskId !== w.taskId : reserved?.w.taskId !== w.taskId)
          problem('ORPHAN_STAGE', file, '原创建恢复')
      }
      if ((kind === 'history' && w.state !== 'archived') || w.state === 'archiving')
        problem('RECOVERY_REQUIRED', file, '归档恢复及同号重试', false)
    },
    problem,
  )
  for (const name of check('CREATION_INVALID', reservations, reader.names) ?? []) {
    if (!name.endsWith('.json')) continue
    const file = reservations + '/' + name
    check('CREATION_INVALID', file, () => {
      const entry = reader.get(file)
      register(entry.w, file)
    })
  }
  for (const name of check('ARCHIVE_INVALID', runtime, () => names(cwd, '.flow-neo/runtime')) ?? []) {
    if (!/^archive-.+\.json$/.test(name)) continue
    const file = runtime + name
    check('ARCHIVE_INVALID', file, () => {
      const tx = JSON.parse(read(cwd, file) ?? 'null')
      const w = identities.get(tx?.taskId)?.w
      requireFlow(
        w &&
          w.slug === name.slice(8, -5) &&
          tx.id &&
          tx.target &&
          (!w.archive || (w.archive.id === tx.id && w.archive.target === tx.target)),
        'INVALID_STATE',
      )
      problem('RECOVERY_REQUIRED', file, '同名分配及归档恢复', false)
    })
  }
  const markers = runtime + 'creating'
  for (const name of check('CREATION_INVALID', markers, () => names(cwd, markers)) ?? []) {
    if (!name.endsWith('.json')) continue
    const file = markers + '/' + name
    check(
      'CREATION_INVALID',
      file,
      () => {
        const r = JSON.parse(read(cwd, file) ?? 'null')
        const w = identities.get(r?.taskId)?.w
        requireFlow(
          r?.workspace === location(cwd) &&
            r.session + '.json' === name &&
            Array.isArray(r.events) &&
            w &&
            w.slug === r.slug &&
            w.projectId === r.project &&
            hash(w.ownerSession) === r.session &&
            hash(w.log[0]) === r.creation,
          'INVALID_STATE',
        )
      },
      '原会话新建及恢复',
    )
  }
  check('SESSION_STOP_INVALID', runtime + 'session-stops', () => {
    if (sessionPending(cwd, sid)) problem('STOP_PENDING', runtime + 'session-stops', '本会话新建', false)
  })
  if (sid) {
    const index = bindingFile(sid)
    check(
      'BINDING_INVALID',
      index,
      () => {
        const active = readBinding(cwd, sid)
        requireFlow(active || read(cwd, index) === undefined, 'INVALID_STATE')
        if (active) requireFlow(matches(cwd, load(cwd, active), sid), 'INVALID_STATE')
        try {
          if (!canSwitch(cwd, sid)) problem('BINDING_CONFLICT', index, '本会话新建', false)
        } catch (e) {
          const code = e instanceof Error && e.message.split(' ')[0]
          if (
            code &&
            ['BINDING_CONFLICT', 'RECONCILE_REQUIRED', 'RECOVERY_REQUIRED', 'UNASSIGNED_RESULT'].includes(code)
          )
            problem(code, index, '本会话新建', false)
          else throw e
        }
      },
      '本会话新建',
    )
    check('CREATION_INVALID', path(sid), () => {
      if (creating(cwd, sid, reader) || stagedOwners.has(sid)) {
        creationPreview(cwd, sid, undefined, reader)
        problem('RECOVERY_REQUIRED', path(sid), '本会话新建，请先核对原创建', false)
      }
    })
    check('SESSION_CONSTRAINT_INVALID', designMarkerPath(sid), () => designMarker(cwd, sid))
    check('SESSION_CONSTRAINT_INVALID', runtime + 'constraints/' + hash(sid), () => {
      const view = constraints(cwd, sid)
      if (view) {
        try {
          requireUnclaimed(cwd, sid, view)
        } catch (e) {
          if (e instanceof Error && e.message.startsWith('RECOVERY_REQUIRED'))
            problem('RECOVERY_REQUIRED', path(sid), '原创建尚未收尾', false)
          else throw e
        }
      }
    })
  }
  const failed = [...new Set(issues.filter((i) => i.incomplete).map((i) => i.code))]
  const nextAction = issues.length
    ? '按影响范围核对列出的原件和备份，涉及会话请执行 doctor --session SID。禁止删除记录。'
    : '仅检查公共依赖，名称、动作编号及参数仍须在执行时重新核验。'
  return {
    creationHealth: {
      checked: ['active', 'history', 'creation', 'shared', ...(sid ? ['session'] : [])],
      blocked: !!issues.length,
      issues,
      nextAction,
    },
    ...(failed.length ? { partial: true, recovery: { failed, writeBlocked: true, nextAction } } : {}),
  }
}
