import { randomUUID } from 'node:crypto'
import { realpathSync } from 'node:fs'
import { validDecision } from './approval.ts'
import { drift } from './design.ts'
import { type Workflow, requireFlow } from './workflow.ts'
import { hash, json, put, read, summary, taskRoot, load } from './workflow-store.ts'
type RepairRecord = {
  taskId: string
  operationId: string
  before: string
  after: string
  backup?: string
  completed?: boolean
  baseSeq?: number
  logPrefixDigest?: string
  workspace?: string
  backupVerified?: true
  evidenceDigest?: string
}
// 绑定原始现场及结果标志，防止凭据部分损坏后误认作可重试的旧记录。
function seal(record: RepairRecord) {
  const { evidenceDigest: _, ...facts } = record
  if (record.baseSeq !== undefined) record.evidenceDigest = hash(facts)
  return json(record)
}
const repairFile = (w: Workflow) => '.flow-neo/runtime/summary-repairs/' + hash(w.taskId) + '.json'
export function priorRepair(cwd: string, w: Workflow): RepairRecord | undefined {
  const raw = read(cwd, repairFile(w))
  if (raw === undefined) return
  let r
  try {
    r = JSON.parse(raw)
  } catch {
    throw Error('INVALID_STATE 摘要修复凭据不可读')
  }
  requireFlow(
    r?.taskId === w.taskId &&
      /^[a-f0-9-]{36}$/.test(r.operationId) &&
      /^[a-f0-9]{64}$/.test(r.before) &&
      /^[a-f0-9]{64}$/.test(r.after) &&
      (r.backup === undefined || r.backup === taskRoot(w.slug) + '/repairs/' + r.operationId + '/status.md') &&
      (r.completed === undefined || r.completed === true),
    'INVALID_STATE 摘要修复凭据异常',
  )
  const { evidenceDigest, ...facts } = r
  const modern = ['baseSeq', 'logPrefixDigest', 'workspace', 'backupVerified', 'evidenceDigest'].some((key) => key in r)
  requireFlow(
    (r.before === hash(null)) === !r.backup &&
      r.before !== r.after &&
      (!modern ||
        (evidenceDigest === hash(facts) &&
          r.workspace === hash(realpathSync(cwd)) &&
          Number.isSafeInteger(r.baseSeq) &&
          r.baseSeq >= 1 &&
          r.baseSeq <= w.seq &&
          r.logPrefixDigest === hash(w.log.slice(0, r.baseSeq)) &&
          (r.baseSeq !== w.seq || r.after === hash(summary(w))) &&
          (r.backupVerified === undefined || (r.backupVerified === true && !!r.backup)) &&
          (!r.completed || !r.backup || r.backupVerified))),
    'INVALID_STATE 请核对原工作区、任务日志和修复凭据',
  )
  return r
}

