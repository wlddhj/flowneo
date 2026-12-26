import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { overlaps, drift, tree } from './design.ts'
import { pendingEvidence } from './observations.ts'
import { done, record, requireFlow, type Workflow } from './workflow.ts'
import {
  bindingFile,
  hash,
  json,
  load,
  matches,
  names,
  operationCode,
  projectId,
  projectLock,
  put,
  read,
  taskLock,
} from './workflow-store.ts'

const stopDir = (w: Workflow) => '.flow-neo/runtime/stops/' + w.taskId

// 输入先落一个只能收紧权限的事件。暂停提交和记录清理允许在下一次获取任务锁时完成。
export function queueStop(
  cwd: string,
  w: Workflow,
  sid: string,
  ref: string,
  level: Workflow['stopLevel'] = 'development',
) {
  requireFlow(matches(cwd, w, sid), 'BINDING_CONFLICT')
  if (done(w) || w.log.some((e) => e.actionId === ref)) return false
  saveStop(cwd, w, ref, level)
  return true
}
function saveStop(cwd: string, w: Workflow, ref: string, level?: Workflow['stopLevel']) {
  const event = { taskId: w.taskId, projectId: w.projectId, epoch: w.bindingEpoch, ref, level }
  put(cwd, stopDir(w) + '/' + hash(ref) + '.json', json(event))
}

