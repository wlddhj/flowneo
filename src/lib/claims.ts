import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { overlaps, drift } from './design.ts'
import { pendingEvidence } from './observations.ts'
import { done, record, requireFlow, type Workflow } from './workflow.ts'
import { hash, json, load, matches, names, put, read } from './workflow-store.ts'

const stopDir = (w: Workflow) => '.flow-neo/runtime/stops/' + w.taskId

// 输入先落一个只能收紧权限的事件。暂停提交和记录清理允许在下一次获取任务锁时完成。
export function queueStop(cwd: string, w: Workflow, sid: string, ref: string) {
  requireFlow(matches(cwd, w, sid), 'BINDING_CONFLICT')
  if (done(w) || w.log.some((e) => e.actionId === ref)) return false
  const event = { taskId: w.taskId, projectId: w.projectId, epoch: w.bindingEpoch, ref }
  put(cwd, stopDir(w) + '/' + hash(ref) + '.json', json(event))
  return true
}
function stops(cwd: string, w: Workflow) {
  return names(cwd, stopDir(w)).filter((f) => f.endsWith('.json'))
}
export function stopping(cwd: string, w: Workflow) {
  return stops(cwd, w).length > 0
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
      if (!w.holds.length) w.holds.push('paused')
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
  const released = w.holds.length === 1 && w.holds[0] === 'paused' && !pending.length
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
        return { slug, paths: overlap, reason: pending ? '待核对写入' : '任务尚未让出范围', state: other.state }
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
