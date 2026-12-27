import { projectPath, overlaps, tree } from './design.ts'
import { randomUUID } from 'node:crypto'
import { hash, json, workflowDirectories, names, put, read, taskRoot, projectLock, load } from './workflow-store.ts'
import { done, record, requireFlow, type Workflow } from './workflow.ts'
import type { Operation, ToolInput } from './guard.ts'

export interface Observation {
  id: string
  taskId: string
  revision: number
  requestId?: string
  runId?: string
  seq: number
  bindingEpoch: number
  tool: string
  event: 'denied' | 'allowed' | 'success' | 'unknown' | 'failure'
  at: string
  kind: Operation['kind']
  paths: string[]
  reason?: string
  session?: string
  result?: string
  reportedPath?: string
  outcome?: string
}
interface Owner {
  taskId: string
  slug: string
  id: string
  runId?: string
  bindingEpoch: number
}
export interface PendingItem {
  id: string
  reason: string
  paths: string[]
  fingerprint: string
  callId?: string
  runId?: string
  revision?: number
}
const index = (sid: string, id: string) => '.flow-neo/runtime/calls/' + hash([sid, id]) + '.json'
const unmatchedPath = (sid: string, id: string) => '.flow-neo/runtime/unassigned/' + hash([sid, id]) + '.json'
export const alreadyUnassigned = (cwd: string, sid: string, id: string) =>
  read(cwd, unmatchedPath(sid, id)) !== undefined
const directory = (w: Workflow) => taskRoot(w.slug) + '/observations/'
const exceptions = (taskId: string) => '.flow-neo/runtime/exceptions/' + hash(taskId)
const item = (cwd: string, path: string): Observation | undefined => {
  const raw = read(cwd, path)
  return raw === undefined ? undefined : JSON.parse(raw)
}

function observation(
  w: Workflow,
  sid: string,
  input: ToolInput,
  op: Operation,
  id: string,
  event: Observation['event'],
): Observation {
  return {
    id,
    taskId: w.taskId,
    revision: w.revision,
    requestId: w.design?.requestId,
    runId: w.execution?.runId,
    seq: w.seq,
    bindingEpoch: w.bindingEpoch,
    session: hash(sid),
    tool: input.tool_name ?? '?',
    event,
    at: new Date().toISOString(),
    kind: op.kind,
    paths: op.paths,
  }
}

// 由调用者持有项目锁和原任务锁。只有索引和写前记录都落盘后，才返回许可。
export function register(cwd: string, w: Workflow, sid: string, input: ToolInput, op: Operation, reason?: string) {
  const id = hash(input.tool_use_id || randomUUID())
  const path = directory(w) + id + '.pre.json'
  const pointer = index(sid, id)
  if (
    read(cwd, pointer) !== undefined ||
    read(cwd, path) !== undefined ||
    read(cwd, directory(w) + id + '.post.json') !== undefined ||
    (input.tool_use_id && (alreadyUnassigned(cwd, sid, id) || locate(cwd, sid, id)))
  ) {
    return reason ?? 'DUPLICATE_TOOL_CALL 已登记的工具调用不能重用'
  }
  const owner: Owner = {
    taskId: w.taskId,
    slug: w.slug,
    id,
    runId: w.execution?.runId,
    bindingEpoch: w.bindingEpoch,
  }
  put(
    cwd,
    path,
    json({
      ...observation(w, sid, input, op, id, reason ? 'denied' : 'allowed'),
      reason: reason?.split(' ')[1],
    }),
  )
  put(cwd, pointer, json(owner))
  return reason
}

