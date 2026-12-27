import { priorRepair, repairResult, repairSummary } from './summary-repair.ts'
import { creationReader, checkCreation, creationPreview, creationInventory } from './creation-recovery.ts'
import { constraints } from './session-constraints.ts'
import { stopPreview, sessionStopIndex } from './claims.ts'
import { resultHolds } from './observations.ts'
import { inputCoverage, inputEvidence, legacyReview } from './input-receipts.ts'
import { revision } from './design.ts'
import { version } from '../../package.json'
import { inspectConfig } from './config.ts'
import { digest } from './install-files.ts'
import { HOOKS } from './installer.ts'
import { coverage, inspect } from './engine.ts'
import { guardPath } from './guard.ts'
import { listTasks, readBinding } from './tasks.ts'
import { done, requireFlow, stageOf } from './workflow.ts'
import {
  bindingStatus as ownerIndex,
  bindingFile,
  projectLock,
  hash,
  load,
  matches,
  names,
  pastTasks,
  read,
  summary,
  taskLock,
  taskRoot,
} from './workflow-store.ts'

function installation(cwd: string, target: 'claude' | 'codex', issues: string[]) {
  const receiptPath = '.flow-neo/install/' + target + '.json'
  const settings = target === 'claude' ? '.claude/settings.json' : '.codex/hooks.json'
  const prefix = '.' + target + '/flowneo/hooks/'
  const receipt = read(cwd, receiptPath)
  const original = read(cwd, settings)
  // 普通宿主自己的设置不意味着安装了 FlowNeo。
  if (receipt === undefined && !original?.includes(prefix)) return
  const manifest = receipt === undefined ? null : JSON.parse(receipt)
  const configured = original === undefined ? undefined : JSON.parse(original)
  const start = issues.length
  if (!manifest) issues.push('缺少安装清单 ' + receiptPath)
  if (!original) issues.push('缺少注册文件 ' + settings)
  if (manifest && manifest.version !== version)
    issues.push(target + ' 安装版本 ' + manifest.version + ' 与 CLI ' + version + ' 不一致')
  const registrations: Record<string, number> = {}
  for (const [name, def] of Object.entries(HOOKS)) {
    const path = prefix + def.script
    const bytes = read(cwd, path)
    const entries = configured?.hooks?.[name] ?? []
    const hooks = Array.isArray(entries)
      ? entries.flatMap((e) => (Array.isArray(e?.hooks) && (e.matcher ?? '') === def.matcher ? e.hooks : []))
      : []
    const count = hooks.filter((h) => h?.type === 'command' && h.command === 'node ' + path && h.async !== true).length
    registrations[name] = count
    if (count !== 1) issues.push(settings + ' ' + name + ' 有效注册数量 ' + count)
    if (manifest && !manifest.files?.[path]) issues.push('清单缺少脚本记录 ' + path)
    if (bytes === undefined) issues.push('缺少脚本 ' + path)
    else if (manifest?.files?.[path] && digest(bytes) !== manifest.files[path]) issues.push('脚本与清单不同 ' + path)
  }
  return {
    target,
    registered: !!manifest,
    version: manifest?.version,
    registrations,
    complete: issues.length === start,
  }
}
function taskDetails(
  cwd: string,
  slug: string,
  session: string | null,
  issues: string[],
  reader: ReturnType<typeof creationReader>,
) {
  // 诊断期间不获取会清理失主锁的写锁。回读主状态及摘要，变更时只报告部分结果。
  const root = taskRoot(slug)
  const w = load(cwd, slug)
  const expected = summary(w)
  const original = read(cwd, root + '/status.md')
  const valid = original === expected || original === summary(w, true)
  if (!valid) issues.push('SUMMARY_OUTDATED 可执行 doctor --task ' + slug + ' --repair-summary')
  if (!done(w) && w.ownerSession && !matches(cwd, w, w.ownerSession))
    issues.push('BINDING_CONFLICT 请核对绑定并显式交接')
  const current = inspect(cwd, w, session, reader)
  requireFlow(
    hash(w) === hash(load(cwd, slug)) && original === read(cwd, root + '/status.md'),
    'STALE_REQUEST 诊断期间任务已变化',
  )
  if (current.pendingEvidence.length)
    issues.push('RECONCILE_REQUIRED ' + current.pendingEvidence.length + ' 项待核对，请执行 task reconcile ' + slug)
  for (const b of current.blockers)
    if (/WORKTREE_UNAVAILABLE|STALE_REQUEST|INVALID_STATE|REJECTED_REQUEST|STOP_PENDING|DESIGN_REVIEW_REQUIRED/.test(b))
      issues.push(b)
  if (read(cwd, '.flow-neo/runtime/archive-' + slug + '.json') !== undefined)
    issues.push('RECOVERY_REQUIRED 归档事务尚未完成')
  return {
    current,
    summary: valid ? 'current' : 'outdated',
    preview: !valid ? expected : undefined,
    backup: undefined as string | undefined,
    originalDigest: hash(original ?? null),
    policy: w.policy,
  }
}