// 完成凭据说明历史结果。后续合法流转只能证明旧操作已无须重做。
export function repairResult(cwd: string, w: Workflow, r: RepairRecord) {
  const original = read(cwd, taskRoot(w.slug) + '/status.md')
  const now = hash(original ?? null)
  const currentSummary = original === summary(w) ? 'current' : original === undefined ? 'missing' : 'outdated'
  const backup = r.backup ? read(cwd, r.backup) : undefined
  const backupState = !r.backup
    ? 'none'
    : backup !== undefined
      ? hash(backup) === r.before
        ? 'verified'
        : 'conflict'
      : r.backupVerified || r.completed || now === r.after
        ? 'missing'
        : 'planned'
  const consistent =
    !['conflict', 'missing'].includes(backupState) &&
    !(r.baseSeq !== undefined && r.backup && !r.backupVerified && now === r.after)
  const advanced = r.baseSeq !== undefined && w.seq > r.baseSeq
  const status = r.completed
    ? 'committed'
    : advanced
      ? 'unknown'
      : now === r.after
        ? 'committed'
        : now === r.before
          ? 'not_applied'
          : 'unknown'
  const superseded = !r.completed && advanced && currentSummary === 'current' && consistent
  return {
    operationId: r.operationId,
    completionRecorded: !!r.completed,
    backup: r.backup,
    backupState,
    currentSummary,
    status,
    resolution: superseded ? 'superseded' : undefined,
    guidance: superseded ? '旧修复已由后续状态取代，原操作是否提交仍未知，无需重复修复。' : undefined,
    blocked: !consistent || (!superseded && status === 'unknown'),
  }
}
export function repairSummary(
  cwd: string,
  slug: string,
  view: {
    task?: { current: { taskId: string; seq: number }; originalDigest: string; summary: string }
    partial?: boolean
    creationRecovery?: unknown
    sessionStop?: unknown
    creations?: { slug: string }[]
  },
  attempt: { operationId?: string },
) {
  const task = view.task
  requireFlow(task && !view.partial, 'INVALID_STATE 摘要修复预检失败')
  const w = load(cwd, slug)
  const path = taskRoot(slug) + '/status.md'
  const original = read(cwd, path)
  const before = hash(original ?? null),
    expected = summary(w),
    after = hash(expected)
  requireFlow(
    w.taskId === task.current.taskId && w.seq === task.current.seq && task.originalDigest === before,
    'STALE_REQUEST 请重新核对摘要',
  )
  const prior = priorRepair(cwd, w)
  if (prior) {
    const result = repairResult(cwd, w, prior)
    requireFlow(!result.blocked, 'RECOVERY_REQUIRED 摘要或备份已变化，请核对原件')
    if (result.resolution === 'superseded') return result
    if (!prior.completed) {
      if (result.status === 'committed') put(cwd, repairFile(w), seal({ ...prior, completed: true }))
      else requireFlow(prior.after === after, 'STALE_REQUEST 修复现场已变化')
    }
    if (task.summary === 'current') return { ...result, status: 'unchanged' }
  }
  if (task.summary === 'current') return { status: 'unchanged', backup: undefined, currentSummary: 'current' }
  requireFlow(
    !w.archive && !view.creationRecovery && !view.sessionStop && !view.creations?.some((e) => e.slug === slug),
    'RECOVERY_REQUIRED 请先核对创建、归档或停写',
  )
  if (w.design) requireFlow(!drift(cwd, w) && (!w.decision || validDecision(w)), 'INVALID_STATE 请核验原设计或批准依据')
  const operationId = randomUUID()
  const record: RepairRecord =
    prior && !prior.completed && prior.before === before
      ? prior
      : {
          taskId: w.taskId,
          operationId,
          baseSeq: w.seq,
          logPrefixDigest: hash(w.log),
          workspace: hash(realpathSync(cwd)),
          before,
          after,
          backup: original === undefined ? undefined : taskRoot(slug) + '/repairs/' + operationId + '/status.md',
        }
  if (prior && prior.operationId !== record.operationId) {
    const archive = repairFile(w).slice(0, -5) + '/' + prior.operationId + '.json'
    const raw = read(cwd, archive)
    requireFlow(raw === undefined || raw === json(prior), 'INVALID_STATE 历史修复凭据冲突')
    if (raw === undefined) put(cwd, archive, json(prior))
  }
  attempt.operationId = record.operationId
  if (prior !== record) put(cwd, repairFile(w), seal(record))
  if (record.backup && original !== undefined) {
    if (read(cwd, record.backup) === undefined) {
      requireFlow(!record.backupVerified, 'INVALID_STATE 已核实的备份丢失')
      put(cwd, record.backup, original)
    }
    requireFlow(read(cwd, record.backup) === original, 'INVALID_STATE 修复备份不匹配')
    if (record.baseSeq !== undefined && !record.backupVerified) {
      requireFlow(hash(priorRepair(cwd, w)) === hash(record), 'STALE_REQUEST 修复凭据已变化')
      record.backupVerified = true
      put(cwd, repairFile(w), seal(record))
    }
    requireFlow(read(cwd, record.backup) === original, 'INVALID_STATE 备份已变化')
  }
  requireFlow(hash(priorRepair(cwd, w)) === hash(record), 'STALE_REQUEST 修复凭据已变化')
  requireFlow(hash(load(cwd, slug)) === hash(w) && read(cwd, path) === original, 'STALE_REQUEST 主状态或摘要已变化')
  put(cwd, path, expected)
  requireFlow(read(cwd, path) === expected, 'RECOVERY_REQUIRED 摘要写入结果未明')
  const completed = { ...record, completed: true }
  requireFlow(hash(priorRepair(cwd, w)) === hash(record), 'STALE_REQUEST 修复凭据已变化')
  put(cwd, repairFile(w), seal(completed))
  return repairResult(cwd, w, completed)
}
