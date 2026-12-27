import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { startupGuidance } from './action-guidance.ts'
import { creating } from './creation-recovery.ts'
import { constraints } from './session-constraints.ts'
import { load, read, taskRoot, taskLock, matches } from './workflow-store.ts'
import { inspect, refresh } from './engine.ts'
import { sessionPending } from './claims.ts'
import { stageOf } from './workflow.ts'
import { touchBinding, listTasks, readBinding, managedTraces } from './tasks.ts'
import { readConfig } from './config.ts'

export interface TaskStatus {
  task: string
  slug: string
  stage: string
  raw: string
}

export function routerPath(cwd: string, pluginRoot?: string): string | null {
  const candidates = pluginRoot
    ? [join(pluginRoot, 'skills/_router/router.md'), join(cwd, '.claude/skills/_router/router.md')]
    : [join(cwd, '.claude/skills/_router/router.md'), join(cwd, '.codex/skills/_router/router.md')]
  return candidates.find((p) => existsSync(p)) ?? null
}

const RE_TASK = /^task:\s*(.*)$/m
const RE_STAGE = /^stage:\s*(.*)$/m

export function readStatus(cwd: string, slug: string, sid?: string): TaskStatus | null {
  if (read(cwd, taskRoot(slug) + '/workflow.json') !== undefined || managedTraces(cwd, taskRoot(slug))) {
    const w = load(cwd, slug)
    return {
      task: w.task,
      slug,
      stage: String(stageOf(w)),
      raw:
        [
          'task: ' + w.task,
          'slug: ' + w.slug,
          'stage: ' + stageOf(w),
          '状态 ' + w.state + ' · seq ' + w.seq + ' · R' + w.revision,
          sid ? startupGuidance(cwd, w, sid) : '请先核对 task status ' + slug + ' --read-only',
        ].join('\n') + '\n',
    }
  }
  const raw = read(cwd, taskRoot(slug) + '/status.md')
  if (!raw) return null
  return {
    task: raw.match(RE_TASK)?.[1]?.trim() ?? '',
    slug,
    stage: raw.match(RE_STAGE)?.[1]?.trim() ?? '',
    raw,
  }
}

function formatTaskList(cwd: string): string {
  const tasks = listTasks(cwd).filter((t) => t.group !== 'closed' || t.needsAttention)
  if (tasks.length === 0) return '无进行中任务'
  const titles: Record<string, string> = {
    active: '进行中',
    awaiting: '待用户处理',
    closed: '已结束待核对',
    paused: '暂停',
    legacy: '旧式任务',
    invalid: '状态异常',
  }
  const visible = tasks.slice(0, 5)
  return (
    Object.keys(titles)
      .map((g) => {
        const rows = visible.filter((t) => t.group === g)
        return rows.length ? titles[g] + '：' + rows.map((t) => t.slug + '（阶段 ' + t.stage + '）').join('、') : ''
      })
      .filter(Boolean)
      .join('。') + (tasks.length > 5 ? '…及 ' + (tasks.length - 5) + ' 个' : '')
  )
}

function formatOtherTasks(cwd: string, exceptSlug: string): string {
  const others = listTasks(cwd).filter((t) => t.slug !== exceptSlug && (t.group !== 'closed' || t.needsAttention))
  if (others.length === 0) return ''
  const MAX = 5
  const shown = others
    .slice(0, MAX)
    .map((t) => `${t.slug}（阶段 ${t.stage || '?'}）`)
    .join('、')
  return others.length > MAX ? `${shown}…及 ${others.length - MAX} 个` : shown
}

export function buildSessionContext(cwd: string, pluginRoot: string | undefined, sessionId: string | null): string {
  const rp = routerPath(cwd, pluginRoot)
  const router = rp ? readFileSync(rp, 'utf8') : ''
  const cli = pluginRoot ? 'node "' + join(pluginRoot, 'dist/cli.js') + '"' : 'node .flow-neo/runtime/flowneo.mjs'
  const head = `<FLOWNEO_ROUTER>\n${router}\n</FLOWNEO_ROUTER>`
  const sid = sessionId ?? 'unknown'
  const sessionBlock = (bound: string) =>
    `<FLOWNEO_SESSION>\nsession_id: ${sid}\nbound: ${bound}\ncli: ${cli}\n</FLOWNEO_SESSION>`
  try {
    if (sessionId && (creating(cwd, sessionId) || constraints(cwd, sessionId) || sessionPending(cwd, sessionId)))
      return head + '\n' + sessionBlock('pending') + '\n会话限制待核对，先运行 doctor --session ' + sessionId
    const slug = sessionId ? readBinding(cwd, sessionId) : null
    if (slug) {
      const status = readStatus(cwd, slug, sessionId!)
      if (status) return `${head}\n\n${sessionBlock(slug)}\n\n<FLOWNEO_STATUS>\n${status.raw}\n</FLOWNEO_STATUS>`
    }
  } catch {
    return head + '\n' + sessionBlock('invalid') + '\nFlowNeo 绑定或任务异常，请运行 doctor'
  }
  return `${head}\n\n${sessionBlock('none')}\n\n<FLOWNEO_TASKS>\n${formatTaskList(cwd)}\n</FLOWNEO_TASKS>`
}

