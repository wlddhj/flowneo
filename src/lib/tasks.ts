import { existsSync, mkdirSync, readdirSync, rmSync, lstatSync, utimesSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { readProjectFile } from './install-files.ts'
import { load, matches, projectLock, read, bindingFile } from './workflow-store.ts'
import { overlaps } from './design.ts'
import { stopping, sessionStopIndex } from './claims.ts'
import { pendingEvidence, resultHolds } from './observations.ts'
import { stageOf, type Workflow } from './workflow.ts'

export function safeName(s: string): string {
  if (!s || !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,159}$/u.test(s) || s.endsWith('.')) throw Error('INVALID_NAME')
  return s
}

export interface TaskSummary {
  slug: string
  task: string
  stage: string
  state: string
  group: 'active' | 'awaiting' | 'closed' | 'paused' | 'legacy' | 'invalid'
  paused: boolean
  needsAttention: boolean
  unavailable?: string[]
}

export function makeSlug(name: string, existing: string[]): string {
  const clean =
    name
      .trim()
      .replace(/[^\p{L}\p{N}-]+/gu, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '') || 'task'
  // 为锁文件、临时 UUID、日期前缀和重名后缀保留空间，按 UTF-8 字节数截断目录名。
  let base = ''
  for (const char of clean.normalize()) {
    if (Buffer.byteLength(base + char) > 128) break
    base += char
  }
  const used = new Set(existing.map((s) => s.normalize().toLowerCase()))
  if (!used.has(base.toLowerCase())) return base
  let n = 2
  while (used.has(base.toLowerCase() + '-' + n)) n++
  return `${base}-${n}`
}

export function assertSessionId(s: string): void {
  if (typeof s !== 'string' || s === 'unknown' || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,159}$/.test(s))
    throw new Error('invalid sessionId')
}

export function readBinding(cwd: string, sessionId: string): string | null {
  assertSessionId(sessionId)
  const raw = readProjectFile(cwd, '.flow-neo/sessions/' + sessionId + '.md')?.toString()
  const slug = raw?.match(/^task:\s*(\S+)\s*$/m)?.[1]
  return slug ? safeName(slug) : null
}

export function writeBinding(cwd: string, sessionId: string, slug: string): void {
  assertSessionId(sessionId)
  safeName(slug)
  readProjectFile(cwd, '.flow-neo/sessions/' + sessionId + '.md')
  const dir = join(cwd, '.flow-neo/sessions')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, `${sessionId}.md`), `task: ${slug}\n`)
}

const RE_TASK = /^task:\s*(.*)$/m
const RE_STAGE = /^stage:\s*(.*)$/m

// 丢失的主状态也可能留下快照或生成摘要。两者都不能按旧五字段格式迁移。
export function managedTraces(cwd: string, root: string) {
  return (
    ['revisions', 'runs', 'observations', 'legacy'].some((name) => existsSync(join(cwd, root, name))) ||
    !!readProjectFile(cwd, root.replace(/\/$/, '') + '/status.md')
      ?.toString()
      .includes(' · seq ')
  )
}

