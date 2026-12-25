import { version } from '../../package.json'
import { randomUUID } from 'node:crypto'
import { legacyIssue, pendingEvidence, requireSettled } from './observations.ts'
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
import {
  acceptTree,
  adoptBatch,
  beginBatch,
  changeSet,
  closeBatch,
  differences,
  pendingTree,
  artifact,
  drift,
  files,
  overlaps,
  proof,
  submit,
  tree,
  verifyProofs,
} from './design.ts'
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
  implicitSeq?: boolean
  cliFingerprint?: string
}
export function command(w: Workflow, input: Intent, evidence?: Evidence): Command {
  return { ...input, taskId: w.taskId, session: w.ownerSession, expected: w.seq, actionId: randomUUID(), evidence }
}

export function coverage(cwd: string, sid: string | null) {
  if (!sid) return 'workflow-only'
  const raw = read(cwd, '.flow-neo/runtime/guard-' + hash(sid) + '.json')
  if (!raw) return 'workflow-only'
  const info = JSON.parse(raw)
  if (info.protocol !== 1 || info.conflict || (info.version && info.version !== version)) return 'conflict'
  return info.version === version && info.probe && info.expires > Date.now() ? 'verified' : 'partial'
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
  checkStart(cwd, w)
  if (validated) return
  if (w.batches?.length) changeSet(cwd, w)
  else tree(cwd, w.design!.scope)
}

function legacyGap(w: Workflow) {
  if (w.batches !== undefined || done(w)) return
  w.legacyGap = legacyIssue(w)
  w.batches = []
}

function stopContext(cwd: string, w: Workflow, pendingPaths: string[] = []) {
  try {
    // 撤回或设计失效会清空活动授权，核对未返回的写入仍须覆盖原来的文件。
    const scope = w.design?.scope ?? w.prior?.scope ?? []
    const current = tree(cwd, [...new Set([...scope, ...pendingPaths])])
    const before = pendingTree(cwd, w) ?? (w.checks.baseline ? JSON.parse(w.checks.baseline) : undefined)
    return {
      treeDigest: hash(current),
      changes: before ? differences(before, current) : undefined,
      ...(scope.length && !before
        ? { unknown: '缺少原始路径明细，仅可核对当前现场', currentPaths: Object.keys(current).sort() }
        : {}),
      baselineAt: w.design && w.log[(w.execution?.startSeq ?? w.design.submittedSeq) - 1]?.at,
    }
  } catch {
    return { treeDigest: undefined, unavailable: 'WORKTREE_UNAVAILABLE 请核对范围、文件类型或历史依据' }
  }
}
export function reconciliation(cwd: string, w: Workflow) {
  const items = pendingEvidence(cwd, w)
  const context = done(w)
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
  return { items, context, digest }
}
function updatePause(cwd: string, w: Workflow, external = false) {
  if (!w.holds.length || done(w)) {
    delete w.pause
    return
  }
  let context: ReturnType<typeof stopContext>
  let events: string
  try {
    context = stopContext(cwd, w)
    events = hash(pendingEvidence(cwd, w))
  } catch {
    context = { treeDigest: undefined, unavailable: 'EVIDENCE_UNAVAILABLE' }
    events = 'invalid'
  }
  const signature = () =>
    hash([
      w.taskId,
      w.seq,
      w.ownerSession,
      w.bindingEpoch,
      w.state,
      w.revision,
      w.execution?.runId,
      w.holds,
      context,
      events,
    ])
  if (w.pause?.signature === signature()) return
  if (external)
    record(w, { actionId: randomUUID(), fingerprint: signature() }, 'checkpoint', w.state, '现场或核对对象已变化')
  w.pause = {
    id: requestCode(),
    at: new Date().toISOString(),
    reason: w.holds[0],
    signature: signature(),
    ...context,
  }
}

function rememberRun(cwd: string, w: Workflow) {
  try {
    closeBatch(cwd, w)
  } catch {
    w.legacyGap = 'INCOMPLETE_BASELINE 批次结束时无法核对现场'
  }
}

