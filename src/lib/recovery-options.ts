import { randomUUID } from 'node:crypto'
import { hash } from './workflow-store.ts'
import { pendingEvidence } from './observations.ts'
import { tree, differences, pendingTree } from './design.ts'
import { protectedStage } from './claims.ts'
import { done, record, requestCode, type Workflow } from './workflow.ts'

export function nextReason(w: Workflow) {
  return w.holds.includes('unverified-write')
    ? 'unverified-write'
    : (w.holds.find((h) => h !== 'paused' && h !== 'handoff') ?? (w.holds.includes('handoff') ? 'handoff' : w.holds[0]))
}
interface ResumeOption {
  action: 'resume' | 'design-only'
  reason: string
  remaining: string[]
  returnsToDraft: boolean
  mayWriteProduct: boolean
}
export function recoveryOptions(w: Workflow, blocked: boolean, occupied: boolean, guarded: boolean) {
  const options: ResumeOption[] = []
  if (blocked || done(w) || !w.pause || w.pause.unavailable || !w.ownerSession || !w.holds.length) return options
  const reason = nextReason(w)
  const remaining = w.holds.filter((h) => h !== reason)
  // 只有解除最后一项限制才可能恢复产品写入。核对现场不应顺手解除停写。
  const reopen = remaining.length === 0
  const review = protectedStage(w) && (!!w.designReview || w.stopLevel === 'design')
  if (!reopen || (!review && !(occupied && protectedStage(w)) && !(guarded && w.state === 'implementing')))
    options.push({
      action: 'resume',
      reason,
      remaining,
      returnsToDraft: false,
      mayWriteProduct: reopen && w.state === 'implementing',
    })
  if (reopen && reason === 'paused' && (w.stopLevel === 'all-files' || w.draftFrozen)) {
    options.push({ action: 'design-only', reason, remaining, returnsToDraft: true, mayWriteProduct: false })
  }
  return options
}

export function stopContext(cwd: string, w: Workflow, pendingPaths: string[] = [], live?: ReturnType<typeof tree>) {
  try {
    // 撤回或设计失效会清空活动授权，核对未返回的写入仍须覆盖原来的文件。
    const scope = w.design?.scope ?? w.prior?.scope ?? []
    const current = live ?? tree(cwd, [...new Set([...scope, ...pendingPaths])])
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
export function pauseObservation(cwd: string, w: Workflow, live?: ReturnType<typeof tree>) {
  let context: ReturnType<typeof stopContext>
  let events: string
  try {
    context = stopContext(cwd, w, [], live)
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
      ...(w.draftFrozen || w.holds.length > 1 ? [w.draftFrozen, w.stopLevel, nextReason(w), w.designReview] : []),
      context,
      events,
    ])
  return { context, signature }
}
export function updatePause(cwd: string, w: Workflow, external = false) {
  if (!w.holds.includes('paused')) {
    delete w.stopLevel
    delete w.draftFrozen
    delete w.pauseNote
  }
  if (!w.holds.length || done(w)) {
    delete w.pause
    return
  }
  const { context, signature } = pauseObservation(cwd, w)
  if (w.pause?.signature === signature()) return
  if (external)
    record(w, { actionId: randomUUID(), fingerprint: signature() }, 'checkpoint', w.state, '现场或核对对象已变化')
  w.pause = {
    id: requestCode(),
    at: new Date().toISOString(),
    reason: nextReason(w),
    signature: signature(),
    ...context,
  }
}