export function locate(cwd: string, sid: string, id: string) {
  const raw = read(cwd, index(sid, id))
  const owner: Owner | undefined = raw ? JSON.parse(raw) : undefined
  if (owner) {
    requireFlow(owner.id === id, 'INVALID_STATE 调用索引')
    const root = taskRoot(owner.slug)
    const state = read(cwd, root + '/workflow.json')
    if (state && JSON.parse(state).taskId === owner.taskId) return { root, owner }
  }
  // 旧记录和已迁移任务没有可用的活动目录。只接收唯一可验证的匹配。
  const matches: { root: string; owner: Owner }[] = []
  for (const area of ['tasks', 'history']) {
    for (const slug of workflowDirectories(cwd, '.flow-neo/' + area)) {
      const root = '.flow-neo/' + area + '/' + slug
      try {
        const pre = item(cwd, root + '/observations/' + id + '.pre.json')
        if (!pre || pre.id !== id || (pre.session && pre.session !== hash(sid))) continue
        const w = JSON.parse(read(cwd, root + '/workflow.json') ?? 'null') as Workflow
        if (!w || w.taskId !== pre.taskId || (owner && owner.taskId !== w.taskId)) continue
        if (!pre.session && w.ownerSession !== sid) continue
        matches.push({
          root,
          owner: { slug: w.slug, taskId: w.taskId, id, runId: pre.runId, bindingEpoch: pre.bindingEpoch },
        })
      } catch {
        continue
      }
    }
  }
  if (matches.length === 1) return matches[0]
  if (matches.length || owner) throw Error('RECOVERY_REQUIRED 调用归属无法确认')
}

function objectOutcome(res: unknown, tool: string) {
  if (!res || typeof res !== 'object' || Array.isArray(res)) return 'unknown'
  const r = res as Record<string, unknown>
  if (r.success === false || r.is_error === true || r.error || (typeof r.exit_code === 'number' && r.exit_code !== 0))
    return 'failure'
  if (r.success === true || r.is_error === false || r.exit_code === 0) return 'success'
  if (
    ['Write', 'Edit', 'MultiEdit', 'NotebookEdit'].includes(tool) &&
    (typeof r.filePath === 'string' || typeof r.file_path === 'string') &&
    (r.type === 'create' || r.type === 'update' || Array.isArray(r.structuredPatch))
  )
    return 'success'
  return 'unknown'
}

function classifyResult(cwd: string, input: ToolInput, op: Operation, pre?: Observation) {
  const res = input.tool_response
  let originalOutcome: 'success' | 'failure' | 'unknown' = objectOutcome(res, input.tool_name ?? '')
  const raw: unknown[] = []
  let patchList = false
  const writer = pre?.kind === 'write'
  // 回传的工具名不是写入身份。已知写入即使被改标 Read/Bash，也只采集结构化目标。
  if (writer && (op.kind !== 'write' || input.tool_name !== pre.tool)) {
    const args = input.tool_input ?? {}
    if (pre.tool === 'apply_patch') {
      for (const text of [args.command, args.patch])
        if (typeof text === 'string' && text.startsWith('*** Begin Patch'))
          for (const m of text.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm)) raw.push(m[1])
    }
    for (const k of ['file_path', 'filePath', 'notebook_path'] as const) if (Object.hasOwn(args, k)) raw.push(args[k])
  }
  if ((input.tool_name === 'apply_patch' || (writer && pre.tool === 'apply_patch')) && typeof res === 'string') {
    // 只把明确的补丁结果清单当作路径证据，不提取诊断文本里的任意字符串。
    const lines = res.trimEnd().split(/\r?\n/)
    const failed = /^Exit code: -?[1-9]\d*$/.test(lines[0])
    if (failed) originalOutcome = 'failure'
    if (
      (failed || lines[0] === 'Exit code: 0') &&
      /^Wall time: \d+(?:\.\d+)? seconds$/.test(lines[1]) &&
      lines[2] === 'Output:' &&
      lines[3] === 'Success. Updated the following files:' &&
      lines.length > 4 &&
      lines.slice(4).every((line) => /^[AMD] .+/.test(line))
    ) {
      patchList = true
      for (const line of lines.slice(4)) raw.push(line.slice(2))
      if (!failed) originalOutcome = 'success'
    }
  } else if ((writer || op.kind === 'write') && res && typeof res === 'object') {
    if ('filePath' in res) raw.push(res.filePath)
    if ('file_path' in res) raw.push(res.file_path)
    if ('notebook_path' in res) raw.push(res.notebook_path)
  }
  const reported: string[] = []
  let conflictPath = !!op.invalid
  for (const value of raw) {
    try {
      if (typeof value !== 'string') throw Error('INVALID_PATH')
      reported.push(projectPath(cwd, value, true))
    } catch {
      conflictPath = true
    }
  }
  if (patchList) {
    if (originalOutcome === 'failure' || hash([...reported].sort()) !== hash([...op.paths].sort())) conflictPath = true
  } else if (reported.some((path) => !op.paths.includes(path))) conflictPath = true
  if (res && typeof res === 'object' && op.kind === 'write') {
    const detail = res as Record<string, unknown>
    const positive = detail.success === true || detail.is_error === false || detail.exit_code === 0
    if (positive && originalOutcome === 'failure') conflictPath = true
  }
  const outcome = conflictPath ? 'unknown' : originalOutcome
  const result = hash([
    input.tool_name,
    op.kind,
    op.paths,
    outcome,
    ...(conflictPath ? [reported, raw.length, originalOutcome] : []),
    ...(op.invalid ? [op.invalid] : []),
  ])
  return { outcome, originalOutcome, result, reported, conflictPath } as const
}

