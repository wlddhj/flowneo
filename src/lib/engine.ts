import { randomUUID } from 'node:crypto'
import { archive } from './archive.ts'
import { checkedConfig } from './config.ts'
import {
  actions,
  done,
  invalidate,
  nextSteps,
  openQuestions,
  record,
  requestCode,
  requireFlow,
  stageOf,
  type Evidence,
  type Operation,
  type Workflow,
} from './workflow.ts'
import { authorize, checkUser, code, decide, validDecision, type Intent } from './approval.ts'
import { artifact, drift, files, overlaps, proof, submit, tree, verifyProofs } from './design.ts'
import {
  bindIndex,
  canSwitch,
  hash,
  load,
  matches,
  names,
  projectLock,
  read,
  save,
  taskLock,
  taskRoot,
  unbind,
} from './workflow-store.ts'

export interface Command extends Intent {
  session: string | null
  taskId: string
  expected: number
  actionId: string
  evidence?: Evidence
}
export function command(w: Workflow, input: Intent, evidence?: Evidence): Command {
  return { ...input, taskId: w.taskId, session: w.ownerSession, expected: w.seq, actionId: randomUUID(), evidence }
}

export function coverage(cwd: string, sid: string | null) {
  if (!sid) return 'workflow-only'
  const raw = read(cwd, '.flow-neo/runtime/guard-' + hash(sid) + '.json')
  if (!raw) return 'workflow-only'
  const info = JSON.parse(raw)
  if (info.protocol !== 1 || info.conflict) return 'conflict'
  return info.probe && info.expires > Date.now() ? 'verified' : 'partial'
}
export function conflict(cwd: string, w: Workflow, ranges = w.design?.scope ?? []) {
  for (const slug of names(cwd, '.flow-neo/tasks')) {
    if (slug === w.slug) continue
    let other
    try {
      other = load(cwd, slug)
    } catch {
      continue
    }
    if (other.state === 'implementing' && !other.holds.length && overlaps(ranges, other.design?.scope ?? []))
      return slug
  }
}
export function guardCheck(cwd: string, w: Workflow) {
  const g = coverage(cwd, w.ownerSession)
  requireFlow(g !== 'conflict' && (w.policy.guard !== 'required' || g === 'verified'), 'GUARD_UNAVAILABLE ' + g)
  requireFlow(
    !w.checks.guard ||
      w.checks.guard === g ||
      g === 'verified' ||
      (w.checks.guard === 'workflow-only' && g === 'partial'),
    'GUARD_UNAVAILABLE 覆盖降级，需重新确认恢复',
  )
}

export function checkStart(cwd: string, w: Workflow) {
  requireFlow(!w.holds.length && validDecision(w) && !drift(cwd, w), 'APPROVAL_REQUIRED')
  requireFlow(w.ownerSession && matches(cwd, w, w.ownerSession), 'BINDING_CONFLICT')
  guardCheck(cwd, w)
  const owner = conflict(cwd, w)
  requireFlow(!owner, 'OUT_OF_SCOPE 路径已被占用 ' + owner)
}
function start(cwd: string, w: Workflow, op: Operation, evidence: Evidence, rework = false) {
  checkStart(cwd, w)
  const scope = w.design!.scope
  const baseline = w.checks.baseline ?? JSON.stringify(tree(cwd, scope))
  w.checks = { baseline, guard: coverage(cwd, w.ownerSession) }
  w.artifacts = w.artifacts.filter((a) => files.indexOf(a) < 2)
  w.execution = {
    startSeq: w.seq + 1,
    runId: randomUUID(),
    decisionId: w.decision!.decisionId,
    startEvidence: evidence,
  }
  record(w, op, rework ? 'rework' : 'start', 'implementing', '', evidence)
}
export function writable(cwd: string, w: Workflow) {
  requireFlow(
    w.state === 'implementing' &&
      w.execution &&
      w.execution.decisionId === w.decision?.decisionId &&
      w.execution.startSeq > w.decision.seq &&
      w.log[w.execution.startSeq - 1]?.runId === w.execution.runId,
    'START_REQUIRED ' + w.state,
  )
  checkStart(cwd, w)
}
export function inspect(cwd: string, w: Workflow, viewer: string | null = w.ownerSession) {
  const blockers = [...w.holds]
  if (!done(w) && drift(cwd, w)) blockers.push('STALE_REQUEST')
  if (viewer !== w.ownerSession) blockers.push('BINDING_CONFLICT')
  if (w.state === 'pending') blockers.push('APPROVAL_REQUIRED')
  if (w.state === 'approved') blockers.push('START_REQUIRED')
  if (w.state === 'implementing' || w.state === 'approved') {
    try {
      checkedConfig(cwd)
      if (w.state === 'implementing') writable(cwd, w)
      else checkStart(cwd, w)
    } catch (e) {
      blockers.push(String(e))
    }
  }
  return {
    task: w.task,
    slug: w.slug,
    taskId: w.taskId,
    state: w.state,
    stage: stageOf(w),
    seq: w.seq,
    policy: w.policy,
    context: w.context,
    bindingEpoch: w.bindingEpoch,
    revision: w.revision,
    requestId: code(w),
    archive: w.archive?.target,
    runId: w.execution?.runId,
    scope: w.design?.scope,
    questions: w.design?.questions,
    answers: w.design?.answers,
    decision: w.decision,
    openQuestions: openQuestions(w.design),
    canImplement: w.state === 'implementing' && !blockers.length,
    allowedActions: actions(w),
    blockers,
    guardCoverage: coverage(cwd, w.ownerSession),
    nextAction: w.holds.length ? '排除暂停原因并明确恢复' : nextSteps[w.state],
  }
}

