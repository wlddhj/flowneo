import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { hookContext } from '../lib/inject.ts'
import { safeTurnReminder } from '../lib/router.ts'
import { parseSessionId, readBinding } from '../lib/tasks.ts'
import { hash, json, load, put, read, taskRoot, taskLock, matches } from '../lib/workflow-store.ts'
import { pendingEvidence } from '../lib/observations.ts'
import { queueStop } from '../lib/claims.ts'
import { command, execute, inspect, refresh, requireDesign } from '../lib/engine.ts'
import { code, parseIntent, stopRequested, designRequested } from '../lib/approval.ts'

const cwd = process.cwd()
let sessionId: string | null = null
let message = ''
let queued = false
let stopping = false
try {
  const raw = readFileSync(0, 'utf8')
  sessionId = parseSessionId(raw)
  const input = JSON.parse(raw)
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
  stopping = stopRequested(prompt)
  const slug = sessionId && readBinding(cwd, sessionId)
  const requiresDesign = designRequested(prompt)
  if (sessionId && prompt && !slug) {
    const path = '.flow-neo/runtime/input-' + hash(sessionId) + '.json'
    if (requiresDesign) {
      put(cwd, path, json({ design: true }))
    }
  }
  if (!slug) stopping = false
  if (sessionId && slug && prompt && read(cwd, taskRoot(slug) + '/workflow.json')) {
    const w = load(cwd, slug)
    const delivery = input.event_id ?? input.turn_id
    const ref = hash([sessionId, delivery || randomUUID()])
    const repeatedDesign = w.log.some((e) => e.actionId === ref && e.fingerprint === 'require-design')
    let intent = parseIntent(prompt)
    stopping = false
    if (
      (intent?.action === 'pause' && intent.request === code(w)) ||
      (!intent && !repeatedDesign && stopRequested(prompt) && !(requiresDesign && w.policy.designMode === 'waiver'))
    ) {
      stopping = true
      queued = queueStop(cwd, w, sessionId, ref)
      if (queued)
        taskLock(cwd, slug, () => {
          const current = load(cwd, slug)
          if (current.taskId !== w.taskId || !matches(cwd, current, sessionId)) throw Error('BINDING_CONFLICT')
          refresh(cwd, current)
          const changes = current.pause?.changes
          message =
            '已停写，请核对 ' +
            code(current) +
            '，原因 ' +
            current.holds.join('、') +
            (changes
              ? '，新增 ' +
                changes.added.length +
                '、修改 ' +
                changes.modified.length +
                '、删除 ' +
                changes.removed.length
              : '，缺少变化明细') +
            '，未结 ' +
            pendingEvidence(cwd, current).length +
            ' 项。请查 task status ' +
            slug
        })
      intent = undefined
    }
    if (!stopping && !intent && requiresDesign && w.policy.designMode === 'waiver') {
      stopping = true
      queued = queueStop(cwd, w, sessionId, ref)
      requireDesign(cwd, slug, sessionId, ref)
      if (queued) taskLock(cwd, slug, () => refresh(cwd, load(cwd, slug)))
      stopping = false
      message = '本任务必须先展示方案，使用 task status 核对当前阶段。'
    }
    if (intent) {
      const c = command(w, intent, { source: w.context === 'simulation' ? 'simulation' : 'host_input', ref })
      c.session = sessionId
      c.actionId = ref
      c.implicitSeq = true
      try {
        const result = execute(cwd, slug, c)
        message = 'FlowNeo 用户操作结果 ' + json(inspect(cwd, result))
      } catch (e) {
        // 有效终止指令遇锁忙时仅登记停写。终止操作仍须按下一次核对编号重试。
        if (
          !['cancel', 'revoke'].includes(intent.action) ||
          intent.request !== code(w) ||
          !String(e).includes('LOCK_BUSY')
        )
          throw e
        stopping = true
        queued = queueStop(cwd, w, sessionId, ref)
        if (!queued) throw e
        message = '已登记停写。终止操作未完成，请在锁释放后运行 task status ' + slug + '，核对最新编号再重试。'
      }
    }
  } else if (stopping) message = '停写未能登记，请立即停止操作并核查任务状态。'
} catch (e) {
  message =
    (stopping
      ? queued
        ? '已登记停写，待保存任务状态。'
        : '停写未能登记，请立即停止操作并核查。'
      : 'FlowNeo 未自动放行，请检查状态。') + String(e)
}
const reminder = stopping && !message.startsWith('已停写') && message ? '' : safeTurnReminder(cwd, sessionId)
process.stdout.write(hookContext('UserPromptSubmit', [message, reminder].filter(Boolean).join('\n')))