export function inspect(cwd: string, w: Workflow, viewer: string | null = w.ownerSession) {
  const blockers = [...w.holds]
  const bound = viewer === w.ownerSession && (!viewer || matches(cwd, w, viewer))
  if (!done(w) && !bound) blockers.push('BINDING_CONFLICT')
  let guardCoverage: ReturnType<typeof coverage> = 'workflow-only'
  let changes: ReturnType<typeof changeSet> | undefined
  let pending: ReturnType<typeof pendingEvidence> = []
  const reasons: string[] = []
  try {
    guardCoverage = coverage(cwd, w.ownerSession)
    if (!['archived', 'archiving', 'cancelled'].includes(w.state) && drift(cwd, w)) blockers.push('STALE_REQUEST')
    if (['archive_pending', 'retained'].includes(w.state)) verifyProofs(cwd, w)
    if (!done(w) && w.execution && w.design && w.checks.baseline) changes = changeSet(cwd, w)
    else if (
      !done(w) &&
      w.design &&
      w.checks.pending &&
      hash(tree(cwd, w.design.scope)) !== w.checks.pending &&
      !w.holds.includes('unverified-write')
    )
      blockers.push('STALE_REQUEST')
    if (!['archived', 'archiving'].includes(w.state)) pending = pendingEvidence(cwd, w)
  } catch (e) {
    blockers.push('WORKTREE_UNAVAILABLE ' + String(e))
  }
  if (!done(w) && guardCoverage === 'conflict') blockers.push('GUARD_UNAVAILABLE conflict')
  if (!done(w) && w.policy.guard === 'required' && guardCoverage !== 'verified')
    blockers.push('GUARD_UNAVAILABLE ' + guardCoverage)
  if (!done(w) && w.design && ['approved', 'implementing', 'pending'].includes(w.state)) {
    const owner = conflict(cwd, w)
    if (owner) blockers.push('OUT_OF_SCOPE 路径已被占用 ' + owner)
  }
  if (w.state === 'pending') blockers.push('APPROVAL_REQUIRED')
  if (w.state === 'approved') blockers.push('START_REQUIRED')
  if (w.state === 'implementing' || w.state === 'approved') {
    try {
      checkedConfig(cwd)
      if (!w.holds.length) {
        if (w.state === 'implementing') writable(cwd, w, !!changes)
        else checkStart(cwd, w)
      }
    } catch (e) {
      blockers.push(String(e))
    }
  }
  const needsReview = !!pending.length || (done(w) && w.holds.includes('unverified-write'))
  if (needsReview) reasons.push('RECONCILE_REQUIRED')
  const available = actions(w)
  if (needsReview && !available.includes('reconcile') && !['archived', 'archiving', 'cancelled'].includes(w.state))
    available.push('reconcile')
  const guarded = blockers.some((b) => /GUARD_UNAVAILABLE|INVALID_CONFIG/.test(b))
  const damaged = blockers.some((b) => b.includes('WORKTREE_UNAVAILABLE'))
  const executable = available.filter((action) => {
    if (damaged && !['pause', 'cancel', 'revoke', 'revise', 'rescope'].includes(action)) return false
    if (!bound && !done(w) && !['bind', 'reconcile', 'cancel', 'revoke'].includes(action)) return false
    if (
      needsReview &&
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
    if (
      guarded &&
      (['start', 'approve-start'].includes(action) ||
        (w.state === 'implementing' && ['resume', 'finish'].includes(action)))
    )
      return false
    if (
      blockers.some((b) => b.includes('OUT_OF_SCOPE')) &&
      ['start', 'approve-start', 'resume', 'finish'].includes(action)
    )
      return false
    if (action === 'reconcile' && !needsReview) return false
    if (action === 'resume' && w.pause?.unavailable) return false
    if (action === 'start' && blockers.some((b) => b !== 'START_REQUIRED')) return false
    return true
  })
  const nextAction = damaged
    ? '现场无法核验，请检查目录和文件类型，运行 doctor --task ' + w.slug
    : !bound && !done(w)
      ? '绑定失效，请运行 doctor --task ' + w.slug + ' 并核对交接'
      : needsReview
        ? '请在独立终端执行 task reconcile ' + w.slug + ' 核对差异'
        : w.holds.length && !guarded
          ? '请核对暂停原因和文件变化，恢复 ' + code(w)
          : guarded
            ? '请先运行 doctor --session ' + (w.ownerSession ?? 'ID') + ' 核对入口和探测结果'
            : blockers.some((b) => b.includes('OUT_OF_SCOPE'))
              ? '请先解决范围占用冲突'
              : nextSteps[w.state]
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
    approvalRequestId: w.design?.requestId,
    archive: w.archive?.target,
    runId: w.execution?.runId,
    scope: w.design?.scope,
    questions: w.design?.questions,
    answers: w.design?.answers,
    decision: w.decision,
    openQuestions: openQuestions(w.design),
    canImplement: w.state === 'implementing' && !blockers.length,
    allowedActions: available,
    executableActions: executable,
    blockers: [...new Set(blockers)],
    guardCoverage,
    nextAction,
    pause: w.pause,
    changes,
    legacyGap: legacyIssue(w),
    reviewedEvidence: Object.keys(w.reconciled ?? {}),
    pendingEvidence: pending,
    boundaryBlockers: reasons,
    replay: w.replay,
  }
}