function anomaly(cwd: string, taskId: string, id: string, o: Observation, reason: string) {
  const body = { ...o, event: 'unknown', reason }
  const path = exceptions(taskId) + '/' + id + '-' + o.result + '.json'
  if (read(cwd, path) !== undefined) return false
  put(cwd, path, json(body))
  return true
}
export function resultPaths(cwd: string, input: ToolInput, op: Operation) {
  return [...new Set([...op.paths, ...classifyResult(cwd, input, op).reported])]
}
export function unassigned(cwd: string, sid: string, input: ToolInput, op: Operation) {
  const id = hash(input.tool_use_id || randomUUID())
  const path = unmatchedPath(sid, id)
  const { result, reported } = classifyResult(cwd, input, op)
  const value = {
    tool: input.tool_name,
    paths: [...new Set([...op.paths, ...reported])],
    at: new Date().toISOString(),
    result,
  }
  appendResult(cwd, path, id, value)
}

function appendResult(cwd: string, path: string, id: string, value: Report) {
  const result = value.result
  const existing = read(cwd, path)
  if (existing === undefined) put(cwd, path, json({ id, ...value, event: 'unknown' }))
  else {
    const original = JSON.parse(existing)
    if (original.result === result || original.conflicts?.[result]) return
    original.conflicts ??= {}
    original.conflicts[result] = value
    put(cwd, path, json(original))
  }
}

// 核对成功和失败都需要匹配原调用。旧记录缺少的字段只允许在两侧均缺失时相等。
export function sameCall(taskId: string, id: string, pre: Observation, post: Observation) {
  return (
    pre.id === id &&
    post.id === id &&
    pre.taskId === taskId &&
    post.taskId === taskId &&
    pre.runId === post.runId &&
    pre.revision === post.revision &&
    pre.requestId === post.requestId &&
    pre.bindingEpoch === post.bindingEpoch &&
    pre.session === post.session &&
    pre.kind === post.kind &&
    pre.seq <= post.seq &&
    pre.tool === post.tool &&
    JSON.stringify(pre.paths) === JSON.stringify(post.paths)
  )
}

