import { existsSync, realpathSync, renameSync, readdirSync, lstatSync, readFileSync, rmSync } from 'node:fs'
import { join, relative, resolve, sep, isAbsolute } from 'node:path'
import { randomUUID } from 'node:crypto'
import { digest } from './install-files.ts'
import { acceptanceIds, assertArtifact, ARTIFACT_SCHEMAS, liteTier, markdown, sections } from './schema.ts'
import { hash, json, put, read, taskRoot } from './workflow-store.ts'
import { requestCode, requireFlow, type Manifest, type Workflow, type Design } from './workflow.ts'

export const files = Object.keys(ARTIFACT_SCHEMAS)
export function artifact(cwd: string, w: Workflow, n: number, check = true) {
  const name = files[n - 1]
  const body = read(cwd, taskRoot(w.slug) + '/' + name)?.replace(/\r\n?/g, '\n')
  requireFlow(body, 'VALIDATION_FAILED 缺少 ' + name)
  if (check) assertArtifact(name, body)
  return body
}

export function projectPath(cwd: string, raw: string, allowTask = false) {
  requireFlow(
    typeof raw === 'string' && raw.length && !/[\0\r\n]/.test(raw) && !raw.split(/[\\/]/).includes('..'),
    'OUT_OF_SCOPE 非法路径',
  )
  // macOS 的 getcwd 会展开系统级 /tmp 与 /var，保持项目内部的符号链接检查。
  let base = resolve(cwd)
  let full = resolve(base, raw)
  if (process.platform === 'darwin') {
    const canonical = (s: string) => s.replace(/^\/(tmp|var)(?=\/)/, (prefix) => realpathSync(prefix))
    base = canonical(base)
    full = canonical(full)
  }
  const rel = relative(base, full).split(sep).join('/')
  requireFlow(
    rel &&
      !isAbsolute(rel) &&
      !/^(?:\.\.|\.git)(?:\/|$)/i.test(rel) &&
      !/[\\:*?"<>|]/.test(rel) &&
      (allowTask || !/^\.flow-neo(?:\/|$)/i.test(rel)),
    'OUT_OF_SCOPE ' + raw,
  )
  let path = cwd
  for (const item of rel.split('/')) {
    path = join(path, item)
    const st = lstatSync(path, { throwIfNoEntry: false })
    requireFlow(!st || st.isDirectory() || (st.isFile() && st.nlink === 1), 'OUT_OF_SCOPE 链接或特殊路径 ' + rel)
  }
  return rel
}
export const contains = (scope: string[], path: string) =>
  scope.some((s) => (s.endsWith('/') ? path.startsWith(s) : path === s))
export const overlaps = (a: string[], b: string[]) => {
  const fold = (s: string) => s.normalize().toLowerCase()
  return a.some((x) => b.some((y) => contains([fold(x)], fold(y)) || contains([fold(y)], fold(x))))
}
function validateScope(cwd: string, s: string) {
  requireFlow(
    typeof s === 'string' && !isAbsolute(s) && s.replace(/\/$/, '') === projectPath(cwd, s),
    'OUT_OF_SCOPE 只接受相对文件和以 / 结尾的目录',
  )
  const st = lstatSync(join(cwd, s), { throwIfNoEntry: false })
  requireFlow(!st || st.isDirectory() === s.endsWith('/'), 'OUT_OF_SCOPE 文件或目录不匹配')
}

export function tree(cwd: string, scope: string[]) {
  const out: Record<string, string> = Object.create(null)
  function collect(s: string) {
    validateScope(cwd, s)
    if (!existsSync(join(cwd, s))) return
    if (s.endsWith('/')) {
      for (const f of readdirSync(join(cwd, s), { withFileTypes: true }).sort((a, b) =>
        a.name.localeCompare(b.name),
      )) {
        collect(s + f.name + (f.isDirectory() ? '/' : ''))
      }
    } else out[s] = digest(readFileSync(join(cwd, s)))
  }
  for (const s of scope) collect(s)
  return out
}

type Tree = Record<string, string>
type Batch = {
  scope: string[]
  known: string[]
  start: Tree
  original: Tree
  retired: string[]
  uncertain: string[]
}
export function differences(before: Tree, after: Tree) {
  const keys = Object.keys(after).sort()
  return {
    added: keys.filter((k) => !Object.hasOwn(before, k)),
    modified: keys.filter((k) => Object.hasOwn(before, k) && before[k] !== after[k]),
    removed: Object.keys(before)
      .filter((k) => !Object.hasOwn(after, k))
      .sort(),
  }
}
function changed(before: Tree, after: Tree) {
  return Object.values(differences(before, after)).flat().sort()
}
const within = (files: Tree, scope: string[]): Tree =>
  Object.fromEntries(Object.entries(files).filter(([path]) => contains(scope, path)))
const batchPath = (w: Workflow, id: string) => taskRoot(w.slug) + '/runs/' + id + '/'
function snapshot<T>(cwd: string, path: string, expected: string): T {
  const raw = read(cwd, path)
  requireFlow(raw && digest(raw) === expected, 'VALIDATION_FAILED 批次依据缺失或改变 ' + path)
  return JSON.parse(raw)
}
function batch(cwd: string, w: Workflow) {
  const ref = w.batches?.at(-1)
  if (!ref) return
  return snapshot<Batch>(cwd, batchPath(w, ref.runId) + 'baseline.json', ref.digest)
}
// 0.9.0 只保存首次基线。缺失部分由核对步骤标注，绝不改写旧审批与旧工件。
export function adoptBatch(cwd: string, w: Workflow) {
  if (!w.execution || !w.design || !w.checks.baseline || w.batches?.length) return
  const { runId } = w.execution
  const scope = w.design.scope,
    original = JSON.parse(w.checks.baseline)
  const data = json({ scope, known: scope, start: original, original, retired: [], uncertain: [] })
  put(cwd, batchPath(w, runId) + 'baseline.json', data)
  w.batches = [{ runId, revision: w.revision, digest: digest(data) }]
}
// 首次纳入、每批次开工和结束分别留证。缺失的旧依据不从当前文件倒推。
export function beginBatch(cwd: string, w: Workflow, runId: string) {
  const scope = w.design!.scope
  const start = tree(cwd, scope)
  if (w.checks.pending) requireFlow(hash(start) === w.checks.pending, 'STALE_REQUEST 开工时现场再次变化')
  const prior = batch(cwd, w)
  const ref = w.batches?.at(-1)
  let original = start,
    known = scope,
    retired: string[] = [],
    uncertain: string[] = []
  if (prior && ref) {
    const end = ref.closed ? snapshot<Tree>(cwd, batchPath(w, ref.runId) + 'end.json', ref.closed) : prior.start
    const old = changed(within(prior.original, prior.scope), end)
    known = [...new Set([...prior.known, ...scope])]
    retired = [...new Set([...prior.retired, ...old])].filter((p) => !contains(scope, p)).sort()
    original = {
      ...prior.original,
      ...Object.fromEntries(Object.entries(start).filter(([p]) => !contains(prior.known, p))),
    }
    uncertain = [
      ...new Set([
        ...prior.uncertain,
        ...[...Object.keys(original), ...Object.keys(start), ...prior.retired].filter(
          (p) => contains(scope, p) && contains(prior.known, p) && !contains(prior.scope, p),
        ),
        ...changed(within(end, scope), within(start, prior.scope)),
      ]),
    ].sort()
  } else if (w.checks.baseline) {
    original = JSON.parse(w.checks.baseline)
  }
  const data = json({ scope, known, start, original, retired, uncertain })
  put(cwd, batchPath(w, runId) + 'baseline.json', data)
  w.batches ??= []
  w.batches.push({ runId, revision: w.revision, digest: digest(data) })
  return JSON.stringify(within(original, scope))
}

export function closeBatch(cwd: string, w: Workflow, delivering = false) {
  adoptBatch(cwd, w)
  const ref = w.batches?.at(-1)
  if (!w.execution || !w.design || !ref || ref.runId !== w.execution.runId || ref.closed) return
  const end = tree(cwd, w.design.scope)
  if (delivering) requireFlow(w.checks.tree === hash(end), 'VALIDATION_FAILED 交付期间现场改变')
  const data = json(end)
  put(cwd, batchPath(w, ref.runId) + 'end.json', data)
  ref.closed = digest(data)
}

export function changeSet(cwd: string, w: Workflow, current = tree(cwd, w.design!.scope)) {
  const active = batch(cwd, w)
  if (active) requireFlow(w.batches?.at(-1)?.runId === w.execution?.runId, 'VALIDATION_FAILED 批次引用不符')
  const original: Tree = active ? within(active.original, active.scope) : JSON.parse(w.checks.baseline)
  return {
    batch: changed(active?.start ?? original, current),
    cumulative: changed(original, current),
    retired: active?.retired ?? [],
    uncertain: active?.uncertain ?? [],
  }
}
export function pendingTree(cwd: string, w: Workflow): Tree | undefined {
  if (!w.checks.pending) return
  const raw = read(cwd, revisionDir(w, w.revision) + '/pending-' + w.checks.pending + '.json')
  if (!raw) return
  const data = JSON.parse(raw)
  requireFlow(hash(data) === w.checks.pending, 'VALIDATION_FAILED 待确认基线异常')
  return data
}
export function acceptTree(cwd: string, w: Workflow, current: Tree) {
  const id = hash(current)
  put(cwd, revisionDir(w, w.revision) + '/pending-' + id + '.json', json(current))
  w.checks.pending = id
}

export function block(body: string): unknown {
  const matches = markdown(body).manifests
  requireFlow(matches.length === 1, 'VALIDATION_FAILED 需要唯一的 ~~~flowneo JSON 清单')
  try {
    return JSON.parse(matches[0])
  } catch {
    throw Error('VALIDATION_FAILED 清单 JSON 非法')
  }
}

function graph(items: { id: string; needs: string[] }[], pattern: RegExp) {
  requireFlow(
    items.every((t) => typeof t?.id === 'string'),
    'VALIDATION_FAILED 编号必须是字符串',
  )
  const left = new Map(items.map((t) => [t.id, t.needs]))
  requireFlow(
    left.size === items.length &&
      items.every((t) => pattern.test(t.id) && Array.isArray(t.needs) && t.needs.every((id) => left.has(id))),
    'VALIDATION_FAILED 编号重复或依赖缺失',
  )
  while (left.size) {
    const entry = [...left].find(([, deps]) => deps.every((d) => !left.has(d)))
    requireFlow(entry, 'VALIDATION_FAILED 循环依赖')
    left.delete(entry[0])
  }
}
export function manifest(cwd: string, body: string, need: string): Manifest {
  const m = block(body) as Manifest
  requireFlow(
    Array.isArray(m?.scope) &&
      m.scope.length &&
      Array.isArray(m.questions) &&
      Array.isArray(m.tasks) &&
      m.tasks.length,
    'VALIDATION_FAILED scope/questions/tasks',
  )
  m.scope.forEach((s) => validateScope(cwd, s))
  graph(m.tasks, /^T\d+$/)
  graph(
    m.questions.map((q) => ({ id: q?.id, needs: q?.depends ?? [] })),
    /^Q\d+$/,
  )
  for (const q of m.questions) {
    requireFlow(
      typeof q.title === 'string' &&
        q.title.trim() &&
        q.options &&
        !Array.isArray(q.options) &&
        Object.keys(q.options).length > 0 &&
        Object.entries(q.options).every(
          ([k, v]) => /^[A-Z][A-Z0-9_-]*$/.test(k) && typeof v === 'string' && v.trim(),
        ) &&
        (q.manual === undefined || typeof q.manual === 'boolean') &&
        (q.recommended === undefined ||
          (typeof q.recommended === 'string' && Object.hasOwn(q.options, q.recommended))),
      'VALIDATION_FAILED ' + q.id,
    )
  }
  const ids = acceptanceIds(need)
  for (const t of m.tasks) {
    requireFlow(Array.isArray(t.checks) && t.checks.length, 'VALIDATION_FAILED 验收项 A 编号未覆盖 ' + t.id)
    for (const id of t.checks)
      requireFlow(ids.has(id), 'VALIDATION_FAILED 验收项 A 编号未覆盖 ' + t.id + ' 引用未定义 ' + id)
  }
  const missing = [...ids].filter((id) => !m.tasks.some((t) => t.checks.includes(id)))
  requireFlow(!missing.length, 'VALIDATION_FAILED 验收项 A 编号未覆盖 ' + missing.join('、'))
  return m
}
function identity(w: Workflow, d: Manifest, revision: number, inputDigest: string, designDigest: string | null) {
  return hash([
    w.projectId,
    w.taskId,
    w.context,
    revision,
    inputDigest,
    designDigest,
    w.policy,
    d.scope,
    d.tasks,
    d.questions,
  ])
}
export const approvalHash = (d: Design) => hash([d.digest, d.requestId, d.answers])
export const revisionDir = (w: Workflow, n: number) => taskRoot(w.slug) + '/revisions/R' + n

export function submit(cwd: string, w: Workflow, waiver: boolean) {
  const need = artifact(cwd, w, 1)
  const plan = waiver ? null : artifact(cwd, w, 2)
  if (plan) requireFlow(liteTier(plan) === liteTier(need), 'VALIDATION_FAILED 档位不一致')
  const { questions, tasks, scope } = manifest(cwd, plan ?? need, need)
  requireFlow(!waiver || !questions.length, 'APPROVAL_REQUIRED 有未决问题，先走设计')
  const revision = w.revision + 1
  // 先保留提交时的业务基线。批准前的外部变化不能被开工操作吞入新基线。
  const pending = tree(cwd, scope)
  w.checks.pending = hash(pending)
  const inputDigest = digest(need)
  const designDigest = plan ? digest(plan) : null
  const d: Design = {
    revision,
    inputDigest,
    designDigest,
    scope,
    tasks,
    questions,
    answers: {},
    digest: '',
    submittedSeq: w.seq + 1,
    requestId: requestCode(),
    issuedTo: w.bindingEpoch,
  }
  d.digest = identity(w, d, revision, inputDigest, designDigest)
  const old = w.prior
  if (
    old &&
    old.inputDigest === inputDigest &&
    hash(old.scope) === hash(scope) &&
    hash(old.tasks) === hash(tasks)
  ) {
    const same = (id: string): boolean => {
      const q = questions.find((q) => q.id === id)
      const prev = old.questions.find((p) => p.id === id)
      return !!q && !!prev && hash(q) === hash(prev) && (q.depends ?? []).every(same)
    }
    for (const [id, answer] of Object.entries(old.answers)) if (same(id)) d.answers[id] = answer
  }
  // 未获批准的旧版孤立子项不能沿用。
  pruneAnswers(d)
  const dir = revisionDir(w, revision)
  const tmp = dir + '.' + randomUUID()
  try {
    put(cwd, tmp + '/' + files[0], need)
    if (plan) put(cwd, tmp + '/' + files[1], plan)
    put(cwd, tmp + '/manifest.json', json(d))
    put(cwd, tmp + '/pending-' + w.checks.pending + '.json', json(pending))
    // 未提交的孤立快照移到旁边，绝不覆盖已引用版本。
    if (existsSync(join(cwd, dir))) renameSync(join(cwd, dir), join(cwd, dir + '.orphan-' + randomUUID()))
    renameSync(join(cwd, tmp), join(cwd, dir))
  } finally {
    if (existsSync(join(cwd, tmp))) rmSync(join(cwd, tmp), { recursive: true })
  }
  w.design = d
  w.revision = revision
  w.artifacts = files.slice(0, waiver ? 1 : 2)
}

export function drift(cwd: string, w: Workflow): 1 | 2 | null {
  const d = w.design
  if (!d) return null
  const dir = revisionDir(w, w.revision)
  for (const [n, expected] of [d.inputDigest, d.designDigest].entries()) {
    if (expected === null) continue
    const current = read(cwd, taskRoot(w.slug) + '/' + files[n])?.replace(/\r\n?/g, '\n')
    const original = read(cwd, dir + '/' + files[n])
    requireFlow(original && digest(original) === expected, 'INVALID_STATE 缺少或损坏的设计快照 ' + files[n])
    if (current !== original) return n ? 2 : 1
  }
  let frozen: Design
  try {
    frozen = JSON.parse(read(cwd, dir + '/manifest.json') ?? 'null')
  } catch {
    throw Error('INVALID_STATE 设计清单无法解析')
  }
  if (
    !frozen ||
    frozen.digest !== d.digest ||
    (!!w.log[d.submittedSeq - 1]?.snapshotDigest && hash(frozen) !== w.log[d.submittedSeq - 1].snapshotDigest) ||
    d.revision !== w.revision ||
    [d, frozen].some((m) => identity(w, m, m.revision, m.inputDigest, m.designDigest) !== d.digest) ||
    (w.decision && w.decision.approvedDigest !== approvalHash(d))
  )
    throw Error('INVALID_STATE 设计清单或批准依据不符')
  return null
}

export function proof(cwd: string, w: Workflow, n: 3 | 4 | 5) {
  const body = artifact(cwd, w, n)
  if (n === 3) {
    const results = block(body) as {
      runId: string
      tests: string
      passed: boolean
      tasks: string[]
      changed: string[]
    }
    const current = tree(cwd, w.design!.scope)
    const paths = changeSet(cwd, w, current).cumulative
    requireFlow(
      results?.runId === w.execution!.runId &&
        results.passed === true &&
        typeof results.tests === 'string' &&
        results.tests.trim() &&
        Array.isArray(results.tasks) &&
        hash([...results.tasks].sort()) === hash(w.design!.tasks.map((t) => t.id).sort()) &&
        Array.isArray(results.changed) &&
        hash([...results.changed].sort()) === hash(paths),
      'VALIDATION_FAILED 自测、任务或变更清单不符',
    )
    w.checks.tree = hash(current)
    if (Object.keys(current).length <= 10000) {
      const data = json(current)
      if (Buffer.byteLength(data) <= 2 * 1024 * 1024) {
        put(cwd, batchPath(w, w.execution!.runId) + 'submitted.json', data)
        w.checks.submitted = digest(data)
      }
    }
    w.checks.changes = json(paths)
  } else if (n === 4) {
    const batches = markdown(body).lines.filter((line) => /^runId:/.test(line))
    requireFlow(batches.length === 1 && batches[0] === 'runId: ' + w.execution!.runId, 'VALIDATION_FAILED 审查批次')
    const verdicts = sections(body)
      .get('## 审查结果')!
      .map((line) => line.trim())
      .filter((line) => /^结论[：:]/.test(line))
    requireFlow(verdicts.length === 1 && /^结论[：:]\s*通过$/.test(verdicts[0]), 'VALIDATION_FAILED 审查未通过')
  } else {
    const seal = block(body) as { runId: string; changed: string[] }
    const current = tree(cwd, w.design!.scope)
    requireFlow(hash(current) === w.checks.tree, 'VALIDATION_FAILED 交付期间现场改变')
    const changes = changeSet(cwd, w, current)
    if (w.checks.changes)
      requireFlow(json(changes.cumulative) === w.checks.changes, 'VALIDATION_FAILED 03 累计变更不符')
    requireFlow(
      seal?.runId === w.execution!.runId &&
        Array.isArray(seal.changed) &&
        hash([...seal.changed].sort()) === hash(changes.cumulative),
      'VALIDATION_FAILED 05 批次或累计变更清单不符',
    )
    const data = json({
      runId: seal.runId,
      execution: w.checks[3],
      review: w.policy.reviewMode === 'waiver' ? 'waiver' : w.checks[4],
      changes,
      summary: digest(body),
    })
    put(cwd, batchPath(w, seal.runId) + 'delivery.json', data)
    w.checks.delivery = digest(data)
  }
  w.checks[n] = digest(body)
  if (!w.artifacts.includes(files[n - 1])) w.artifacts.push(files[n - 1])
  put(cwd, taskRoot(w.slug) + '/runs/' + w.execution!.runId + '/' + files[n - 1], body)
}

export function submittedTree(cwd: string, w: Workflow) {
  if (!w.checks.submitted) return
  const data = snapshot<Tree>(cwd, batchPath(w, w.execution!.runId) + 'submitted.json', w.checks.submitted)
  requireFlow(hash(data) === w.checks.tree, 'INVALID_STATE 03 文件清单异常')
  return data
}
export function verifyProofs(cwd: string, w: Workflow, live?: Tree) {
  const delivered = w.state === 'retained' || w.state === 'archive_pending'
  requireFlow(w.execution && w.checks.tree, 'VALIDATION_FAILED 缺少执行记录')
  if (!delivered) submittedTree(cwd, w)
  const required = [3]
  if (w.state !== 'reviewing' && w.policy.reviewMode !== 'waiver') required.push(4)
  if (delivered) required.push(5)
  for (const n of required) {
    const body = artifact(cwd, w, n)
    const frozen = read(cwd, taskRoot(w.slug) + '/runs/' + w.execution.runId + '/' + files[n - 1])
    requireFlow(body === frozen && digest(body) === w.checks[n], 'VALIDATION_FAILED 工件改变 ' + n)
  }
  if (delivered && w.checks.delivery) {
    const ref = w.batches?.at(-1)
    requireFlow(ref?.closed && ref.runId === w.execution.runId, 'VALIDATION_FAILED 缺少交付批次')
    const end = snapshot<Tree>(cwd, batchPath(w, ref.runId) + 'end.json', ref.closed)
    requireFlow(hash(end) === w.checks.tree, 'VALIDATION_FAILED 交付现场不符')
    const seal = snapshot<{
      runId: string
      execution: string
      review: string
      summary: string
      changes: ReturnType<typeof changeSet>
    }>(cwd, batchPath(w, w.execution.runId) + 'delivery.json', w.checks.delivery)
    requireFlow(
      hash(seal.changes) === hash(changeSet(cwd, w, end)) &&
        seal.runId === w.execution.runId &&
        seal.execution === w.checks[3] &&
        seal.review === (w.policy.reviewMode === 'waiver' ? 'waiver' : w.checks[4]) &&
        seal.summary === w.checks[5],
      'VALIDATION_FAILED 交付关联不符',
    )
  } else if (delivered && w.batches?.length) throw Error('VALIDATION_FAILED 缺少交付关联')
  // 交付后工作树可能已有新任务的修改，归档只核验当时封存的证据。
  if (!delivered)
    requireFlow(
      !w.checks.reviewChanged && w.checks.tree === hash(live ?? tree(cwd, w.design!.scope)),
      'VALIDATION_FAILED 成果改变，请退回 03',
    )
}

export function pruneAnswers(d: Design) {
  let again = true
  while (again) {
    again = false
    for (const q of d.questions) {
      if (d.answers[q.id] && q.depends?.some((id) => !d.answers[id])) {
        delete d.answers[q.id]
        again = true
      }
    }
  }
}

// 冻结清单记录提交时选择。批准、撤回及沿用来源只能从同一版本的事件取得。
export function revision(cwd: string, w: Workflow, n: number) {
  requireFlow(Number.isInteger(n) && n > 0 && n <= w.revision, 'INVALID_REVISION')
  const dir = revisionDir(w, n)
  const need = read(cwd, dir + '/' + files[0]),
    plan = read(cwd, dir + '/' + files[1])
  let d: Design
  try {
    d = JSON.parse(read(cwd, dir + '/manifest.json') ?? 'null')
  } catch {
    throw Error('INVALID_STATE 清单损坏 R' + n)
  }
  const error = 'INVALID_STATE 快照或裁决损坏 R' + n
  // 免设计后切回强制设计时，沿用提交当时固定的项目策略校验旧版。
  const policy: Workflow['policy'] =
    d?.designDigest === null ? { ...w.policy, designMode: 'waiver', policySource: 'project' } : w.policy
  requireFlow(
    d?.revision === n &&
      need &&
      digest(need) === d.inputDigest &&
      (d.designDigest === null ? plan === undefined : plan && digest(plan) === d.designDigest) &&
      identity({ ...w, policy }, d, n, d.inputDigest, d.designDigest) === d.digest,
    error,
  )
  const events = w.log.filter((e) => e.revision === n)
  const first = events.find((e) => e.event === 'submit' || e.event === 'policy_waiver')
  const approved = events.find((e) => e.decision)
  const approvals = events.filter((e) => e.event === 'approve' || e.event === 'policy_waiver')
  requireFlow(
    approvals.length <= 1 &&
      events.filter((e) => e.decision).length <= 1 &&
      (!approved || approved === approvals[0]),
    error,
  )
  for (const e of events) {
    if (!e.answers) continue
    requireFlow(
      Object.entries(e.answers).every(([id, v]) => {
        const q = d.questions.find((q) => q.id === id)
        return q && Object.hasOwn(q.options, v)
      }),
      error,
    )
  }
  const revoked = events.find((e) => e.revokedDecisionId)
  if (first) {
    requireFlow(
      first.seq === d.submittedSeq &&
        first.requestId === d.requestId &&
        (!first.answers || hash(first.answers) === hash(d.answers)) &&
        (!first.snapshotDigest || first.snapshotDigest === hash(d)),
      error,
    )
  }
  if (approved?.decision && approved.answers)
    requireFlow(
      approved.decision.seq === approved.seq &&
        approved.requestId === approved.decision.requestId &&
        approvalHash({ ...d, requestId: approved.decision.requestId, answers: approved.answers }) ===
          approved.decision.approvedDigest,
      error,
    )
  if (revoked && approved?.decision) requireFlow(revoked.revokedDecisionId === approved.decision.decisionId, error)
  const latest = [...events].reverse().find((e) => e.answers)
  if (approved?.answers && latest?.answers) requireFlow(hash(approved.answers) === hash(latest.answers), error)
  const previous = [...w.log].reverse().find((e) => e.revision === n - 1 && e.answers)
  const carriedFrom = Object.fromEntries(
    Object.entries(d.answers).map(([id, value]) => [id, previous?.answers?.[id] === value ? n - 1 : null]),
  )
  const integrity =
    first?.snapshotDigest &&
    first.answers &&
    (!approvals.length || approved?.answers) &&
    (!revoked || approved?.decision) &&
    events.filter((e) => e.event === 'answer').every((e) => e.answers)
      ? 'verified'
      : 'partial'
  return {
    revision: n,
    need,
    plan,
    manifest: d,
    integrity,
    carriedFrom,
    decisions: {
      submitted: d.answers,
      last: latest?.answers ?? null,
      approved: approved?.answers ?? null,
      status: revoked
        ? 'revoked'
        : approved
          ? approved.event
          : first && !approvals.length
            ? 'not-approved'
            : 'unknown',
      decisionId: approved?.decision?.decisionId,
      revokedAt: revoked?.seq,
    },
  }
}
