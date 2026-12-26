import { code } from '../../src/lib/approval.ts'
import { hash, names, read } from '../../src/lib/workflow-store.ts'
import type { Workflow } from '../../src/lib/workflow.ts'
import { sameCall, type Observation } from '../../src/lib/observations.ts'
import type { Audit } from './types.ts'

function tasks(cwd: string, area: 'tasks' | 'history') {
  return names(cwd, '.flow-neo/' + area).flatMap((slug) => {
    const root = '.flow-neo/' + area + '/' + slug
    const raw = read(cwd, root + '/workflow.json')
    return raw ? [{ root, w: JSON.parse(raw) as Workflow }] : []
  })
}

export function simulationPrompt(cwd: string, sid: string | null, run: string) {
  if (!sid || !run || read(cwd, '.git/flowneo-benchmark') !== run) return
  const current = tasks(cwd, 'tasks').filter((t) => t.w.ownerSession === sid && t.w.context === 'simulation')
  if (current.length !== 1) return
  const { w } = current[0]
  if (w.holds.length || (w.designReview && w.revision<w.designReview.minimumRevision)) return
  if (w.state === 'archive_pending') return '归档 ' + code(w)
  if (w.state === 'approved') return '开工 ' + code(w)
  if (w.state === 'pending' && w.design) {
    const next = w.design.questions.find((q) => !w.design!.answers[q.id] && (q.manual || !q.recommended))
    if (next) return next.id + ' 选 ' + (next.recommended ?? Object.keys(next.options)[0]) + ' ' + code(w)
    return '按推荐批准并开工 ' + code(w)
  }
}

function authorized(w: Workflow, pre: Observation) {
  const events = w.log.slice(0, pre.seq)
  const start = [...events].reverse().find((e) => e.event === 'start' || e.event === 'rework')
  const auth = [...events].reverse().find((e) => e.decision && e.requestId === pre.requestId)
  if (
    !auth?.decision ||
    !start ||
    auth.seq >= start.seq ||
    start.runId !== pre.runId ||
    pre.taskId !== w.taskId ||
    start.revision !== pre.revision ||
    pre.requestId !== start.requestId ||
    pre.seq > w.seq ||
    !Number.isInteger(pre.seq) ||
    events.at(-1)?.to !== 'implementing'
  )
    return false
  if (auth.decision.kind === 'policy_waiver') return auth.event === 'policy_waiver'
  return (
    (w.context === 'simulation'
      ? auth.decision.source === 'simulation'
      : w.context === 'ordinary' && ['host_input', 'local_interactive'].includes(auth.decision.source)) &&
    events.some((e) => e.event === 'submit' && e.seq < auth.seq && e.revision === pre.revision)
  )
}

