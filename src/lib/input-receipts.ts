import { releasedConstraint } from './session-constraints.ts'
import { version } from '../../package.json'
import { randomUUID } from 'node:crypto'
import {
  attemptFile,
  hash,
  inputLock,
  json,
  load,
  names,
  operationCode,
  pastTasks,
  projectId,
  put,
  read,
} from './workflow-store.ts'
import { requireFlow, type Workflow } from './workflow.ts'
import type { Intent } from './approval.ts'

const root = '.flow-neo/runtime/inputs/'
const observed = (sid: string) => root + hash(sid) + '/observed.json'
export function inputEvidence(cwd: string, sid: string | null) {
  if (!sid) return { status: 'unobserved' } as const
  try {
    const raw = read(cwd, observed(sid))
    if (raw === undefined) return { status: 'unobserved' } as const
    const marker = JSON.parse(raw)
    if (
      typeof marker?.at !== 'string' ||
      new Date(marker.at).toISOString() !== marker.at ||
      (marker.session !== undefined && marker.session !== hash(sid)) ||
      (marker.version !== undefined && typeof marker.version !== 'string')
    )
      return { status: 'invalid' } as const
    return {
      status: marker.version === version && marker.session === hash(sid) ? 'observed' : 'historical',
      at: marker.at,
      version: marker.version,
    } as const
  } catch {
    return { status: 'invalid' } as const
  }
}
export function inputCoverage(evidence: ReturnType<typeof inputEvidence>) {
  return evidence.status === 'historical' || evidence.status === 'observed' ? 'observed' : 'unobserved'
}
export function observeInput(cwd: string, sid: string) {
  put(cwd, observed(sid), json({ at: new Date().toISOString(), version, session: hash(sid) }))
}

// 即使绑定索引不可读也能独立登记。只比较原项目、会话和操作号，不猜测任务。
const deniedPath = (project: string, sid: string, request: string) =>
  '.flow-neo/runtime/rejected/' + hash([project, sid, request]) + '.json'
export function rejectRequest(cwd: string, sid: string, request: string, ref: string) {
  const project = projectId(cwd)
  const path = deniedPath(project, sid, request)
  if (read(cwd, path) === undefined)
    put(cwd, path, json({ projectId: project, sessionHash: hash(sid), codeDigest: hash(request), ref }))
}
export function rejected(cwd: string, w: Workflow, request?: string) {
  return !!(request && w.ownerSession && read(cwd, deniedPath(w.projectId, w.ownerSession, request)) !== undefined)
}
// 投递锁释放后再裁决。与 reserve 使用同一把短锁，不能否决另一投递已取得的预留。
export function rejectUnreserved(cwd: string, w: Workflow, sid: string, request: string, ref: string) {
  if (operationCode(w) !== request) return false
  return inputLock(cwd, w.taskId, () => {
    const latest = load(cwd, w.slug)
    if (
      latest.taskId !== w.taskId ||
      latest.seq !== w.seq ||
      latest.bindingEpoch !== w.bindingEpoch ||
      latest.ownerSession !== sid ||
      operationCode(latest) !== request
    )
      return false
    rejectRequest(cwd, sid, request, ref)
    return true
  })
}
// 只读查询不换号。第一次显式刷新在原有登记锁内重新核对，再使旧号失效。
export function refreshRejected(cwd: string, w: Workflow) {
  const request = operationCode(w)
  if (!rejected(cwd, w, request)) return
  inputLock(cwd, w.taskId, () => {
    const latest = load(cwd, w.slug)
    requireFlow(latest.taskId === w.taskId && latest.seq === w.seq, 'STALE_REQUEST')
    if (operationCode(latest) !== request) {
      w.attempt = latest.attempt
      return
    }
    const attempt = { request, ref: hash(['rejected', w.taskId, request]), token: randomUUID() }
    put(cwd, attemptFile(w), json(attempt))
    w.attempt = attempt
  })
}

// 在状态机之前消费有效号。即使之后锁忙或进程退出，旧号也不会再次有用。
export function reserve(cwd: string, w: Workflow, input: Intent, ref: string) {
  if (!input.request || input.request !== operationCode(w)) return
  return inputLock(cwd, w.taskId, () => {
    const latest = load(cwd, w.slug)
    requireFlow(
      latest.taskId === w.taskId &&
        latest.seq === w.seq &&
        operationCode(latest) === input.request &&
        !rejected(cwd, latest, input.request),
      'STALE_REQUEST',
    )
    const token = randomUUID()
    put(cwd, attemptFile(w), json({ request: input.request, ref, token }))
    return token
  })
}

