import { rmSync } from 'node:fs'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'
import { randomUUID } from 'node:crypto'
import { reviewView } from '../lib/review-view.ts'
import { diagnose } from '../lib/diagnostics.ts'
import { guardPath, resetProbe, verifyGuard } from '../lib/guard.ts'
import { listTasks } from '../lib/tasks.ts'
import { code, parseIntent, type Intent } from '../lib/approval.ts'
import { command, execute, inspect, refresh, reconciliation } from '../lib/engine.ts'
import { archive } from '../lib/archive.ts'
import { migrate } from '../lib/migrate.ts'
import { revision } from '../lib/design.ts'
import { receiptDir } from '../lib/observations.ts'
import { create, hash, json, load, matches, pastTasks, read, taskLock } from '../lib/workflow-store.ts'
import { actions, requireFlow, type Action, type Workflow } from '../lib/workflow.ts'

const commands: Record<string, Action> = {
  'task bind': 'bind',
  'task reconcile': 'reconcile',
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
    if (action === 'reconcile') {
      const preview = reconciliation(cwd, w)
      process.stderr.write('请先确认原操作已经停止，不会再次写入。若无法确认，请退出并保留路径保护。\n')
      process.stderr.write(json(preview))
      requireFlow(
        (await rl.question('核对现场后仍保留未知记录，不批准、不启动、不归档。请输入 核对 ' + id + '\n')) ===
          '核对 ' + id,
        'CANCELLED',
      )
      return { action, request: id, reviewDigest: preview.digest }
    }
    if (w.design && !['cancel', 'revoke'].includes(action)) process.stderr.write(json(revision(cwd, w, w.revision)))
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
          '--group',
          '--limit',
          '--cursor',
          '--run-id',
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
          '--task',
          '--repair-summary',
        ].includes(arg),
      'INVALID_ARGUMENT ' + arg,
    )
    const value = arg === '--design' || arg === '--repair-summary' ? 'true' : args[++i]
    requireFlow(value && !value.startsWith('--'), 'INVALID_ARGUMENT ' + arg)
    flags.set(arg, value)
  }
  const [verb, slug] = rest
  const session = flags.get('--session') ?? null
  const key = group + ' ' + verb
  if (key === 'review inspect') {
    requireFlow(
      slug &&
        rest.length === 2 &&
        [...flags.keys()].every((f) => ['--limit', '--cursor', '--run-id', '--session'].includes(f)),
      'INVALID_ARGUMENT review inspect',
    )
    return reviewView(cwd, slug, session, flags)
  }
  requireFlow(
    !flags.has('--limit') &&
      !flags.has('--cursor') &&
      !flags.has('--run-id') &&
      (!flags.has('--group') || key === 'task list'),
    'INVALID_ARGUMENT',
  )
  if (group === 'doctor') {
    requireFlow(
      !rest.length && (!flags.has('--repair-summary') || (flags.has('--task') && !flags.has('--verify-tool'))),
      'INVALID_ARGUMENT doctor',
    )
    if (flags.has('--revision'))
      requireFlow(
        flags.has('--task') && !flags.has('--repair-summary') && !flags.has('--verify-tool'),
        'INVALID_ARGUMENT --revision',
      )
    if (flags.has('--verify-tool')) {
      requireFlow(session && process.stdin.isTTY && process.stderr.isTTY, 'INTERACTIVE_REQUIRED')
      const rl = createInterface({ input: process.stdin, output: process.stderr })
      try {
        const tool = flags.get('--verify-tool')!
        const detail = JSON.parse(read(cwd, guardPath(session)) ?? '{}')
        if (
          detail.conflict &&
          (!detail.reset || detail.reset.expires <= Date.now() || detail.reset.entries.length > 1)
        ) {
          requireFlow(
            (await rl.question('请先停用重复入口。开始新探测请输 重新探测\n')) === '重新探测',
            'CANCELLED',
          )
          resetProbe(cwd, session)
          process.stderr.write('旧探测已失效。请在两分钟内重新探测单一入口后再次运行本命令。\n')
        } else {
          const answer = detail.conflict ? '切换入口 ' + tool : tool
          requireFlow(
            (await rl.question(
              '请核对入口 ' + (detail.entry ?? '未知') + '。已亲眼看到拒绝探测后输入 ' + answer + '\n',
            )) === answer,
            'CANCELLED',
          )
          verifyGuard(cwd, session, tool, detail.reset?.id)
        }
      } finally {
        rl.close()
      }
    }
    return diagnose(
      cwd,
      session,
      flags.get('--task'),
      flags.has('--repair-summary'),
      flags.has('--revision') ? Number(flags.get('--revision')) : undefined,
    )
  }
  requireFlow(
    !flags.has('--task') && !flags.has('--repair-summary') && !flags.has('--verify-tool'),
    'INVALID_ARGUMENT 仅 doctor 支持',
  )
  if (key === 'task list') {
    const group = flags.get('--group')
    requireFlow(
      rest.length === 1 &&
        (!group || ['active', 'paused', 'closed', 'legacy', 'invalid', 'awaiting'].includes(group)),
      'INVALID_ARGUMENT --group',
    )
    return listTasks(cwd).filter((t) => !group || t.group === group)
  }
  requireFlow(slug && rest.length === 2, '用法 flowneo ' + group + ' <动作> <任务名或 slug> [--session ID]')
  if (key === 'task new') {
    const options = [...flags]
      .filter(([k]) => !['--design', '--session', '--action-id'].includes(k))
      .sort(([a], [b]) => a.localeCompare(b))
    const constraint = session && read(cwd, '.flow-neo/runtime/input-' + hash(session) + '.json')
    const force = flags.has('--design') || !!(constraint && JSON.parse(constraint).design)
    const created = create(cwd, slug, session, force, flags.get('--action-id'), flags.has('--design'), options)
    if (constraint && !created.replay)
      rmSync(join(cwd, '.flow-neo/runtime/input-' + hash(session) + '.json'), { force: true })
    return inspect(cwd, created, session)
  }
  if (key === 'task migrate') return migrate(cwd, slug, flags.get('--apply'))
  if (key === 'archive recover') return inspect(cwd, archive(cwd, slug))
  const actionId = flags.get('--action-id')
  const cliFingerprint = actionId ? hash([key, slug, [...flags].sort(([a], [b]) => a.localeCompare(b))]) : undefined
  const w = taskLock(cwd, slug, () => {
    if (actionId && commands[key]) {
      for (const archived of pastTasks(cwd, slug)) {
        if (archived.log.some((e) => e.actionId === actionId)) return archived
      }
    }
    const current = load(cwd, slug)
    if (!['task pause', 'task cancel', 'design revoke'].includes(key)) refresh(cwd, current)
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
      decisions: { old: old.decisions, current: current.decisions },
      integrity: { old: old.integrity, current: current.integrity },
      carriedFrom: { old: old.carriedFrom, current: current.carriedFrom },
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
  if (!flags.has('--action-id') && action !== 'reconcile')
    requireFlow(actions(w).includes(action), 'INVALID_TRANSITION ' + w.state)
  // 相同终端命令重试只读回执，不再要求输入已过期的核对编号，也不重放副作用。
  if (actionId && (action !== 'bind' || w.ownerSession !== session || matches(cwd, w, session))) {
    if (w.state === 'cancelled' && action === 'reconcile') {
      requireFlow(!w.log.some((e) => e.actionId === actionId), 'ACTION_CONFLICT')
      const saved = read(cwd, receiptDir(w) + '/' + hash(actionId) + '.json')
      if (saved) {
        const receipt = JSON.parse(saved)
        requireFlow(
          receipt.taskId === w.taskId && receipt.actionId === actionId && receipt.command === cliFingerprint,
          'ACTION_CONFLICT',
        )
        return inspect(cwd, w, session)
      }
    }
    const events = w.log.filter((e) => e.actionId === actionId)
    if (events.length && events[0].cliFingerprint) {
      requireFlow(events[0].cliFingerprint === cliFingerprint, 'ACTION_CONFLICT')
      return inspect(cwd, { ...w, replay: { firstSeq: events[0].seq, lastSeq: events.at(-1)!.seq } }, session)
    }
  }
  const interactive =
    ['start', 'answer', 'approve', 'revoke', 'cancel', 'resume', 'keep', 'move', 'reconcile'].includes(action) ||
    (action === 'bind' && !!w.ownerSession && !matches(cwd, w, session))
  const intent = interactive ? await ask(cwd, w, action) : { action, reason: flags.get('--reason') }
  const c = command(w, intent, interactive ? { source: 'local_interactive', ref: randomUUID() } : undefined)
  c.session = session
  if (flags.has('--action-id') && !flags.has('--seq')) c.implicitSeq = true
  if (flags.has('--seq')) c.expected = Number(flags.get('--seq'))
  if (flags.has('--id')) c.taskId = flags.get('--id')!
  if (actionId) {
    c.actionId = actionId
    c.cliFingerprint = cliFingerprint
  }
  return inspect(cwd, execute(cwd, slug, c), session)
}
