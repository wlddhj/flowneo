import { readFileSync, existsSync } from 'node:fs'
import { awaitingCreation } from '../lib/creation-recovery.ts'
import { constraintLock, managedProject, retainConstraint } from '../lib/session-constraints.ts'
import { hookContext } from '../lib/inject.ts'
import { safeTurnReminder } from '../lib/router.ts'
import { parseSessionId, readBinding } from '../lib/tasks.ts'
import { hash, json, load, put, read, taskRoot, taskLock, matches } from '../lib/workflow-store.ts'
import { pendingEvidence } from '../lib/observations.ts'
import { queueSessionStop, queueStop } from '../lib/claims.ts'
import { command, execute, inspect, refresh } from '../lib/engine.ts'
import { code, parseIntent, stopRequested, restrictions } from '../lib/approval.ts'
import {
  observeInput,
  receiveInput,
  recoverStop,
  reliableId,
  rejectRequest,
  rejected,
  rejectUnreserved,
  reserve,
} from '../lib/input-receipts.ts'
import { done, type Workflow } from '../lib/workflow.ts'

const cwd = process.cwd()
let sessionId: string | null = null
let message = ''
let queued = false
let retained = false
let stopping = false
function processInput(sid: string, prompt: string, delivery: unknown) {
  const intent = parseIntent(prompt)
  const restriction = restrictions(prompt)
  const design = !intent && restriction.design
  stopping = !intent && restriction.stop
  let w: Workflow | undefined
  try {
    const slug = readBinding(cwd, sid)
    if (slug && read(cwd, taskRoot(slug) + '/workflow.json')) w = load(cwd, slug)
    if (w && !matches(cwd, w, sid)) w = undefined
  } catch (e) {
    if (!stopping && !intent) throw e
    w = undefined
  }
  const rememberDesign = () => put(cwd, '.flow-neo/runtime/input-' + hash(sid) + '.json', json({ design: true }))
  const terminating = intent?.action === 'cancel' || intent?.action === 'revoke'
  const unassignedTermination = !w && terminating
  if (!w && !existsSync('.flow-neo/runtime/project-id') && (intent || !managedProject(cwd))) {
    if (design) rememberDesign()
    const warn =
      (stopping && (restriction.level !== 'design' || restriction.draftFrozen)) ||
      intent?.action === 'pause' ||
      terminating
    stopping = false
    return warn ? '停写未能登记，尚无可核实的项目或目标。请立即停手并核对入口。' : ''
  }
  const level = intent?.allFiles ? 'all-files' : restriction.level
  stopping = stopping || unassignedTermination || (intent?.action === 'pause' && (!w || code(w) === intent.request))
  if (!intent && !stopping) {
    if (!w && design) rememberDesign()
    if (/(?:批准|确认|开工|归档).*[0-9A-F]{10}/u.test(prompt)) {
      if (!w || done(w))
        return '本次确认未生效，未绑定可执行的目标。请先核对 doctor --session ' + sid + ' 和目标任务，切换后重新取号。'
      return (
        '本次输入未匹配完整命令，没有生效。当前绑定 ' +
        w.slug +
        '。消息已送达，未据此批准或开工。请先核实目标任务，执行 task status 目标任务 --session ' +
        sid +
        ' --read-only，按可执行操作和最新编号确认。'
      )
    }
    return ''
  }
  function registerStop(ref: string) {
    // 已交付任务仍可保留绑定。无号输入属于会话，不能丢弃或改写旧任务。
    if (w) {
      try {
        const latest = load(cwd, w.slug)
        if (latest.taskId !== w.taskId || latest.bindingEpoch !== w.bindingEpoch || !matches(cwd, latest, sid)) {
          // 精确命令不改投。可验证的原任务仍在本会话时，仅核对该候选。
          if (intent?.request && latest.taskId !== w.taskId) return false
        } else if (intent || !done(latest)) {
          if (
            done(latest) ||
            (intent?.request && (code(latest) !== intent.request || rejected(cwd, latest, intent.request)))
          )
            return false
          return (queued = queueStop(cwd, latest, sid, ref, level, design, restriction.draftFrozen))
        }
      } catch {
        /* 任务目录或绑定暂不可读，转为会话核对 */
      }
      w = undefined
    }
    // 在拒绝旧号之前按原号固定候选，否则刷新可能先换号。带号操作不得转到将来新建的任务。
    const register = () =>
      queueSessionStop(
        cwd,
        sid,
        ref,
        level,
        intent?.request,
        design,
        restriction.draftFrozen,
        unassignedTermination ? (intent.action === 'cancel' ? 'cancel' : 'revoke') : undefined,
      )
    if (intent) {
      queued = register()
      if (unassignedTermination && intent.request) rejectRequest(cwd, sid, intent.request, ref)
      return queued
    }
    return (queued = constraintLock(cwd, sid, () => {
      // 等待短锁期间可能已发布新绑定。只有原终态索引仍匹配时才跳过旧候选。
      try {
        const slug = readBinding(cwd, sid)
        if (slug) {
          const old = load(cwd, slug)
          if (matches(cwd, old, sid) && done(old))
            return (retained = retainConstraint(cwd, sid, ref, level, design, restriction.draftFrozen))
        }
      } catch {
        // 旧索引或候选仍不可读，由原候选核对流程保留限制。
      }
      return register() || (retained = retainConstraint(cwd, sid, ref, level, design, restriction.draftFrozen))
    }))
  }
  function failRegistration(error: unknown): string {
    if (stopping || (terminating && (!w || intent.request === code(w)))) {
      stopping = true
      if (!queued) {
        const fallback = recoverStop(cwd, sid, delivery, prompt, w, registerStop)
        if (fallback.replayed) {
          stopping = false
          return 'FlowNeo 首次处理结果 ' + json(fallback)
        }
      }
      if (!queued) throw error
      // 入队与合并之间也不能让同一取消/撤回号换投递重试。
      if (terminating && w && intent.request)
        rejectUnreserved(cwd, w, sid, intent.request, hash([sid, delivery, intent.request]))
      return (
        '已登记停写。' +
        (terminating ? '终止操作未完成，请核对最新编号后重试。' : '') +
        (w ? '请查询任务状态 ' + w.slug : '归属待核实，请在独立终端执行 flowneo task reconcile-stop --session ' + sid) +
        ' ' +
        String(error)
      )
    }
    if (w && intent?.request && !['pause', 'cancel', 'revoke', 'revise'].includes(intent.action)) {
      let refused
      try {
        refused = rejectUnreserved(cwd, w, sid, intent.request, hash([sid, delivery, intent.request]))
      } catch (reason) {
        throw Error('登记结果未能确认，请立即停手并核对原操作。' + String(reason))
      }
      if (refused) throw Error('旧号已拒绝，请先核对任务状态并重新取号。' + String(error))
    }
    throw error
  }
  let entry: ReturnType<typeof receiveInput>
  try {
    entry = receiveInput(
      cwd,
      sid,
      delivery,
      prompt,
      design ? 'require-design' : (intent?.action ?? 'pause'),
      w,
      stopping ? registerStop : undefined,
      // 已预留但尚未发布的号也会与当前号不同。已绑定请求交由预留机制判定，
      // 否则并发重投会把首次合法操作当成“绑定异常”撤销。
      !w && !unassignedTermination && intent?.action !== 'pause' ? intent?.request : undefined,
    )
  } catch (error) {
    return failRegistration(error)
  }
  if (entry.replay) {
    stopping = false
    return (
      'FlowNeo 首次处理结果 ' +
      json(entry.replay) +
      (entry.replay.outcome === 'pending' ? '首次操作尚未核实，未重新执行。' : '')
    )
  }
  const { ref, finish } = entry
  if (!w) {
    if (retained) {
      finish(undefined)
      return (
        '已登记本会话的任务前限制，显式新建时承接。待归档任务仍须单独保留或归档。请用 doctor --session ' +
        sid +
        ' 核对。'
      )
    }
    if (!queued) stopping = false
    finish(undefined, 'BINDING_CONFLICT')
    if (unassignedTermination)
      return queued
        ? 'BINDING_CONFLICT 已临时停写，终止操作未完成。请在独立终端执行 flowneo task reconcile-stop --session ' +
            sid +
            '，核对后重新取号。'
        : 'BINDING_CONFLICT 未匹配当前编号，未执行终止或停写，请核对归属。'
    return queued
      ? '已登记停写，归属待核实。请在独立终端执行 flowneo task reconcile-stop --session ' + sid
      : intent?.action === 'pause'
        ? 'STALE_REQUEST 未匹配当前暂停编号，未自动停写，请核对归属。'
        : 'BINDING_CONFLICT 未绑定到可确认的任务，未执行操作。请核对绑定并用 task status 重新取号。'
  }
  const slug = w.slug
  try {
    if (stopping) {
      if (!queued) {
        stopping = false
        return intent ? '未匹配有效暂停目标，请核对当前任务与编号。' : '停写未能登记，请立即停手并核查。'
      }
      const current = taskLock(cwd, slug, () => {
        const current = load(cwd, slug)
        if (current.taskId !== w!.taskId || !matches(cwd, current, sid)) throw Error('BINDING_CONFLICT')
        refresh(cwd, current)
        return current
      })
      finish(current)
      const changes = current.pause?.changes
      stopping = false
      if (awaitingCreation(cwd, current)) return '已登记停写，创建尚未收尾。请核对 doctor --session ' + sid
      if (design && !current.holds.length) return '本任务必须先展示方案，使用 task status 核对当前阶段。'
      return (
        '已停写，请核对 ' +
        (current.stopLevel ?? 'unknown') +
        (current.draftFrozen ? ' 文稿冻结' : '') +
        ' ' +
        code(current) +
        '，原因 ' +
        current.holds.join('、') +
        (changes
          ? '，新增 ' + changes.added.length + '、修改 ' + changes.modified.length + '、删除 ' + changes.removed.length
          : '，缺少变化明细') +
        '，未结证据 ' +
        pendingEvidence(cwd, current).length +
        ' 条。请查 task status ' +
        slug
      )
    }
    if (!intent) return ''
    const c = command(w, intent, { source: w.context === 'simulation' ? 'simulation' : 'host_input', ref })
    c.session = sid
    c.actionId = ref
    c.implicitSeq = true
    if (!w.log.some((e) => e.actionId === ref)) {
      try {
        c.reservation = reserve(cwd, w, intent, ref)
      } catch (error) {
        return failRegistration(error)
      }
    }
    const result = execute(cwd, slug, c)
    const receipt = finish(result)
    const view = inspect(cwd, result)
    const status =
      intent.action === 'answer'
        ? '已记录选择。答题不代表批准或开工。'
        : intent.action === 'approve'
          ? '已批准，未开工。'
          : ['approve-start', 'start'].includes(intent.action)
            ? view.canImplement
              ? '已开工。'
              : result.state === 'approved'
                ? '已批准，未开工。'
                : '当前不可实施，请核对阻塞。'
            : ''
    return status + 'FlowNeo 用户操作结果 ' + json({ ...view, outcome: receipt.outcome, replayed: false })
  } catch (e) {
    if (
      intent &&
      ['cancel', 'revoke'].includes(intent.action) &&
      intent.request === code(w) &&
      String(e).includes('LOCK_BUSY')
    ) {
      stopping = true
      queued = queueStop(cwd, w, sid, ref)
      finish(undefined, e)
      if (queued) return '已登记停写。终止操作未完成，请在锁释放后运行 task status ' + slug + '，核对最新编号再重试。'
    }
    const receipt = finish(undefined, e)
    if (receipt.outcome === 'partial') return '已批准，未开工。请先解决阻塞再使用最新编号单独开工。' + String(e)
    throw e
  }
}
try {
  const raw = readFileSync(0, 'utf8')
  sessionId = parseSessionId(raw)
  const input = JSON.parse(raw)
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
  if (
    !sessionId &&
    prompt &&
    (stopRequested(prompt) || ['pause', 'cancel', 'revoke'].includes(parseIntent(prompt)?.action ?? ''))
  )
    message = '停写未能登记，缺少可信会话，请立即停手并核对入口。'
  if (sessionId && prompt) {
    if (existsSync('.flow-neo/runtime/project-id')) {
      try {
        observeInput(cwd, sessionId)
      } catch (e) {
        if (!stopRequested(prompt) && !['pause', 'cancel', 'revoke'].includes(parseIntent(prompt)?.action ?? '')) {
          // 观测标记与拒绝凭证独立。标记损坏时仍要阻止同一操作号日后生效。
          const intent = parseIntent(prompt)
          if (intent?.request)
            rejectRequest(cwd, sessionId, intent.request, hash(['observation-error', sessionId, intent.request]))
          throw e
        }
        // 能力标记故障时仍尝试登记只限权事件。
      }
    }
    const delivery = [input.event_id, input.turn_id].find(reliableId)
    message = processInput(sessionId, prompt, delivery)
    if (delivery === undefined && queued) message += ' 本次缺少可靠投递编号，跨任务重投停写需人工核对。'
  }
} catch (e) {
  message =
    (stopping
      ? queued
        ? '已登记停写，待保存任务状态。'
        : '停写未能登记，请立即停止操作并核查。'
      : 'FlowNeo 未自动放行，请检查状态。') + String(e)
}
const reminder = stopping && message ? '' : safeTurnReminder(cwd, sessionId)
process.stdout.write(hookContext('UserPromptSubmit', [message, reminder].filter(Boolean).join('\n')))
