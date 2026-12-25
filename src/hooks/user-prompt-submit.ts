import { readFileSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { hookContext } from '../lib/inject.ts'
import { safeTurnReminder } from '../lib/router.ts'
import { parseSessionId, readBinding } from '../lib/tasks.ts'
import { hash, json, load, put, read, taskRoot } from '../lib/workflow-store.ts'
import { command, execute, inspect, requireDesign } from '../lib/engine.ts'
import { parseIntent, stopRequested, designRequested } from '../lib/approval.ts'

const cwd = process.cwd()
let sessionId: string | null = null
let message = ''
try {
  const raw = readFileSync(0, 'utf8')
  sessionId = parseSessionId(raw)
  const input = JSON.parse(raw)
  const prompt = typeof input.prompt === 'string' ? input.prompt.trim() : ''
  const slug = sessionId && readBinding(cwd, sessionId)
  const requiresDesign = designRequested(prompt)
  if (sessionId && prompt && !slug) {
    const path = '.flow-neo/runtime/input-' + hash(sessionId) + '.json'
    if (requiresDesign) {
      put(cwd, path, json({ design: true }))
    }
  }
  if (sessionId && slug && prompt && read(cwd, taskRoot(slug) + '/workflow.json')) {
    const w = load(cwd, slug)
    const delivery = input.event_id ?? input.turn_id
    const ref = hash([sessionId, delivery || randomUUID()])
    const repeatedDesign = w.log.some((e) => e.actionId === ref && e.fingerprint === 'require-design')
    let intent = parseIntent(prompt)
    if (!intent && requiresDesign && w.policy.designMode === 'waiver') {
      requireDesign(cwd, slug, sessionId, ref)
      message = '本任务必须先展示方案，使用 task status 核对当前阶段。'
    }
    if (
      !intent &&
      !repeatedDesign &&
      stopRequested(prompt) &&
      !w.holds.length &&
      !(requiresDesign && w.policy.designMode === 'waiver')
    ) {
      intent = { action: 'pause', reason: '等待用户核实停止指令' }
    }
    if (intent) {
      const c = command(w, intent, { source: w.context === 'simulation' ? 'simulation' : 'host_input', ref })
      c.session = sessionId
      c.actionId = ref
      c.implicitSeq = true
      const result = execute(cwd, slug, c)
      message = 'FlowNeo 用户操作结果 ' + json(inspect(cwd, result))
    }
  }
} catch (e) {
  message = 'FlowNeo 未自动放行，请检查状态。' + String(e)
}
const reminder = safeTurnReminder(cwd, sessionId)
process.stdout.write(hookContext('UserPromptSubmit', [message, reminder].filter(Boolean).join('\n')))