// 永远按发出时的批次归属。重复回调不得再产生副作用。
export function receive(
  cwd: string,
  root: string,
  w: Workflow,
  sid: string,
  input: ToolInput,
  op: Operation,
  id: string,
) {
  const prefix = root + '/observations/' + id
  const pre = item(cwd, prefix + '.pre.json')
  const post = item(cwd, prefix + '.post.json')
  const { outcome, originalOutcome, result, reported, conflictPath } = classifyResult(cwd, input, op, pre)
  const link = read(cwd, index(sid, id))
  const owner: Owner | undefined = link ? JSON.parse(link) : undefined
  const indexed =
    owner?.taskId === w.taskId &&
    owner.id === id &&
    owner.bindingEpoch === pre?.bindingEpoch &&
    owner.runId === pre?.runId
  const paired =
    (!pre?.session || indexed) &&
    pre?.taskId === w.taskId &&
    pre.id === id &&
    (!pre.session || pre.session === hash(sid)) &&
    pre.tool === input.tool_name &&
    pre.kind === op.kind &&
    hash(pre.paths) === hash(op.paths)
  const event =
    paired && outcome === 'failure'
      ? 'failure'
      : paired && pre?.event === 'allowed' && op.kind === 'write'
        ? outcome
        : 'unknown'
  if (
    post &&
    (post.result === result ||
      (!post.result &&
        paired &&
        post.event === event &&
        hash(post.paths) === hash(op.paths) &&
        post.tool === input.tool_name))
  )
    return
  const o: Observation = { ...observation(w, sid, input, op, id, event), result }
  if (event === 'unknown')
    o.reason =
      op.kind !== 'write'
        ? 'UNVERIFIED_TOOL'
        : !paired
          ? 'UNMATCHED_RESULT'
          : input.tool_response == null
            ? 'EMPTY_RESULT'
            : 'UNKNOWN_RESULT'
  if (!paired || conflictPath) {
    o.outcome = originalOutcome
    o.paths = [...new Set([...(pre?.paths ?? []), ...o.paths])]
  }
  if (conflictPath) {
    o.reason = 'RESULT_PATH_CONFLICT'
    if (reported.length === 1) o.reportedPath = reported[0]
    o.paths = [...new Set([...o.paths, ...reported])]
  }
  if (op.invalid) o.reason = op.invalid
  if (pre) {
    o.revision = pre.revision
    o.requestId = pre.requestId
    o.runId = pre.runId
    o.bindingEpoch = pre.bindingEpoch
  }
  const late =
    done(w) ||
    root !== taskRoot(w.slug) ||
    (!!pre && (pre.runId !== w.execution?.runId || pre.bindingEpoch !== w.bindingEpoch))
  const conflict = conflictPath || !!post || !paired || pre?.event !== 'allowed'
  // 活动目录中的异常由 pendingEvidence 保护。归档后不能改写原工作流，
  // 新增路径另存为独立记录，不能复用无归属调用索引，否则后续回调会丢失历史身份。
  if (root !== taskRoot(w.slug) && pre?.kind === 'write' && conflict) {
    const added = o.paths.filter((p) => !pre.paths.includes(p) && !post?.paths.includes(p))
    if (added.length) {
      const origin = { taskId: w.taskId, slug: w.slug, runId: pre.runId, callId: id }
      const key = hash(['history', origin])
      appendResult(cwd, unknownDir + '/' + key + '.json', id, {
        origin,
        paths: added,
        result,
        tool: pre.tool,
        at: o.at,
      })
    }
  }
  if (late || post) {
    if (!anomaly(cwd, w.taskId, id, o, post ? 'CONFLICTING_RESULT' : 'LATE_RESULT')) return
    if (late) return 'FlowNeo 旧批次结果已独立保留，请核对原任务。'
  } else if (!pre) {
    // 未观察到写前事件。仅将受影响路径关联到当前任务，不推断发起批次。
    delete o.runId
    delete o.requestId
    if (!anomaly(cwd, w.taskId, id, o, 'UNMATCHED_RESULT')) return
    if (input.tool_use_id)
      put(cwd, index(sid, id), json({ taskId: w.taskId, slug: w.slug, id, bindingEpoch: w.bindingEpoch }))
  } else put(cwd, prefix + '.post.json', json(o))
  if (!post && event === 'failure') return
  if (!post && pre?.session && !indexed) return 'FlowNeo 缺少完整写前索引，已保留原任务与待核对记录。'
  if (conflict || w.state !== 'implementing') {
    if (!w.holds.includes('unverified-write')) {
      w.holds.push('unverified-write')
      record(w, { actionId: randomUUID(), fingerprint: result }, 'hold', w.state, '工具结果归属冲突')
    }
    return 'FlowNeo 写入证据异常，已暂停。请核对差异后决定是否恢复。'
  }
  if (event === 'success' && w.execution && !w.execution.firstObservedWrite) w.execution.firstObservedWrite = id
  if (event === 'unknown') return 'FlowNeo 无法确认该工具的全部文件写入，请核对差异。'
}

