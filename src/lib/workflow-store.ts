import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, rmSync, writeFileSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { digest, readProjectFile, replaceFile } from './install-files.ts'
import { assertSessionId, managedTraces, makeSlug, readBinding, safeName } from './tasks.ts'
import { initial, nextSteps, openQuestions, record, requireFlow, stageOf, stages, type Workflow } from './workflow.ts'
import {
  creating,
  creationPreview,
  finishCreation,
  publishCreation,
  finishUnbound,
  uniqueCreation,
  reservedCreations,
} from './creation-recovery.ts'
import { designMarker, constraints, constraintLock, requireUnclaimed } from './session-constraints.ts'
import { updatePause } from './recovery-options.ts'
import { sessionPending, stopping, mergeStop } from './claims.ts'
import { requireSettled } from './observations.ts'
import { checkedConfig } from './config.ts'

export const taskRoot = (slug: string) => '.flow-neo/tasks/' + safeName(slug)
export const json = (x: unknown) => JSON.stringify(x, null, 2) + '\n'
export const hash = (x: unknown) => digest(JSON.stringify(x))
export function put(cwd: string, path: string, data: string | Buffer) {
  readProjectFile(cwd, path)
  replaceFile(join(cwd, path), Buffer.from(data), 0o600)
}
export function read(cwd: string, path: string) {
  return readProjectFile(cwd, path)?.toString('utf8')
}
export function names(cwd: string, relative: string) {
  read(cwd, relative + '/.flowneo-check')
  const path = join(cwd, relative)
  return existsSync(path) ? readdirSync(path).sort() : []
}

// 系统生成的普通文件不是任务，目录与链接仍须经过 readProjectFile 的路径校验。
export function workflowDirectories(cwd: string, relative: string) {
  read(cwd, relative + '/.flowneo-check')
  const path = join(cwd, relative)
  return existsSync(path)
    ? readdirSync(path, { withFileTypes: true })
        .filter((e) => !e.isFile())
        .map((e) => e.name)
        .sort()
    : []
}

// 原子建锁。只有确认本机进程已退出才清理遗留锁，不能按超时时间猜测。
function lock<T>(cwd: string, name: string, run: () => T): T {
  const rel = '.flow-neo/runtime/' + name + '.lock'
  const path = join(cwd, rel)
  const body = json({ pid: process.pid, id: randomUUID() })
  const start = Date.now()
  for (;;) {
    requireFlow(Date.now() - start < 1200, 'LOCK_BUSY ' + name)
    const old = read(cwd, rel)
    if (old !== undefined) {
      try {
        const { pid } = JSON.parse(old)
        if (Number.isSafeInteger(pid) && pid > 0) process.kill(pid, 0)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ESRCH' && read(cwd, rel) === old) {
          // 隔离失主锁，保留恢复证据。
          try {
            renameSync(path, path + '.' + randomUUID() + '.stale')
          } catch (e) {
            if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
          }
          continue
        }
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10)
      continue
    }
    mkdirSync(join(cwd, '.flow-neo/runtime'), { recursive: true })
    try {
      writeFileSync(path, body, { flag: 'wx', mode: 0o600 })
      break
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e
    }
  }
  try {
    return run()
  } finally {
    if (read(cwd, rel) === body) rmSync(path)
  }
}
export const projectLock = <T>(cwd: string, run: () => T) => lock(cwd, 'project', run)
export const taskLock = <T>(cwd: string, slug: string, run: () => T) => lock(cwd, 'task-' + safeName(slug), run)

// 只保护单个投递或尝试的短登记，不能在这里等待项目锁或任务锁。
export const inputLock = <T>(cwd: string, key: string, run: () => T) => lock(cwd, 'input-' + hash(key), run)
export const attemptFile = (w: Workflow) => '.flow-neo/runtime/attempts/' + w.taskId + '/' + w.seq + '.json'

// 查询旧任务也能得到新的操作号。历史批准、暂停现场和运行依据均保持原样。
export function operationCode(w: Workflow) {
  return hash([
    'intent-v1',
    w.projectId,
    w.taskId,
    w.bindingEpoch,
    w.revision,
    w.state,
    w.seq,
    w.requestId,
    w.execution?.runId,
    w.pause?.id,
    w.attempt?.token,
  ])
    .slice(0, 10)
    .toUpperCase()
}
export function projectId(cwd: string, create = false) {
  const rel = '.flow-neo/runtime/project-id'
  const id = read(cwd, rel)
  if (!id && create && id === undefined) {
    const value = randomUUID()
    put(cwd, rel, value)
    return value
  }
  requireFlow(id && /^[a-f0-9-]{36}$/.test(id), 'INVALID_PROJECT')
  return id
}

