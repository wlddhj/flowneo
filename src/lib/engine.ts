import { answerable, questionGuidance, requiresConfig, configIssue, terminalChoice } from './action-guidance.ts'
import { creationReader, awaitingCreation, creationPreview, creating, pendingUnbound } from './creation-recovery.ts'
import { constraints, constraintLock } from './session-constraints.ts'
import { recoveryOptions, stopContext, pauseObservation, updatePause } from './recovery-options.ts'
import { acceptanceIds } from './schema.ts'
import { readBinding, touchBinding } from './tasks.ts'
import { version } from '../../package.json'
import { randomUUID } from 'node:crypto'
import {
  closingLock,
  drainStops,
  mergeStop,
  stopStatus,
  sessionPending,
  sessionStopIndex,
  occupation,
  occupationReason,
  protectedStage,
  requireFree,
  stopping as stopPending,
} from './claims.ts'
import { inputCoverage, inputEvidence, rejected, refreshRejected } from './input-receipts.ts'
import {
  groupCalls,
  resultHolds,
  requireResultFree,
  legacyIssue,
  pendingEvidence,
  requireSettled,
  receiptDir,
} from './observations.ts'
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
import { authorize, checkUser, code, currentRequest, decide, validDecision, type Intent } from './approval.ts'
import {
  acceptTree,
  adoptBatch,
  beginBatch,
  changeSet,
  closeBatch,
  artifact,
  drift,
  files,
  proof,
  submit,
  tree,
  verifyProofs,
} from './design.ts'
import {
  bindingFile,
  bindIndex,
  bindingStatus,
  canSwitch,
  hash,
  load,
  matches,
  put,
  json,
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
  implicitSeq?: boolean
  cliFingerprint?: string
}
export function command(w: Workflow, input: Intent, evidence?: Evidence): Command {
  return {
    ...input,
    taskId: w.taskId,
    session: w.ownerSession,
    expected: w.seq,
    actionId: randomUUID(),
    evidence,
  }
}

