import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { randomUUID } from 'node:crypto'
import { inspectConfig } from '../lib/config.ts'
import { verifyGuard } from '../lib/guard.ts'
import { listTasks } from '../lib/tasks.ts'
import { code, parseIntent, type Intent } from '../lib/approval.ts'
import { command, execute, inspect, refresh } from '../lib/engine.ts'
import { archive } from '../lib/archive.ts'
import { migrate } from '../lib/migrate.ts'
import { files, revisionDir } from '../lib/design.ts'
import { create, hash, json, load, read, taskLock } from '../lib/workflow-store.ts'
import { actions, requireFlow, type Action, type Workflow } from '../lib/workflow.ts'

const commands: Record<string, Action> = {
  'task bind': 'bind',
  'task pause': 'pause',
  'task resume': 'resume',
  'task cancel': 'cancel',
  'task start': 'start',
  'task finish': 'finish',
  'design submit': 'submit',
  'design answer': 'answer',
  'design approve': 'approve',
  'design revoke': 'revoke',
  'design revise': 'revise',
  'review pass': 'pass',
  'review return': 'return',
  'archive keep': 'keep',
  'archive move': 'move',
}
function revision(cwd: string, w: Workflow, n: number) {
  requireFlow(Number.isInteger(n) && n > 0 && n <= w.revision, 'INVALID_REVISION')
  const dir = revisionDir(w, n)
  return {
    revision: n,
    need: read(cwd, dir + '/' + files[0]),
    plan: read(cwd, dir + '/' + files[1]),
    manifest: JSON.parse(read(cwd, dir + '/manifest.json')!),
  }
}
function difference(before: string, after: string) {
  const a = before.split('\n'),
    b = after.split('\n')
  const out = []
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) out.push({ line: i + 1, before: a[i], after: b[i] })
  }
  return out
}
async function ask(cwd: string, w: Workflow, action: Action): Promise<Intent> {
  requireFlow(process.stdin.isTTY && process.stderr.isTTY, 'INTERACTIVE_REQUIRED 请由用户在独立终端确认')
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  try {
    const id = code(w)
    if (w.holds.includes('unverified-write'))
      process.stderr.write('请先核对已有差异。恢复即接受当前基线，不追认原有写入。\n')
    process.stderr.write(json({ cwd, ...inspect(cwd, w), digest: w.design?.digest, scope: w.design?.scope }))
    if (w.design) process.stderr.write(json(revision(cwd, w, w.revision)))
    if (action === 'bind') {
      requireFlow((await rl.question('确认接管，请输入 交接 ' + id + '\n')) === '交接 ' + id, 'CANCELLED')
      return { action }
    }
    const label: Partial<Record<Action, string>> = {
      start: '开工',
      approve: '批准 / 批准并开工 / 按推荐批准 / 按推荐批准并开工',
      answer: 'Q1 选 A',
      keep: '保留',
      move: '归档',
      revoke: '撤回',
      cancel: '取消',
      resume: '恢复',
    }
    const choice = parseIntent(await rl.question('输入动作（' + label[action] + '）和空格及编号 ' + id + '\n'))
    requireFlow(
      choice &&
        choice.request === id &&
        (choice.action === action || (action === 'approve' && choice.action === 'approve-start')),
      'CANCELLED',
    )
    return choice
  } finally {
    rl.close()
  }
}

