import { version } from '../../package.json'
import { join } from 'node:path'
import { existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import {
  register,
  locate,
  receive,
  unassigned,
  alreadyUnassigned,
  requireResultFree,
  resultPaths,
} from './observations.ts'
export type { Observation } from './observations.ts'
import { contains, files, overlaps, projectPath } from './design.ts'
import { claims, stopping, sessionPending, requireFree } from './claims.ts'
import { refresh, writable } from './engine.ts'
import { readBinding, touchBinding } from './tasks.ts'
import { done, requireFlow, stageOf, type Workflow } from './workflow.ts'
import {
  projectLock,
  hash,
  json,
  load,
  matches,
  workflowDirectories,
  put,
  read,
  save,
  taskLock,
  taskRoot,
} from './workflow-store.ts'
import { creating, pendingUnbound } from './creation-recovery.ts'
import { constraints } from './session-constraints.ts'
import { checkedConfig } from './config.ts'

export interface ToolInput {
  tool_name?: string
  tool_input?: {
    command?: string
    file_path?: string
    filePath?: string
    patch?: string
    notebook_path?: string
  }
  tool_use_id?: string
  tool_response?: unknown
  turn_id?: string
  cwd?: string
}
export type Operation = { kind: 'read' | 'write' | 'opaque' | 'unknown'; paths: string[]; invalid?: string }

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
      !/^(?:task (?:start|cancel|resume|reconcile|recover-create)|design (?:approve|answer|revoke)|archive (?:move|keep))\b/.test(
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
  if (writeTools.has(name)) {
    const paths = ['file_path', 'filePath', 'notebook_path']
      .filter((k) => Object.hasOwn(args, k))
      .map((k) => projectPath(cwd, args[k as keyof typeof args]!, true))
    requireFlow(paths.length && new Set(paths).size === 1, 'INPUT_PATH_CONFLICT 文件目标不一致或缺失')
    return { kind: 'write', paths: [paths[0]] }
  }
  if (name !== 'apply_patch') return { kind: 'unknown', paths: [] }
  const bodies = ['command', 'patch']
    .filter((k) => Object.hasOwn(args, k))
    .map((k) => {
      const value = args[k as keyof typeof args]
      requireFlow(typeof value === 'string', 'INVALID_PATCH')
      return value.replace(/\r\n/g, '\n').replace(/\n$/, '')
    })
  requireFlow(bodies.length && new Set(bodies).size === 1, 'INVALID_PATCH 补丁正文不一致或缺失')
  const lines = bodies[0].split('\n')
  requireFlow(lines.shift() === '*** Begin Patch' && lines.pop() === '*** End Patch', 'INVALID_PATCH')
  const paths: string[] = []
  for (const line of lines) {
    if (!line.startsWith('***') || line === '*** End of File') continue
    const m = line.match(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/)
    requireFlow(m && m[1] === m[1].trim(), 'INVALID_PATCH')
    paths.push(projectPath(cwd, m[1], true))
  }
  requireFlow(paths.length, 'INVALID_PATCH 缺少目标')
  return { kind: 'write', paths }
}

// 回传正文可能被宿主截断。独立保留可验证目标，不能因此把异常降成普通缺失。
function callbackOperation(cwd: string, input: ToolInput): Operation {
  try {
    const op = classify(cwd, input)
    if (op.kind !== 'unknown') return op
    throw Error('UNVERIFIED_TOOL')
  } catch {
    const args = input.tool_input ?? {}
    const paths = new Set<string>()
    const collect = (path: unknown) => {
      if (typeof path === 'string')
        try {
          paths.add(projectPath(cwd, path, true))
        } catch {
          /* 无法核实的路径不读取。 */
        }
    }
    if (input.tool_name === 'apply_patch') {
      for (const text of [args.command, args.patch])
        if (typeof text === 'string')
          for (const match of text.matchAll(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/gm))
            collect(match[1])
    } else [args.file_path, args.filePath, args.notebook_path].forEach(collect)
    return { kind: 'write', paths: [...paths], invalid: 'INVALID_CALLBACK_INPUT' }
  }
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
    !!old && (old.entry !== entry || old.protocol !== 1 || old.conflict || (!!old.version && old.version !== version))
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
  requireResultFree(cwd, op.kind === 'write' ? op.paths : w.design!.scope)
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
  requireFlow(!sessionPending(cwd, sid), 'STOP_PENDING 核对会话停写')
  requireResultFree(cwd, op.paths, op.kind !== 'write')
  for (const slug of workflowDirectories(cwd, '.flow-neo/tasks')) {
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
      !pendingUnbound(cwd, w) &&
      !w.holds.length &&
      !stopping(cwd, w) &&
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
      if (
        slug ||
        (sid && creating(cwd, sid)) ||
        constraints(cwd, sid) ||
        sessionPending(cwd, sid) ||
        workflowDirectories(cwd, '.flow-neo/tasks').length
      )
        throw err
      return
    }
    if (op.kind === 'read') return
    if (sid && creating(cwd, sid)) return 'RECOVERY_REQUIRED 请先核对未完成创建，执行 doctor --session ' + sid
    const constraint = constraints(cwd, sid)
    if (constraint)
      return constraint.level === 'design'
        ? 'STOP_PENDING 本会话要求先审，请先显式新建任务准备文稿'
        : 'STOP_PENDING 本会话有尚未关联的停写，请先核对'
    if (sid && op.paths.length === 1 && op.paths[0] === '.flow-neo/runtime/probe-' + hash(sid)) {
      const path = guardPath(sid)
      projectLock(cwd, () =>
        put(
          cwd,
          path,
          json({
            ...JSON.parse(read(cwd, path) ?? '{}'),
            lastDeniedProbe: input.tool_name,
            probeTime: Date.now(),
          }),
        ),
      )
      return 'FLOWNEO_PROBE 已拒绝探测写入'
    }
    if (!slug || !sid) {
      projectLock(cwd, () => {
        requireFlow((!sid || !creating(cwd, sid)) && !constraints(cwd, sid), 'STOP_PENDING 请核对会话限制')
        unbound(cwd, sid, op)
      })
      return
    }
    return projectLock(cwd, () =>
      taskLock(cwd, slug, () => {
        requireFlow(!creating(cwd, sid) && !constraints(cwd, sid), 'STOP_PENDING 请核对会话限制')
        const w = load(cwd, slug)
        touchBinding(cwd, w, sid)
        if (done(w)) return 'PAUSED ' + w.state
        refresh(cwd, w)
        let reason: string | undefined
        try {
          check(cwd, w, sid, op, input.tool_name ?? '')
          if (w.state === 'implementing') requireFree(cwd, w, false)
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
  if (!existsSync(join(cwd, '.flow-neo'))) return
  if (!sid) {
    const op = callbackOperation(cwd, input)
    if (
      op.kind === 'write' &&
      workflowDirectories(cwd, '.flow-neo/tasks').length &&
      resultPaths(cwd, input, op).length
    ) {
      projectLock(cwd, () => unassigned(cwd, '', input, op))
      return 'FlowNeo 回调缺少可信会话，已单独记录。使用 doctor 核对。'
    }
    return
  }
  return projectLock(cwd, () => {
    const id = hash(input.tool_use_id || randomUUID())
    const orphan = input.tool_use_id && alreadyUnassigned(cwd, sid, id)
    let found: ReturnType<typeof locate>
    try {
      found = !orphan && input.tool_use_id ? locate(cwd, sid, id) : undefined
    } catch (e) {
      const op = callbackOperation(cwd, input)
      if (op.kind === 'write') unassigned(cwd, sid, input, op)
      throw e
    }
    const op = callbackOperation(cwd, input)
    if (op.kind === 'read' && !found) return
    // 首次没有归属的调用不能因为当前绑定变化而获得新的归属。
    if (orphan) {
      unassigned(cwd, sid, input, op)
      return
    }
    let slug: string | null | undefined = found?.owner.slug
    if (!slug)
      try {
        slug = readBinding(cwd, sid)
      } catch {
        slug = null
      }
    if (!slug) {
      if (op.kind === 'write' && workflowDirectories(cwd, '.flow-neo/tasks').length) unassigned(cwd, sid, input, op)
      return
    }
    const root = found?.root ?? taskRoot(slug)
    const target = slug
    if (read(cwd, root + '/workflow.json') === undefined) {
      if (op.kind === 'write') unassigned(cwd, sid, input, op)
      return
    }
    return taskLock(cwd, target, () => {
      const w = load(cwd, target, root)
      if (root === taskRoot(target)) touchBinding(cwd, w, sid)
      if (found) requireFlow(found.owner.taskId === w.taskId, 'RECOVERY_REQUIRED 原任务不存在')
      if (!found) {
        const current = taskRoot(target) + '/' + files[stageOf(w) - 1]
        const paths = resultPaths(cwd, input, op)
        if (
          !op.invalid &&
          paths.length &&
          paths.every((p) => p === current) &&
          !['pending', 'approved'].includes(w.state)
        )
          return
        unassigned(cwd, sid, input, op)
        return 'FlowNeo 缺少唯一归属，已单独记录。受影响路径暂停，使用 doctor 核对。'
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
