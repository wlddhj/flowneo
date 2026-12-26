import { readFileSync, existsSync } from 'node:fs'
import { hookContext } from '../lib/inject.ts'
import { safeTurnReminder } from '../lib/router.ts'
import { parseSessionId, readBinding } from '../lib/tasks.ts'
import { hash, json, load, put, read, taskRoot, taskLock, matches } from '../lib/workflow-store.ts'
import { pendingEvidence } from '../lib/observations.ts'
import { queueSessionStop, queueStop } from '../lib/claims.ts'
import { command, execute, inspect, refresh, requireDesign } from '../lib/engine.ts'
import { code, parseIntent, stopRequested, designRequested, allFilesStop } from '../lib/approval.ts'
import { observeInput, receiveInput, reliableId, rejectRequest, reserve } from '../lib/input-receipts.ts'
import { done, type Workflow } from '../lib/workflow.ts'

const cwd = process.cwd()
let sessionId: string | null = null
let message = ''
let queued = false
let stopping = false
function processInput(sid: string, prompt: string, delivery: unknown) {
  const intent = parseIntent(prompt)
  const design = designRequested(prompt)
  stopping = !intent && stopRequested(prompt)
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
  if (!w && !existsSync('.flow-neo/runtime/project-id')) {
    if (design) rememberDesign()
    stopping = false
    return ''
  }
  const level = allFilesStop(prompt) ? 'all-files' : design ? 'design' : 'development'
  const force = level !== 'all-files' && design && w?.policy.designMode === 'waiver' && !intent
  stopping = stopping || force || (intent?.action === 'pause' && (!w || code(w) === intent.request))
  if (!intent && !stopping) {
    if (!w && design) rememberDesign()
    if (w && !done(w) && /(?:批准|确认|开工|归档).*[0-9A-F]{10}/u.test(prompt))
      return '本次输入未匹配完整命令，没有生效。请核对当前任务和编号，单独回复操作，或在独立终端确认。'
    return ''
  }
  const entry = receiveInput(
    cwd,
    sid,
    delivery,
    prompt,
    force ? 'require-design' : (intent?.action ?? 'pause'),
    w,
    stopping
      ? (ref) => {
          if (!w) queued = queueSessionStop(cwd, sid, ref, level, intent?.request)
          else if (!done(w)) {
            try {
              queued = queueStop(cwd, w, sid, ref, level)
            } catch {
              queued = queueSessionStop(cwd, sid, ref, level, intent?.request)
              w = undefined
            }
          }
          return queued
        }
      : undefined,
    // 已预留但尚未发布的号也会与当前号不同。已绑定请求交由预留机制判定，
    // 否则并发重投会把首次合法操作当成“绑定异常”撤销。
    !w && intent?.action !== 'pause' ? intent?.request : undefined,
  )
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
    if (design) rememberDesign()
    if (!queued) stopping = false
    finish(undefined, 'BINDING_CONFLICT')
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
        return ''
      }
      if (force) requireDesign(cwd, slug, sid, ref)
      const current = taskLock(cwd, slug, () => {
        const current = load(cwd, slug)
        if (current.taskId !== w!.taskId || !matches(cwd, current, sid)) throw Error('BINDING_CONFLICT')
        refresh(cwd, current)
        return current
      })
      finish(current)
      const changes = current.pause?.changes
      stopping = false
      if (force) return '本任务必须先展示方案，使用 task status 核对当前阶段。'
      return (
        '已停写，请核对 ' +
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
    if (!w.log.some((e) => e.actionId === ref)) c.reservation = reserve(cwd, w, intent, ref)
    const result = execute(cwd, slug, c)
    const receipt = finish(result)
    return 'FlowNeo 用户操作结果 ' + json({ ...inspect(cwd, result), outcome: receipt.outcome, replayed: false })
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
  if (sessionId && prompt) {
    if (existsSync('.flow-neo/runtime/project-id')) {
      try {
        observeInput(cwd, sessionId)
      } catch (e) {
        if (!stopRequested(prompt)) {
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
