import { constraintOutcome, constraintLock, constraints, retainConstraint } from './session-constraints.ts'
import { realpathSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { overlaps, drift, tree } from './design.ts'
import { pendingEvidence } from './observations.ts'
import { done, record, requireFlow, type Workflow } from './workflow.ts'
import {
  bindingFile,
  hash,
  inputLock,
  json,
  load,
  matches,
  workflowDirectories,
  names,
  operationCode,
  pastTasks,
  taskRoot,
  projectId,
  projectLock,
  put,
  read,
  taskLock,
} from './workflow-store.ts'

// 仅串行化停写入队和交付主状态发布，不持锁扫描产品树。
export const closingLock = <T>(cwd: string, w: Workflow, fn: () => T) => inputLock(cwd, 'closing:' + w.taskId, fn)
const stopDir = (w: Workflow) => '.flow-neo/runtime/stops/' + w.taskId

// 输入先落一个只能收紧权限的事件。暂停提交和记录清理允许在下一次获取任务锁时完成。
export function queueStop(
  cwd: string,
  w: Workflow,
  sid: string,
  ref: string,
  level: Workflow['stopLevel'] = 'development',
  requireDesign = level === 'design',
  draftFrozen = false,
) {
  return closingLock(cwd, w, () => {
    const current = load(cwd, w.slug)
    requireFlow(
      current.taskId === w.taskId &&
        current.bindingEpoch === w.bindingEpoch &&
        matches(cwd, current, sid) &&
        !done(current),
      'BINDING_CONFLICT',
    )
    if (current.log.some((e) => e.actionId === ref)) return false
    saveStop(cwd, current, ref, level, requireDesign, draftFrozen)
    return true
  })
}
function saveStop(
  cwd: string,
  w: Workflow,
  ref: string,
  level?: Workflow['stopLevel'],
  requireDesign?: boolean,
  draftFrozen = false,
) {
  const event = {
    taskId: w.taskId,
    projectId: w.projectId,
    epoch: w.bindingEpoch,
    ref,
    level,
    requireDesign,
    ...(draftFrozen ? { draftFrozen } : {}),
  }
  put(cwd, stopDir(w) + '/' + hash(ref) + '.json', json(event))
}

export const stopReceiptPath = (ref: string) => '.flow-neo/runtime/stop-receipts/' + ref + '.json'
const pendingDir = '.flow-neo/runtime/session-stops'
interface StopEntry extends StopEvent {
  project: string
  session: string
  termination?: 'cancel' | 'revoke'
  targetDigest?: string
  candidates: { slug: string; taskId: string; epoch: number }[]
  invalid: string[]
}
function candidates(cwd: string, sid: string, targetDigest?: string) {
  const candidates: StopEntry['candidates'] = []
  const invalid: string[] = []
  for (const slug of workflowDirectories(cwd, '.flow-neo/tasks')) {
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
  requireDesign = level === 'design',
  draftFrozen = false,
  termination?: 'cancel' | 'revoke',
) {
  const targetDigest = request && hash(request)
  const found = candidates(cwd, sid, targetDigest)
  if (request && !found.candidates.length && !found.invalid.length) return false
  if (!found.candidates.length && !found.invalid.length && !read(cwd, bindingFile(sid))) return false
  const event: StopEntry = {
    project: projectId(cwd),
    session: hash(sid),
    ref,
    level,
    requireDesign,
    targetDigest,
    ...(termination ? { termination } : {}),
    ...(draftFrozen ? { draftFrozen } : {}),
    ...found,
  }
  put(cwd, pendingDir + '/' + ref + '.json', json(event))
  return true
}
function sessionEntries(cwd: string) {
  return names(cwd, pendingDir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((file) => {
      const raw = read(cwd, pendingDir + '/' + file)
      if (raw === undefined) return []
      requireFlow(raw, 'INVALID_STATE 会话停写')
      const e: StopEntry = JSON.parse(raw)
      requireFlow(
        e.project === projectId(cwd) &&
          /^[0-9a-f]{64}$/.test(e.ref) &&
          file === e.ref + '.json' &&
          /^[0-9a-f]{64}$/.test(e.session) &&
          (e.targetDigest === undefined || /^[0-9a-f]{64}$/.test(e.targetDigest)) &&
          validStop(e) &&
          Array.isArray(e.candidates) &&
          e.candidates.every(
            (c) => typeof c?.taskId === 'string' && typeof c.slug === 'string' && Number.isSafeInteger(c.epoch),
          ) &&
          Array.isArray(e.invalid) &&
          e.invalid.every((s) => typeof s === 'string'),
        'INVALID_STATE 会话停写',
      )
      return [e]
    })
}
// 仅在一次只读查询内复用，不能把索引跨请求用作写入许可。
export function sessionStopIndex(cwd: string) {
  const index = new Map<string, StopEntry[]>()
  for (const event of sessionEntries(cwd)) {
    const keys = [
      'sid:' + event.session,
      ...event.candidates.map((c) => 'task:' + c.taskId),
      ...event.invalid.map((s) => 'invalid:' + s),
    ]
    if (!event.targetDigest) keys.push('owner:' + event.session)
    for (const k of keys) {
      const items = index.get(k) ?? []
      items.push(event)
      index.set(k, items)
    }
  }
  return index
}
function relevant(index: ReturnType<typeof sessionStopIndex>, sid: string | null, w?: Workflow) {
  if (!w) return sid ? (index.get('sid:' + hash(sid)) ?? []) : []
  return [
    ...(sid ? (index.get('owner:' + hash(sid)) ?? []) : []),
    ...(index.get('task:' + w.taskId) ?? []),
    ...(index.get('invalid:' + w.slug) ?? []),
  ]
}
export function sessionPending(cwd: string, sid: string | null, w?: Workflow) {
  return relevant(sessionStopIndex(cwd), sid, w).length > 0
}
// 已提交的决定只能核实落地证据并清理原队列，不能依照今天的候选重新选择目标。
function committedStop(cwd: string, sid: string, event: StopEntry) {
  const raw = read(cwd, stopReceiptPath(event.ref))
  if (raw === undefined) return
  try {
    const prior = JSON.parse(raw)
    const { targets, disposition } = prior
    requireFlow(
      prior.source === 'local_interactive' &&
        /^[a-f0-9]{64}$/.test(prior.digest) &&
        (prior.workspace === undefined || prior.workspace === hash(realpathSync(cwd))) &&
        hash(prior.event) === hash(event) &&
        Array.isArray(targets),
      'INVALID_STATE',
    )
    const proof = []
    if (disposition === 'paused') {
      requireFlow(
        targets.length > 0 && new Set(targets.map((t: { taskId: string }) => t.taskId)).size === targets.length,
        'INVALID_STATE',
      )
      for (const target of targets) {
        requireFlow(prior.target === '*' || prior.target === target.slug, 'INVALID_STATE')
        let w
        if (read(cwd, taskRoot(target.slug) + '/workflow.json') !== undefined) w = load(cwd, target.slug)
        if (w?.taskId !== target.taskId) w = [...pastTasks(cwd, target.slug)].find((t) => t.taskId === target.taskId)
        requireFlow(w && w.ownerSession === sid && w.bindingEpoch === target.epoch, 'INVALID_STATE')
        const found = w.log.find((e) => e.actionId === event.ref && ['stop', 'require-design'].includes(e.fingerprint))
        const queued = taskStops(cwd, w).find((e) => e.item.ref === event.ref)?.item
        requireFlow(
          found ||
            (queued &&
              queued.epoch === target.epoch &&
              queued.level === event.level &&
              queued.requireDesign === event.requireDesign &&
              !!queued.draftFrozen === !!event.draftFrozen),
          'INVALID_STATE',
        )
        proof.push([w.taskId, w.seq, w.state, found, queued])
      }
    } else if (disposition === 'retained') {
      const e = constraints(cwd, sid)?.events.find((e) => e.ref === event.ref)
      const outcome = constraintOutcome(cwd, sid, event.ref)
      requireFlow(
        !event.targetDigest &&
          !targets.length &&
          (outcome ||
            (e &&
              e.level === (event.level ?? 'development') &&
              e.requireDesign === (event.requireDesign ?? event.level === 'design') &&
              e.draftFrozen === !!event.draftFrozen)),
        'INVALID_STATE',
      )
      proof.push(e, outcome)
    } else requireFlow(disposition === 'unmatched' && event.targetDigest && !targets.length, 'INVALID_STATE')
    return {
      ref: event.ref,
      targets: targets.map((t: { slug: string }) => t.slug) as string[],
      disposition: 'cleanupOnly',
      original: disposition as string,
      proof: hash([raw, proof]),
    }
  } catch {
    return { ref: event.ref, targets: [], disposition: 'unresolved', proof: hash(raw) }
  }
}
export function stopPreview(cwd: string, sid: string) {
  const pending = sessionEntries(cwd).filter((e) => e.session === hash(sid))
  if (!pending.length) return
  const committed = new Map(pending.map((e) => [e.ref, committedStop(cwd, sid, e)]))
  const undecided = pending.filter((e) => !committed.get(e.ref))
  const entries = candidates(cwd, sid)
  // 带号停写仅匹配登记时的身份。受损候选修复后必须再次核对原编号。
  const applies = (e: StopEntry, w: Workflow) =>
    !e.targetDigest ||
    e.candidates.some((c) => c.taskId === w.taskId && c.epoch === w.bindingEpoch) ||
    (e.invalid.includes(w.slug) && hash(operationCode(w)) === e.targetDigest)
  const ids = new Set(undecided.flatMap((e) => e.candidates.map((c) => c.taskId)))
  const targets = entries.candidates.flatMap((c) => {
    const w = load(cwd, c.slug)
    const events = undecided.filter((e) => applies(e, w))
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
    waiting: constraints(cwd, sid)?.digest,
    dispositions: pending.map((e) => {
      const decision = committed.get(e.ref)
      if (decision) return decision
      const slugs = targets.filter((t) => t.refs.includes(e.ref)).map((t) => t.slug)
      const unresolved = entries.invalid.length > 0 || e.candidates.some((c) => ids.has(c.taskId))
      return {
        ref: e.ref,
        targets: slugs,
        disposition: unresolved ? 'unresolved' : slugs.length ? 'pause' : e.targetDigest ? 'unmatched' : 'retain',
      }
    }),
  }
  return { ...data, digest: hash(data) }
}

// 只把临时限制转为正式暂停。全部目标登记完毕前不解除任何共享限制。
export function reconcileStop(cwd: string, sid: string, digest: string, target: string) {
  return projectLock(cwd, () =>
    constraintLock(cwd, sid, () => {
      const view = stopPreview(cwd, sid)
      requireFlow(view && digest === view.digest, 'STALE_REQUEST 停写候选变化')
      const unresolved = view.dispositions.filter((d) => d.disposition === 'unresolved').map((d) => d.ref)
      requireFlow(!unresolved.length, 'RECOVERY_REQUIRED 请先核实异常候选，所有限制已保留')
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
      // 在暂停或转存任何事件前，先核对整批已落盘的去向，避免冲突造成部分副作用。
      const cleanupOnly = view.dispositions.filter((d) => d.disposition === 'cleanupOnly').map((d) => d.ref)
      const decisions = view.pending
        .filter((e) => !cleanupOnly.includes(e.ref))
        .map((event) => {
          const targets = selected
            .filter((t) => t.refs.includes(event.ref))
            .map(({ slug, taskId, epoch }) => ({ slug, taskId, epoch }))
          const disposition = targets.length ? 'paused' : event.targetDigest ? 'unmatched' : 'retained'
          const path = stopReceiptPath(event.ref)
          requireFlow(read(cwd, path) === undefined, 'STALE_REQUEST 处理凭据已变化')
          return { event, targets, disposition, path }
        })
      for (const t of selected)
        taskLock(cwd, t.slug, () => {
          const w = load(cwd, t.slug)
          requireFlow(w.ownerSession === sid && w.taskId === t.taskId && w.seq === t.seq, 'STALE_REQUEST')
          for (const event of view.pending)
            if (t.refs.includes(event.ref))
              saveStop(cwd, w, event.ref, event.level, event.requireDesign, event.draftFrozen)
        })
      requireFlow(stopPreview(cwd, sid)?.digest === digest, 'STALE_REQUEST 请重新核对')
      const retained: string[] = [],
        unmatched: string[] = []
      for (const { event, targets, disposition, path } of decisions) {
        // 先持久化去向，再清理旧队列。重试复用原事件，不能把空选择当解除。
        if (disposition === 'retained') {
          requireFlow(
            retainConstraint(
              cwd,
              sid,
              event.ref,
              event.level ?? 'development',
              event.requireDesign ?? event.level === 'design',
              !!event.draftFrozen,
            ),
            'RECOVERY_REQUIRED 请核对原处理凭据',
          )
          retained.push(event.ref)
        }
        if (disposition === 'unmatched') unmatched.push(event.ref)
        put(
          cwd,
          path,
          json({
            event,
            workspace: hash(realpathSync(cwd)),
            target,
            targets,
            disposition,
            digest,
            source: 'local_interactive',
            at: new Date().toISOString(),
          }),
        )
      }
      for (const event of view.pending) {
        const file = pendingDir + '/' + event.ref + '.json'
        const raw = read(cwd, file)
        requireFlow(raw && hash(JSON.parse(raw)) === hash(event), 'STALE_REQUEST 原队列已变化')
        if (cleanupOnly.includes(event.ref)) {
          const before = view.dispositions.find((d) => d.ref === event.ref)
          const current = committedStop(cwd, sid, event)
          requireFlow(
            current?.disposition === 'cleanupOnly' && hash(current) === hash(before),
            'STALE_REQUEST 已提交决定变化',
          )
        }
        rmSync(join(cwd, file))
      }
      const remaining = constraints(cwd, sid)?.events.length ?? 0
      return {
        cleanupOnly,
        paused: selected.map((t) => t.slug),
        retained,
        unresolved,
        unmatched,
        remaining,
        nextAction: retained.length
          ? '已保留 ' + retained.length + ' 条会话限制，尚未解除。请核对 doctor --session ' + sid
          : unmatched.length
            ? '编号未命中，不会转投。请核对原任务及其余限制。'
            : !selected.length && cleanupOnly.length
              ? '已清理原决定对应的残留队列，没有重放暂停或恢复。'
              : '查询任务状态，核实暂停和绑定后再单独恢复',
      }
    }),
  )
}
function stops(cwd: string, w: Workflow) {
  return names(cwd, stopDir(w)).filter((f) => f.endsWith('.json'))
}
export function stopping(cwd: string, w: Workflow, index?: ReturnType<typeof sessionStopIndex>) {
  return stops(cwd, w).length > 0 || relevant(index ?? sessionStopIndex(cwd), w.ownerSession, w).length > 0
}
interface StopEvent {
  ref: string
  level?: Workflow['stopLevel']
  requireDesign?: boolean
  draftFrozen?: boolean
}
function taskStops(cwd: string, w: Workflow, files = stops(cwd, w)) {
  return files.map((file) => {
    const path = stopDir(w) + '/' + file
    const raw = read(cwd, path)
    if (!raw) throw Error('INVALID_STATE 停写记录')
    const item = JSON.parse(raw)
    requireFlow(
      item.taskId === w.taskId &&
        item.projectId === w.projectId &&
        item.epoch <= w.bindingEpoch &&
        typeof item.ref === 'string' &&
        file === hash(item.ref) + '.json' &&
        validStop(item),
      'INVALID_STATE 停写记录',
    )
    return { path, item: item as StopEvent & { epoch: number } }
  })
}
function validStop(e: StopEvent) {
  return (
    (e.level === undefined || ['all-files', 'development', 'design'].includes(e.level)) &&
    (e.draftFrozen === undefined || e.draftFrozen === true) &&
    (e.requireDesign === undefined || typeof e.requireDesign === 'boolean')
  )
}
function stronger(a: Workflow['stopLevel'], b: Workflow['stopLevel']) {
  const levels = ['development', 'design', 'all-files']
  return levels.indexOf(b ?? '') > levels.indexOf(a ?? '') ? b : a
}
export function stopStatus(cwd: string, w: Workflow) {
  const events = [
    ...taskStops(cwd, w).map((x) => x.item),
    ...new Set(relevant(sessionStopIndex(cwd), w.ownerSession, w)),
  ]
  let level = w.stopLevel
  for (const e of events) level = stronger(level, e.level)
  return {
    pending: events.length > 0,
    level,
    draftFrozen: !!w.draftFrozen || events.some((e) => e.draftFrozen),
    requireDesign: events.some((e) => e.requireDesign || e.level === 'design'),
    digest: events.length ? hash(events) : undefined,
  }
}
export function drainStops(cwd: string, w: Workflow, apply: (event: StopEvent) => void) {
  // 同批次先合并全文件停写，以免免设计任务先退回而提前让出执行范围。
  const priority = (e: StopEvent) => (e.level === 'all-files' ? 2 : e.draftFrozen ? 1 : 0)
  const entries = taskStops(cwd, w).sort((a, b) => priority(b.item) - priority(a.item))
  for (const { item } of entries) {
    if (done(w) || w.log.some((e) => e.actionId === item.ref)) continue
    apply(item)
  }
  return () => {
    for (const { path } of entries) rmSync(join(cwd, path), { force: true })
  }
}
export function mergeStop(w: Workflow, item: StopEvent) {
  if (!w.holds.includes('paused')) w.holds.push('paused')
  if (item.draftFrozen) w.draftFrozen = true
  w.stopLevel = stronger(w.stopLevel, item.level)
  record(w, { actionId: item.ref, fingerprint: 'stop' }, 'pause', w.state, '用户请求停写', {
    source: w.context === 'simulation' ? 'simulation' : 'host_input',
    ref: item.ref,
  })
}

export const protectedStage = (w: Workflow) => ['implementing', 'reviewing', 'delivering'].includes(w.state)
export function claims(cwd: string, w: Workflow) {
  const pending = pendingEvidence(cwd, w)
  const paths = pending.flatMap((p) => p.paths)
  let unknown = false
  // 已主动暂停且证据结清才能让出。异常冻结以及交接不等于主动让出。
  let released = false
  if (protectedStage(w) && w.holds.length === 1 && w.holds[0] === 'paused' && !pending.length) {
    try {
      // refresh 可独立消费队列。若两次读取之间已保存新状态，本次不得按旧暂停让出。
      if (stopStatus(cwd, w).level !== 'all-files') {
        const latest = load(cwd, w.slug)
        released = latest.taskId === w.taskId && latest.seq === w.seq
      }
    } catch {
      // 事件不可核验时保留范围。
    }
  }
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
  // 已实施任务在冻结中发生撤回或文稿漂移时，原执行范围继续受保护。
  if (
    !done(w) &&
    !w.design &&
    w.prior &&
    w.log.some((e) => e.revision === w.prior!.revision && !!e.runId) &&
    stopStatus(cwd, w).level === 'all-files'
  )
    paths.push(...w.prior.scope)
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
  for (const slug of workflowDirectories(cwd, '.flow-neo/tasks')) {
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