function scan(cwd: string, session: string | null, slug?: string, revisionNumber?: number) {
  const failed: string[] = []
  const reader = creationReader(cwd)
  const requested = slug
  const issues: string[] = []
  const config = inspectConfig(cwd)
  const installations = []
  for (const target of ['claude', 'codex'] as const) {
    try {
      const entry = installation(cwd, target, issues)
      if (entry) installations.push(entry)
    } catch (e) {
      issues.push(target + ' 安装信息异常 ' + String(e))
    }
  }
  if (installations.length) {
    try {
      const runtime = read(cwd, '.flow-neo/runtime/flowneo.mjs')
      const expected = read(cwd, '.flow-neo/install/runtime.json')
      if (!expected) issues.push('项目 CLI 缺少安装摘要')
      if (!runtime) issues.push('项目 CLI 缺失，请核对安装')
      else if (expected && digest(runtime) !== expected) issues.push('项目 CLI 与安装清单不同')
    } catch (e) {
      issues.push(String(e))
    }
  }
  let guard
  let guardCoverage: ReturnType<typeof coverage> = 'conflict'
  try {
    guardCoverage = coverage(cwd, session)
    const raw = session && read(cwd, guardPath(session))
    guard = raw ? JSON.parse(raw) : undefined
    if (guard?.conflict || (guard && guard.protocol !== 1)) issues.push('GUARD_CONFLICT 请清理重复入口并重新探测')
    if (guard?.probe && guard.expires <= Date.now()) issues.push('GUARD_EXPIRED 探测已过期')
    if (guard && !guard.version) issues.push('GUARD_VERSION 旧入口版本未知，请使用当前版本重新探测')
    if (guard?.version && guard.version !== version) issues.push('GUARD_VERSION 实际入口版本与 CLI 不一致')
  } catch (e) {
    issues.push('GUARD_UNAVAILABLE ' + String(e))
  }
  let task
  if (!slug && session) {
    try {
      slug = readBinding(cwd, session) ?? undefined
    } catch (e) {
      issues.push('BINDING_CONFLICT ' + String(e))
    }
  }
  if (slug) {
    try {
      if (read(cwd, '.flow-neo/runtime/archive-' + slug + '.json') !== undefined)
        issues.push('RECOVERY_REQUIRED 请核对 archive recover ' + slug)
    } catch (e) {
      issues.push(String(e))
    }
    try {
      task = taskDetails(cwd, slug, session, issues, reader)
    } catch (e) {
      issues.push(String(e).startsWith('SyntaxError') ? 'INVALID_STATE 依赖记录不可读' : String(e))
    }
  }
  let history
  if (slug && revisionNumber !== undefined) {
    try {
      const { integrity, decisions, carriedFrom } = revision(cwd, load(cwd, slug), revisionNumber)
      history = { revision: revisionNumber, integrity, decisions, carriedFrom }
    } catch (e) {
      issues.push(String(e))
      history = { revision: revisionNumber, integrity: 'invalid' }
    }
  }
  const tasks = section('TASK_LIST_INVALID', () => listTasks(cwd)) ?? []
  const target = tasks.find((t) => t.slug === slug)
  if (target?.group === 'invalid' || (requested && !target)) failed.push('WORKFLOW_INVALID')
  if (requested && !target) issues.push('INVALID_STATE 指定任务主状态不可读')
  for (const item of tasks) for (const error of item.unavailable ?? []) if (!failed.includes(error)) failed.push(error)
  if (!session && !tasks.length) section('SESSION_STOP_INVALID', () => sessionStopIndex(cwd))
  for (const t of tasks) if (t.stage === '?') issues.push('INVALID_STATE ' + t.slug)
  const candidates: string[] = []
  let bindingStatus = 'unbound'
  if (session) {
    let indexed: string | null = null
    try {
      indexed = readBinding(cwd, session)
      if (!indexed && read(cwd, bindingFile(session)) !== undefined) bindingStatus = 'invalid'
    } catch {
      bindingStatus = 'invalid'
    }
    for (const item of tasks) {
      if (['legacy', 'invalid', 'closed'].includes(item.group)) continue
      try {
        const current = load(cwd, item.slug)
        if (current.ownerSession !== session) continue
        candidates.push(item.slug)
        if (item.slug === indexed) bindingStatus = matches(cwd, current, session) ? 'matched' : 'stale'
      } catch {
        issues.push('INVALID_STATE ' + item.slug)
      }
    }
    if (indexed && bindingStatus === 'unbound') {
      const group = tasks.find((t) => t.slug === indexed)?.group
      bindingStatus = group === 'legacy' || group === 'invalid' ? group : 'switched'
    }
    if (!indexed && bindingStatus !== 'invalid' && candidates.length)
      bindingStatus = candidates.length > 1 ? 'ambiguous' : 'missing'
    if (!['unbound', 'matched'].includes(bindingStatus))
      issues.push('BINDING_CONFLICT ' + bindingStatus + ' 请按任务核对并在独立终端确认交接')
  }
  const { creationHealth } = checkCreation(cwd, session, reader)
  for (const item of creationHealth.issues) issues.push(item.code + ' ' + item.path + ' 影响' + item.impact)
  let verifiedTask
  if (slug && !task && target && !['legacy', 'invalid'].includes(target.group)) {
    verifiedTask = section('WORKFLOW_INVALID', () => {
      const w = load(cwd, slug)
      return {
        slug,
        taskId: w.taskId,
        state: w.state,
        stage: stageOf(w),
        ownerSession: w.ownerSession,
        bindingStatus: ownerIndex(cwd, w),
        viewer: !w.ownerSession
          ? 'unbound'
          : !session
            ? 'observer'
            : w.ownerSession === session
              ? 'owner'
              : 'other-session',
      }
    })
    if (verifiedTask && !failed.length) failed.push('TASK_DEPENDENCY_INVALID')
  }
  const historyAlerts = []
  for (const archived of section('HISTORY_INVALID', () => [...pastTasks(cwd)]) ?? []) {
    const dir = '.flow-neo/runtime/exceptions/' + hash(archived.taskId)
    const count = names(cwd, dir).filter((file) => !archived.reconciled?.[file]).length
    if (count) historyAlerts.push({ taskId: archived.taskId, target: archived.archive?.target, count, records: dir })
  }
  if (historyAlerts.length) issues.push('LATE_RESULT 历史任务收到新证据，请查阅 historyAlerts 并另行核对，不改动历史')
  const unresolved = section('RESULT_INVALID', () => resultHolds(cwd)) ?? []
  const exceptions = unresolved.length

  function section<T>(code: string, fn: () => T) {
    try {
      return fn()
    } catch {
      if (!failed.includes(code)) failed.push(code)
      issues.push(code + ' 记录不可核实，请保留原件并核对原工作区与会话')
    }
  }
  const sessionConstraints = section('SESSION_CONSTRAINT_INVALID', () => constraints(cwd, session))
  const creationRecovery =
    session && !failed.includes('SESSION_CONSTRAINT_INVALID')
      ? section('CREATION_INVALID', () => creationPreview(cwd, session, sessionConstraints, reader))
      : undefined
  const sessionStop = session ? section('SESSION_STOP_INVALID', () => stopPreview(cwd, session)) : undefined
  const creations = section('CREATION_INVALID', () => creationInventory(cwd, reader))
  for (const item of creations ?? []) {
    if (item.orphan) {
      failed.push('CREATION_INVALID')
      issues.push('RECOVERY_REQUIRED 孤立暂存 ' + item.slug + ' 请核对原工作区与备份，禁止覆盖')
    } else if (item.unbound) issues.push('RECOVERY_REQUIRED 未绑定创建 ' + item.slug + ' 请用原动作编号和参数重试')
  }
  if (creationRecovery) issues.push('RECOVERY_REQUIRED ' + creationRecovery.nextAction)
  if (!failed.length && sessionConstraints && !creationRecovery && !sessionStop)
    issues.push(
      'SESSION_CONSTRAINT 有未关联的会话限制，待归档任务先单独处理，核对后新建或执行 task reconcile-stop --session ' +
        session,
    )
  const legacyStop = session ? section('STOP_REVIEW_INVALID', () => legacyReview(cwd, session)) : undefined
  if (legacyStop) issues.push('STOP_REVIEW_REQUIRED 核实旧记录，执行 task reconcile-stop --session ' + session)
  if (sessionStop) issues.push('STOP_PENDING 请在独立终端执行 task reconcile-stop --session ' + session)
  if (exceptions)
    issues.push(
      'UNASSIGNED_RESULT ' +
        exceptions +
        ' 个回调目标待核对，请执行 task reconcile-result --record ' +
        unresolved[0].record,
    )
  const evidence = inputEvidence(cwd, session)
  const input = inputCoverage(evidence)
  if (evidence.status === 'invalid') issues.push('INPUT_INVALID 输入观测记录损坏，请核对入口')
  return {
    protocol: 1,
    version,
    ...config,
    issues: [...new Set(issues)],
    creationRecovery,
    creations,
    creationHealth,
    verifiedTask,
    taskHealth: {
      targetBinding: task?.current.bindingStatus ?? verifiedTask?.bindingStatus ?? 'unknown',
      viewerRole: task?.current.viewer ?? verifiedTask?.viewer ?? 'unknown',
      sessionBinding: session ? bindingStatus : 'unspecified',
      workflow: !target
        ? 'missing'
        : target.group === 'invalid'
          ? 'invalid'
          : target.group === 'legacy'
            ? 'legacy'
            : 'valid',
      binding: bindingStatus,
      dependencies: failed.length ? 'incomplete' : 'available',
      writeBlocked: !!failed.length || !task?.current.canImplement,
    },
    ...(failed.length
      ? {
          partial: true,
          recovery: { writeBlocked: true, failed, nextAction: '请核对原工作区和会话限制，禁止删除记录' },
        }
      : {}),
    task,
    tasks,
    installations,
    historyAlerts,
    sessionStop,
    legacyStop,
    sessionConstraints,
    unassigned: unresolved,
    inputCoverage: input,
    inputEvidence: evidence,
    inputGuidance:
      evidence.status !== 'observed' ? '输入观测 ' + evidence.status + '，核对绑定后请用户在独立终端确认。' : undefined,
    history,
    bindingStatus,
    candidates,
    coverage: guardCoverage,
    guidance: !guard ? '本会话尚未观察到有效写前检查，请检查 Hook 入口，需要时由用户在独立终端确认。' : undefined,
    installed: installations.filter((i) => i.complete).map((i) => i.target),
    probeTarget: session ? '.flow-neo/runtime/probe-' + hash(session) : undefined,
    guard: guard ?? '未观察到写前检查，只有流程校验',
    verifiedTool:
      guard && !guard.conflict && guard.version === version && guard.protocol === 1 && guard.expires > Date.now()
        ? guard.probe
        : undefined,
    uncovered: ['外部编辑器', '未上报工具', '任意 shell 内部文件操作', 'Hook 错误和超时'],
  }
}