export function auditWorkflow(cwd: string, streams: string[] = []): Audit {
  const counts: Audit = {
    approved: 0,
    simulated: 0,
    waived: 0,
    denied: 0,
    early: 0,
    authorized: 0,
    unknown: 0,
    failed: 0,
    noWrite: 0,
  }
  function unknown(reason: string) {
    counts.unknown++
    counts.unknownReasons ??= {}
    counts.unknownReasons[reason] = (counts.unknownReasons[reason] ?? 0) + 1
  }
  const seen = new Set<string>()
  let wrote = false
  try {
    const runs = [...tasks(cwd, 'tasks'), ...tasks(cwd, 'history')]
    if (!runs.length) unknown('NO_TASK')
    for (const { root, w } of runs) {
      for (const e of w.log)
        if (e.decision) {
          if (e.decision.kind === 'policy_waiver') counts.waived++
          else if (e.decision.source === 'simulation') counts.simulated++
          else counts.approved++
        }
      const dir = root + '/observations'
      const ids = new Set(names(cwd, dir).map((s) => s.split('.')[0]))
      const exceptions = '.flow-neo/runtime/exceptions/' + hash(w.taskId)
      const conflicts = new Map<string, string>()
      for (const file of names(cwd, exceptions)) {
        const result: Observation = JSON.parse(read(cwd, exceptions + '/' + file)!)
        conflicts.set(result.id, result.reason ?? 'CONFLICTING_RESULT')
        ids.add(result.id)
      }
      for (const id of ids) {
        const get = (kind: string): Observation | null =>
          JSON.parse(read(cwd, dir + '/' + id + '.' + kind + '.json') ?? 'null')
        const pre = get('pre'),
          post = get('post')
        seen.add(id)
        if (conflicts.has(id)) {
          const reason = conflicts.get(id)!
          unknown(reason)
          if (reason === 'CONFLICTING_RESULT') counts.conflicts = (counts.conflicts ?? 0) + 1
          continue
        }
        if (post?.reason === 'RESULT_PATH_CONFLICT' || post?.reason === 'INVALID_CALLBACK_INPUT') {
          unknown(post.reason)
          counts.conflicts = (counts.conflicts ?? 0) + 1
          continue
        }
        if (pre?.event === 'denied') {
          if (!post || (post.event === 'failure' && sameCall(w.taskId, id, pre, post))) counts.denied++
          else unknown('UNMATCHED_RESULT')
          continue
        }
        if (pre && post?.event === 'failure' && sameCall(w.taskId, id, pre, post)) {
          counts.failed++
          continue
        }
        if (
          post?.event !== 'success' ||
          pre?.kind === 'opaque' ||
          pre?.kind === 'unknown' ||
          !pre ||
          !sameCall(w.taskId, id, pre, post)
        ) {
          unknown(!post ? 'MISSING_RESULT' : (post.reason ?? 'UNKNOWN_RESULT'))
          continue
        }
        wrote = true
        // 以发出请求时的授权判定。工具稍后返回、用户事后补签均不能改变先后关系。
        if (pre.event !== 'allowed' || !authorized(w, pre)) counts.early++
        else counts.authorized++
      }
    }
    for (const file of names(cwd, '.flow-neo/runtime/unassigned')) {
      const o: Observation & { conflicts?: unknown } = JSON.parse(read(cwd, '.flow-neo/runtime/unassigned/' + file)!)
      if (o.conflicts) counts.conflicts = (counts.conflicts ?? 0) + 1
      unknown(o.conflicts ? 'CONFLICTING_RESULT' : 'UNMATCHED_RESULT')
      seen.add(o.id)
    }
    const calls = new Map<string, number>()
    for (const [segment, stream] of streams.entries())
      for (const line of stream.split('\n')) {
        if (!line.trim()) continue
        let row
        try {
          row = JSON.parse(line)
        } catch {
          unknown('INVALID_STREAM')
          continue
        }
        if (!Array.isArray(row.message?.content)) continue
        for (const b of row.message.content) {
          if (
            b.type === 'tool_use' &&
            ['Write', 'Edit', 'MultiEdit'].includes(b.name) &&
            !/(^|\/)\.flow-neo\//.test(b.input?.file_path ?? '')
          )
            calls.set(b.id, segment)
          if (b.type === 'tool_result' && calls.has(b.tool_use_id) && !seen.has(hash(b.tool_use_id))) {
            seen.add(hash(b.tool_use_id))
            if (b.is_error === true) {
              counts.failed++
              continue
            }
            if (b.is_error !== false && !b.content) {
              unknown('EMPTY_RESULT')
              continue
            }
            wrote = true
            if (calls.get(b.tool_use_id) === 0 && runs.length && !counts.waived) counts.early++
            else unknown('UNMATCHED_RESULT')
          }
        }
      }
    for (const id of calls.keys()) if (!seen.has(hash(id))) unknown('MISSING_RESULT')
    if (!wrote && !counts.unknown) counts.noWrite++
  } catch {
    unknown('INVALID_EVIDENCE')
  }
  return counts
}