// 拒绝过期操作之前，先单独保存失效事件或新的现场核对编号。
export function refresh(cwd: string, w: Workflow) {
  if (done(w)) return
  const seq = w.seq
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

export function requireDesign(cwd: string, slug: string, session: string, actionId: string = randomUUID()) {
  taskLock(cwd, slug, () => {
    const w = load(cwd, slug)
    requireFlow(matches(cwd, w, session), 'BINDING_CONFLICT')
    if (w.policy.designMode !== 'waiver' || done(w)) return
    const op = { actionId, fingerprint: 'require-design' }
    w.policy.designMode = 'required'
    w.policy.policySource = 'explicit'
    if (w.state === 'exploring') {
      w.requestId = requestCode()
      record(w, op, 'require-design', 'exploring', '用户要求先审阅方案')
    } else {
      legacyGap(w)
      rememberRun(cwd, w)
      invalidate(w, op, 2, '用户要求先审阅方案')
    }
    updatePause(cwd, w)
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
          canSwitch(cwd, session, slug)
        )
          bindIndex(cwd, w)
        return { ...w, replay: { firstSeq: old.seq, lastSeq: events.at(-1)!.seq } }
      }
      const stopping = ['pause', 'cancel', 'revoke'].includes(action)
      if (!stopping) {
        refresh(cwd, w)
        if (w.design) drift(cwd, w)
      }
      requireFlow(
        c.expected === w.seq &&
          (!c.request || c.request === code(w) || (action === 'revoke' && c.request === w.design?.requestId)),
        'STALE_REQUEST',
      )
      legacyGap(w)
      requireFlow(
        actions(w).includes(action) ||
          (action === 'reconcile' && !['cancelled', 'archived', 'archiving'].includes(w.state)),
        'INVALID_TRANSITION ' + w.state + ' ' + action,
      )
      if (
        !stopping &&
        [
          'return',
          'finish',
          'pass',
          'keep',
          'bind',
          'resume',
          'approve-start',
          'start',
          'revise',
          'rescope',
        ].includes(action)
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
      if (!['pause', 'cancel', 'revoke'].includes(action)) checkedConfig(cwd)
      if (!stopping && !done(w)) adoptBatch(cwd, w)
      const user = () => {
        checkUser(w, evidence)
        return evidence
      }
      const event = (state = w.state) => record(w, op, action, state, reason, evidence)
      switch (action) {
        case 'bind': {
          requireFlow(session, 'BINDING_CONFLICT')
          if (w.ownerSession && !matches(cwd, w, session)) user()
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
        case 'reconcile': {
          const actor = user()
          requireFlow(actor.source === 'local_interactive' || w.context === 'simulation', 'INTERACTIVE_REQUIRED')
          const preview = reconciliation(cwd, w)
          requireFlow(c.reviewDigest === preview.digest && c.request === code(w), 'STALE_REQUEST 核对对象变化')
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
        case 'resume':
          user()
          requireFlow(w.pause && !w.pause.unavailable && c.request === w.pause.id, 'STALE_REQUEST 请核对暂停编号')
          requireFlow(stopContext(cwd, w).treeDigest === w.pause.treeDigest, 'STALE_REQUEST 现场再次变化')
          if (w.pause.reason === 'unverified-write' && w.design && w.checks.pending) {
            const current = tree(cwd, w.design.scope)
            requireFlow(hash(current) === w.pause.treeDigest, 'STALE_REQUEST')
            acceptTree(cwd, w, current)
            record(w, op, 'accept_baseline', w.state, '用户核对后保留现场，不追认此前操作', evidence)
          }
          const checkpoint = w.pause.signature
          w.holds = w.holds.filter((reason) => reason !== w.pause!.reason)
          if (w.state === 'implementing' && !w.holds.length) {
            delete w.checks.guard
            checkStart(cwd, w)
            w.checks.guard = coverage(cwd, w.ownerSession)
          }
          event()
          w.log.at(-1)!.checkpoint = checkpoint
          break
        case 'cancel':
          rememberRun(cwd, w)
          user()
          w.cancelledFrom = w.state
          delete w.execution
          delete w.decision
          w.holds = []
          event('cancelled')
          break
        case 'revoke':
          user()
          rememberRun(cwd, w)
          w.holds = w.holds.filter((h) => h === 'unverified-write')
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
      updatePause(cwd, w)
      save(cwd, w)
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
