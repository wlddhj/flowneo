import { randomUUID } from 'node:crypto'
import type { Config } from './config.ts'

export const stages = {
  exploring: 1,
  draft: 2,
  pending: 2,
  approved: 2,
  implementing: 3,
  reviewing: 4,
  delivering: 5,
  archive_pending: 5,
  retained: 5,
  archiving: 5,
  archived: 5,
  cancelled: 0,
} as const
export type State = keyof typeof stages
export const transitions = {
  exploring: ['finish', 'start'],
  draft: ['submit', 'rescope'],
  pending: ['answer', 'approve', 'approve-start', 'revise', 'rescope'],
  approved: ['start', 'revoke', 'revise', 'rescope'],
  implementing: ['finish', 'revoke', 'revise', 'rescope'],
  reviewing: ['pass', 'return', 'revoke', 'revise', 'rescope'],
  delivering: ['finish', 'return', 'revoke', 'revise', 'rescope'],
  archive_pending: ['keep', 'move'],
  retained: ['move'],
  archiving: ['recover'],
  archived: [],
  cancelled: [],
} as const satisfies Record<State, readonly string[]>
export type Action = (typeof transitions)[State][number] | 'pause' | 'resume' | 'cancel' | 'bind' | 'reconcile'
export type Source = 'host_input' | 'local_interactive' | 'simulation'
export interface Evidence {
  source: Source
  ref: string
}
export interface Question {
  id: string
  title: string
  options: Record<string, string>
  recommended?: string
  manual?: boolean
  depends?: string[]
}
export interface Manifest {
  scope: string[]
  questions: Question[]
  tasks: { id: string; checks: string[]; needs: string[] }[]
}
export interface Design extends Manifest {
  revision: number
  inputDigest: string
  designDigest: string | null
  digest: string
  submittedSeq: number
  requestId: string
  issuedTo: number
  answers: Record<string, string>
}
export interface Decision {
  decisionId: string
  kind: 'approval' | 'policy_waiver'
  source: Source | 'policy'
  requestId: string
  approvedDigest: string
  decidedAt: string
  evidenceRef: string
  seq: number
}
export interface Event {
  actionId: string
  fingerprint: string
  seq: number
  event: string
  from: State
  to: State
  at: string
  reason: string
  evidence?: Evidence
  decision?: Decision
  requestId?: string
  revision?: number
  runId?: string
  answers?: Record<string, string>
  revokedDecisionId?: string
  reconciled?: string[]
  checkpoint?: string
  inputSeq?: number
  snapshotDigest?: string
  cliFingerprint?: string
}
export interface Differences {
  added: string[]
  removed: string[]
  modified: string[]
}
export interface Pause {
  id: string
  signature: string
  at: string
  reason: string
  changes?: Differences
  unavailable?: string
  treeDigest?: string
}
export interface RunReference {
  runId: string
  digest: string
  revision: number
  closed?: string
}
export interface Workflow {
  schemaVersion: 1
  // 从独立的操作登记中载入，不随主状态保存。
  attempt?: { request: string; token: string; ref: string }
  projectId: string
  taskId: string
  task: string
  slug: string
  ownerSession: string | null
  bindingEpoch: number
  context: 'ordinary' | 'simulation'
  state: State
  cancelledFrom?: State
  seq: number
  updated: string
  holds: string[]
  draftFrozen?: boolean
  pauseNote?: string
  designReview?: { ref: string; revision: number; minimumRevision: number }
  stopLevel?: 'all-files' | 'development' | 'design'
  pause?: Pause
  batches?: RunReference[]
  reconciled?: Record<string, string>
  legacyGap?: string
  replay?: { firstSeq: number; lastSeq: number }
  artifacts: string[]
  policy: {
    designMode: 'required' | 'waiver'
    reviewMode: 'required' | 'waiver'
    archiveStrategy: Config['archive']['strategy']
    guard: Config['workflow']['guard']
    policySource: 'project' | 'explicit' | 'legacy'
  }
  revision: number
  requestId: string
  design?: Design
  prior?: Design
  decision?: Decision
  execution?: {
    decisionId: string
    startSeq: number
    runId: string
    startEvidence: Evidence
    firstObservedWrite?: string
  }
  checks: Record<string, string>
  log: Event[]
  archive?: { id: string; target: string; manifest: string }
  legacy?: { stage: number; backup: string }
}
export function requireFlow(condition: unknown, message: string): asserts condition {
  if (!condition) throw Error(message)
}
export const stageOf = (w: Workflow) => stages[w.cancelledFrom ?? w.state]
export const openQuestions = (d?: Design) => d?.questions.filter((q) => !d.answers[q.id]).map((q) => q.id) ?? []
export const requestCode = () => randomUUID().replaceAll('-', '').slice(0, 10).toUpperCase()
export const done = (w: Workflow) =>
  ['cancelled', 'archived', 'retained', 'archive_pending', 'archiving'].includes(w.state)