const pendingDir = '.flow-neo/runtime/session-stops'
interface StopEntry {
  project: string
  session: string
  ref: string
  level?: Workflow['stopLevel']
  targetDigest?: string
  candidates: { slug: string; taskId: string; epoch: number }[]
  invalid: string[]
}
function candidates(cwd: string, sid: string, targetDigest?: string) {
  const candidates: StopEntry['candidates'] = []
  const invalid: string[] = []
  for (const slug of names(cwd, '.flow-neo/tasks')) {
    try {
      const w = load(cwd, slug)
      if (w.ownerSession === sid && !done(w) && (!targetDigest || hash(operationCode(w)) === targetDigest))
        candidates.push({ slug, taskId: w.taskId, epoch: w.bindingEpoch })
    } catch (e) {
      if (!String(e).includes('MIGRATION_REQUIRED')) invalid.push(slug)
    }
  }
  return { candidates, invalid }
}
export function queueSessionStop(
  cwd: string,
  sid: string,
  ref: string,
  level: Workflow['stopLevel'] = 'development',
  request?: string,
) {
  const targetDigest = request && hash(request)
  const found = candidates(cwd, sid, targetDigest)
  if (request && !found.candidates.length && !found.invalid.length) return false
  if (!found.candidates.length && !found.invalid.length && !read(cwd, bindingFile(sid))) return false
  const event: StopEntry = { project: projectId(cwd), session: hash(sid), ref, level, targetDigest, ...found }
  put(cwd, pendingDir + '/' + ref + '.json', json(event))
  return true
}
function sessionEntries(cwd: string) {
  return names(cwd, pendingDir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((file) => {
      const raw = read(cwd, pendingDir + '/' + file)
      if (!raw) return []
      const e: StopEntry = JSON.parse(raw)
      requireFlow(
        e.project === projectId(cwd) &&
          /^[0-9a-f]{64}$/.test(e.ref) &&
          file === e.ref + '.json' &&
          /^[0-9a-f]{64}$/.test(e.session) &&
          (e.targetDigest === undefined || /^[0-9a-f]{64}$/.test(e.targetDigest)) &&
          (e.level === undefined || ['development', 'design', 'all-files'].includes(e.level)) &&
          Array.isArray(e.candidates) &&
          Array.isArray(e.invalid),
        'INVALID_STATE 会话停写',
      )
      return [e]
    })
}
export function sessionPending(cwd: string, sid: string | null, w?: Workflow) {
  return sessionEntries(cwd).some(
    (e) =>
      (sid && e.session === hash(sid) && (!w || !e.targetDigest)) ||
      (w && (e.candidates.some((c) => c.taskId === w.taskId) || e.invalid.includes(w.slug))),
  )
}
export function stopPreview(cwd: string, sid: string) {
  const pending = sessionEntries(cwd).filter((e) => e.session === hash(sid))
  if (!pending.length) return
  const entries = candidates(cwd, sid)
  // 带号停写仅匹配登记时的身份。受损候选修复后必须再次核对原编号。
  const applies = (e: StopEntry, w: Workflow) =>
    !e.targetDigest ||
    e.candidates.some((c) => c.taskId === w.taskId) ||
    (e.invalid.includes(w.slug) && hash(operationCode(w)) === e.targetDigest)
  const ids = new Set(pending.flatMap((e) => e.candidates.map((c) => c.taskId)))
  const targets = entries.candidates.flatMap((c) => {
    const w = load(cwd, c.slug)
    const events = pending.filter((e) => applies(e, w))
    if (!events.length) return []
    ids.delete(w.taskId)
    const paths = (w.design ?? w.prior)?.scope ?? []
    let treeDigest
    try {
      treeDigest = hash(tree(cwd, paths))
    } catch {
      entries.invalid.push(c.slug)
    }
    return {
      ...c,
      refs: events.map((e) => e.ref),
      seq: w.seq,
      state: w.state,
      holds: w.holds,
      paths,
      treeDigest,
      pending: pendingEvidence(cwd, w),
    }
  })
  // 核对前用户可能已取消候选。保留终态，不要求重新激活。
  for (const entry of pending)
    for (const c of entry.candidates) {
      if (!ids.has(c.taskId)) continue
      try {
        const w = load(cwd, c.slug)
        if (w.taskId === c.taskId && done(w)) ids.delete(c.taskId)
      } catch {
        /* 缺失仍保留限制 */
      }
    }
  const data = {
    pending,
    targets,
    invalid: entries.invalid,
    missing: [...ids],
    binding: read(cwd, bindingFile(sid)),
  }
  return { ...data, digest: hash(data) }
}

// 只把临时限制转为正式暂停。全部目标登记完毕前不解除任何共享限制。
export function reconcileStop(cwd: string, sid: string, digest: string, target: string) {
  return projectLock(cwd, () => {
    const view = stopPreview(cwd, sid)
    requireFlow(view && digest === view.digest, 'STALE_REQUEST 停写候选变化')
    requireFlow(!view.missing.length && !view.invalid.length, 'RECOVERY_REQUIRED 请先核实异常候选')
    const selected = view.targets.filter((t) => target === '*' || t.slug === target)
    requireFlow(selected.length || target === '*', 'INVALID_ARGUMENT 未找到候选')
    requireFlow(
      view.pending.every(
        (e) =>
          !e.targetDigest ||
          !view.targets.some((t) => t.refs.includes(e.ref)) ||
          selected.some((t) => t.refs.includes(e.ref)),
      ),
      'INVALID_ARGUMENT 需核对带号暂停的目标',
    )
    for (const t of selected)
      taskLock(cwd, t.slug, () => {
        const w = load(cwd, t.slug)
        requireFlow(w.ownerSession === sid && w.taskId === t.taskId && w.seq === t.seq, 'STALE_REQUEST')
        for (const event of view.pending) if (t.refs.includes(event.ref)) saveStop(cwd, w, event.ref, event.level)
      })
    requireFlow(stopPreview(cwd, sid)?.digest === digest, 'STALE_REQUEST 请重新核对')
    for (const event of view.pending) {
      put(
        cwd,
        '.flow-neo/runtime/stop-receipts/' + event.ref + '.json',
        json({ event, target, digest, source: 'local_interactive', at: new Date().toISOString() }),
      )
      rmSync(join(cwd, pendingDir, event.ref + '.json'))
    }
    return { paused: selected.map((t) => t.slug), nextAction: '查询任务状态，核实暂停和绑定后再单独恢复' }
  })
}
function stops(cwd: string, w: Workflow) {
  return names(cwd, stopDir(w)).filter((f) => f.endsWith('.json'))
}
export function stopping(cwd: string, w: Workflow) {
  return stops(cwd, w).length > 0 || sessionPending(cwd, w.ownerSession, w)
}
export function drainStops(cwd: string, w: Workflow) {
  const paths: string[] = []
  for (const file of stops(cwd, w)) {
    const path = stopDir(w) + '/' + file
    const raw = read(cwd, path)
    if (!raw) throw Error('INVALID_STATE 停写记录')
    const item = JSON.parse(raw)
    requireFlow(
      item.taskId === w.taskId &&
        item.projectId === w.projectId &&
        item.epoch <= w.bindingEpoch &&
        typeof item.ref === 'string' &&
        file === hash(item.ref) + '.json',
      'INVALID_STATE 停写记录',
    )
    if (!done(w) && !w.log.some((e) => e.actionId === item.ref)) {
      if (!w.holds.includes('paused')) w.holds.push('paused')
      requireFlow(
        item.level === undefined || ['all-files', 'development', 'design'].includes(item.level),
        'INVALID_STATE 停写层级',
      )
      if (item.level && (item.level === 'all-files' || (w.stopLevel !== 'all-files' && w.stopLevel !== 'design')))
        w.stopLevel = item.level
      record(w, { actionId: item.ref, fingerprint: 'stop' }, 'pause', w.state, '用户请求停写', {
        source: w.context === 'simulation' ? 'simulation' : 'host_input',
        ref: item.ref,
      })
    }
    paths.push(path)
  }
  return () => {
    for (const path of paths) rmSync(join(cwd, path), { force: true })
  }
}

export const protectedStage = (w: Workflow) => ['implementing', 'reviewing', 'delivering'].includes(w.state)
export function claims(cwd: string, w: Workflow) {
  const pending = pendingEvidence(cwd, w)
  const paths = pending.flatMap((p) => p.paths)
  let unknown = false
  // 已主动暂停且证据结清才能让出。异常冻结以及交接不等于主动让出。
  const released = w.stopLevel !== 'all-files' && w.holds.length === 1 && w.holds[0] === 'paused' && !pending.length
  if (protectedStage(w) && !released) {
    // 设计无法验证时，未结调用中已经确认的路径仍须独立保护。
    try {
      requireFlow(w.design?.scope?.length, 'INVALID_STATE 缺少占用范围')
      drift(cwd, w)
      paths.push(...w.design.scope)
    } catch {
      unknown = true
    }
  }
  if (pending.some((p) => !p.paths.length)) {
    const scope = (w.design ?? w.prior)?.scope
    if (scope?.length) paths.push(...scope)
    else unknown = true
  }
  return { paths: [...new Set(paths)], pending: pending.length, unknown }
}
export function occupation(cwd: string, w: Workflow, ranges = w.design?.scope ?? [], acquiring = true) {
  if (!ranges.length) return
  let unknown
  for (const slug of names(cwd, '.flow-neo/tasks')) {
    if (slug === w.slug) continue
    try {
      const other = load(cwd, slug)
      const { paths, pending, unknown: incomplete } = claims(cwd, other)
      const overlap = paths.filter((p) => overlaps(ranges, [p]))
      if (overlap.length)
        return {
          slug,
          paths: overlap,
          reason: pending ? '待核对写入' : '任务尚未让出范围',
          state: other.state,
        }
      if (incomplete && acquiring)
        unknown = { slug, paths: [] as string[], reason: 'CLAIM_UNKNOWN 请恢复任务状态', state: 'invalid' }
    } catch (e) {
      if (acquiring && !String(e).includes('MIGRATION_REQUIRED'))
        unknown = { slug, paths: [] as string[], reason: 'CLAIM_UNKNOWN 请恢复任务状态', state: 'invalid' }
    }
  }
  return unknown
}
export function occupationReason(owner: NonNullable<ReturnType<typeof occupation>>) {
  return (
    'OUT_OF_SCOPE 路径已被占用 ' +
    owner.slug +
    ' ' +
    owner.reason +
    ' ' +
    owner.paths.slice(0, 3).join('、') +
    (owner.state === 'invalid'
      ? ''
      : owner.reason === '待核对写入'
        ? '，确认原操作已停止后由用户在独立终端执行 task reconcile ' + owner.slug
        : '，请等待封存或由原任务主动暂停')
  )
}
export function requireFree(cwd: string, w: Workflow, acquiring = true) {
  const owner = occupation(cwd, w, undefined, acquiring)
  if (owner) throw Error(occupationReason(owner))
}
