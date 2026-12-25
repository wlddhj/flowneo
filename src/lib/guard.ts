import { version } from '../../package.json'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { register, locate, receive, unassigned, alreadyUnassigned } from './observations.ts'
export type { Observation } from './observations.ts'
import { contains, files, overlaps, projectPath } from './design.ts'
import { claims, stopping } from './claims.ts'
import { refresh, writable } from './engine.ts'
import { readBinding, touchBinding } from './tasks.ts'
import { done, requireFlow, stageOf, type Workflow } from './workflow.ts'
import {
  projectLock,
  hash,
  json,
  load,
  matches,
  names,
  put,
  read,
  save,
  taskLock,
  taskRoot,
} from './workflow-store.ts'
import { checkedConfig } from './config.ts'

export interface ToolInput {
  tool_name?: string
  tool_input?: { command?: string; file_path?: string; filePath?: string; patch?: string; notebook_path?: string }
  tool_use_id?: string
  tool_response?: unknown
  turn_id?: string
  cwd?: string
}
export type Operation = { kind: 'read' | 'write' | 'opaque' | 'unknown'; paths: string[] }

const readTools = new Set([
  'Read',
  'Glob',
  'Grep',
  'LS',
  'ToolSearch',
  'AskUserQuestion',
  'Skill',
  'WebSearch',
  'WebFetch',
  'TodoWrite',
])
const writeTools = new Set(['Write', 'Edit', 'MultiEdit', 'NotebookEdit'])
function safeCommand(command: string) {
  if (/[\r\n\0]/.test(command)) return false
  const root = process.env.CLAUDE_PLUGIN_ROOT ?? process.env.PLUGIN_ROOT
  const prefix = root && !/[$\x60"\\]/.test(root) ? 'node "' + join(root, 'dist/cli.js') + '" ' : ''
  const cli = ['node .flow-neo/runtime/flowneo.mjs ', 'flowneo ', ...(prefix ? [prefix] : [])].find((p) =>
    command.startsWith(p),
  )
  if (cli) {
    const rest = command
      .slice(cli.length)
      .replace(/^task new (?:"[\p{L}\p{N} _./:-]+"|'[\p{L}\p{N} _./:-]+')(?= |$)/u, 'task new NAME')
    return (
      /^(?:task|design|review|archive|doctor)(?: [\p{L}\p{N}_.:/-]+)*$/u.test(rest) &&
      !rest.includes(' --verify-tool ') &&
      !rest.includes(' --repair-summary') &&
      !/^(?:task (?:start|cancel|resume|reconcile)|design (?:approve|answer|revoke)|archive (?:move|keep))\b/.test(
        rest,
      )
    )
  }
  return (
    /^(?:pwd|ls|cat|head|tail|wc|grep|rg)(?: [\p{L}\p{N}_.:/-]+)*$/u.test(command) &&
    !command.includes('--pre') &&
    !command.includes('--hostname-bin')
  )
}
export function classify(cwd: string, input: ToolInput): Operation {
  const name = input.tool_name ?? ''
  const args = input.tool_input ?? {}
  if (readTools.has(name)) return { kind: 'read', paths: [] }
  if (name === 'Bash' || name === 'shell_command') {
    return { kind: safeCommand(args.command ?? '') ? 'read' : 'opaque', paths: [] }
  }
  const raw: string[] = []
  if (writeTools.has(name)) {
    const file = args.file_path ?? args.filePath ?? args.notebook_path
    if (file) raw.push(file)
  } else if (name === 'apply_patch') {
    const lines = (args.command ?? args.patch ?? '').replace(/\r\n/g, '\n').trimEnd().split('\n')
    requireFlow(lines.shift() === '*** Begin Patch' && lines.pop() === '*** End Patch', 'INVALID_PATCH')
    for (const line of lines) {
      if (!line.startsWith('***')) continue
      if (line === '*** End of File') continue
      const m = line.match(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/)
      requireFlow(m && m[1] === m[1].trim(), 'INVALID_PATCH')
      raw.push(m[1])
    }
  }
  if (!raw.length) return { kind: 'unknown', paths: [] }
  return { kind: 'write', paths: raw.map((path) => projectPath(cwd, path, true)) }
}
export function guardPath(sid: string) {
  return '.flow-neo/runtime/guard-' + hash(sid) + '.json'
}
interface GuardInfo {
  protocol: number
  entry: string
  version?: string
  conflict: boolean
  lastPreToolUse: string
  probe?: string
  expires?: number
  lastDeniedProbe?: string
  probeTime?: number
  reset?: { id: string; expires: number; entries: string[]; version?: string }
}
function guardInfo(cwd: string, sid: string): GuardInfo | undefined {
  const raw = read(cwd, guardPath(sid))
  return raw === undefined ? undefined : JSON.parse(raw)
}
export function observeHost(cwd: string, sid: string, entry: string) {
  const old = guardInfo(cwd, sid)
  const conflict =
    !!old &&
    (old.entry !== entry || old.protocol !== 1 || old.conflict || (!!old.version && old.version !== version))
  if (old?.reset && !old.reset.entries.includes(entry)) old.reset.entries.push(entry)
  put(
    cwd,
    guardPath(sid),
    json({
      ...old,
      protocol: 1,
      entry,
      version,
      conflict,
      lastPreToolUse: new Date().toISOString(),
      ...(conflict || old?.version !== version ? { probe: undefined, expires: undefined } : {}),
      ...(old?.version !== version
        ? {
            lastDeniedProbe: undefined,
            probeTime: undefined,
            reset: old?.reset?.version === version ? old.reset : undefined,
          }
        : {}),
    }),
  )
}
export function resetProbe(cwd: string, sid: string) {
  return projectLock(cwd, () => {
    const current = guardInfo(cwd, sid)
    requireFlow(current?.conflict, 'GUARD_UNAVAILABLE 无待处理入口冲突')
    const reset = { id: randomUUID(), expires: Date.now() + 120000, entries: [], version }
    put(
      cwd,
      guardPath(sid),
      json({
        ...current,
        reset,
        probe: undefined,
        expires: undefined,
        probeTime: undefined,
        lastDeniedProbe: undefined,
      }),
    )
    return reset.id
  })
}
export function verifyGuard(cwd: string, sid: string, tool: string, confirmedReset?: string) {
  projectLock(cwd, () => {
    const detail = guardInfo(cwd, sid)
    const reset = detail?.reset
    requireFlow(
      detail &&
        detail.protocol === 1 &&
        detail.version === version &&
        (!detail.conflict ||
          (reset &&
            confirmedReset === reset.id &&
            reset.expires > Date.now() &&
            reset.entries.length === 1 &&
            reset.entries[0] === detail.entry)) &&
        !existsSync(join(cwd, '.flow-neo/runtime/probe-' + hash(sid))) &&
        (writeTools.has(tool) || tool === 'apply_patch') &&
        detail.lastDeniedProbe === tool &&
        detail.probeTime &&
        detail.probeTime <= Date.now() &&
        Date.now() - detail.probeTime < 120000,
      'GUARD_UNAVAILABLE 缺少单一入口的有效拒绝探测',
    )
    put(
      cwd,
      guardPath(sid),
      json({
        ...detail,
        conflict: false,
        reset: undefined,
        probe: tool,
        expires: Date.now() + 3600000,
        lastDeniedProbe: undefined,
        probeTime: undefined,
      }),
    )
  })
}

function check(cwd: string, w: Workflow, sid: string, op: Operation, tool: string) {
  requireFlow(matches(cwd, w, sid), 'BINDING_CONFLICT')
  const active = JSON.parse(read(cwd, guardPath(sid)) ?? '{}')
  requireFlow(!active.conflict, 'GUARD_UNAVAILABLE 检测到多个写前入口')
  requireFlow(!stopping(cwd, w) && !w.holds.length && !done(w), 'PAUSED ' + w.state)
  checkedConfig(cwd)
  const n = stageOf(w)
  const artifact = taskRoot(w.slug) + '/' + files[n - 1]
  const draft = !['pending', 'approved'].includes(w.state)
  if (op.kind === 'write' && op.paths.every((p) => p === artifact) && draft) return
  writable(cwd, w)
  requireFlow(op.kind !== 'unknown', 'UNVERIFIED_TOOL ' + tool)
  if (w.policy.guard === 'required') {
    const detail = JSON.parse(read(cwd, guardPath(sid)) ?? '{}')
    requireFlow(detail.probe === tool && op.kind === 'write', 'GUARD_UNAVAILABLE ' + tool)
  }
  if (op.kind === 'opaque') {
    requireFlow(w.policy.guard === 'auto', 'GUARD_UNAVAILABLE shell')
    return
  }
  requireFlow(
    op.paths.every((p) => !/^\.flow-neo\//i.test(p) && contains(w.design!.scope, p)),
    'OUT_OF_SCOPE 补丁含范围外文件',
  )
}
function unbound(cwd: string, sid: string | null, op: Operation) {
  for (const slug of names(cwd, '.flow-neo/tasks')) {
    let w
    try {
      w = load(cwd, slug)
    } catch (e) {
      if (String(e).includes('MIGRATION_REQUIRED')) continue
      throw e
    }
    const held = claims(cwd, w)
    requireFlow(!held.unknown, 'CLAIM_UNKNOWN ' + slug)
    if (overlaps(held.paths, op.paths)) throw Error('BINDING_CONFLICT ' + slug)
    if (done(w)) continue
    if (
      !sid &&
      !w.ownerSession &&
      (w.state === 'exploring' || w.state === 'draft') &&
      op.paths.length &&
      op.paths.every((p) => p === taskRoot(slug) + '/' + files[stageOf(w) - 1])
    )
      return
    if (sid && w.ownerSession === sid) throw Error('BINDING_CONFLICT ' + slug)
    if (overlaps(w.design?.scope ?? [], op.paths)) {
      throw Error('BINDING_CONFLICT ' + slug)
    }
  }
  requireFlow(!op.paths.some((p) => /^\.flow-neo\//i.test(p)), 'BINDING_CONFLICT 工作流目录受保护')
}
export function preTool(cwd: string, sid: string | null, input: ToolInput, entry = 'library') {
  try {
    if (!existsSync(join(cwd, '.flow-neo'))) return
    const slug = sid && readBinding(cwd, sid)
    if (sid && (slug || existsSync(join(cwd, '.flow-neo/runtime'))))
      projectLock(cwd, () => observeHost(cwd, sid, entry))
    let op: Operation
    try {
      op = classify(cwd, input)
    } catch (err) {
      if (slug || names(cwd, '.flow-neo/tasks').length) throw err
      return
    }
    if (op.kind === 'read') return
    if (sid && op.paths.length === 1 && op.paths[0] === '.flow-neo/runtime/probe-' + hash(sid)) {
      const path = guardPath(sid)
      projectLock(cwd, () =>
        put(
          cwd,
          path,
          json({ ...JSON.parse(read(cwd, path) ?? '{}'), lastDeniedProbe: input.tool_name, probeTime: Date.now() }),
        ),
      )
      return 'FLOWNEO_PROBE 已拒绝探测写入'
    }
    if (!slug || !sid) {
      projectLock(cwd, () => unbound(cwd, sid, op))
      return
    }
    return projectLock(cwd, () =>
      taskLock(cwd, slug, () => {
        const w = load(cwd, slug)
        touchBinding(cwd, w, sid)
        if (done(w)) return 'PAUSED ' + w.state
        refresh(cwd, w)
        let reason: string | undefined
        try {
          check(cwd, w, sid, op, input.tool_name ?? '')
          requireFlow(!stopping(cwd, w), 'PAUSED 待处理停止请求')
          if (
            w.policy.guard === 'required' &&
            op.kind === 'write' &&
            !input.tool_use_id &&
            !op.paths.every((p) => p.startsWith(taskRoot(slug) + '/'))
          )
            throw Error('GUARD_UNAVAILABLE 缺少调用编号')
        } catch (e) {
          reason = String(e)
        }
        if (!op.paths.length || !op.paths.every((p) => p.startsWith(taskRoot(slug) + '/')))
          return register(cwd, w, sid, input, op, reason)
        return reason
      }),
    )
  } catch (error) {
    return 'FlowNeo ' + String(error)
  }
}

export function postTool(cwd: string, sid: string | null, input: ToolInput) {
  if (!sid || !existsSync(join(cwd, '.flow-neo'))) return
  const op = classify(cwd, input)
  if (op.kind === 'read') return
  return projectLock(cwd, () => {
    const id = hash(input.tool_use_id || randomUUID())
    // 首次没有归属的调用不能因为当前绑定变化而获得新的归属。
    if (input.tool_use_id && alreadyUnassigned(cwd, sid, id)) {
      unassigned(cwd, sid, input, op)
      return
    }
    const found = input.tool_use_id ? locate(cwd, sid, id) : undefined
    const slug = found?.owner.slug ?? readBinding(cwd, sid)
    if (!slug) {
      if (op.kind === 'write' && names(cwd, '.flow-neo/tasks').length) unassigned(cwd, sid, input, op)
      return
    }
    const root = found?.root ?? taskRoot(slug)
    if (read(cwd, root + '/workflow.json') === undefined) return
    return taskLock(cwd, slug, () => {
      const w = load(cwd, slug, root)
      if (root === taskRoot(slug)) touchBinding(cwd, w, sid)
      if (found) requireFlow(found.owner.taskId === w.taskId, 'RECOVERY_REQUIRED 原任务不存在')
      if (!found) {
        const current = taskRoot(slug) + '/' + files[stageOf(w) - 1]
        if (op.paths.length && op.paths.every((p) => p === current) && !['pending', 'approved'].includes(w.state))
          return
        if (!overlaps(w.design?.scope ?? [], op.paths) || !matches(cwd, w, sid) || done(w)) {
          unassigned(cwd, sid, input, op)
          return 'FlowNeo 缺少唯一归属，已单独记录。'
        }
      }
      const before = hash(w)
      const result = receive(cwd, root, w, sid, input, op, id)
      if (!done(w) && hash(w) !== before) {
        save(cwd, w)
        if (w.holds.length) refresh(cwd, w)
      }
      return result
    })
  })
}