// 检测到旧授权失效时单独提交撤销，即使调用方随后失败也不能复活。
export function refresh(cwd: string, w: Workflow) {
  if (done(w)) return
  const stage = drift(cwd, w)
  if (
    !stage &&
    w.design &&
    w.checks.pending &&
    !w.holds.includes('unverified-write') &&
    w.checks.pending !== hash(tree(cwd, w.design.scope))
  ) {
    w.holds.push('unverified-write')
    record(
      w,
      { actionId: randomUUID(), fingerprint: 'external-drift' },
      'hold',
      w.state,
      '批准前文件变化，请核对差异',
    )
    save(cwd, w)
    return
  }
  if (stage) {
    invalidate(w, { actionId: randomUUID(), fingerprint: 'drift' }, stage, '需求或方案已变更')
    save(cwd, w)
  }
}

export function requireDesign(cwd: string, slug: string, session: string) {
  taskLock(cwd, slug, () => {
    const w = load(cwd, slug)
    requireFlow(matches(cwd, w, session), 'BINDING_CONFLICT')
    if (w.policy.designMode !== 'waiver' || done(w)) return
    const op = { actionId: randomUUID(), fingerprint: 'require-design' }
    w.policy.designMode = 'required'
    w.policy.policySource = 'explicit'
    if (w.state === 'exploring') {
      w.requestId = requestCode()
      record(w, op, 'require-design', 'exploring', '用户要求先审阅方案')
    } else invalidate(w, op, 2, '用户要求先审阅方案')
    save(cwd, w)
  })
}