/** 按项目配置和会话进度构造提醒。讨论由 01 技能主持，Hook 不派发代理。 */
export function buildTurnReminder(cwd: string, sessionId: string | null): string {
  const config = readConfig(cwd)
  if (sessionId && sessionPending(cwd, sessionId))
    return '【FlowNeo】会话停写待核实，用户请在独立终端执行 task reconcile-stop --session ' + sessionId
  if (sessionId && creating(cwd, sessionId)) return '【FlowNeo】创建尚未完成。请先核对 doctor --session ' + sessionId
  if (sessionId && constraints(cwd, sessionId))
    return (
      '【FlowNeo】未关联会话限制，请核对 doctor --session ' +
      sessionId +
      '。若有待归档任务请先单独处理，随后显式新建承接或在独立终端逐项核对。'
    )
  const slug = sessionId ? readBinding(cwd, sessionId) : null
  if (slug && (read(cwd, taskRoot(slug) + '/workflow.json') !== undefined || managedTraces(cwd, taskRoot(slug)))) {
    return taskLock(cwd, slug, () => {
      const w = load(cwd, slug)
      refresh(cwd, w)
      if (!matches(cwd, w, sessionId))
        return 'FlowNeo 绑定失效。请先执行 doctor --session ' + sessionId + ' 核实当前任务，切换后重新取号。'
      touchBinding(cwd, w, sessionId)
      const view = inspect(cwd, w, sessionId)
      if (
        !config.reminders.perTurn &&
        !view.blockers.length &&
        !view.boundaryBlockers.length &&
        view.guardCoverage === 'verified'
      )
        return ''
      return (
        '【FlowNeo】' +
        slug +
        ' 阶段 ' +
        view.stage +
        ' ' +
        view.state +
        ' · ' +
        view.nextAction +
        (view.effectiveStopLevel ? ' · 停写层级 ' + view.effectiveStopLevel : '') +
        (view.channels.hostInput &&
        !view.refreshRequired &&
        !view.blockers.some((b) => b.startsWith('INVALID_CONFIG')) &&
        view.userRequired.some((a) =>
          ['approve', 'answer', 'approve-start', 'start', 'cancel', 'revoke', 'resume', 'keep', 'move'].includes(a),
        )
          ? ' · 请求 ' + view.requestId
          : '') +
        (view.state === 'pending' ? ' · 已答 ' + Object.keys(w.design?.answers ?? {}).length + '，未批准' : '') +
        ' · 待答 ' +
        view.openQuestions.join(',') +
        ' · ' +
        [...view.blockers, ...view.boundaryBlockers].join(',') +
        ' · 写前覆盖 ' +
        view.guardCoverage +
        ' · 输入 ' +
        view.inputEvidence.status +
        (view.effectiveDraftFrozen ? ' · 文稿冻结' : '') +
        (w.state === 'exploring' && config.stages.multiAgentDiscussion
          ? ' · 调用一次 flowneo-multi-agent-discussion'
          : '')
      )
    })
  }
  if (config.reminders.perTurn === false) return ''
  const status = slug ? readStatus(cwd, slug) : null
  const discussion =
    config.stages.multiAgentDiscussion && (!status || status.stage === '1')
      ? '新重任务在 01 收尾时调用一次 flowneo-multi-agent-discussion，用户可跳过。'
      : ''
  if (status) {
    const others = formatOtherTasks(cwd, status.slug)
    const otherPart = others ? `其他任务：${others}。` : ''
    return `【FlowNeo】完整任务 ${status.slug}（${status.task || '未命名'}），当前阶段 ${status.stage || '?'}：旧任务请先预览 task migrate，禁止根据阶段数字推测授权。${discussion}${otherPart}`
  }
  const tasks = formatTaskList(cwd)
  const taskPart = tasks === '无进行中任务' ? '' : `${tasks}。`
  return `【FlowNeo】本会话未绑定任务：重任务→说「新任务 <名称>」创建并绑定；继续既有→说「继续 <名称或slug>」；轻任务→直接做，不留任何文件。${discussion}${taskPart}`
}

export function safeSessionContext(cwd: string, pluginRoot: string | undefined, sessionId: string | null): string {
  try {
    return buildSessionContext(cwd, pluginRoot, sessionId)
  } catch {
    return 'FlowNeo 无法读取任务状态，请运行 doctor'
  }
}

export function safeTurnReminder(cwd: string, sessionId: string | null): string {
  try {
    return buildTurnReminder(cwd, sessionId)
  } catch {
    return 'FlowNeo 状态异常，请运行 doctor 检查当前任务。'
  }
}