interface Receipt {
  ref: string
  fingerprint: string
  taskId?: string
  slug?: string
  epoch?: number
  action: string
  stopRef?: string
  outcome: 'pending' | 'rejected' | 'applied' | 'partial' | 'queued'
  reason?: string
  firstSeq?: number
  lastSeq?: number
}
function recover(cwd: string, r: Receipt, result?: Workflow) {
  if (!r.slug || r.reason === 'ACTION_CONFLICT') return r
  let w = result
  if (!w) {
    try {
      w = load(cwd, r.slug)
    } catch {
      /* 归档后按原任务身份寻找。 */
    }
    if (w?.taskId !== r.taskId) w = [...pastTasks(cwd, r.slug)].find((x) => x.taskId === r.taskId)
  }
  if (!w || w.taskId !== r.taskId) return r
  const found = w.log.filter((e) => e.actionId === (r.stopRef ?? r.ref))
  if (found.length) {
    r.firstSeq = found[0].seq
    r.lastSeq = found.at(-1)!.seq
    // move 只证明已开始迁移，归档事务在历史目录保存 archived 后才完成。
    if (r.action === 'move' && w.state !== 'archived') r.outcome = 'pending'
    else r.outcome = r.action === 'approve-start' && !found.some((e) => e.event === 'start') ? 'partial' : 'applied'
  }
  return r
}

// 旧包只有任务日志。仅对没有回执的限权输入查旧任务，避免把旧停写交给新绑定。
function* legacyTasks(cwd: string) {
  for (const slug of names(cwd, '.flow-neo/tasks')) {
    try {
      yield load(cwd, slug)
    } catch {
      // 损坏候选由会话停写核对处理。
    }
  }
  yield* pastTasks(cwd)
}

export function reliableId(delivery: unknown) {
  return (
    (typeof delivery === 'string' && !!delivery.trim()) ||
    (typeof delivery === 'number' && Number.isSafeInteger(delivery))
  )
}

// 故障登记与主投递回执分离。可靠投递使用相同的摘要关联重试，不覆盖损坏的原件。
function recoveryPath(id: string, fingerprint: string) {
  return '.flow-neo/runtime/stop-recovery/' + hash([id, fingerprint]) + '.json'
}
function recovered(cwd: string, sid: string, id: string, fingerprint: string): Receipt | undefined {
  const ref = hash([id, 'stop', fingerprint])
  if (releasedConstraint(cwd, sid, ref))
    return { ref, fingerprint, action: 'pause', outcome: 'applied', reason: 'SESSION_CONSTRAINT_RELEASED' }
  const text = read(cwd, recoveryPath(id, fingerprint))
  if (text === undefined) return
  const r: Receipt = JSON.parse(text)
  requireFlow(
    r?.fingerprint === fingerprint &&
      (r.ref === id || r.ref === hash([id, 'stop', fingerprint])) &&
      ['queued', 'rejected', 'applied'].includes(r.outcome),
    'INVALID_STATE 停写登记',
  )
  return recover(cwd, r)
}
export function recoverStop(
  cwd: string,
  sid: string,
  delivery: unknown,
  prompt: string,
  w: Workflow | undefined,
  register: (ref: string) => boolean,
) {
  const id = hash([sid, reliableId(delivery) ? delivery : randomUUID()])
  const fingerprint = hash(prompt)
  const alternate = hash([id, 'stop', fingerprint])
  // 主投递锁已释放。异常通路不获取任务锁，也不执行原用户命令。
  return inputLock(cwd, alternate, () => {
    let damaged = false
    try {
      const existing = recovered(cwd, sid, id, fingerprint)
      if (existing) return { ...existing, replayed: true }
    } catch {
      // 备用回执也可能损坏。保留原件，继续从普通回执和任务日志核对。
      damaged = true
    }
    const ref = alternate
    let different = false
    for (const key of [id, alternate]) {
      let prior: Receipt | undefined
      try {
        const raw = read(cwd, root + hash(sid) + '/' + key + '.json')
        if (raw) prior = JSON.parse(raw)
      } catch {
        /* 不能依赖已损坏的回执，继续核对任务日志 */
      }
      if (
        prior?.ref === key &&
        prior.fingerprint === fingerprint &&
        ['queued', 'applied', 'partial', 'rejected'].includes(prior.outcome)
      )
        return { ...recover(cwd, prior), replayed: true }
      if (key === id && prior?.fingerprint && prior.fingerprint !== fingerprint) different = true
    }
    for (const task of legacyTasks(cwd)) {
      const event = task.log.find(
        (e) =>
          e.actionId === ref || (!different && e.actionId === id && ['stop', 'require-design'].includes(e.fingerprint)),
      )
      if (event) return { ref: event.actionId, outcome: 'applied', replayed: true } as const
    }
    const queued = register(ref)
    const receipt: Receipt = {
      ref,
      fingerprint,
      taskId: w?.taskId,
      slug: w?.slug,
      epoch: w?.bindingEpoch,
      action: 'pause',
      outcome: queued ? 'queued' : 'rejected',
    }
    if (!damaged) put(cwd, recoveryPath(id, fingerprint), json(receipt))
    return { ...receipt, replayed: false }
  })
}

