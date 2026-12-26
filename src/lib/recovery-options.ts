import { protectedStage } from './claims.ts'
import { done, type Workflow } from './workflow.ts'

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
