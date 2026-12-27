import { inputEvidence } from './input-receipts.ts'
import { inspectConfig } from './config.ts'
import { stopStatus } from './claims.ts'
import { matches } from './workflow-store.ts'
import { type Action, type Workflow } from './workflow.ts'

export function configIssue(cwd: string) {
  const { errors } = inspectConfig(cwd)
  return errors.length ? 'INVALID_CONFIG ' + errors.join(', ') : undefined
}
// 归档事务有独立的恢复规则。配置损坏不得阻断仅收紧权限的动作。
export const requiresConfig = (action: Action) => !['pause', 'revoke', 'cancel', 'move', 'recover'].includes(action)

export function answerable(w: Workflow) {
  const d = w.design
  if (!d || w.state !== 'pending') return []
  const missing = d.questions.filter((q) => !d.answers[q.id])
  const required = new Set(missing.filter((q) => q.manual || !q.recommended).map((q) => q.id))
  // 上游可以有推荐答案，但手选题仍需先满足全部依赖。
  for (let prev = -1; prev !== required.size; ) {
    prev = required.size
    for (const q of missing)
      if (required.has(q.id)) for (const id of q.depends ?? []) if (!d.answers[id]) required.add(id)
  }
  return missing.filter((q) => (!required.size || required.has(q.id)) && (q.depends ?? []).every((id) => d.answers[id]))
}
export function questionGuidance(w: Workflow, host: boolean) {
  const first = answerable(w)[0]
  if (!first) return '请核对设计问题与已选答案'
  const options = Object.keys(first.options).join('、')
  const next = host
    ? '请单独回复“' + first.id + ' 选 选项编号 当前操作号”'
    : '请用户在独立终端执行 flowneo design answer ' + w.slug
  return '先回答 ' + first.id + ' ' + first.title + '（' + options + '）。' + next
}
export function terminalChoice(slug: string, actions: Action[]) {
  for (const [action, group] of [
    ['approve', 'design'],
    ['answer', 'design'],
    ['start', 'task'],
    ['resume', 'task'],
  ] as const)
    if (actions.includes(action)) return 'flowneo ' + group + ' ' + action + ' ' + slug
}

// 启动只读轻量事实，避免为注入摘要扫描整个产品范围。未核实的操作交给双读查询。
export function startupGuidance(cwd: string, w: Workflow, sid: string) {
  const stop = stopStatus(cwd, w)
  const prefix = stop.pending ? 'STOP_PENDING 停写待核对。' : w.holds.length ? '暂停 ' + w.holds.join('、') + '。' : ''
  const issue = matches(cwd, w, sid) ? configIssue(cwd) : 'BINDING_CONFLICT 绑定异常'
  const check = issue
    ? '请核对 ' + issue + '，执行 doctor --session ' + sid
    : '请先核对 task status ' + w.slug + ' --session ' + sid + ' --read-only'
  const channel =
    ['pending', 'approved'].includes(w.state) && inputEvidence(cwd, sid).status !== 'observed'
      ? '未观察到同版输入，请核实终端确认方式。'
      : ''
  return prefix + channel + (stop.draftFrozen || stop.level === 'all-files' ? '文稿冻结。' : '') + check
}