export function isSimulation(cwd: string) {
  const id = process.env.FLOWNEO_BENCH_RUN
  return (
    !!id && /^bench-cell-[\w-]+$/.test(resolve(cwd).split(/[\\/]/).pop()!) && read(cwd, '.git/flowneo-benchmark') === id
  )
}

export function load(cwd: string, slug: string, root = taskRoot(slug)): Workflow {
  const raw = read(cwd, root + '/workflow.json')
  if (raw === undefined)
    throw Error((managedTraces(cwd, root) ? 'INVALID_STATE 主状态丢失 ' : 'MIGRATION_REQUIRED ') + slug)
  return parseWorkflow(cwd, slug, raw)
}
export function parseWorkflow(cwd: string, slug: string, raw: string): Workflow {
  let w: Workflow
  try {
    w = JSON.parse(raw)
  } catch {
    throw Error('INVALID_STATE ' + slug)
  }
  requireFlow(
    w?.schemaVersion === 1 &&
      w.slug === slug &&
      Object.hasOwn(stages, w.state) &&
      w.projectId === projectId(cwd) &&
      typeof w.task === 'string' &&
      w.task.trim() &&
      typeof w.taskId === 'string' &&
      /^[a-f0-9-]{36}$/.test(w.taskId) &&
      Number.isInteger(w.bindingEpoch) &&
      w.bindingEpoch > 0 &&
      Number.isInteger(w.revision) &&
      w.revision >= 0 &&
      (!w.execution || /^[a-f0-9-]{36}$/.test(w.execution.runId)) &&
      (w.batches === undefined ||
        (Array.isArray(w.batches) &&
          w.batches.every((b) => /^[a-f0-9-]{36}$/.test(b?.runId) && /^[a-f0-9]{64}$/.test(b.digest)))) &&
      (!w.pause ||
        (w.holds?.includes(w.pause.reason) &&
          /^[A-F0-9]{10}$/.test(w.pause.id) &&
          typeof w.pause.signature === 'string')) &&
      (!w.design ||
        (Array.isArray(w.design.scope) &&
          Array.isArray(w.design.tasks) &&
          Array.isArray(w.design.questions) &&
          w.design.answers &&
          typeof w.design.answers === 'object')) &&
      (!['pending', 'approved', 'implementing', 'reviewing', 'delivering', 'retained', 'archive_pending'].includes(
        w.state,
      ) ||
        w.design) &&
      (!['approved', 'implementing', 'reviewing', 'delivering', 'retained', 'archive_pending'].includes(w.state) ||
        w.decision) &&
      (!['implementing', 'reviewing', 'delivering', 'retained', 'archive_pending'].includes(w.state) || w.execution) &&
      /^[A-F0-9]{10}$/.test(w.requestId) &&
      w.seq > 0 &&
      w.seq === w.log?.length &&
      Array.isArray(w.log) &&
      w.checks &&
      typeof w.checks === 'object' &&
      !Array.isArray(w.checks) &&
      w.log.every((e, i) => e?.seq === i + 1 && e.from === (i ? w.log[i - 1].to : 'exploring')) &&
      w.log.at(-1)?.to === w.state &&
      Array.isArray(w.holds) &&
      (w.designReview === undefined ||
        (typeof w.designReview?.ref === 'string' &&
          w.designReview.ref.length > 0 &&
          Number.isSafeInteger(w.designReview.revision) &&
          w.designReview.revision >= 0 &&
          w.designReview.revision <= w.revision &&
          Number.isSafeInteger(w.designReview.minimumRevision) &&
          w.designReview.minimumRevision >= 1 &&
          w.designReview.minimumRevision <= w.revision + 1 &&
          w.designReview.minimumRevision >= w.designReview.revision)) &&
      (w.draftFrozen === undefined || (w.draftFrozen === true && w.holds.includes('paused'))) &&
      (w.pauseNote === undefined || typeof w.pauseNote === 'string') &&
      (w.stopLevel === undefined ||
        (['all-files', 'development', 'design'].includes(w.stopLevel) && w.holds.includes('paused'))) &&
      w.holds.every((h) => typeof h === 'string' && h.length > 0) &&
      Array.isArray(w.artifacts) &&
      ['required', 'waiver'].includes(w.policy?.designMode) &&
      ['required', 'waiver'].includes(w.policy.reviewMode) &&
      ['prompt', 'auto', 'manual'].includes(w.policy.archiveStrategy) &&
      ['auto', 'required'].includes(w.policy.guard) &&
      ['ordinary', 'simulation'].includes(w.context) &&
      (w.context === 'simulation') === isSimulation(cwd),
    'INVALID_STATE ' + slug,
  )
  if (w.ownerSession !== null) assertSessionId(w.ownerSession)
  delete w.attempt
  const attempt = read(cwd, attemptFile(w))
  if (attempt !== undefined) {
    const item = JSON.parse(attempt)
    requireFlow(
      /^[0-9A-F]{10}$/.test(item?.request) &&
        typeof item.token === 'string' &&
        item.token &&
        typeof item.ref === 'string',
      'INVALID_STATE 操作登记',
    )
    w.attempt = item
  }
  return w
}