export function execute(cwd: string, slug: string, c: Command): Workflow {
  if (c.action === 'move') return archive(cwd, slug, c)
  if (c.action === 'recover') return archive(cwd, slug)
  const result = projectLock(cwd, () =>
    taskLock(cwd, slug, () => {
      const w = load(cwd, slug)
      const { action, actionId, reason = '', session, evidence } = c
      const previous = action === 'bind' ? structuredClone(w) : null
      const op = { actionId, fingerprint: hash(c) }
      requireFlow(w.taskId === c.taskId && actionId, 'STALE_REQUEST')
      const old = w.log.find((e) => e.actionId === actionId)
      if (old) {
        requireFlow(old.fingerprint === op.fingerprint, 'ACTION_CONFLICT')
        return w
      }
      refresh(cwd, w)
      requireFlow(c.expected === w.seq && (!c.request || c.request === code(w)), 'STALE_REQUEST')
      requireFlow(actions(w).includes(action), 'INVALID_TRANSITION ' + w.state + ' ' + action)
      if (w.holds.includes('unverified-write') && action === 'resume') {
        requireFlow(evidence && c.request === code(w), 'APPROVAL_REQUIRED 请核对现场差异')
      }
      if (action !== 'bind' && !matches(cwd, w, session)) {
        requireFlow(
          evidence?.source === 'local_interactive' ||
            (!session &&
              !w.ownerSession &&
              ['finish', 'submit', 'revise', 'rescope'].includes(action) &&
              stageOf(w) <= 2),
          'BINDING_CONFLICT',
        )
      }
      if (!['pause', 'cancel', 'revoke'].includes(action)) checkedConfig(cwd)
      const user = () => {
        checkUser(w, evidence)
        return evidence
      }
      const event = (state = w.state) => record(w, op, action, state, reason, evidence)
      switch (action) {
        case 'bind': {
          requireFlow(session, 'BINDING_CONFLICT')
          if (w.ownerSession && w.ownerSession !== session) user()
          requireFlow(canSwitch(cwd, session, slug), 'BINDING_CONFLICT 请先暂停当前任务')
          if (matches(cwd, w, session)) return w
          w.bindingEpoch++
          w.requestId = requestCode()
          w.ownerSession = session
          if (w.state === 'pending' && w.design) {
            w.design.requestId = requestCode()
            w.design.issuedTo = w.bindingEpoch
          }
          if (w.state === 'implementing' && !w.holds.includes('handoff')) w.holds.push('handoff')
          event()
          break
        }
        case 'pause':
          requireFlow(!w.holds.length, 'PAUSED')
          w.holds.push(reason || 'paused')
          event()
          break
        case 'resume':
          user()
          if (w.holds.includes('unverified-write') && w.design && w.checks.pending) {
            w.checks.pending = hash(tree(cwd, w.design.scope))
            record(w, op, 'accept_baseline', w.state, '用户核对后保留现场，不追认此前操作', evidence)
          }
          w.holds = []
          if (w.state === 'implementing') {
            delete w.checks.guard
            checkStart(cwd, w)
            w.checks.guard = coverage(cwd, w.ownerSession)
          }
          event()
          break
        case 'cancel':
          user()
          w.cancelledFrom = w.state
          delete w.execution
          delete w.decision
          event('cancelled')
          break
        case 'revoke':
          user()
          invalidate(w, op, w.policy.designMode === 'waiver' ? 1 : 2, '用户撤回')
          break
        case 'rescope':
        case 'revise':
          invalidate(w, op, action === 'revise' ? 2 : 1, reason || action)
          break
        case 'submit':
          submit(cwd, w, false)
          event('pending')
          break
        case 'answer':
        case 'approve':
        case 'approve-start':
          decide(w, op, c, user())
          if (action === 'approve-start') {
            try {
              start(cwd, w, op, user())
            } catch (e) {
              // 批准与开工是两个决定。运行条件不足时仅发布已经生效的批准。
              save(cwd, w)
              throw e
            }
          }
          break
        case 'start':
          requireFlow(c.request === code(w), 'STALE_REQUEST')
          if (w.state === 'exploring') {
            submit(cwd, w, true)
            authorize(w, op, user(), true)
          }
          start(cwd, w, op, user())
          break
        case 'finish':
          if (w.state === 'exploring') {
            artifact(cwd, w, 1)
            w.artifacts = [files[0]]
            w.policy.designMode = 'required'
            event('draft')
          } else if (w.state === 'implementing') {
            writable(cwd, w)
            proof(cwd, w, 3)
            event(w.policy.reviewMode === 'waiver' ? 'delivering' : 'reviewing')
            if (w.policy.reviewMode === 'waiver') record(w, op, 'skip_review', w.state, 'stages.skipReview')
          } else {
            requireFlow(
              validDecision(w) && w.checks[3] && (w.policy.reviewMode === 'waiver' || w.checks[4]),
              'VALIDATION_FAILED',
            )
            verifyProofs(cwd, w)
            proof(cwd, w, 5)
            event(w.policy.archiveStrategy === 'manual' ? 'retained' : 'archive_pending')
          }
          break
        case 'pass':
          requireFlow(validDecision(w) && w.checks[3], 'VALIDATION_FAILED')
          verifyProofs(cwd, w)
          proof(cwd, w, 4)
          event('delivering')
          break
        case 'return':
          requireFlow(reason.trim() && w.execution, 'VALIDATION_FAILED 需要问题编号')
          record(w, op, 'review_issue', w.state, reason)
          start(cwd, w, op, w.execution.startEvidence, true)
          break
        case 'keep':
          user()
          event('retained')
          break
        case 'move':
        case 'recover':
          throw Error('RECOVERY_REQUIRED 请使用归档事务')
      }
      save(cwd, w)
      if (previous) {
        bindIndex(cwd, w)
        if (previous.ownerSession !== w.ownerSession) unbind(cwd, previous)
      }
      if (w.state === 'cancelled' || w.state === 'retained') unbind(cwd, w)
      return w
    }),
  )
  if (result.state === 'archive_pending' && result.policy.archiveStrategy === 'auto') {
    return archive(cwd, slug, command(result, { action: 'move' }))
  }
  return result
}