// 只保存命令摘要、首次处理结果和日志位置，重复投递绝不调用 execute。
export function receiveInput(
  cwd: string,
  sid: string,
  delivery: unknown,
  prompt: string,
  action: string,
  w: Workflow | undefined,
  stop?: (ref: string) => boolean,
  deniedRequest?: string,
) {
  const reliable = reliableId(delivery)
  const id = hash([sid, reliable ? delivery : randomUUID()])
  const fingerprint = hash(prompt)
  // 投递锁忙或回执落盘失败时，拒绝仍须生效。
  // 仅在无法解析绑定时传入 deniedRequest。回执本身可能不可读，不能作为登记前提。
  if (deniedRequest) rejectRequest(cwd, sid, deniedRequest, id)
  return inputLock(cwd, id, () => {
    if (reliable && (stop || action === 'cancel' || action === 'revoke')) {
      const saved = recovered(cwd, sid, id, fingerprint)
      if (saved) return { ref: saved.ref, replay: { ...saved, replayed: true } }
    }
    // 投递编号定位主回执，停写事件另含正文摘要。故障和正常通路共用同一事件号，
    // 同号的更强限制不能被此前的普通暂停吞掉，也不能覆盖尚未合并的事件。
    const stopRef = hash([id, 'stop', fingerprint])
    let ref = id
    const file = () => root + hash(sid) + '/' + ref + '.json'
    let raw = read(cwd, file())
    if (!raw && reliable && stop) {
      for (const prior of legacyTasks(cwd)) {
        const event = prior.log.find((e) => e.actionId === stopRef) ?? prior.log.find((e) => e.actionId === id)
        if (!event) continue
        if (event.actionId === stopRef || ['stop', 'require-design'].includes(event.fingerprint)) {
          const receipt: Receipt = {
            ref,
            fingerprint,
            action,
            taskId: prior.taskId,
            slug: prior.slug,
            outcome: 'applied',
            firstSeq: event.seq,
            lastSeq: event.seq,
          }
          put(cwd, file(), json(receipt))
          return { replay: { ...receipt, replayed: true }, ref }
        }
        // 曾用于肯定操作的编号仍允许收紧权限。
        ref = stopRef
        raw = read(cwd, file())
        break
      }
    }
    if (raw && JSON.parse(raw).fingerprint !== fingerprint) {
      requireFlow(stop, 'ACTION_CONFLICT 同一投递编号有不同内容，请核对后重新输入')
      ref = stopRef
      raw = read(cwd, file())
    }
    if (raw) {
      const receipt: Receipt = JSON.parse(raw)
      requireFlow(
        receipt.ref === ref &&
          receipt.fingerprint === fingerprint &&
          ['pending', 'queued', 'applied', 'partial', 'rejected'].includes(receipt.outcome),
        'ACTION_CONFLICT',
      )
      if (receipt.outcome === 'pending' || receipt.outcome === 'queued') recover(cwd, receipt)
      return { replay: { ...receipt, replayed: true }, ref }
    }
    const receipt: Receipt = {
      ref,
      fingerprint,
      action,
      taskId: w?.taskId,
      slug: w?.slug,
      epoch: w?.bindingEpoch,
      outcome: 'pending',
    }
    if (stop) {
      receipt.stopRef = stopRef
      receipt.outcome = stop(stopRef) ? 'queued' : 'rejected'
    }
    put(cwd, file(), json(receipt))
    return {
      ref,
      finish: (result?: Workflow, error?: unknown) => {
        if (error) {
          receipt.reason = String(error).match(/\b[A-Z][A-Z_]{2,}\b/)?.[0] ?? 'UNKNOWN'
          if (!stop) receipt.outcome = 'rejected'
        }
        recover(cwd, receipt, result)
        put(cwd, file(), json(receipt))
        return receipt
      },
    }
  })
}