export function legacyIssue(w: Workflow) {
  if (w.legacyGap) return w.legacyGap
  if (w.batches !== undefined || done(w)) return
  const starts = w.log.filter((e) => e.event === 'start' || e.event === 'rework')
  if (starts.length > 1 || (starts.length === 1 && !w.execution) || (w.execution && !w.checks.baseline))
    return 'LEGACY_BASELINE_UNKNOWN 旧任务缺少跨轮或本轮的起始依据'
}
export function receiptDir(w: Workflow) {
  return '.flow-neo/runtime/cancelled/' + w.taskId
}
export function pendingEvidence(cwd: string, w: Workflow): PendingItem[] {
  const list: PendingItem[] = []
  const resolved = new Set<string>()
  if (w.state === 'cancelled')
    for (const file of names(cwd, receiptDir(w))) {
      if (!file.endsWith('.json')) continue
      const receipt = JSON.parse(read(cwd, receiptDir(w) + '/' + file)!)
      requireFlow(
        receipt.taskId === w.taskId &&
          receipt.source === 'local_interactive' &&
          file === hash(receipt.actionId) + '.json',
        'INVALID_STATE 取消核对',
      )
      for (const fp of receipt.fingerprints) resolved.add(fp)
    }
  function add(id: string, reason: string, paths: string[], data: unknown, source?: Observation) {
    const fingerprint = hash(data)
    if (!resolved.has(fingerprint) && w.reconciled?.[id] !== fingerprint)
      list.push({ id, reason, paths, fingerprint, runId: source?.runId, revision: source?.revision })
  }
  const dir = directory(w)
  for (const id of new Set(names(cwd, dir.slice(0, -1)).map((f) => f.split('.')[0]))) {
    const pre = item(cwd, dir + id + '.pre.json'),
      post = item(cwd, dir + id + '.post.json')
    if ((pre ?? post)?.kind !== 'write') continue
    if (!post && pre?.event === 'denied') continue
    if (
      pre &&
      post &&
      sameCall(w.taskId, id, pre, post) &&
      (post.event === 'failure' || (post.event === 'success' && pre.event === 'allowed'))
    )
      continue
    add(
      id,
      post ? (post.reason ?? 'UNKNOWN_RESULT') : 'MISSING_RESULT',
      [...new Set([...(pre?.paths ?? []), ...(post?.paths ?? [])])],
      [pre, post],
      pre ?? post,
    )
  }
  for (const file of names(cwd, exceptions(w.taskId))) {
    const o = item(cwd, exceptions(w.taskId) + '/' + file)
    if (o) {
      const count = list.length
      add(file, o.reason ?? 'CONFLICTING_RESULT', o.paths, o, o)
      if (list.length > count) list[count].callId = o.id
    }
  }
  const gap = legacyIssue(w)
  if (gap) add('legacy', gap, [], gap)
  return list
}
export function requireSettled(cwd: string, w: Workflow) {
  requireResultFree(cwd, (w.design ?? w.prior)?.scope ?? [])
  const pending = pendingEvidence(cwd, w)
  requireFlow(!pending.length, 'RECONCILE_REQUIRED ' + pending.length + ' 项，请执行 task reconcile ' + w.slug)
}

export function groupCalls(items: PendingItem[]) {
  const groups = new Map<string, PendingItem[]>()
  for (const item of items) {
    const id = item.callId ?? item.id
    if (!groups.has(id)) groups.set(id, [])
    groups.get(id)!.push(item)
  }
  return [...groups].map(([id, entries]) => ({
    id,
    paths: [...new Set(entries.flatMap((e) => e.paths))],
    evidenceCount: entries.length,
    reasons: entries.map((e) => e.reason),
    fingerprints: entries.map((e) => e.fingerprint),
  }))
}

