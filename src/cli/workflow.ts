import { createInterface } from 'node:readline/promises'
import { randomUUID } from 'node:crypto'
import { checkCreation, creationPreview, recoverCreation } from '../lib/creation-recovery.ts'
import { requiresConfig } from '../lib/action-guidance.ts'
import { reviewView } from '../lib/review-view.ts'
import { diagnose } from '../lib/diagnostics.ts'
import { guardPath, resetProbe, verifyGuard } from '../lib/guard.ts'
import { listTasks, assertSessionId } from '../lib/tasks.ts'
import { code, parseIntent, type Intent } from '../lib/approval.ts'
import { handoffDigest, command, execute, inspect, refresh, reconciliation } from '../lib/engine.ts'
import { archive } from '../lib/archive.ts'
import { migrate } from '../lib/migrate.ts'
import { revision } from '../lib/design.ts'
import { constraints, releaseConstraint } from '../lib/session-constraints.ts'
import { reconcileStop, stopPreview } from '../lib/claims.ts'
import { reserve, legacyReview, reviewLegacyStop } from '../lib/input-receipts.ts'
import { receiptDir, reconcileResult, resultPreview } from '../lib/observations.ts'
import { bindingFile, create, hash, json, load, matches, pastTasks, read, taskLock } from '../lib/workflow-store.ts'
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
async function ask(cwd: string, w: Workflow, action: Action, session: string | null): Promise<Intent> {
  requireFlow(process.stdin.isTTY && process.stderr.isTTY, 'INTERACTIVE_REQUIRED 请由用户在独立终端确认')
  const rl = createInterface({ input: process.stdin, output: process.stderr })
  try {
    const id = code(w)
    if (w.holds.includes('unverified-write'))
      process.stderr.write('请先核对已有差异。恢复即接受当前基线，不追认原有写入。\n')
    const view = inspect(cwd, w, action === 'bind' ? session : w.ownerSession)
    if (action === 'bind') {
      const ready = view.bindingReadiness
      requireFlow(
        session && ready.canBind && ready.requiresConfirmation,
        'BINDING_CONFLICT ' +
          ready.reason +
          ' 当前任务 ' +
          (ready.current ?? '无') +
          '，目标 ' +
          w.slug +
          '。' +
          view.nextAction +
          ' 请重新查询 task status ' +
          w.slug +
          ' --session SID --read-only',
      )
    }
    const configError = view.blockers.find((b) => b.startsWith('INVALID_CONFIG'))
    if (configError && requiresConfig(action)) throw Error(configError)
    if (['approve', 'answer', 'start'].includes(action))
      requireFlow(view.executableActions.includes(action), 'APPROVAL_REQUIRED ' + view.nextAction)
    process.stderr.write(json({ cwd, ...view, digest: w.design?.digest, scope: w.design?.scope }))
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
      process.stderr.write(
        '目标 ' +
          w.slug +
          ' 原归属 ' +
          w.ownerSession +
          '，交接至 ' +
          session +
          '（当前任务 ' +
          (view.bindingReadiness.current ?? '无') +
          '）。交接会切换绑定并更新编号，不会批准或开工。\n',
      )
      requireFlow((await rl.question('确认接管，请输入 交接 ' + id + '\n')) === '交接 ' + id, 'CANCELLED')
      return { action }
    }
    const label: Partial<Record<Action, string>> = {
      start: '开工',
      answer: view.answerableQuestions.map((id) => id + ' 选 选项编号').join(' / ') || '问题编号 选 选项编号',
      keep: '保留',
      move: '归档',
      revoke: '撤回',
      cancel: '取消',
      resume: '恢复',
    }
    const designOnly = action === 'resume' && view.resumeOptions.some((o) => o.action === 'design-only')
    if (action === 'resume') {
      requireFlow(view.resumeOptions.length, 'RECONCILE_REQUIRED ' + view.nextAction)
      label.resume = view.resumeOptions.map((o) => (o.action === 'resume' ? '恢复' : '仅改方案')).join(' / ')
    }
    if (action === 'approve') {
      const choices = view.openQuestions.length ? ['按推荐批准'] : ['批准', '按推荐批准']
      if (view.executableActions.includes('approve-start')) choices.push(...choices.map((c) => c + '并开工'))
      label.approve = choices.join(' / ')
    }
    const reply = await rl.question('输入动作（' + label[action] + '）和空格及编号 ' + id + '\n')
    if (designOnly && reply === '仅改方案 ' + id) return { action, request: id, designOnly: true }
    const choice = parseIntent(reply)
    requireFlow(
      choice &&
        choice.request === id &&
        (action !== 'resume' || view.resumeOptions.some((o) => o.action === 'resume')) &&
        (action !== 'approve' || !view.openQuestions.length || choice.recommend) &&
        (choice.action === action ||
          (action === 'approve' &&
            view.executableActions.includes('approve-start') &&
            choice.action === 'approve-start')),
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
          '--record',
          '--read-only',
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
          '--check-create',
          '--repair-summary',
        ].includes(arg),
      'INVALID_ARGUMENT ' + arg,
    )
    const value =
      arg === '--read-only' || arg === '--check-create' || arg === '--design' || arg === '--repair-summary'
        ? 'true'
        : args[++i]
    requireFlow(value && !value.startsWith('--'), 'INVALID_ARGUMENT ' + arg)
    flags.set(arg, value)
  }
  const [verb, slug] = rest
  const session = flags.get('--session') ?? null
  const key = group + ' ' + verb
  if (flags.has('--check-create')) {
    requireFlow(
      group === 'doctor' && !rest.length && [...flags.keys()].every((f) => ['--session', '--check-create'].includes(f)),
      'INVALID_ARGUMENT doctor --check-create [--session SID]',
    )
    if (session) assertSessionId(session)
    return { protocol: 1, ...checkCreation(cwd, session) }
  }
  if (key === 'task recover-create') {
    requireFlow(
      rest.length === 2 && session && flags.size === 1,
      'INVALID_ARGUMENT task recover-create SLUG --session SID',
    )
    assertSessionId(session)
    requireFlow(process.stdin.isTTY && process.stderr.isTTY, 'INTERACTIVE_REQUIRED 请由用户在独立终端核对')
    const preview = creationPreview(cwd, session)
    requireFlow(preview && preview.slug === slug, 'RECOVERY_REQUIRED 没有匹配的未完成创建，请核对原任务状态')
    process.stderr.write(json({ cwd, ...preview }))
    requireFlow(preview.recoverable, 'RECOVERY_REQUIRED 请核对原创建和绑定')
    const token = preview.digest.slice(0, 10).toUpperCase()
    const rl = createInterface({ input: process.stdin, output: process.stderr })
    try {
      const reply = await rl.question('仅补齐原创建，未批准、恢复或开工。请输入 完成创建 ' + token + '\n')
      requireFlow(reply === '完成创建 ' + token, 'CANCELLED')
      return recoverCreation(cwd, session, slug, preview.digest)
    } finally {
      rl.close()
    }
  }
  if (key === 'task reconcile-stop' || key === 'task reconcile-result') {
    const stop = key === 'task reconcile-stop'
    const id = flags.get(stop ? '--session' : '--record')
    requireFlow(rest.length === 1 && flags.size === 1 && id, 'INVALID_ARGUMENT ' + key)
    if (stop) assertSessionId(id)
    requireFlow(process.stdin.isTTY && process.stderr.isTTY, 'INTERACTIVE_REQUIRED 请由用户在独立终端核对')
    const waiting = stop ? constraints(cwd, id) : undefined
    const view = stop ? (stopPreview(cwd, id) ?? waiting) : resultPreview(cwd, id)
    if (stop && !view) {
      const old = legacyReview(cwd, id)
      requireFlow(old, 'INVALID_ARGUMENT 没有待核对的停写')
      const token = old.digest.slice(0, 10).toUpperCase()
      const rl = createInterface({ input: process.stdin, output: process.stderr })
      try {
        process.stderr.write(json({ cwd, ...old }))
        const reply = await rl.question(
          '旧核对未证实目标。保留到本会话请输入 保留限制 ' +
            token +
            '，确认不再需要该项请输入 确认未命中 ' +
            token +
            '。退出不变更。\n',
        )
        requireFlow(reply === '保留限制 ' + token || reply === '确认未命中 ' + token, 'CANCELLED')
        return reviewLegacyStop(cwd, id, old.digest, reply === '保留限制 ' + token)
      } finally {
        rl.close()
      }
    }
    requireFlow(view, 'INVALID_ARGUMENT 没有待核对的停写')
    const token = view.digest.slice(0, 10).toUpperCase()
    const rl = createInterface({ input: process.stdin, output: process.stderr })
    try {
      process.stderr.write(json({ cwd, ...view }))
      if (waiting && view === waiting) {
        const recovery = creationPreview(cwd, id, waiting)
        if (recovery) throw Error('RECOVERY_REQUIRED ' + recovery.nextAction)
        const reply = await rl.question(
          '尚未关联任务的限制。保留请退出。仅解除一项请输入 解除 ' +
            token +
            ' 事件序号（从 1 开始）。不会恢复或启动任务。\n',
        )
        const prefix = '解除 ' + token + ' '
        const choice = reply.slice(prefix.length)
        const event = waiting.events[Number(choice) - 1]
        requireFlow(reply.startsWith(prefix) && /^[1-9]\d*$/.test(choice) && event, 'CANCELLED')
        return releaseConstraint(cwd, id, waiting.digest, event.ref)
      }
      if (stop) {
        if ('dispositions' in view) {
          if (view.dispositions.some((d) => d.disposition === 'unresolved'))
            throw Error('RECOVERY_REQUIRED 请先核实异常候选，所有限制已保留')
          const cleanup = view.dispositions.filter((d) => d.disposition === 'cleanupOnly')
          if (cleanup.length) {
            process.stderr.write('已有 ' + cleanup.length + ' 项已提交决定，仅清理原队列，不会重新暂停或恢复。\n')
            if (cleanup.length === view.dispositions.length) {
              const reply = await rl.question('请输入 完成核对 ' + token + '，退出不变更。\n')
              requireFlow(reply === '完成核对 ' + token, 'CANCELLED')
              return reconcileStop(cwd, id, view.digest, '*')
            }
          }
          if (view.dispositions.some((d) => d.disposition === 'retain'))
            process.stderr.write('无目标的无号停写将保留为会话限制，不会解除。\n')
          if (view.dispositions.some((d) => d.disposition === 'unmatched'))
            process.stderr.write('未命中原编号的操作不会转投。\n')
        }
        if (waiting) process.stderr.write('另有未关联限制。完成归属核对后请再次查询。\n')
        const reply = await rl.question(
          '核实停写目标。输入 暂停 ' +
            token +
            ' 任务名，全部暂停请输入 暂停 ' +
            token +
            ' *。不会自动恢复、批准或绑定。\n',
        )
        const prefix = '暂停 ' + token + ' '
        requireFlow(reply.startsWith(prefix), 'CANCELLED')
        return reconcileStop(cwd, id, view.digest, reply.slice(prefix.length))
      }
      const reply = await rl.question(
        '确认原操作已停止，核对以上路径后请输入 核对 ' + token + '。仅解除这份证据的限制，保留原始归属记录。\n',
      )
      requireFlow(reply === '核对 ' + token, 'CANCELLED')
      return reconcileResult(cwd, id, view.digest)
    } finally {
      rl.close()
    }
  }
  requireFlow(!flags.has('--record'), 'INVALID_ARGUMENT --record')
  const pure = flags.has('--read-only')
  if (pure)
    requireFlow(
      (key === 'task status' && [...flags.keys()].every((f) => ['--session', '--read-only'].includes(f))) ||
        ((key === 'design show' || key === 'design diff') &&
          [...flags.keys()].every((f) => ['--session', '--revision', '--read-only'].includes(f))),
      'INVALID_ARGUMENT --read-only',
    )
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
          requireFlow((await rl.question('请先停用重复入口。开始新探测请输 重新探测\n')) === '重新探测', 'CANCELLED')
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
      rest.length === 1 && (!group || ['active', 'paused', 'closed', 'legacy', 'invalid', 'awaiting'].includes(group)),
      'INVALID_ARGUMENT --group',
    )
    return listTasks(cwd).filter((t) => !group || t.group === group)
  }
  requireFlow(slug && rest.length === 2, '用法 flowneo ' + group + ' <动作> <任务名或 slug> [--session ID]')
  if (key === 'task new') {
    const options = [...flags]
      .filter(([k]) => !['--design', '--session', '--action-id'].includes(k))
      .sort(([a], [b]) => a.localeCompare(b))
    const explicit = flags.has('--design')
    const created = create(cwd, slug, session, explicit, flags.get('--action-id'), explicit, options)
    return inspect(cwd, created, session)
  }
  if (key === 'task migrate') return migrate(cwd, slug, flags.get('--apply'))
  if (key === 'archive recover') return inspect(cwd, archive(cwd, slug))
  const actionId = flags.get('--action-id')
  const cliFingerprint = actionId ? hash([key, slug, [...flags].sort(([a], [b]) => a.localeCompare(b))]) : undefined
  const w = pure
    ? load(cwd, slug)
    : taskLock(cwd, slug, () => {
        if (actionId && commands[key]) {
          for (const archived of pastTasks(cwd, slug)) {
            if (archived.log.some((e) => e.actionId === actionId)) return archived
          }
        }
        const current = load(cwd, slug)
        if (!['task pause', 'task cancel', 'design revoke'].includes(key)) refresh(cwd, current)
        return current
      })
  if (key === 'task status') {
    const binding = () => (session ? read(cwd, bindingFile(session)) : undefined)
    const original = pure ? binding() : undefined
    const state = inspect(cwd, w, session)
    if (pure) {
      const after = load(cwd, slug)
      requireFlow(
        hash(w) === hash(after) && hash(state) === hash(inspect(cwd, after, session)) && original === binding(),
        'STALE_REQUEST 读取期间任务或证据变化',
      )
    }
    return { ...state, readOnly: pure, observedAt: new Date().toISOString() }
  }
  const n = Number(flags.get('--revision') ?? w.revision)
  if (key === 'design show' || key === 'design diff') {
    const first = key === 'design show' ? n : Number(flags.get('--revision') ?? w.revision - 1)
    const old = revision(cwd, w, first)
    const current = key === 'design show' ? old : revision(cwd, w, w.revision)
    const state = inspect(cwd, w, session)
    if (pure) {
      const after = load(cwd, slug)
      requireFlow(
        hash(w) === hash(after) &&
          hash(old) === hash(revision(cwd, after, first)) &&
          (current === old || hash(current) === hash(revision(cwd, after, w.revision))) &&
          hash(state) === hash(inspect(cwd, after, session)),
        'STALE_REQUEST 读取期间任务或证据变化',
      )
    }
    if (key === 'design show') return { ...old, current: state }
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
      ...(pure ? { status: state } : {}),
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
  const expectedHandoff = interactive && action === 'bind' && session ? handoffDigest(cwd, w, session) : undefined
  const intent = interactive ? await ask(cwd, w, action, session) : { action, reason: flags.get('--reason') }
  const c = command(w, intent, interactive ? { source: 'local_interactive', ref: randomUUID() } : undefined)
  c.session = session
  if (flags.has('--action-id') && !flags.has('--seq')) c.implicitSeq = true
  if (flags.has('--seq')) c.expected = Number(flags.get('--seq'))
  if (flags.has('--id')) c.taskId = flags.get('--id')!
  if (actionId) {
    c.actionId = actionId
    c.cliFingerprint = cliFingerprint
  }
  if (
    interactive &&
    c.request &&
    c.taskId === w.taskId &&
    c.expected === w.seq &&
    !w.log.some((e) => e.actionId === c.actionId) &&
    w.state !== 'cancelled'
  )
    c.reservation = reserve(cwd, w, c, c.actionId)
  return inspect(cwd, execute(cwd, slug, c, expectedHandoff), session)
}
