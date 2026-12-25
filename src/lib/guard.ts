import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { contains, files, overlaps, projectPath } from './design.ts'
import { conflict, refresh, writable } from './engine.ts'
import { readBinding } from './tasks.ts'
import { done, record, requireFlow, stageOf, type Workflow } from './workflow.ts'
import { hash, json, load, matches, names, put, read, save, taskLock, taskRoot } from './workflow-store.ts'
import { checkedConfig } from './config.ts'

export interface ToolInput {
  tool_name?: string
  tool_input?: { command?: string; file_path?: string; filePath?: string; patch?: string; notebook_path?: string }
  tool_use_id?: string
  tool_response?: unknown
  turn_id?: string
  cwd?: string
}
type Operation = { kind: 'read' | 'write' | 'opaque' | 'unknown'; paths: string[] }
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
  kind: Operation['kind']
  at: string
  paths: string[]
  reason?: string
}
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
      !/^(?:task (?:start|cancel|resume)|design (?:approve|answer|revoke)|archive (?:move|keep))\b/.test(rest)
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
export function observeHost(cwd: string, sid: string, entry: string) {
  const path = guardPath(sid)
  const raw = read(cwd, path)
  const old = raw && JSON.parse(raw)
  const conflict = !!old && (old.entry !== entry || old.protocol !== 1 || old.conflict === true)
  put(cwd, path, json({ ...(old || {}), protocol: 1, entry, conflict, lastPreToolUse: new Date().toISOString() }))
}
export function verifyGuard(cwd: string, sid: string, tool: string) {
  const path = guardPath(sid)
  const raw = read(cwd, path)
  requireFlow(raw, 'GUARD_UNAVAILABLE')
  const detail = JSON.parse(raw)
  requireFlow(
    !existsSync(join(cwd, '.flow-neo/runtime/probe-' + hash(sid))) &&
      (writeTools.has(tool) || tool === 'apply_patch') &&
      !detail.conflict &&
      detail.lastDeniedProbe === tool &&
      Date.now() - detail.probeTime < 120000,
    'GUARD_UNAVAILABLE 缺少拒绝探测',
  )
  put(cwd, path, json({ ...detail, probe: tool, expires: Date.now() + 3600_000 }))
}

function check(cwd: string, w: Workflow, sid: string, op: Operation, tool: string) {
  requireFlow(matches(cwd, w, sid), 'BINDING_CONFLICT')
  const active = JSON.parse(read(cwd, guardPath(sid)) ?? '{}')
  requireFlow(!active.conflict, 'GUARD_UNAVAILABLE 检测到多个写前入口')
  requireFlow(!w.holds.length && !done(w), 'PAUSED ' + w.state)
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
    op.paths.every((p) => !/^\.flow-neo\//i.test(p) && contains(w.design!.scope, p)) && !conflict(cwd, w, op.paths),
    'OUT_OF_SCOPE 补丁含范围外文件',
  )
}
function observation(
  cwd: string,
  w: Workflow,
  input: ToolInput,
  op: Operation,
  event: Observation['event'],
  reason?: string,
) {
  const o: Observation = {
    id: hash(input.tool_use_id || randomUUID()),
    taskId: w.taskId,
    revision: w.revision,
    requestId: w.design?.requestId,
    runId: w.execution?.runId,
    seq: w.seq,
    bindingEpoch: w.bindingEpoch,
    tool: input.tool_name ?? '?',
    event,
    at: new Date().toISOString(),
    kind: op.kind,
    paths: op.paths,
    reason,
  }
  const root = taskRoot(w.slug) + '/observations/' + o.id
  const suffix = event === 'allowed' || event === 'denied' ? '.pre.json' : '.post.json'
  const path = root + suffix
  if (!read(cwd, path)) put(cwd, path, json(o))
  return o
}
function unbound(cwd: string, sid: string | null, op: Operation) {
  for (const slug of names(cwd, '.flow-neo/tasks')) {
    let w
    try {
      w = load(cwd, slug)
    } catch {
      continue
    }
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
    if (sid && (slug || existsSync(join(cwd, '.flow-neo/runtime')))) observeHost(cwd, sid, entry)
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
      put(
        cwd,
        path,
        json({ ...JSON.parse(read(cwd, path) ?? '{}'), lastDeniedProbe: input.tool_name, probeTime: Date.now() }),
      )
      return 'FLOWNEO_PROBE 已拒绝探测写入'
    }
    if (!slug || !sid) {
      unbound(cwd, sid, op)
      return
    }
    return taskLock(cwd, slug, () => {
      const w = load(cwd, slug)
      refresh(cwd, w)
      if (
        input.tool_use_id &&
        read(cwd, taskRoot(slug) + '/observations/' + hash(input.tool_use_id) + '.post.json')
      ) {
        return 'DUPLICATE_TOOL_CALL 已完成的工具调用不能重用'
      }
      let reason: string | undefined
      try {
        check(cwd, w, sid, op, input.tool_name ?? '')
      } catch (e) {
        reason = String(e)
      }
      if (!op.paths.every((p) => p.startsWith(taskRoot(slug) + '/')) || !op.paths.length) {
        observation(cwd, w, input, op, reason ? 'denied' : 'allowed', reason)
      }
      return reason
    })
  } catch (error) {
    return 'FlowNeo ' + String(error)
  }
}

export function postTool(cwd: string, sid: string | null, input: ToolInput) {
  const slug = sid && readBinding(cwd, sid)
  if (!sid || !slug || !read(cwd, taskRoot(slug) + '/workflow.json')) return
  const op = classify(cwd, input)
  if (op.kind === 'read') return
  return taskLock(cwd, slug, () => {
    const w = load(cwd, slug)
    refresh(cwd, w)
    const current = taskRoot(slug) + '/' + files[stageOf(w) - 1]
    if (op.paths.length && op.paths.every((p) => p === current) && !['pending', 'approved'].includes(w.state))
      return
    const raw =
      input.tool_use_id && read(cwd, taskRoot(slug) + '/observations/' + hash(input.tool_use_id) + '.pre.json')
    const pre: Observation | undefined = raw ? JSON.parse(raw) : undefined
    const response = input.tool_response
    const failed =
      response &&
      typeof response === 'object' &&
      (('is_error' in response && response.is_error) || ('success' in response && response.success === false))
    const paired =
      pre &&
      pre.taskId === w.taskId &&
      pre.bindingEpoch === w.bindingEpoch &&
      pre.tool === input.tool_name &&
      pre.kind === op.kind &&
      hash(pre.paths) === hash(op.paths)
    const ok = paired && pre.event === 'allowed' && pre.runId === w.execution?.runId
    const event = failed
      ? 'failure'
      : paired && op.kind === 'write' && response !== undefined
        ? 'success'
        : 'unknown'
    const o = observation(cwd, w, input, op, event)
    if (failed) return
    if (!ok || w.state !== 'implementing' || w.holds.length) {
      if (!w.holds.includes('unverified-write')) {
        w.holds.push('unverified-write')
        record(w, { actionId: o.id, fingerprint: 'unverified' }, 'hold', w.state, '写入与授权不符，请核对差异')
        save(cwd, w)
      }
      return 'FlowNeo 写入证据异常，已暂停。请核对差异后决定是否恢复。'
    }
    if (event === 'success' && w.execution && !w.execution.firstObservedWrite) {
      w.execution.firstObservedWrite = o.id
      save(cwd, w)
    }
    if (event === 'unknown') return 'FlowNeo 无法确认该工具的全部文件写入，请核对差异。'
  })
}