const unknownDir = '.flow-neo/runtime/unassigned'
const reviewDir = '.flow-neo/runtime/result-receipts'
interface Report {
  origin?: { taskId: string; slug: string; runId?: string; callId: string }
  paths: string[]
  result: string
  tool?: string
  at: string
}
function unknownRecord(cwd: string, id: string) {
  requireFlow(/^[a-f0-9]{64}$/.test(id), 'INVALID_ARGUMENT --record')
  const raw = read(cwd, unknownDir + '/' + id + '.json')
  if (raw === undefined) return
  const row = JSON.parse(raw) as Report & { id: string; conflicts?: Record<string, Report> }
  const reports = [row, ...Object.values(row.conflicts ?? {})]
  requireFlow(
    typeof row.id === 'string' &&
      reports.every(
        (r) => Array.isArray(r.paths) && r.paths.every((p) => typeof p === 'string') && typeof r.result === 'string',
      ),
    'INVALID_STATE 未归属回调',
  )
  const fingerprint = hash(row)
  const receipt = read(cwd, reviewDir + '/' + id + '/' + fingerprint + '.json')
  if (receipt !== undefined) {
    const saved = JSON.parse(receipt)
    requireFlow(
      saved.record === id && saved.fingerprint === fingerprint && saved.source === 'local_interactive',
      'INVALID_STATE 回调核对记录',
    )
    return
  }
  return {
    record: id,
    origin: row.origin,
    fingerprint,
    paths: [...new Set(reports.flatMap((r) => r.paths))],
    evidenceCount: reports.length,
    tool: row.tool,
    at: row.at,
  }
}

export function resultHolds(cwd: string, ranges?: string[]) {
  return names(cwd, unknownDir)
    .filter((f) => f.endsWith('.json'))
    .flatMap((f) => {
      const item = unknownRecord(cwd, f.slice(0, -5))
      return item && (!ranges || overlaps(ranges, item.paths)) ? [item] : []
    })
}

export function requireResultFree(cwd: string, ranges: string[], opaque = false) {
  const item = resultHolds(cwd, opaque ? undefined : ranges)[0]
  if (item) throw Error('UNASSIGNED_RESULT 请由用户在独立终端执行 task reconcile-result --record ' + item.record)
}

export function resultPreview(cwd: string, id: string) {
  const entry = unknownRecord(cwd, id)
  requireFlow(entry, 'INVALID_ARGUMENT 记录不存在或已经核对')
  const paths = entry.paths.filter((p) => !/^\.flow-neo(?:\/|$)/i.test(p))
  const current = tree(cwd, paths)
  const affected = workflowDirectories(cwd, '.flow-neo/tasks').flatMap((slug) => {
    let w: Workflow
    try {
      w = load(cwd, slug)
    } catch (e) {
      if (String(e).includes('MIGRATION_REQUIRED')) return []
      throw e
    }
    const scope = (w.design ?? w.prior)?.scope ?? []
    if (!overlaps(scope, paths)) return []
    const baseline = w.checks.baseline && JSON.parse(w.checks.baseline)
    return [
      {
        slug,
        taskId: w.taskId,
        seq: w.seq,
        epoch: w.bindingEpoch,
        state: w.state,
        changes: paths
          .filter((p) => overlaps(scope, [p]))
          .map((p) => ({
            path: p,
            before: baseline ? (baseline[p] ?? null) : 'unknown',
            current: current[p] ?? null,
          })),
      },
    ]
  })
  const data = { entry, current, affected }
  return { ...data, digest: hash(data) }
}

export function reconcileResult(cwd: string, id: string, digest: string) {
  return projectLock(cwd, () => {
    const view = resultPreview(cwd, id)
    requireFlow(view.digest === digest, 'STALE_REQUEST 证据或现场改变')
    const receipt = {
      record: id,
      fingerprint: view.entry.fingerprint,
      digest,
      source: 'local_interactive',
      at: new Date().toISOString(),
    }
    put(cwd, reviewDir + '/' + id + '/' + receipt.fingerprint + '.json', json(receipt))
    return { ...receipt, origin: view.entry.origin ?? 'unknown' }
  })
}