export function actions(w: Workflow): Action[] {
  if (done(w)) {
    if (w.holds.length && ['retained', 'archive_pending'].includes(w.state)) return ['reconcile']
    return [...transitions[w.state]]
  }
  if (w.holds.length)
    return [
      'resume',
      'cancel',
      'bind',
      'reconcile',
      ...(w.decision ? ['revoke' as const] : []),
      ...(w.design && !w.draftFrozen && w.stopLevel !== 'all-files' ? ['revise' as const, 'rescope' as const] : []),
    ]
  const allowed: Action[] = [...transitions[w.state], 'pause', 'cancel', 'bind']
  return allowed.filter(
    (a) => !(a === 'start' && w.state === 'exploring' && (w.policy.designMode !== 'waiver' || !!w.designReview)),
  )
}
export function initial(
  task: string,
  slug: string,
  projectId: string,
  session: string | null,
  config: Config,
  requireDesign: boolean,
  simulation: boolean,
): Workflow {
  requireFlow(task.trim() && !/[\r\n\0]/.test(task), 'INVALID_TASK')
  return {
    schemaVersion: 1,
    projectId,
    taskId: randomUUID(),
    task,
    slug,
    ownerSession: session,
    bindingEpoch: 1,
    context: simulation ? 'simulation' : 'ordinary',
    state: 'exploring',
    requestId: requestCode(),
    revision: 0,
    seq: 0,
    updated: new Date().toISOString(),
    policy: {
      designMode: !requireDesign && config.stages.skipDesign ? 'waiver' : 'required',
      reviewMode: config.stages.skipReview ? 'waiver' : 'required',
      archiveStrategy: config.archive.strategy,
      guard: config.workflow.guard,
      policySource: requireDesign ? 'explicit' : 'project',
    },
    holds: [],
    batches: [],
    artifacts: [],
    checks: {},
    log: [],
  }
}
export interface Operation {
  actionId: string
  fingerprint: string
  inputSeq?: number
  cliFingerprint?: string
}
export function record(w: Workflow, op: Operation, event: string, to: State, reason = '', evidence?: Evidence) {
  const { state: from, design, execution, decision } = w
  delete w.attempt
  w.state = to
  w.updated = new Date().toISOString()
  w.log.push({
    ...op,
    event,
    from,
    to,
    reason,
    at: w.updated,
    seq: ++w.seq,
    evidence,
    requestId: design?.requestId,
    revision: w.revision,
    runId: execution?.runId,
    ...(decision && decision.seq === w.seq ? { decision: { ...decision } } : {}),
    ...(design ? { answers: { ...design.answers } } : {}),
  })
}

export function invalidate(w: Workflow, op: Operation, stage: 1 | 2, reason: string, evidence?: Evidence) {
  const revokedDecisionId = w.decision?.decisionId
  w.requestId = requestCode()
  if (w.design) w.prior = w.design
  delete w.design
  delete w.decision
  delete w.execution
  w.checks = {}
  w.artifacts = w.artifacts.slice(0, stage - 1)
  if (stage === 2 || w.designReview) w.policy.designMode = 'required'
  record(w, op, 'invalidate', stage === 1 ? 'exploring' : 'draft', reason, evidence)
  if (revokedDecisionId) w.log.at(-1)!.revokedDecisionId = revokedDecisionId
}
export const nextSteps: Record<State, string> = {
  exploring: '完成 01 后进入设计，豁免仍需用户实施指令',
  draft: '准备并提交 02 方案',
  pending: '展示全文、选项和请求编号，等待用户明确批准',
  approved: '方案已批准，等待开工指令',
  implementing: '只在授权范围实施，提交 03 自测结果',
  reviewing: '只读审查，明确通过或退回',
  delivering: '填写并核对 05 交付摘要',
  archive_pending: '等待用户单独选择归档或保留',
  retained: '已交付保留，可另行归档',
  archiving: '恢复未完成的归档',
  archived: '已归档，只读',
  cancelled: '已取消，只读',
}