// 归档后仍能按操作号引用首次结果，绝不借用同名新任务的状态。
export function* pastTasks(cwd: string, slug?: string) {
  for (const entry of workflowDirectories(cwd, '.flow-neo/history')) {
    const root = '.flow-neo/history/' + entry
    try {
      const w = JSON.parse(read(cwd, root + '/workflow.json') ?? 'null')
      if (w?.state !== 'archived' || (slug && w.slug !== slug)) continue
      yield load(cwd, w.slug, root)
    } catch {
      continue
    }
  }
}
export function summary(w: Workflow, legacy = false) {
  return (
    [
      'task: ' + w.task,
      'slug: ' + w.slug,
      'stage: ' + stageOf(w),
      'artifacts: [' + w.artifacts.join(', ') + ']',
      'updated: ' + w.updated,
      '',
      '状态 ' + w.state + ' · seq ' + w.seq + ' · R' + w.revision,
      '下一步 ' + (w.holds.length ? '暂停 ' + w.holds.join(', ') : nextSteps[w.state]),
      '设计 ' + (w.decision?.kind ?? w.policy.designMode) + ' · 审查 ' + w.policy.reviewMode,
      ...(legacy && w.pause ? ['核对编号 ' + w.pause.id] : []),
      ...(!legacy && (w.design || w.pause) ? ['当前操作编号请查 task status ' + w.slug] : []),
      ...(w.design
        ? [
            (legacy ? '请求 ' + w.design.requestId + ' · ' : '') + '待答 ' + openQuestions(w.design).join(', '),
            '已选 ' + JSON.stringify(w.design.answers),
          ]
        : []),
    ].join('\n') + '\n'
  )
}
export function save(cwd: string, w: Workflow, root = taskRoot(w.slug)) {
  put(cwd, root + '/workflow.json', json({ ...w, attempt: undefined }))
  put(cwd, root + '/status.md', summary(w))
}
export const bindingFile = (s: string) => {
  assertSessionId(s)
  return '.flow-neo/sessions/' + s + '.md'
}
export function matches(cwd: string, w: Workflow, sid: string | null) {
  if (!sid || sid !== w.ownerSession) return false
  const raw = read(cwd, bindingFile(sid))
  return raw?.split('\n').slice(0, 3).join('\n') === bindingText(w).trim()
}
// 任务归属取自所有者索引，不以查看者身份推断索引损坏。
export function bindingStatus(cwd: string, w: Workflow) {
  const sid = w.ownerSession
  if (!sid) return 'unbound'
  try {
    const raw = read(cwd, bindingFile(sid))
    if (raw === undefined) {
      const multiple = workflowDirectories(cwd, '.flow-neo/tasks').some((slug) => {
        if (slug === w.slug) return false
        try {
          const other = load(cwd, slug)
          return other.ownerSession === sid && !['retained', 'cancelled', 'archived'].includes(other.state)
        } catch {
          return false
        }
      })
      return multiple ? 'ambiguous' : 'missing'
    }
    if (matches(cwd, w, sid)) return 'matched'
    const indexed = readBinding(cwd, sid)
    if (!indexed) return 'invalid'
    return indexed === w.slug ? 'stale' : 'switched'
  } catch {
    return 'invalid'
  }
}
function bindingText(w: Workflow) {
  return 'task: ' + w.slug + '\ntaskId: ' + w.taskId + '\nepoch: ' + w.bindingEpoch + '\n'
}
export function bindIndex(cwd: string, w: Workflow) {
  if (w.ownerSession) put(cwd, bindingFile(w.ownerSession), bindingText(w))
}
export function unbind(cwd: string, w: Workflow) {
  if (w.ownerSession && matches(cwd, w, w.ownerSession)) rmSync(join(cwd, bindingFile(w.ownerSession)))
}
export function canSwitch(cwd: string, sid: string, slug?: string) {
  const active = readBinding(cwd, sid)
  if (active === slug) return true
  if (!active) {
    for (const name of workflowDirectories(cwd, '.flow-neo/tasks')) {
      if (name === slug) continue
      const root = taskRoot(name)
      if (read(cwd, root + '/workflow.json') === undefined) continue
      let w: Workflow
      try {
        w = load(cwd, name)
      } catch {
        continue
      }
      if (w.ownerSession !== sid || w.state === 'retained' || w.state === 'cancelled') continue
      requireSettled(cwd, w)
      if (!w.holds.length || w.stopLevel === 'all-files' || stopping(cwd, w)) return false
    }
    return true
  }
  const w = load(cwd, active)
  requireFlow(w.state !== 'archive_pending', 'BINDING_CONFLICT ' + active + ' 已交付，请先选择保留或归档')
  requireFlow(w.state !== 'archiving', 'RECOVERY_REQUIRED 请先恢复归档 ' + active)
  requireSettled(cwd, w)
  if (w.state === 'cancelled' || w.state === 'retained') return true
  // 停写可能刚落盘，尚未由 refresh 合并到任务。旧的暂停不能作为切走依据。
  return w.holds.length > 0 && w.stopLevel !== 'all-files' && !stopping(cwd, w)
}
export function create(
  cwd: string,
  name: string,
  sid: string | null,
  requireDesign = false,
  actionId: string = randomUUID(),
  explicitDesign = requireDesign,
  options: [string, string][] = [],
) {
  if (sid) assertSessionId(sid)
  return projectLock(cwd, () => {
    const config = checkedConfig(cwd)
    const existing = names(cwd, '.flow-neo/tasks')
    const op = { actionId, fingerprint: hash([name, sid, explicitDesign, ...options]) }
    const { published, reserved, stagedOwners, claimed } = uniqueCreation(cwd, actionId)
    if (claimed) {
      const prior = published ?? reserved?.w
      if (prior) requireFlow(prior.log[0].fingerprint === op.fingerprint, 'ACTION_CONFLICT')
      const replay = (w: Workflow) => ({ ...w, replay: { firstSeq: 1, lastSeq: 1 } })
      if (!sid && reserved) return replay(finishUnbound(cwd, reserved.w))
      if (sid && (!prior || (prior.ownerSession === sid && prior.bindingEpoch === 1 && prior.state === 'exploring'))) {
        const completed = constraintLock(cwd, sid, () => {
          const preview = creationPreview(cwd, sid)
          if (preview?.creationId !== actionId) return
          requireFlow(preview.creationFingerprint === op.fingerprint, 'ACTION_CONFLICT')
          finishCreation(cwd, sid, preview.slug, preview.digest)
          return load(cwd, preview.slug)
        })
        if (completed) return replay(completed)
      }
      requireFlow(published, 'RECOVERY_REQUIRED 缺少原创建凭据，请核对原工作区')
      return replay(published)
    }
    // 仅串行化最终发布和会话限制登记。事件在创建前入账，或在绑定可见后重新核对候选。
    const publish = () => {
      requireFlow(!sessionPending(cwd, sid), 'STOP_PENDING 核对会话停写')
      requireFlow(
        !sid || (!creating(cwd, sid) && !stagedOwners.has(sid)),
        'RECOVERY_REQUIRED 请先执行 doctor --session ' + sid + ' 核对原创建',
      )
      requireFlow(!sid || canSwitch(cwd, sid), 'BINDING_CONFLICT 请先暂停或交接当前任务')
      const moving = names(cwd, '.flow-neo/runtime')
        .filter((f) => /^archive-.+\.json$/.test(f))
        .map((f) => f.slice(8, -5))
      const slug = safeName(makeSlug(name, [...existing, ...moving, ...reservedCreations(cwd).map((e) => e.w.slug)]))
      const marker = sid ? designMarker(cwd, sid) : undefined
      const view = constraints(cwd, sid)
      if (view && sid) requireUnclaimed(cwd, sid, view)
      const w = initial(
        name,
        slug,
        projectId(cwd, true),
        sid,
        config,
        requireDesign || !!marker || !!view?.requireDesign,
        isSimulation(cwd),
      )
      record(w, op, 'create', 'exploring')
      if (view) {
        for (const event of view.events) {
          if (event.requireDesign || event.level === 'design')
            w.designReview = { ref: event.ref, revision: 0, minimumRevision: 1 }
          if (event.level === 'design' && !event.draftFrozen)
            record(
              w,
              { actionId: event.ref, fingerprint: 'require-design' },
              'require-design',
              w.state,
              '承接会话先审要求',
            )
          else mergeStop(w, event)
        }
        updatePause(cwd, w)
      }
      read(cwd, taskRoot(slug) + '/workflow.json')
      publishCreation(cwd, w, view, () => save(cwd, w))
      if (marker && read(cwd, marker.path) === marker.raw) rmSync(join(cwd, marker.path), { force: true })
      return w
    }
    return sid ? constraintLock(cwd, sid, publish) : publish()
  })
}