export async function runWorkflow(cwd: string, group: string, args: string[]) {
  const flags = new Map<string, string>()
  const rest: string[] = []
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (!arg.startsWith('--')) {
      rest.push(arg)
      continue
    }
    requireFlow(
      !flags.has(arg) &&
        [
          '--session',
          '--seq',
          '--id',
          '--action-id',
          '--reason',
          '--design',
          '--to',
          '--apply',
          '--revision',
          '--verify-tool',
        ].includes(arg),
      'INVALID_ARGUMENT ' + arg,
    )
    const value = arg === '--design' ? 'true' : args[++i]
    requireFlow(value && !value.startsWith('--'), 'INVALID_ARGUMENT ' + arg)
    flags.set(arg, value)
  }
  const [verb, slug] = rest
  const session = flags.get('--session') ?? null
  const key = group + ' ' + verb
  if (group === 'doctor') {
    if (flags.has('--verify-tool')) {
      requireFlow(session && process.stdin.isTTY && process.stderr.isTTY, 'INTERACTIVE_REQUIRED')
      const rl = createInterface({ input: process.stdin, output: process.stderr })
      try {
        const tool = flags.get('--verify-tool')!
        requireFlow(
          (await rl.question('确认已亲眼看到指定工具拒绝探测请求，请输入工具名 ' + tool + '\n')) === tool,
          'CANCELLED',
        )
        verifyGuard(cwd, session, tool)
      } finally {
        rl.close()
      }
    }
    const detail = session && read(cwd, '.flow-neo/runtime/guard-' + hash(session) + '.json')
    const issues: string[] = []
    for (const f of ['.claude/settings.json', '.codex/hooks.json']) {
      const raw = read(cwd, f)
      if (raw) {
        const entries = JSON.parse(raw).hooks?.PreToolUse ?? []
        const count = entries
          .flatMap((e: { hooks: unknown[] }) => e.hooks)
          .filter((h: { command?: string }) => h.command?.includes('flowneo/hooks/pre-tool-use')).length
        if (count !== 1) issues.push(f + ' PreToolUse 数量 ' + count)
      }
    }
    return {
      protocol: 1,
      ...inspectConfig(cwd),
      issues,
      probeTarget: session ? '.flow-neo/runtime/probe-' + hash(session) : undefined,
      installed: ['claude', 'codex'].filter((t) => read(cwd, '.flow-neo/install/' + t + '.json')),
      guard: detail ? JSON.parse(detail) : '未观察到写前检查，只有流程校验',
      uncovered: ['外部编辑器', '未上报工具', '任意 shell 内部文件操作', 'Hook 错误和超时'],
      tasks: listTasks(cwd),
    }
  }
  if (key === 'task list') return listTasks(cwd)
  requireFlow(slug && rest.length === 2, '用法 flowneo ' + group + ' <动作> <任务名或 slug> [--session ID]')
  if (key === 'task new') {
    const constraint = session && read(cwd, '.flow-neo/runtime/input-' + hash(session) + '.json')
    const force = flags.has('--design') || !!(constraint && JSON.parse(constraint).design)
    const created = create(cwd, slug, session, force, flags.get('--action-id'))
    if (constraint) rmSync(join(cwd, '.flow-neo/runtime/input-' + hash(session) + '.json'), { force: true })
    return inspect(cwd, created)
  }
  if (key === 'task migrate') return migrate(cwd, slug, flags.get('--apply'))
  if (key === 'archive recover') return inspect(cwd, archive(cwd, slug))
  const w = taskLock(cwd, slug, () => {
    const current = load(cwd, slug)
    refresh(cwd, current)
    return current
  })
  if (key === 'task status') return inspect(cwd, w, session)
  const n = Number(flags.get('--revision') ?? w.revision)
  if (key === 'design show') return { ...revision(cwd, w, n), current: inspect(cwd, w, session) }
  if (key === 'design diff') {
    const old = revision(cwd, w, Number(flags.get('--revision') ?? w.revision - 1))
    const current = revision(cwd, w, w.revision)
    return {
      from: old.revision,
      to: current.revision,
      need: difference(old.need!, current.need!),
      plan: difference(old.plan ?? '', current.plan ?? ''),
      old: old.manifest,
      current: current.manifest,
    }
  }
  let action = commands[key]
  requireFlow(action, 'INVALID_ACTION ' + key)
  if (action === 'return' || action === 'revise') {
    const target = flags.get('--to') ?? (action === 'return' ? '3' : '2')
    requireFlow(target === '1' || target === '2' || (target === '3' && action === 'return'), 'INVALID_TARGET')
    action = target === '1' ? 'rescope' : target === '2' ? 'revise' : 'return'
  }
  if (!flags.has('--action-id')) requireFlow(actions(w).includes(action), 'INVALID_TRANSITION ' + w.state)
  const interactive =
    ['start', 'answer', 'approve', 'revoke', 'cancel', 'resume', 'keep', 'move'].includes(action) ||
    (action === 'bind' && !!w.ownerSession && w.ownerSession !== session)
  const intent = interactive ? await ask(cwd, w, action) : { action, reason: flags.get('--reason') }
  const c = command(w, intent, interactive ? { source: 'local_interactive', ref: randomUUID() } : undefined)
  c.session = session
  if (flags.has('--seq')) c.expected = Number(flags.get('--seq'))
  if (flags.has('--id')) c.taskId = flags.get('--id')!
  if (flags.has('--action-id')) c.actionId = flags.get('--action-id')!
  return inspect(cwd, execute(cwd, slug, c))
}