export function coverage(cwd: string, sid: string | null) {
  if (!sid) return 'workflow-only'
  const raw = read(cwd, '.flow-neo/runtime/guard-' + hash(sid) + '.json')
  if (!raw) return 'workflow-only'
  const info = JSON.parse(raw)
  if (info.protocol !== 1 || info.conflict || (info.version && info.version !== version)) return 'conflict'
  return info.version === version && info.probe && info.expires > Date.now() ? 'verified' : 'partial'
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

export function checkStart(cwd: string, w: Workflow, acquiring = true) {
  requireFlow(!stopPending(cwd, w), 'PAUSED 待处理停止请求')
  requireFlow(!w.holds.length && validDecision(w) && !drift(cwd, w), 'APPROVAL_REQUIRED')
  requireFlow(w.ownerSession && matches(cwd, w, w.ownerSession), 'BINDING_CONFLICT')
  guardCheck(cwd, w)
  if (acquiring) requireResultFree(cwd, w.design!.scope)
  requireFree(cwd, w, acquiring)
}
function start(cwd: string, w: Workflow, op: Operation, evidence: Evidence, rework = false) {
  checkStart(cwd, w)
  if (rework) closeBatch(cwd, w)
  const runId = randomUUID()
  const baseline = beginBatch(cwd, w, runId)
  w.checks = { baseline, guard: coverage(cwd, w.ownerSession) }
  w.artifacts = w.artifacts.filter((a) => files.indexOf(a) < 2)
  w.execution = {
    startSeq: w.seq + 1,
    runId,
    decisionId: w.decision!.decisionId,
    startEvidence: evidence,
  }
  record(w, op, rework ? 'rework' : 'start', 'implementing', '', evidence)
}
export function writable(cwd: string, w: Workflow, validated = false) {
  requireFlow(
    w.state === 'implementing' &&
      w.execution &&
      w.execution.decisionId === w.decision?.decisionId &&
      w.execution.startSeq > w.decision.seq &&
      w.log[w.execution.startSeq - 1]?.runId === w.execution.runId,
    'START_REQUIRED ' + w.state,
  )
  checkStart(cwd, w, false)
  if (validated) return
  if (w.batches?.length) changeSet(cwd, w)
  else tree(cwd, w.design!.scope)
}

function legacyGap(w: Workflow) {
  if (w.batches !== undefined || done(w)) return
  w.legacyGap = legacyIssue(w)
  w.batches = []
}

export function reconciliation(cwd: string, w: Workflow) {
  const items = pendingEvidence(cwd, w)
  const context =
    done(w) && w.state !== 'cancelled'
      ? {
          runId: w.execution?.runId,
          holds: w.holds,
          sealed: {
            execution: w.checks[3],
            review: w.policy.reviewMode === 'waiver' ? 'waiver' : w.checks[4],
            summary: w.checks[5],
            delivery: w.checks.delivery,
          },
          directory: taskRoot(w.slug) + '/runs/' + w.execution?.runId,
        }
      : stopContext(
          cwd,
          w,
          items.flatMap((item) => item.paths),
        )
  const digest = hash([w.taskId, w.seq, w.bindingEpoch, w.state, w.execution?.runId, w.holds, context, items])
  return { items, pendingCalls: groupCalls(items), context, digest }
}
function rememberRun(cwd: string, w: Workflow) {
  try {
    closeBatch(cwd, w)
  } catch {
    w.legacyGap = 'INCOMPLETE_BASELINE 批次结束时无法核对现场'
  }
}

function bindingReadiness(cwd: string, w: Workflow, viewer: string | null, restricted: boolean) {
  const target = w.slug
  let current: string | null = null
  const deny = (reason: string) => ({ target, current, canBind: false, reason, requiresConfirmation: false })
  if (!viewer) return deny('SESSION_REQUIRED')
  try {
    current = readBinding(cwd, viewer)
    if (done(w)) return deny('CLOSED')
    if (sessionPending(cwd, viewer) || restricted) return deny('STOP_PENDING')
    if (current && current !== target) {
      const old = load(cwd, current)
      if (old.state === 'archive_pending') return deny('ARCHIVE_PENDING')
      if (old.state === 'archiving') return deny('RECOVERY_REQUIRED')
      if (!done(old) && old.stopLevel === 'all-files') return deny('ALL_FILES')
    }
    if (!canSwitch(cwd, viewer, target)) return deny('ACTIVE_BINDING')
    return {
      target,
      current,
      canBind: true,
      requiresConfirmation: !!w.ownerSession && !matches(cwd, w, viewer),
      reason: current === target && matches(cwd, w, viewer) ? 'MATCHED' : 'READY',
    }
  } catch (error) {
    return deny(String(error).match(/[A-Z][A-Z_]{3,}/)?.[0] ?? 'BINDING_CONFLICT')
  }
}

export function inspect(
  cwd: string,
  w: Workflow,
  viewer: string | null = w.ownerSession,
  reader = creationReader(cwd),
) {
  const blockers = [...w.holds]
  const invalidConfig = configIssue(cwd)
  if (invalidConfig) blockers.push(invalidConfig)
  const sessionConstraints = constraints(cwd, viewer)
  const restricted = !!(sessionConstraints || (viewer && creating(cwd, viewer, reader)))
  const creationRecovery = viewer && restricted ? creationPreview(cwd, viewer, sessionConstraints, reader) : undefined
  const incomplete = pendingUnbound(cwd, w)
  if (incomplete) blockers.push('RECOVERY_REQUIRED')
  const constrained = !!(sessionConstraints || creationRecovery) && viewer === w.ownerSession && !done(w)
  if (constrained) blockers.push('SESSION_CONSTRAINT')
  const stops = done(w) ? undefined : stopStatus(cwd, w)
  // 同一轮 inspect 中仅复用活动设计的完整现场。第二轮和执行前重新读盘。
  let liveTree: ReturnType<typeof tree> | undefined
  const reviewRequired = !!w.designReview && !!w.decision
  if (reviewRequired) blockers.push('DESIGN_REVIEW_REQUIRED')
  const pendingRejection = rejected(cwd, w, code(w))
  if (pendingRejection) blockers.push('REJECTED_REQUEST')
  if (stops?.pending) blockers.push('STOP_PENDING')
  const evidence = inputEvidence(cwd, viewer)
  const input = inputCoverage(evidence)
  const binding = bindingStatus(cwd, w)
  const role = !w.ownerSession
    ? 'unbound'
    : !viewer
      ? 'observer'
      : viewer === w.ownerSession
        ? 'owner'
        : 'other-session'
  const bound = role === 'unbound' || (role === 'owner' && binding === 'matched')
  if (!done(w) && !bound)
    blockers.push(binding === 'matched' ? (role === 'observer' ? 'OBSERVER' : 'OTHER_SESSION') : 'BINDING_CONFLICT')
  let guardCoverage: ReturnType<typeof coverage> = 'workflow-only'
  let observedTree: string | undefined
  let matchesSubmission: boolean | undefined
  let changes: ReturnType<typeof changeSet> | undefined
  let pending: ReturnType<typeof pendingEvidence> = []
  const reasons: string[] = []
  try {
    guardCoverage = coverage(cwd, w.ownerSession)
    if (!['archived', 'archiving', 'cancelled'].includes(w.state) && drift(cwd, w)) blockers.push('STALE_REQUEST')
    if (!['archived', 'archiving'].includes(w.state)) pending = pendingEvidence(cwd, w)
    if (['archive_pending', 'retained'].includes(w.state)) verifyProofs(cwd, w)
    if (!done(w) && w.execution && w.design && w.checks.baseline) {
      const live = (liveTree = tree(cwd, w.design.scope))
      observedTree = hash(live)
      changes = changeSet(cwd, w, live)
      if (['reviewing', 'delivering'].includes(w.state)) {
        matchesSubmission = observedTree === w.checks.tree && !w.checks.reviewChanged
        if (!matchesSubmission) blockers.push('RESULT_CHANGED')
        else
          try {
            verifyProofs(cwd, w, live)
          } catch (e) {
            blockers.push('PROOF_INVALID ' + String(e))
          }
      }
    } else if (
      !done(w) &&
      w.design &&
      w.checks.pending &&
      (observedTree = hash((liveTree = tree(cwd, w.design.scope)))) !== w.checks.pending &&
      !w.holds.includes('unverified-write')
    )
      blockers.push('STALE_REQUEST')
  } catch (e) {
    blockers.push('WORKTREE_UNAVAILABLE ' + String(e))
  }
  if (!done(w) && w.holds.length && w.pause?.signature !== pauseObservation(cwd, w, liveTree).signature())
    blockers.push('STALE_REQUEST')
  if (!done(w) && guardCoverage === 'conflict') blockers.push('GUARD_UNAVAILABLE conflict')
  if (!done(w) && w.policy.guard === 'required' && guardCoverage !== 'verified')
    blockers.push('GUARD_UNAVAILABLE ' + guardCoverage)
  const invalidProof = blockers.some((b) => b.startsWith('PROOF_INVALID'))
  const owner =
    w.design && (protectedStage(w) || ['approved', 'pending'].includes(w.state))
      ? occupation(cwd, w, undefined, !protectedStage(w) || !!w.holds.length)
      : undefined
  if (owner) blockers.push(occupationReason(owner))
  if (w.state === 'pending') blockers.push('APPROVAL_REQUIRED')
  if (w.state === 'approved') blockers.push('START_REQUIRED')
  if (w.state === 'implementing' || w.state === 'approved') {
    try {
      if (!invalidConfig && !w.holds.length) {
        if (w.state === 'implementing') writable(cwd, w, !!changes)
        else checkStart(cwd, w)
      }
    } catch (e) {
      blockers.push(e instanceof Error ? e.message : String(e))
    }
  }
  const unresolved = resultHolds(cwd, (w.design ?? w.prior)?.scope ?? [])
  if (unresolved.length) reasons.push('UNASSIGNED_RESULT')
  const needsReview = !!pending.length || (done(w) && w.holds.includes('unverified-write'))
  if (needsReview) reasons.push('RECONCILE_REQUIRED')
  const available = actions(w)
  if (needsReview && !available.includes('reconcile') && !['archived', 'archiving'].includes(w.state))
    available.push('reconcile')
  const guarded = blockers.some((b) => /GUARD_UNAVAILABLE|INVALID_CONFIG/.test(b))
  const damaged = blockers.some((b) => b.includes('WORKTREE_UNAVAILABLE'))
  const reworkOwner = available.includes('return') && !owner ? occupation(cwd, w) : undefined
  const resumeOptions = recoveryOptions(
    w,
    !bound ||
      !!invalidConfig ||
      constrained ||
      needsReview ||
      !!unresolved.length ||
      damaged ||
      pendingRejection ||
      !!stops?.pending ||
      blockers.includes('STALE_REQUEST'),
    !!owner,
    guarded,
  )
  const readiness = bindingReadiness(cwd, w, viewer, restricted)
  const executable = available.filter((action) => {
    if (incomplete) return false
    if (action === 'bind' && !readiness.canBind) return false
    if (invalidConfig && requiresConfig(action)) return false
    if (
      (sessionConstraints || creationRecovery) &&
      (action === 'bind' || (constrained && !['pause', 'cancel', 'revoke'].includes(action)))
    )
      return false
    if (reviewRequired && ['start', 'return', 'finish', 'pass'].includes(action)) return false
    if (action === 'answer' && !w.design?.questions.length) return false
    if (
      ['approve', 'approve-start'].includes(action) &&
      w.design?.questions.some((q) => !w.design?.answers[q.id] && (q.manual || !q.recommended))
    )
      return false
    if (!w.ownerSession && ['start', 'approve-start', 'resume'].includes(action)) return false
    if (pendingRejection && !['bind', 'pause'].includes(action)) return false
    if (
      (matchesSubmission === false || invalidProof || blockers.includes('STALE_REQUEST')) &&
      ['answer', 'pass', 'finish', 'approve', 'approve-start', 'start'].includes(action)
    )
      return false
    if (blockers.includes('STOP_PENDING')) return false
    if (action === 'resume') return resumeOptions.length > 0
    if (owner && ['approve-start', 'start', 'return', 'pass', 'finish', 'bind'].includes(action)) return false
    if ((guarded || reworkOwner) && action === 'return') return false
    if (damaged && !['pause', 'cancel', 'revoke', 'revise', 'rescope'].includes(action)) return false
    if (!bound && !done(w) && !['bind', 'reconcile', 'cancel', 'revoke'].includes(action)) return false
    if (
      (needsReview || unresolved.length) &&
      [
        'finish',
        'pass',
        'return',
        'move',
        'keep',
        'resume',
        'bind',
        'approve-start',
        'start',
        'revise',
        'rescope',
      ].includes(action)
    )
      return false
    if (guarded && (['start', 'approve-start'].includes(action) || (w.state === 'implementing' && action === 'finish')))
      return false
    if (
      blockers.some((b) => b.includes('OUT_OF_SCOPE')) &&
      ['start', 'approve-start', 'resume', 'finish'].includes(action)
    )
      return false
    if (action === 'reconcile' && !needsReview) return false

    if (action === 'start' && blockers.some((b) => b !== 'START_REQUIRED')) return false
    return true
  })
  function guidance() {
    if (incomplete) return '创建尚未完成，请执行 doctor 并使用原参数和原动作编号重试 task new'
    if (creationRecovery?.recoverable && creationRecovery.pendingStop)
      return '停写已登记，收尾后仍生效。' + creationRecovery.nextAction
    if (blockers.includes('STOP_PENDING'))
      return sessionPending(cwd, w.ownerSession, w)
        ? '会话停写待核实，请运行 doctor --session ' + (w.ownerSession ?? 'ID') + '，在独立终端执行 task reconcile-stop'
        : '停写已登记，请稍后查询任务状态'
    if (
      sessionConstraints &&
      w.state === 'archive_pending' &&
      (executable.includes('keep') || executable.includes('move'))
    )
      return '会话限制已保留。请单独决定保留或归档，随后核对 doctor --session ' + viewer
    if (creationRecovery) return creationRecovery.nextAction
    if (constrained || (sessionConstraints && !w.ownerSession && !done(w)))
      return '请先核对未关联的会话限制，执行 doctor --session ' + viewer
    if (invalidConfig && !done(w)) return '请先修正项目配置 ' + invalidConfig + '，再执行 doctor 核对。'
    if (!done(w) && binding === 'matched' && !bound)
      return role === 'observer'
        ? '当前为旁观查询，请带原会话 --session SID 查看可执行操作。'
        : executable.includes('bind')
          ? '任务属于其他会话。确需接管时请用户在独立终端执行 task bind ' + w.slug + ' --session SID，交接后重新取号。'
          : '任务属于其他会话。当前会话' +
            (readiness.current ? '绑定 ' + readiness.current : '') +
            ' 暂不可切换（' +
            (readiness.canBind ? 'TARGET_BLOCKED' : readiness.reason) +
            '）。请先核对 doctor --session SID 和原任务。'
    if (pendingRejection)
      return '旧操作号已被拒绝，请先核对绑定并执行 task status ' + w.slug + ' 取新号，原操作不会补执行'
    if (damaged || w.pause?.unavailable) return '现场无法核验，请检查目录和文件类型，运行 doctor --task ' + w.slug
    if (blockers.includes('STALE_REQUEST'))
      return '现场已改变，请先执行 task status ' + w.slug + (viewer ? ' --session SID' : '') + ' 刷新状态'
    if (!w.ownerSession && !done(w))
      return (
        '当前文稿未绑定。' +
        (executable.includes('answer') && !executable.includes('approve') ? questionGuidance(w, false) + '。' : '') +
        (executable.includes('approve') ? '可在独立终端单独批准。' : '') +
        (executable.includes('bind')
          ? '开工前请核对并执行 task bind ' + w.slug + ' --session SID 后重新取号。'
          : readiness.reason === 'SESSION_REQUIRED'
            ? '请带 --session SID 查询后核实 task bind 条件。'
            : '当前会话' +
              (readiness.current ? '绑定 ' + readiness.current : '') +
              '，暂不可切换（' +
              (readiness.canBind ? '需核实任务证据' : readiness.reason) +
              '）。' +
              (readiness.reason === 'ARCHIVE_PENDING'
                ? '请先单独保留或归档原任务。'
                : '请先执行 doctor --session SID 核实原任务与限制，再重新查询。'))
      )
    if (!bound && !done(w)) {
      return '绑定异常 ' + binding + '，请运行 doctor --task ' + w.slug + ' 并核对交接'
    }
    if (unresolved.length)
      return (
        (unresolved[0].origin ? '历史任务 ' + unresolved[0].origin.slug + ' 出现新路径。' : '存在未归属回调。') +
        '请在独立终端执行 task reconcile-result --record ' +
        unresolved[0].record
      )
    if (needsReview) return '确认原操作已经停止后，请在独立终端执行 task reconcile ' + w.slug + ' 核对差异'
    if (resumeOptions.length) {
      const first = resumeOptions[0]
      const prefix =
        first.reason === 'unverified-write'
          ? '先核对外部变化，恢复仅接受本次现场，不追认写入。'
          : '当前原因 ' + first.reason + '。'
      const remain = first.remaining.length ? '仍保留 ' + first.remaining.join('、') + '。' : ''
      const draft = resumeOptions.some((o) => o.action === 'design-only')
        ? '可在独立终端 task resume ' + w.slug + ' 选择仅改方案，原批准和批次失效。'
        : ''
      const resume =
        first.action === 'resume'
          ? evidence.status !== 'observed'
            ? '请在独立终端核对差异并执行 task resume ' + w.slug
            : '请核对暂停原因和文件变化，恢复 ' + code(w)
          : ''
      return prefix + remain + draft + resume + (first.mayWriteProduct ? '，成功后恢复产品写入。' : '')
    }
    if (owner) return occupationReason(owner)
    if (guarded) return '请先运行 doctor --session ' + (w.ownerSession ?? 'ID') + ' 核对入口和探测结果'
    if ((w.stopLevel === 'design' || reviewRequired) && executable.includes('revise'))
      return '请先退回设计，执行 design revise ' + w.slug + '，展示新稿并重新确认。'

    if (invalidProof || matchesSubmission === false) {
      if (reworkOwner) return occupationReason(reworkOwner)
      return invalidProof ? '送审凭据损坏，请核对后退回 03 重新送审' : '成果改变，请退回 03 重新验证'
    }
    if (blockers.some((b) => b.includes('OUT_OF_SCOPE'))) return '请先解决范围占用冲突'
    if (executable.includes('answer') && !executable.includes('approve'))
      return questionGuidance(w, evidence.status === 'observed')
    if (evidence.status !== 'observed' && executable.includes('approve'))
      return '展示完整设计。当前会话缺少同版输入观测，请用户在独立终端执行 flowneo design approve ' + w.slug
    if (evidence.status !== 'observed' && executable.includes('start'))
      return '当前会话缺少同版输入观测，请用户在独立终端执行 flowneo task start ' + w.slug
    if (evidence.status === 'observed' && role === 'owner' && bound) {
      if (executable.includes('approve'))
        return (
          '展示完整方案，单独回复“' +
          (openQuestions(w.design).length ? '按推荐批准 ' : '批准 ') +
          code(w) +
          '”仅批准，不开工。'
        )
      if (executable.includes('start')) return '已批准，未开工。单独回复“开工 ' + code(w) + '”。'
    }
    return nextSteps[w.state]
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
    purpose: w.pause
      ? 'resume'
      : w.state === 'pending'
        ? 'approval'
        : w.state === 'approved'
          ? 'start'
          : ['archive_pending', 'retained'].includes(w.state)
            ? 'archive'
            : w.state,
    approvalRequestId: w.decision?.requestId ?? (w.state === 'pending' && !w.pause ? code(w) : w.design?.requestId),
    archive: w.archive?.target,
    runId: w.execution?.runId,
    scope: w.design?.scope,
    questions: w.design?.questions,
    answers: w.design?.answers,
    decision: w.decision,
    openQuestions: openQuestions(w.design),
    answerableQuestions: executable.includes('answer') ? answerable(w).map((q) => q.id) : [],
    sessionConstraints,
    creationRecovery,
    waitingFor: Object.fromEntries(
      (w.design?.questions ?? []).flatMap((q) => {
        const missing = q.depends?.filter((id) => !w.design?.answers[id])
        return missing?.length ? [[q.id, missing]] : []
      }),
    ),
    canImplement: w.state === 'implementing' && !blockers.length,
    allowedActions: available,
    executableActions: executable,
    userRequired: executable.filter(
      (a) =>
        [
          'approve',
          'approve-start',
          'answer',
          'start',
          'cancel',
          'revoke',
          'reconcile',
          'resume',
          'keep',
          'move',
        ].includes(a) ||
        (a === 'bind' && !!w.ownerSession && !bound),
    ),
    occupation: owner,
    reworkBlockedBy: reworkOwner,
    blockers: [...new Set(blockers)],
    guardCoverage,
    guardGuidance:
      guardCoverage === 'workflow-only'
        ? '本会话尚未观察到有效写前检查，请核对 doctor --session 和 Hook 入口。请单独核对输入渠道。'
        : undefined,
    nextAction: guidance(),
    pause: w.pause && { ...w.pause, id: code(w) },
    changes,
    matchesSubmission,
    observedTree,
    legacyGap: legacyIssue(w),
    reviewedEvidence: Object.keys(w.reconciled ?? {}),
    pendingEvidence: pending,
    pendingCalls: groupCalls(pending),
    resultHolds: unresolved,
    verificationScope: 'content-only' as const,
    modeChecked: false,
    inputCoverage: input,
    inputEvidence: evidence,
    viewer: role,
    bindingStatus: binding,
    bindingReadiness:
      executable.includes('bind') || !readiness.canBind
        ? readiness
        : { ...readiness, canBind: false, requiresConfirmation: false, reason: 'TARGET_BLOCKED' },
    refreshRequired:
      !!stops?.pending ||
      pendingRejection ||
      blockers.includes('STALE_REQUEST') ||
      (w.stopLevel === 'design' && !w.designReview),
    pendingStopDigest: stops?.digest,
    draftFrozen: !!w.draftFrozen,
    effectiveDraftFrozen: !!(w.draftFrozen || stops?.draftFrozen || stops?.level === 'all-files'),
    pauseNote: w.pauseNote,
    resumeOptions,
    effectiveStopLevel: stops?.level ?? (w.holds.includes('paused') ? 'unknown' : undefined),
    designReview: w.designReview,
    requireDesign: !!(w.designReview || stops?.requireDesign || w.stopLevel === 'design'),
    stopLevel: w.stopLevel ?? (w.holds.includes('paused') ? 'unknown' : undefined),
    channels: { hostInput: evidence.status === 'observed' && role === 'owner' && bound, independentTerminal: true },
    terminalAction: bound ? terminalChoice(w.slug, executable) : undefined,
    boundaryBlockers: reasons,
    replay: w.replay,
  }
}

// 拒绝过期操作之前，先单独保存失效事件或新的现场核对编号。
export function refresh(cwd: string, w: Workflow) {
  if (awaitingCreation(cwd, w)) return
  // 损坏候选修复后需要用原号归属核对。会话停写尚未处理时不能先刷新该号。
  if (rejected(cwd, w, code(w)) && !sessionStopIndex(cwd).has('invalid:' + w.slug)) refreshRejected(cwd, w)
  if (done(w)) return
  const seq = w.seq
  // 升级时只依据仍在生效的明确 design 暂停，不能从历史文本推断意图。
  if (w.stopLevel === 'design' && !w.designReview) {
    const ref = randomUUID()
    requestReview(cwd, w, ref)
    record(w, { actionId: ref, fingerprint: 'require-design' }, 'require-design', w.state, '保留旧版重审要求')
  }
  const clear = drainStops(cwd, w, (item) => {
    if (item.requireDesign || item.level === 'design') {
      if (requestReview(cwd, w, item.ref, item.level === 'design' && !item.draftFrozen)) return
      if (item.level === 'design' && !item.draftFrozen && !w.decision) {
        record(
          w,
          { actionId: item.ref, fingerprint: 'require-design' },
          'require-design',
          w.state,
          '用户要求先审阅方案',
        )
        return
      }
    }
    mergeStop(w, item)
  })
  if (w.seq !== seq) {
    updatePause(cwd, w)
    save(cwd, w)
  }
  clear()
  let stage
  try {
    stage = drift(cwd, w)
  } catch {
    return
  }
  if (stage) {
    legacyGap(w)
    rememberRun(cwd, w)
    invalidate(w, { actionId: randomUUID(), fingerprint: 'drift' }, stage, '需求、方案或快照已变更')
  } else if (w.design && w.checks.pending && !w.holds.includes('unverified-write')) {
    let current: string
    try {
      current = hash(tree(cwd, w.design.scope))
    } catch {
      return
    }
    if (w.checks.pending !== current) {
      w.holds.push('unverified-write')
      record(
        w,
        { actionId: randomUUID(), fingerprint: 'external-drift' },
        'hold',
        w.state,
        '批准前文件变化，请核对差异',
      )
    }
  }
  updatePause(cwd, w, seq === w.seq)
  if (w.seq !== seq) save(cwd, w)
}

// 尚有执行依据时不能直接改 policy，它也是设计摘要的一部分。
function requestReview(cwd: string, w: Workflow, ref: string, allowReturn = true) {
  const floor = w.state === 'pending' ? w.revision : w.revision + 1
  w.designReview = { ref, revision: w.revision, minimumRevision: Math.max(w.designReview?.minimumRevision ?? 0, floor) }
  if (!w.design) {
    w.policy.designMode = 'required'
    w.policy.policySource = 'explicit'
  } else if (
    allowReturn &&
    w.policy.designMode === 'waiver' &&
    !w.holds.length &&
    !pendingEvidence(cwd, w).length &&
    !resultHolds(cwd, w.design.scope).length
  ) {
    legacyGap(w)
    rememberRun(cwd, w)
    invalidate(w, { actionId: ref, fingerprint: 'require-design' }, 2, '用户要求先审阅方案')
    w.policy.policySource = 'explicit'
    return true
  }
  return false
}

// 仅用于本次终端交接。等待用户时不占锁，也不把这份快照用作授权凭据。
export function handoffDigest(cwd: string, w: Workflow, sid: string) {
  const current = readBinding(cwd, sid)
  const old = current && current !== w.slug ? load(cwd, current) : undefined
  return hash([
    w,
    read(cwd, bindingFile(sid)),
    w.ownerSession && read(cwd, bindingFile(w.ownerSession)),
    old,
    old && stopStatus(cwd, old),
    old && pendingEvidence(cwd, old),
    pendingEvidence(cwd, w),
    stopStatus(cwd, w),
    sessionPending(cwd, sid),
    constraints(cwd, sid),
    creating(cwd, sid),
  ])
}

export function execute(cwd: string, slug: string, c: Command, expectedHandoff?: string): Workflow {
  if (c.action === 'move') return archive(cwd, slug, c)
  if (c.action === 'recover') return archive(cwd, slug)
  const locked = (fn: () => Workflow) =>
    projectLock(cwd, () => (c.action === 'bind' && c.session ? constraintLock(cwd, c.session, fn) : fn()))
  const result = locked(() =>
    taskLock(cwd, slug, () => {
      const w = load(cwd, slug)
      requireFlow(!pendingUnbound(cwd, w), 'RECOVERY_REQUIRED 请使用原参数和原动作编号重试 task new')
      const { action, actionId, reason = '', session, evidence } = c
      if (w.state === 'cancelled' && action === 'reconcile') {
        const fp = receiptDir(w) + '/' + hash(actionId) + '.json'
        const saved = read(cwd, fp)
        requireFlow(c.taskId === w.taskId && actionId, 'STALE_REQUEST')
        requireFlow(!w.log.some((e) => e.actionId === actionId), 'ACTION_CONFLICT')
        if (saved) {
          const receipt = JSON.parse(saved)
          requireFlow(receipt.command === (c.cliFingerprint ?? hash(c)), 'ACTION_CONFLICT')
          return w
        }
        const preview = reconciliation(cwd, w)
        requireFlow(
          evidence?.source === 'local_interactive' &&
            c.expected === w.seq &&
            currentRequest(w, c) &&
            c.reviewDigest === preview.digest &&
            preview.items.length &&
            !('unavailable' in preview.context),
          'STALE_REQUEST 核对已取消任务',
        )
        put(
          cwd,
          fp,
          json({
            taskId: w.taskId,
            actionId,
            command: c.cliFingerprint ?? hash(c),
            source: evidence.source,
            ref: evidence.ref,
            at: new Date().toISOString(),
            digest: preview.digest,
            fingerprints: preview.items.map((i) => i.fingerprint),
          }),
        )
        return w
      }
      function verifyHandoff() {
        if (expectedHandoff !== undefined)
          requireFlow(
            session && action === 'bind' && handoffDigest(cwd, load(cwd, slug), session) === expectedHandoff,
            'STALE_REQUEST 交接现场已变化，请重新核对任务和会话',
          )
      }
      verifyHandoff()
      const previous = action === 'bind' ? structuredClone(w) : null
      const op = {
        actionId,
        fingerprint: hash({
          ...c,
          ...(c.implicitSeq ? { expected: undefined } : {}),
          ...(c.evidence?.source === 'local_interactive' ? { evidence: { source: c.evidence.source } } : {}),
        }),
        inputSeq: c.expected,
        cliFingerprint: c.cliFingerprint,
      }
      requireFlow(w.taskId === c.taskId && actionId, 'STALE_REQUEST')
      const old = w.log.find((e) => e.actionId === actionId)
      if (old) {
        requireFlow(old.fingerprint === op.fingerprint, 'ACTION_CONFLICT')
        const events = w.log.filter((e) => e.actionId === actionId)
        if (!['pause', 'cancel', 'revoke'].includes(action)) refresh(cwd, w)
        if (
          action === 'bind' &&
          w.ownerSession === session &&
          !matches(cwd, w, session) &&
          session &&
          !creating(cwd, session) &&
          !constraints(cwd, session) &&
          !sessionPending(cwd, session) &&
          canSwitch(cwd, session, slug)
        )
          bindIndex(cwd, w)
        return { ...w, replay: { firstSeq: old.seq, lastSeq: events.at(-1)!.seq } }
      }
      const checkRejected = () => requireFlow(!rejected(cwd, w, c.request), 'STALE_REQUEST 旧号已拒绝，请重新取号')
      checkRejected()
      const stopping = ['pause', 'cancel', 'revoke'].includes(action)
      if (!stopping) {
        refresh(cwd, w)
        if (w.design) drift(cwd, w)
      }
      requireFlow(c.expected === w.seq && (!c.request || currentRequest(w, c)), 'STALE_REQUEST')
      legacyGap(w)
      requireFlow(
        actions(w).includes(action) ||
          (action === 'reconcile' && !['cancelled', 'archived', 'archiving'].includes(w.state)),
        'INVALID_TRANSITION ' + w.state + ' ' + action,
      )
      if (
        !stopping &&
        ['return', 'finish', 'pass', 'keep', 'bind', 'resume', 'approve-start', 'start', 'revise', 'rescope'].includes(
          action,
        )
      )
        requireSettled(cwd, w)
      if (!stopping && action !== 'reconcile' && w.design && w.checks.pending && !w.holds.length) {
        requireFlow(hash(tree(cwd, w.design.scope)) === w.checks.pending, 'STALE_REQUEST 现场改变')
      }
      if (
        action !== 'bind' &&
        !stopping &&
        action !== 'reconcile' &&
        w.ownerSession &&
        !matches(cwd, w, w.ownerSession) &&
        !done(w)
      )
        throw Error('BINDING_CONFLICT 请先核对并交接')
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
      if (requiresConfig(action)) checkedConfig(cwd)
      if (!stopping && !done(w) && w.ownerSession)
        requireFlow(
          !creating(cwd, w.ownerSession) && !constraints(cwd, w.ownerSession),
          'STOP_PENDING 未完成创建或未关联限制',
        )
      touchBinding(cwd, w, session)
      if (!stopping && !done(w)) adoptBatch(cwd, w)
      const user = () => {
        checkUser(w, evidence)
        return evidence
      }
      const event = (state = w.state) => record(w, op, action, state, reason, evidence)
      if (!stopping) requireFlow(!stopPending(cwd, w), 'PAUSED 待处理停止请求')
      if (['finish', 'pass'].includes(action) && protectedStage(w)) requireFree(cwd, w, false)
      switch (action) {
        case 'bind': {
          requireFlow(session, 'BINDING_CONFLICT')
          if (w.ownerSession && !matches(cwd, w, session)) user()
          requireFlow(
            !sessionPending(cwd, session) && !creating(cwd, session) && !constraints(cwd, session),
            'STOP_PENDING',
          )
          requireFlow(canSwitch(cwd, session, slug), 'BINDING_CONFLICT 请先暂停当前任务')
          if (matches(cwd, w, session)) return w
          if (protectedStage(w) && !w.holds.length) requireFree(cwd, w)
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
          w.holds.push('paused')
          if (reason) w.pauseNote = reason
          w.stopLevel = 'development'
          event()
          break
        case 'reconcile': {
          const actor = user()
          requireFlow(actor.source === 'local_interactive' || w.context === 'simulation', 'INTERACTIVE_REQUIRED')
          const preview = reconciliation(cwd, w)
          requireFlow(c.reviewDigest === preview.digest && currentRequest(w, c), 'STALE_REQUEST 核对对象变化')
          requireFlow(
            !('unavailable' in preview.context) && (preview.items.length || w.holds.includes('unverified-write')),
            'INVALID_TRANSITION 没有可核对项或现场不可读',
          )
          if (done(w)) {
            requireFlow(validDecision(w) && !drift(cwd, w), 'VALIDATION_FAILED')
            verifyProofs(cwd, w)
            w.holds = w.holds.filter((x) => x !== 'unverified-write')
          }
          w.reconciled ??= {}
          for (const item of preview.items) w.reconciled[item.id] = item.fingerprint
          if (w.legacyGap && w.execution && !w.checks.baseline && w.design) {
            const files = tree(cwd, w.design.scope)
            requireFlow(
              'treeDigest' in preview.context && hash(files) === preview.context.treeDigest,
              'STALE_REQUEST 基线变化',
            )
            w.checks.baseline = JSON.stringify(files)
          }
          if (!done(w)) adoptBatch(cwd, w)
          record(w, op, 'reconcile', w.state, '用户核对，保留原证据及未知项', actor)
          w.log.at(-1)!.reconciled = preview.items.map((x) => x.id)
          w.log.at(-1)!.checkpoint = preview.digest
          break
        }
        case 'resume': {
          user()
          requireFlow(w.pause && !w.pause.unavailable && currentRequest(w, c), 'STALE_REQUEST 请核对暂停编号')
          requireFlow(stopContext(cwd, w).treeDigest === w.pause.treeDigest, 'STALE_REQUEST 现场再次变化')
          const state = inspect(cwd, w)
          const option = state.resumeOptions.find((o) => o.action === (c.designOnly ? 'design-only' : 'resume'))
          if (!option) {
            if (c.designOnly) throw Error('RECONCILE_REQUIRED 请先处理其他暂停')
            if (state.occupation) throw Error(occupationReason(state.occupation))
            if (state.blockers.some((b) => b.startsWith('GUARD_UNAVAILABLE'))) throw Error('GUARD_UNAVAILABLE')
            throw Error('APPROVAL_REQUIRED 请先退回设计并重新确认')
          }
          if (c.designOnly) {
            requireFlow(evidence?.source === 'local_interactive', 'INTERACTIVE_REQUIRED')
            rememberRun(cwd, w)
            w.holds = []
            w.policy.designMode = 'required'
            w.policy.policySource = 'explicit'
            invalidate(w, op, stageOf(w) === 1 ? 1 : 2, '用户解除停写，仅退回方案', evidence)
            break
          }
          if (w.pause.reason === 'unverified-write' && w.design && w.checks.pending) {
            const current = tree(cwd, w.design.scope)
            requireFlow(hash(current) === w.pause.treeDigest, 'STALE_REQUEST')
            acceptTree(cwd, w, current)
            record(w, op, 'accept_baseline', w.state, '用户核对后保留现场，不追认此前操作', evidence)
          }

          const checkpoint = w.pause.signature
          w.holds = option.remaining
          if (w.state === 'implementing' && !w.holds.length) {
            delete w.checks.guard
            checkStart(cwd, w)
            w.checks.guard = coverage(cwd, w.ownerSession)
          }
          if (protectedStage(w) && !w.holds.length) requireFree(cwd, w)
          if (['reviewing', 'delivering'].includes(w.state) && w.pause.treeDigest !== w.checks.tree)
            w.checks.reviewChanged = 'true'
          event()
          w.log.at(-1)!.checkpoint = checkpoint
          break
        }
        case 'cancel':
          rememberRun(cwd, w)
          user()
          w.cancelledFrom = w.state
          delete w.execution
          delete w.decision
          delete w.designReview
          w.holds = []
          event('cancelled')
          break
        case 'revoke':
          user()
          rememberRun(cwd, w)
          w.holds = w.holds.filter(
            (h) => h === 'unverified-write' || (h === 'paused' && (w.stopLevel === 'all-files' || !!w.draftFrozen)),
          )
          invalidate(w, op, w.policy.designMode === 'waiver' ? 1 : 2, '用户撤回', evidence)
          break
        case 'rescope':
        case 'revise':
          rememberRun(cwd, w)
          w.holds = w.holds.filter((h) => h === 'unverified-write')
          invalidate(w, op, action === 'revise' ? 2 : 1, reason || action, evidence)
          break
        case 'submit':
          submit(cwd, w, false)
          event('pending')
          w.log.at(-1)!.snapshotDigest = hash(w.design)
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
              checkRejected()
              requireFlow(!stopPending(cwd, w), 'PAUSED 待处理停止请求')
              save(cwd, w)
              throw e
            }
          }
          break
        case 'start':
          requireFlow(currentRequest(w, c), 'STALE_REQUEST')
          if (w.state === 'exploring') {
            submit(cwd, w, true)
            authorize(w, op, user(), true)
            w.log.at(-1)!.snapshotDigest = hash(w.design)
          }
          start(cwd, w, op, user())
          break
        case 'finish':
          if (w.state === 'exploring') {
            acceptanceIds(artifact(cwd, w, 1))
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
            closeBatch(cwd, w, true)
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
      if (!stopping) requireFlow(!stopPending(cwd, w), 'PAUSED 待处理停止请求')
      // 输入登记不等待项目锁，操作期间可能有另一任务重新取得保护。
      if (
        !stopping &&
        ['start', 'approve-start', 'return', 'resume', 'finish', 'pass'].includes(action) &&
        (protectedStage(w) || (action === 'finish' && done(w))) &&
        !w.holds.length
      )
        requireFree(cwd, w, false)
      checkRejected()
      verifyHandoff()
      updatePause(cwd, w)
      if (done(w))
        closingLock(cwd, w, () => {
          if (action === 'finish') requireFlow(!stopPending(cwd, w), 'PAUSED 待处理停止请求')
          save(cwd, w)
        })
      else save(cwd, w)
      if (previous) {
        bindIndex(cwd, w)
        if (previous.ownerSession !== w.ownerSession) unbind(cwd, previous)
      }
      if (w.state === 'cancelled' || w.state === 'retained') unbind(cwd, w)
      return w
    }),
  )
  if (
    !result.replay &&
    c.action === 'finish' &&
    result.state === 'archive_pending' &&
    result.policy.archiveStrategy === 'auto'
  ) {
    return archive(cwd, slug, command(result, { action: 'move' }))
  }
  return result
}