export function listTasks(cwd: string): TaskSummary[] {
  readProjectFile(cwd, '.flow-neo/tasks/.flowneo-check')
  const dir = join(cwd, '.flow-neo/tasks')
  if (!existsSync(dir)) return []
  const out: TaskSummary[] = []
  // 只在一次列表查询中复用。执行及写前检查仍从磁盘加载最新证据。
  let stops: ReturnType<typeof sessionStopIndex> | undefined
  let results: ReturnType<typeof resultHolds> | undefined
  const shared: string[] = []
  try {
    stops = sessionStopIndex(cwd)
  } catch {
    shared.push('SESSION_STOP_INVALID')
  }
  try {
    results = resultHolds(cwd)
  } catch {
    shared.push('RESULT_INVALID')
  }
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    try {
      const root = '.flow-neo/tasks/' + safeName(entry.name) + '/'
      const current = readProjectFile(cwd, root + 'workflow.json')
      if (current) {
        const w = load(cwd, entry.name)
        const unavailable = [...shared]
        let paused = !!w.holds.length
        try {
          paused ||= stopping(cwd, w, stops ?? new Map())
        } catch {
          unavailable.push('TASK_STOP_INVALID')
        }
        let pending = false
        try {
          pending = pendingEvidence(cwd, w).length > 0
        } catch {
          unavailable.push('EVIDENCE_INVALID')
        }
        const group = ['retained', 'cancelled', 'archived'].includes(w.state)
          ? 'closed'
          : paused
            ? 'paused'
            : ['pending', 'approved', 'archive_pending', 'archiving'].includes(w.state)
              ? 'awaiting'
              : 'active'
        const needsAttention =
          paused ||
          group === 'awaiting' ||
          unavailable.length > 0 ||
          pending ||
          (results ?? []).some((r) => overlaps((w.design ?? w.prior)?.scope ?? [], r.paths))
        out.push({
          slug: entry.name,
          task: w.task,
          stage: String(stageOf(w)),
          state: w.state,
          group,
          paused,
          needsAttention,
          ...(unavailable.length ? { unavailable } : {}),
        })
        continue
      }
      if (managedTraces(cwd, root)) throw Error('INVALID_STATE')
      const raw = readProjectFile(cwd, root + 'status.md')?.toString()
      if (raw)
        out.push({
          slug: entry.name,
          state: 'legacy',
          group: 'legacy',
          paused: false,
          needsAttention: true,
          task: raw.match(RE_TASK)?.[1]?.trim() ?? '',
          stage: raw.match(RE_STAGE)?.[1]?.trim() ?? '',
        })
    } catch {
      out.push({
        slug: entry.name,
        task: '状态损坏，请诊断',
        stage: '?',
        state: 'invalid',
        group: 'invalid',
        paused: false,
        needsAttention: true,
      })
    }
  }
  return out.sort((a, b) => (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
}

export function touchBinding(cwd: string, w: Workflow, sid: string | null) {
  if (!sid || !matches(cwd, w, sid)) return
  const path = join(cwd, bindingFile(sid))
  const stat = lstatSync(path, { throwIfNoEntry: false })
  if (stat?.isFile() && Date.now() - stat.mtimeMs >= 60000) utimesSync(path, new Date(), new Date())
}

export function cleanSessions(cwd: string, maxAgeMs: number, active?: string | null): number {
  readProjectFile(cwd, '.flow-neo/sessions/.flowneo-check')
  const dir = join(cwd, '.flow-neo/sessions')
  if (!existsSync(dir)) return 0
  let removed = 0
  const cutoff = Date.now() - maxAgeMs
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.md')) continue
    const file = join(dir, f)
    const stat = lstatSync(file, { throwIfNoEntry: false })
    if (!stat?.isFile()) continue
    const sid = f.slice(0, -3)
    if (sid !== active && stat.mtimeMs >= cutoff) continue
    try {
      projectLock(cwd, () => {
        const current = lstatSync(file, { throwIfNoEntry: false })
        if (!current?.isFile() || current.ino !== stat.ino || current.mtimeMs !== stat.mtimeMs) return
        const slug = readBinding(cwd, sid)
        if (!slug) return
        const raw = read(cwd, bindingFile(sid))
        const root = '.flow-neo/tasks/' + slug + '/'
        if (read(cwd, root + 'workflow.json') !== undefined) {
          const w = load(cwd, slug)
          if (!matches(cwd, w, sid)) return
          if (sid === active) {
            touchBinding(cwd, w, sid)
            return
          }
          if (!['retained', 'cancelled', 'archived'].includes(w.state) || pendingEvidence(cwd, w).length) return
        } else if (
          !raw ||
          !/^task: [^\n]+\n?$/.test(raw) ||
          read(cwd, root + 'status.md') !== undefined ||
          managedTraces(cwd, root)
        )
          return
        if (sid !== active && current.mtimeMs < cutoff) {
          rmSync(file)
          removed++
        }
      })
    } catch (e) {
      if (String(e).includes('LOCK_BUSY')) break
      /* 锁忙、损坏或归属不明时保留索引，稍后再检查。 */
    }
  }
  return removed
}

export function parseSessionId(input: string): string | null {
  try {
    const v = JSON.parse(input)?.session_id
    assertSessionId(v)
    return v
  } catch {
    return null
  }
}
