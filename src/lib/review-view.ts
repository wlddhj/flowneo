import { differences, submittedTree, tree, verifyProofs, drift, changeSet } from './design.ts'
import { inspect } from './engine.ts'
import { hash, load, matches } from './workflow-store.ts'
import { requireFlow } from './workflow.ts'

// 不走 refresh，不写索引、锁文件或工作流工件。游标只能继续读取同一份观察结果。
export function reviewView(cwd: string, slug: string, session: string | null, flags: Map<string, string>) {
  const w = load(cwd, slug)
  requireFlow(session && matches(cwd, w, session), 'BINDING_CONFLICT')
  requireFlow(['reviewing', 'delivering'].includes(w.state) && w.execution && w.design, 'INVALID_TRANSITION 尚未送审')
  const runId = w.execution.runId
  requireFlow(!flags.has('--run-id') || flags.get('--run-id') === runId, 'STALE_REQUEST 批次已变化')
  requireFlow(!drift(cwd, w), 'STALE_REQUEST 设计已改变')
  const limit = Number(flags.get('--limit') ?? 100)
  requireFlow(
    /^[1-9]\d*$/.test(flags.get('--limit') ?? '100') && Number.isInteger(limit) && limit >= 1 && limit <= 500,
    'INVALID_ARGUMENT --limit',
  )
  const state = inspect(cwd, w, session)
  const before = submittedTree(cwd, w)
  const current = tree(cwd, w.design.scope)
  const matchesSubmission = w.checks.tree === hash(current)
  requireFlow(
    hash(current) === state.observedTree && (matchesSubmission && !w.checks.reviewChanged) === state.matchesSubmission,
    'STALE_REQUEST 请重新核验现场',
  )
  if (matchesSubmission && !w.checks.reviewChanged) verifyProofs(cwd, w, current)
  const changes = changeSet(cwd, w, current)
  const since = before && differences(before, current)
  const paths = [...new Set([...Object.values(changes).flat(), ...Object.values(since ?? {}).flat()])].sort()
  const digest = hash([
    w.taskId,
    w.seq,
    runId,
    current,
    paths,
    state.pendingEvidence,
    state.resultHolds,
    state.blockers,
  ])
  const cursor = flags.get('--cursor') ?? '0-' + digest
  const [index, id, ...extra] = cursor.split('-')
  const start = Number(index)
  requireFlow(
    /^\d+$/.test(index) &&
      !extra.length &&
      id === digest &&
      Number.isSafeInteger(start) &&
      start >= 0 &&
      start <= paths.length,
    'STALE_REQUEST 请从第一页重新查询',
  )
  const set = new Set(paths.slice(start, start + limit))
  const page = (obj: Record<string, string[]>) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v.filter((p) => set.has(p))]))
  const after = load(cwd, slug)
  requireFlow(hash(after) === hash(w) && matches(cwd, after, session) && !drift(cwd, after), 'STALE_REQUEST 任务已改变')
  const truncated = start + limit < paths.length
  return {
    slug,
    taskId: w.taskId,
    seq: w.seq,
    revision: w.revision,
    runId,
    observedAt: new Date().toISOString(),
    matchesSubmission: state.matchesSubmission,
    submissionDetail: before ? 'paths' : 'digest-only',
    sinceSubmission: since && page(since),
    changes: page(changes),
    total: paths.length,
    truncated,
    nextCursor: truncated ? start + limit + '-' + digest : undefined,
    files: [...set].map((path) => ({
      path,
      current: current[path] ?? null,
      submitted: before?.[path] ?? null,
    })),
    evidence: {
      submission: w.checks[3],
      review: w.checks[4],
      tree: w.checks.tree,
      currentTree: hash(current),
    },
    pendingCount: state.pendingEvidence.length,
    pendingCallCount: state.pendingCalls.length,
    resultHolds: state.resultHolds,
    verificationScope: state.verificationScope,
    modeChecked: state.modeChecked,
    blockers: state.blockers,
    effectiveStopLevel: state.effectiveStopLevel,
    designReview: state.designReview,
    requireDesign: state.requireDesign,
    refreshRequired: state.refreshRequired,
    occupation: state.occupation && {
      ...state.occupation,
      paths: state.occupation.paths.slice(0, limit),
      total: state.occupation.paths.length,
    },
    reworkBlockedBy: state.reworkBlockedBy?.slug,
    userRequired: state.userRequired,
    executableActions: state.executableActions,
    nextAction: state.nextAction,
  }
}
