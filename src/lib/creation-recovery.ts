import { realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { constraints, constraintLock, completeInheritance, claimedTask, settledBy } from './session-constraints.ts'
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
  parseWorkflow,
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
// 取消可能在写完终态后退出。只有可证实的同一创建才允许被后续创建替换。
function journal(cwd: string, sid: string) {
  const raw = read(cwd, path(sid))
  if (raw === undefined) return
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
export const creating = (cwd: string, sid: string) => journal(cwd, sid) !== undefined

// 已入队的任务停写仍参与写前检查。收尾前不把后到事件合并进原创建快照。
export function awaitingCreation(cwd: string, w: Workflow) {
  if (!w.ownerSession || w.state !== 'exploring') return false
  const raw = read(cwd, path(w.ownerSession))
  return raw !== undefined && JSON.parse(raw)?.taskId === w.taskId
}

// 短期创建凭据只存身份和原事件摘要，不存提示词或授权。最后一份承接凭据提交后才清理。
export function publishCreation(cwd: string, w: Workflow, view: Waiting, save: () => void) {
  const sid = w.ownerSession
  if (!sid) return save()
  const file = path(sid)
  const prior = read(cwd, bindingFile(sid))
  const stage = taskRoot(w.slug) + '/.creating.json'
  const initial = json(w)
  put(cwd, stage, initial)
  put(
    cwd,
    file,
    json({
      workspace: location(cwd),
      session: hash(sid),
      project: w.projectId,
      taskId: w.taskId,
      slug: w.slug,
      creation: hash(w.log[0]),
      initial: hash(initial),
      prior: hash(prior ?? null),
      events: view?.events.map((e) => ({ ref: e.ref, digest: hash(e) })) ?? [],
    }),
  )
  save()
  rmSync(join(cwd, stage), { force: true })
  bindIndex(cwd, w)
  completeInheritance(cwd, w, view)
  rmSync(join(cwd, file), { force: true })
}

export function creationPreview(cwd: string, sid: string, view: Waiting = constraints(cwd, sid)) {
  const raw = journal(cwd, sid)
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
  const staged = record ? read(cwd, root + '/.creating.json') : undefined
  const workflowSaved = !!legacy || read(cwd, root + '/workflow.json') !== undefined
  if (staged !== undefined) requireFlow(hash(staged) === record.initial, 'INVALID_STATE 暂存摘要不匹配')
  if (!workflowSaved)
    requireFlow(staged !== undefined && names(cwd, root).length === 1, 'INVALID_STATE 原始暂存无法核实')
  const w = legacy ?? (workflowSaved ? load(cwd, slug) : parseWorkflow(cwd, slug, staged!))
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
    recoverable,
  ])
  return {
    slug,
    taskId: w.taskId,
    creationId: action.actionId,
    creationFingerprint: action.fingerprint,
    originalRefs: record ? (record.events.map((e: { ref: string }) => e.ref) as string[]) : pending.map((e) => e.ref),
    state: 'incomplete',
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
      const data = read(cwd, stage)
      requireFlow(
        data !== undefined && hash(data) === preview.stageDigest && read(cwd, root + '/workflow.json') === undefined,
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
