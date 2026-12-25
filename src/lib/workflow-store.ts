import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync, renameSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { digest, readProjectFile, replaceFile } from './install-files.ts'
import { assertSessionId, makeSlug, readBinding, safeName } from './tasks.ts'
import {
  initial,
  nextSteps,
  openQuestions,
  record,
  requireFlow,
  stageOf,
  stages,
  type Workflow,
} from './workflow.ts'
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
    !!id &&
    /^bench-cell-[\w-]+$/.test(resolve(cwd).split(/[\\/]/).pop()!) &&
    read(cwd, '.git/flowneo-benchmark') === id
  )
}

export function load(cwd: string, slug: string, root = taskRoot(slug)): Workflow {
  const raw = read(cwd, root + '/workflow.json')
  requireFlow(raw, 'MIGRATION_REQUIRED ' + slug)
  const w: Workflow = JSON.parse(raw)
  requireFlow(
    w?.schemaVersion === 1 &&
      w.slug === slug &&
      Object.hasOwn(stages, w.state) &&
      w.projectId === projectId(cwd) &&
      w.taskId &&
      /^[A-F0-9]{10}$/.test(w.requestId) &&
      w.seq > 0 &&
      w.seq === w.log?.length &&
      w.log.every((e, i) => e.seq === i + 1 && e.from === (i ? w.log[i - 1].to : 'exploring')) &&
      w.log.at(-1)?.to === w.state &&
      Array.isArray(w.holds) &&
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
  return w
}

export function summary(w: Workflow) {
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
      ...(w.design
        ? [
            '请求 ' + w.design.requestId + ' · 待答 ' + openQuestions(w.design).join(', '),
            '已选 ' + JSON.stringify(w.design.answers),
          ]
        : []),
    ].join('\n') + '\n'
  )
}
export function save(cwd: string, w: Workflow, root = taskRoot(w.slug)) {
  put(cwd, root + '/workflow.json', json(w))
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
  if (!active || active === slug) return true
  const w = load(cwd, active)
  return w.holds.length > 0 || w.state === 'cancelled' || w.state === 'retained'
}
export function create(
  cwd: string,
  name: string,
  sid: string | null,
  requireDesign = false,
  actionId: string = randomUUID(),
) {
  if (sid) assertSessionId(sid)
  return projectLock(cwd, () => {
    const config = checkedConfig(cwd)
    const existing = names(cwd, '.flow-neo/tasks')
    const op = { actionId, fingerprint: hash([name, sid, requireDesign]) }
    for (const slug of existing) {
      let other
      try {
        other = load(cwd, slug)
      } catch {
        continue
      }
      if (other.log[0].actionId === actionId) {
        requireFlow(other.log[0].fingerprint === op.fingerprint, 'ACTION_CONFLICT')
        return other
      }
    }
    requireFlow(!sid || canSwitch(cwd, sid), 'BINDING_CONFLICT 请先暂停或交接当前任务')
    const moving = names(cwd, '.flow-neo/runtime')
      .filter((f) => /^archive-.+\.json$/.test(f))
      .map((f) => f.slice(8, -5))
    const slug = safeName(makeSlug(name, [...existing, ...moving]))
    const w = initial(name, slug, projectId(cwd, true), sid, config, requireDesign, isSimulation(cwd))
    record(w, op, 'create', 'exploring')
    read(cwd, taskRoot(slug) + '/workflow.json')
    mkdirSync(join(cwd, '.flow-neo/tasks'), { recursive: true })
    mkdirSync(join(cwd, taskRoot(slug)))
    save(cwd, w)
    bindIndex(cwd, w)
    return w
  })
}
