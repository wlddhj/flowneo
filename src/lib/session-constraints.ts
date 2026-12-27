import { realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import {
  hash,
  inputLock,
  json,
  workflowDirectories,
  names,
  projectId,
  projectLock,
  put,
  read,
  load,
} from './workflow-store.ts'
import { requireFlow, type Workflow } from './workflow.ts'

// 尚无可归属任务时，限制仅属于当前工作区的这一个会话。不能用工作区副本领取。
const root = (sid: string) => '.flow-neo/runtime/constraints/' + hash(sid)
const workspace = (cwd: string) => hash(realpathSync(cwd))
const pending = (sid: string, ref: string) => root(sid) + '/pending/' + ref + '.json'
const receipt = (sid: string, ref: string) => root(sid) + '/receipts/' + ref + '.json'
export const constraintLock = <T>(cwd: string, sid: string, fn: () => T) => inputLock(cwd, 'constraints:' + sid, fn)
// 早期入口在尚无任务时仅写入 { design: true }。异常原件不得被一次新建消费。
export const designMarkerPath = (sid: string) => '.flow-neo/runtime/input-' + hash(sid) + '.json'
export function designMarker(cwd: string, sid: string) {
  const path = designMarkerPath(sid)
  const raw = read(cwd, path)
  if (raw === undefined) return
  const error = 'INVALID_STATE 先审标记损坏，请核对 ' + path
  let value
  try {
    value = JSON.parse(raw)
  } catch {
    throw Error(error)
  }
  requireFlow(value?.design === true, error)
  return { path, raw }
}
export function managedProject(cwd: string) {
  return ['runtime/project-id', 'config/plugin.config.json', 'install/runtime.json'].some(
    (path) => read(cwd, '.flow-neo/' + path) !== undefined,
  )
}
interface Constraint {
  schema: 1
  workspace: string
  project?: string
  session: string
  ref: string
  level: NonNullable<Workflow['stopLevel']>
  draftFrozen: boolean
  requireDesign: boolean
  at: string
}
function identity(cwd: string) {
  return read(cwd, '.flow-neo/runtime/project-id') === undefined ? undefined : projectId(cwd)
}
// 独立核对凭据也是重投依据。即便主投递回执缺失，也不能把已解除的旧限制交给新绑定。
export function constraintOutcome(cwd: string, sid: string, ref: string) {
  const raw = read(cwd, receipt(sid, ref))
  if (raw === undefined) return false
  const item = JSON.parse(raw)
  requireFlow(
    item?.event?.ref === ref &&
      item.event.session === hash(sid) &&
      item.event.workspace === workspace(cwd) &&
      (item.event.project === undefined || item.event.project === identity(cwd)) &&
      (item.source === 'local_interactive'
        ? /^[a-f0-9]{64}$/.test(item.digest)
        : item.taskId && item.project === identity(cwd) && item.creation && Number.isSafeInteger(item.epoch)),
    'INVALID_STATE 限制处理凭据异常',
  )
  return item.source === 'local_interactive' ? 'SESSION_CONSTRAINT_RELEASED' : 'SESSION_CONSTRAINT_INHERITED'
}
// 调用者持有会话短锁。可靠重投不能重新激活已解除或已经由任务承担的事件。
export function retainConstraint(
  cwd: string,
  sid: string,
  ref: string,
  level: Constraint['level'],
  requireDesign: boolean,
  draftFrozen: boolean,
) {
  requireFlow(managedProject(cwd) && /^[a-f0-9]{64}$/.test(ref), 'INVALID_PROJECT 未启用项目')
  if (read(cwd, receipt(sid, ref)) !== undefined) return false
  if (read(cwd, pending(sid, ref)) === undefined) {
    const item: Constraint = {
      schema: 1,
      workspace: workspace(cwd),
      project: identity(cwd),
      session: hash(sid),
      ref,
      level,
      requireDesign,
      draftFrozen,
      at: new Date().toISOString(),
    }
    put(cwd, pending(sid, ref), json(item))
  } else {
    // 主回执丢失后的重投，只有完整且内容一致的原记录才能作为登记成功的依据。
    const prior = constraints(cwd, sid)?.events.find((event) => event.ref === ref)
    requireFlow(
      prior && prior.level === level && prior.requireDesign === requireDesign && prior.draftFrozen === draftFrozen,
      'INVALID_STATE 停写记录不一致',
    )
  }
  return true
}

export function constraints(cwd: string, sid: string | null) {
  if (!sid) return
  const files = names(cwd, root(sid) + '/pending').filter((n) => n.endsWith('.json'))
  if (!files.length) return
  const project = identity(cwd),
    base = workspace(cwd)
  const events: Constraint[] = []
  for (const file of files) {
    const raw = read(cwd, root(sid) + '/pending/' + file)
    if (raw === undefined) continue
    const e: Constraint = JSON.parse(raw)
    requireFlow(
      e?.schema === 1 &&
        e.workspace === base &&
        (e.project === undefined || e.project === project) &&
        e.session === hash(sid) &&
        /^[a-f0-9]{64}$/.test(e.ref) &&
        file === e.ref + '.json' &&
        ['all-files', 'development', 'design'].includes(e.level) &&
        typeof e.draftFrozen === 'boolean' &&
        typeof e.requireDesign === 'boolean' &&
        typeof e.at === 'string',
      'INVALID_STATE 未关联限制，请核对原项目和会话',
    )
    // 凭据已经提交但清理未完成，重启时不再领取。损坏凭据不能作为解除依据。
    const settled = read(cwd, receipt(sid, e.ref))
    if (settled !== undefined) {
      requireFlow(
        hash(JSON.parse(settled)?.event) === hash(e) && constraintOutcome(cwd, sid, e.ref),
        'INVALID_STATE 限制处理凭据异常',
      )
      continue
    }
    events.push(e)
  }
  if (!events.length) return
  const level = events.some((e) => e.level === 'all-files')
    ? 'all-files'
    : events.some((e) => e.level === 'development')
      ? 'development'
      : 'design'
  return {
    events,
    level,
    requireDesign: events.some((e) => e.requireDesign || e.level === 'design'),
    draftFrozen: level === 'all-files' || events.some((e) => e.draftFrozen),
    digest: hash([base, project, events]),
  }
}

type Preview = NonNullable<ReturnType<typeof constraints>>
// 创建进程可能在主状态落盘后、绑定或凭据写入前退出。只允许重放原创建动作来收尾。
export function claimedTask(cwd: string, sid: string, view: Preview) {
  let found: Workflow | undefined
  const refs = new Set(view.events.map((e) => e.ref))
  for (const slug of workflowDirectories(cwd, '.flow-neo/tasks')) {
    let w
    try {
      w = load(cwd, slug)
    } catch (e) {
      if (String(e).includes('MIGRATION_REQUIRED')) continue
      throw e
    }
    if (w.state !== 'cancelled' && w.ownerSession === sid && w.log.some((item) => refs.has(item.actionId))) {
      requireFlow(!found, 'RECOVERY_REQUIRED 多个任务命中原事件')
      found = w
    }
  }
  return found
}
export function requireUnclaimed(cwd: string, sid: string, view: Preview) {
  const found = claimedTask(cwd, sid, view)
  requireFlow(!found, 'RECOVERY_REQUIRED 请用原创建参数重试或核对 task recover-create ' + found?.slug)
}
export function settledBy(cwd: string, w: Workflow, ref: string, digest: string) {
  const raw = read(cwd, receipt(w.ownerSession!, ref))
  if (!raw) return false
  const stored = JSON.parse(raw)
  return (
    stored.taskId === w.taskId &&
    stored.project === w.projectId &&
    stored.epoch === w.bindingEpoch &&
    stored.creation === w.log[0].actionId &&
    hash(stored.event) === digest
  )
}
function settle(cwd: string, sid: string, e: Constraint, result: object) {
  const path = receipt(sid, e.ref)
  if (read(cwd, path) === undefined) put(cwd, path, json({ event: e, at: new Date().toISOString(), ...result }))
  rmSync(join(cwd, pending(sid, e.ref)), { force: true })
}
// 工作流先于绑定和处理凭据落盘。重试仅收尾该创建动作已经记入日志的事件。
export function completeInheritance(cwd: string, w: Workflow, view?: Preview, original?: string[]) {
  const sid = w.ownerSession
  if (!sid) return
  // 凭据提交后可能只剩旧文件清理，不能再次承接，也不得处理后来新增的限制。
  for (const ref of original ?? []) {
    const raw = read(cwd, pending(sid, ref))
    if (raw !== undefined && settledBy(cwd, w, ref, hash(JSON.parse(raw))))
      rmSync(join(cwd, pending(sid, ref)), { force: true })
  }
  if (!view) return
  const refs = new Set(
    w.log.filter((e) => e.fingerprint === 'stop' || e.fingerprint === 'require-design').map((e) => e.actionId),
  )
  for (const e of view.events)
    if (refs.has(e.ref) && (!original || original.includes(e.ref)))
      settle(cwd, sid, e, {
        taskId: w.taskId,
        epoch: w.bindingEpoch,
        creation: w.log[0].actionId,
        project: w.projectId,
      })
}

export function releaseConstraint(cwd: string, sid: string, digest: string, ref: string) {
  return projectLock(cwd, () =>
    constraintLock(cwd, sid, () => {
      const view = constraints(cwd, sid)
      requireFlow(view && view.digest === digest, 'STALE_REQUEST 未关联限制已变化')
      requireUnclaimed(cwd, sid, view)
      const event = view.events.find((e) => e.ref === ref)
      requireFlow(event, 'INVALID_ARGUMENT 请逐项核对未关联限制')
      settle(cwd, sid, event, { source: 'local_interactive', digest })
      return {
        released: ref,
        remaining: constraints(cwd, sid)?.events.length ?? 0,
        nextAction: '仅处理选中记录，请重新查询。没有批准、恢复或开工。',
      }
    }),
  )
}