export function diagnose(cwd: string, session: string | null, slug?: string, repair = false, revisionNumber?: number) {
  const view = scan(cwd, session, slug, revisionNumber)
  const target = slug ?? view.task?.current.slug
  const attempt: { operationId?: string } = {}
  const prior = (currentOnly = false) => {
    if (!target || !view.task) return
    const w = load(cwd, target)
    const record = priorRepair(cwd, w)
    if (record && (!currentOnly || !record.completed || attempt.operationId === record.operationId))
      return repairResult(cwd, w, record)
  }
  const failure = (e: unknown, snapshot = view) => {
    let result
    try {
      result = prior(repair)
    } catch {
      result = { status: 'unknown' }
    }
    return {
      ...snapshot,
      partial: true,
      repair: repair ? (result ?? { status: 'not_applied' }) : undefined,
      lastRepair: repair ? undefined : result,
      issues: [...snapshot.issues, String(e)],
      taskHealth: { ...snapshot.taskHealth, dependencies: 'incomplete', writeBlocked: true },
      recovery: {
        failed: [...(snapshot.recovery?.failed ?? []), 'SUMMARY_REPAIR_FAILED'],
        writeBlocked: true,
        nextAction: '请核对主状态、摘要和修复凭据，禁止重复覆盖',
      },
    }
  }
  try {
    const lastRepair = prior()
    // 最后一次读取修复凭据也可能跨过任务流转或外部编辑，不能继续使用先前的健康结论。
    if (target && view.task) {
      const latest = load(cwd, target)
      requireFlow(
        latest.taskId === view.task.current.taskId &&
          latest.seq === view.task.current.seq &&
          hash(read(cwd, taskRoot(target) + '/status.md') ?? null) === view.task.originalDigest,
        'STALE_REQUEST 摘要核验期间任务或内容已变化，请重新查询',
      )
    }
    if (!repair) {
      if (lastRepair?.blocked) return failure('RECOVERY_REQUIRED 摘要修复结果未明，请比对备份')
      return { ...view, lastRepair }
    }
    requireFlow(slug && view.task && !view.partial, 'INVALID_STATE 摘要修复预检失败')
    if (lastRepair?.blocked) return failure('RECOVERY_REQUIRED 摘要或备份已变化，请核对原件')
    if (view.task.summary === 'current') {
      if (lastRepair?.resolution === 'superseded') return { ...view, repair: lastRepair }
      if (!lastRepair || lastRepair.completionRecorded)
        return { ...view, repair: { ...lastRepair, status: 'unchanged', currentSummary: 'current' } }
    }
    const owner = load(cwd, slug).ownerSession
    const result = projectLock(cwd, () => {
      const fresh = scan(cwd, owner ?? session, slug)
      requireFlow(
        fresh.task?.originalDigest === view.task?.originalDigest &&
          fresh.task?.current.taskId === view.task?.current.taskId &&
          fresh.task?.current.seq === view.task?.current.seq,
        'STALE_REQUEST 修复前状态已变化',
      )
      return taskLock(cwd, slug, () => repairSummary(cwd, slug, fresh, attempt))
    })
    const after = scan(cwd, session, slug)
    if ('blocked' in result && result.blocked) return failure('RECOVERY_REQUIRED 摘要回读失败，请核对修复结果', after)
    if (after.task?.summary !== 'current' && result.status !== 'committed')
      return failure('STALE_REQUEST 摘要回读时现场已变化', after)
    if (result.status === 'committed') {
      if (after.task?.summary !== 'current')
        return failure('STALE_REQUEST 修复已提交，但当前摘要已变化，请重新核对', after)
      after.task.backup = result.backup
      after.task.summary = 'repaired'
    }
    return { ...after, repair: result }
  } catch (e) {
    return failure(e)
  }
}
