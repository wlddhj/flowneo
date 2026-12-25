import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { version } from '../../package.json'
import { digest, InstallPlan, removeEmptyDir } from './install-files.ts'

const MARK_BEGIN = '<!-- FLOWNEO:BEGIN -->'
const MARK_END = '<!-- FLOWNEO:END -->'
const RUNTIME = '.flow-neo/runtime/flowneo.mjs'
const RUNTIME_RECEIPT = '.flow-neo/install/runtime.json'
const CONFIG = '.flow-neo/config/plugin.config.json'
export const HOOKS = {
  SessionStart: { script: 'session-start.js', matcher: 'startup|resume|clear|compact' },
  UserPromptSubmit: { script: 'user-prompt-submit.js', matcher: '' },
  PreToolUse: { script: 'pre-tool-use.js', matcher: '' },
  PostToolUse: { script: 'post-tool-use.js', matcher: '' },
}

type Target = 'claude' | 'codex'
export interface InitOpts {
  target: Target | 'all'
  scope: 'project' | 'user'
}

type Dict = Record<string, unknown>
const isObject = (v: unknown): v is Dict => !!v && typeof v === 'object' && !Array.isArray(v)
const json = (v: unknown) => JSON.stringify(v, null, 2) + '\n'

function parseObject(file: string, content: Buffer): Dict {
  let value: unknown
  try {
    value = JSON.parse(content.toString())
  } catch {
    throw new Error(`${file} JSON 解析失败，已保留原文件`)
  }
  if (!isObject(value)) throw new Error(`${file} 应为 JSON 对象`)
  return value
}

/** 按命令精确匹配。保留同一 matcher 内的其他命令和第三方字段。 */
function planSettings(plan: InstallPlan, install: boolean, target: Target = 'claude'): boolean {
  const SETTINGS = target === 'claude' ? '.claude/settings.json' : '.codex/hooks.json'
  const bytes = plan.read(SETTINGS)
  if (!bytes && !install) return false
  const settings = bytes ? parseObject(SETTINGS, bytes) : {}
  const hooks = settings.hooks === undefined ? {} : settings.hooks
  if (!isObject(hooks)) throw new Error(`${SETTINGS} hooks 应为对象`)
  let found = 0
  for (const [event, { script, matcher }] of Object.entries(HOOKS)) {
    const command = `node .${target}/flowneo/hooks/${script}`
    const entries = hooks[event] === undefined ? [] : hooks[event]
    if (!Array.isArray(entries)) throw new Error(`${SETTINGS} hooks.${event} 应为数组`)
    const kept: Dict[] = []
    let matched = false
    for (const entry of entries) {
      if (!isObject(entry) || !Array.isArray(entry.hooks)) throw new Error(`${SETTINGS} hooks.${event} 配置无效`)
      const remaining = entry.hooks.filter((hook) =>
        !(isObject(hook) && hook.type === 'command' && hook.command === command))
      if (remaining.length === entry.hooks.length) kept.push(entry)
      else {
        matched = true
        if (remaining.length) kept.push({ ...entry, hooks: remaining })
      }
    }
    if (matched && event !== 'PreToolUse') found++
    if (install) kept.push({ ...(matcher ? { matcher } : {}), hooks: [{ type: 'command', command, ...(target === 'claude' ? { async: false } : {}) }] })
    if (kept.length) hooks[event] = kept
    else if (matched) delete hooks[event]
  }
  if (install || found) plan.set(SETTINGS, json({ ...settings, hooks }))
  return found === 3
}

export function mergeHooksSettings(cwd: string): void {
  const plan = new InstallPlan(cwd)
  planSettings(plan, true)
  plan.apply()
}

export function removeHooksSettings(cwd: string): void {
  const plan = new InstallPlan(cwd)
  planSettings(plan, false)
  plan.apply()
}

interface Receipt {
  files: Record<string, string>
  section?: string
  separator?: string
  emptyAgents?: boolean
  preserveSection?: boolean
}

function agentsSection(current: string): string | undefined {
  const begin = current.indexOf(MARK_BEGIN)
  const end = current.indexOf(MARK_END)
  if (begin < 0 && end < 0) return undefined
  if (begin < 0 || end < begin || current.lastIndexOf(MARK_BEGIN) !== begin || current.lastIndexOf(MARK_END) !== end) {
    throw new Error('AGENTS.md 的 FlowNeo 标记缺失、重复或顺序错误，已保留原文件')
  }
  return current.slice(begin, end + MARK_END.length)
}

function planAgents(plan: InstallPlan, pluginRoot: string, receipt: Receipt, protectUnknown = true): boolean {
  const original = plan.read('AGENTS.md')
  const current = original?.toString() ?? ''
  const previous = agentsSection(current)
  const section = readFileSync(join(pluginRoot, 'AGENTS-flowneo.md'), 'utf8').trimEnd()
  if (agentsSection(section) !== section) throw new Error('AGENTS-flowneo.md 标记无效')
  if (previous && previous !== section && (receipt.preserveSection ||
    (receipt.section ? digest(previous) !== receipt.section : protectUnknown))) {
    throw new Error('AGENTS.md 的 FlowNeo 段已修改，已保留原文件')
  }
  receipt.section = digest(section)
  if (previous) plan.set('AGENTS.md', current.replace(previous, () => section))
  else {
    const prefix = current
    delete receipt.preserveSection
    receipt.emptyAgents = original?.length === 0
    const eol = prefix.includes('\r\n') ? '\r\n' : '\n'
    receipt.separator = prefix ? (prefix.endsWith('\n') ? eol : eol + eol) : ''
    plan.set('AGENTS.md', prefix + receipt.separator + section + eol)
  }
  return previous === section
}

function planRemoveAgents(plan: InstallPlan, receipt?: Receipt): boolean {
  const current = plan.read('AGENTS.md')?.toString() ?? ''
  const section = agentsSection(current)
  if (!section || receipt?.preserveSection || (receipt?.section && digest(section) !== receipt.section)) return false
  const start = current.indexOf(section)
  const left = current.slice(0, start)
  const right = current.slice(start + section.length)
  if (receipt?.separator !== undefined && (receipt.separator || !left) && left.endsWith(receipt.separator)) {
    // 只去掉安装器插入的间隔和一个结尾换行，保留用户前后段落的空行。
    const prefix = left.slice(0, left.length - receipt.separator.length)
    const suffix = right.replace(/^\r?\n/, '')
    const joiner = prefix && suffix && !prefix.endsWith('\n') && !/^\r?\n/.test(suffix)
      ? (right.startsWith('\r\n') ? '\r\n' : '\n') : ''
    plan.set('AGENTS.md', prefix + joiner + suffix || (receipt.emptyAgents ? '' : '\n'))
  } else {
    // 旧版无分隔符记录，或用户已移动标记段。
    const before = left.replace(/(\r?\n)+$/, '')
    const after = right.replace(/^(\r?\n)+/, '')
    plan.set('AGENTS.md', before + (before ? (left.endsWith('\r\n') ? '\r\n' : '\n') : '') + after || '\n')
  }
  return true
}

export function updateAgentsMd(cwd: string, pluginRoot: string): void {
  const plan = new InstallPlan(cwd)
  planAgents(plan, pluginRoot, { files: {} }, false)
  plan.apply()
}

export function removeAgentsSection(cwd: string): boolean {
  const plan = new InstallPlan(cwd)
  const changed = planRemoveAgents(plan)
  plan.apply()
  return changed
}

function planConfig(plan: InstallPlan, pluginRoot: string): void {
  if (!plan.read(CONFIG)) plan.set(CONFIG, readFileSync(join(pluginRoot, 'config/plugin.config.json')))
}

export function ensureFlowNeoConfig(cwd: string, pluginRoot: string): void {
  const plan = new InstallPlan(cwd)
  planConfig(plan, pluginRoot)
  plan.apply()
}

// 安装与卸载共用白名单，即使清单有误也不能把第三方技能当作自有文件。
const LEGACY_SKILLS = [
  '_router/router.md',
  '01-need-explore/SKILL.md',
  '02-design-plan/SKILL.md',
  '03-task-execute/SKILL.md',
  '04-code-review/SKILL.md',
  '05-git-archive/SKILL.md',
]
const SKILL_PATHS = [...LEGACY_SKILLS, 'flowneo-multi-agent-discussion/SKILL.md']

// npm 旧包的完整安装摘要，每行按 0.4.0、0.4.1、0.5.0/0.6.0、0.7.2、0.7.3 排列。
// 0.5.0 和 0.6.0 分发到项目的文件相同。任一旧文件被改动时都不能自动认领。
const LEGACY_DIGESTS = {
  claude: new Set([
    'd67d08e548302709d6a549afcaa7f3edc2c907dcb704d181ce604cf9a4fe1650',
    '5a41b9ded0523e676bde9115527596fe1067ceaf7c36e7fc815f55c8bab71caa',
    '50270fddd852c5a3bf267b3181589d00cf15942f79ec52e3521e8f92eb3fbee0',
    '4b3b6eac3d7afa2b0a3e9a751393ca9b9f28a56b65ede72d15407b3bd0380cf4',
    '4d0b4dc954d0f9dc796953713ccddd6619bdb008f32d875192739629f19700e1',
  ]),
  codex: new Set([
    '44fdaf53f44d095c702616d8bc676aecc1ea2f9fbbdaf071cd99f5abad2420b4',
    '0c7f07d4c6ed837b068a654f7c2d8ad7e37a755d338c5def078f3244a17e4b36',
    '33bf09c0f0496431513b4f13a11e077806966949865f67109dab4f68dc4f66a7',
    '557f9a35f8b97b3cde84361da844df4faf921b91e3c48be171b20c86e41c660d',
    '4f2c4107f4c6c3293fcabb09f9b44148a5e0e1406c4bf24161e73bc12b38daca',
  ]),
}

const LEGACY_080 = {
  claude: '66409a57cebae785b01f9ef34051a761fb4ce35f0388ffcdc92c184e33cf4e45',
  codex: 'd1de75ee460c91d0e866de04ab13097f2d4c6f66720c73da6c79f45de48c0df8',
}
function legacyReceipt(plan: InstallPlan, target: Target): Receipt | undefined {
  const paths = LEGACY_SKILLS.map((file) => `.${target}/skills/${file}`)
  if (target === 'claude') {
    for (const { script } of Object.values(HOOKS)) if (script !== 'pre-tool-use.js') paths.push(`.claude/flowneo/hooks/${script}`)
  }
  const files: Record<string, string> = {}
  for (const path of paths) {
    const bytes = plan.read(path)
    if (!bytes) return undefined
    files[path] = digest(bytes)
  }
  const hashes = { ...files }
  if (target === 'codex') {
    const section = agentsSection(plan.read('AGENTS.md')?.toString() ?? '')
    if (!section) return undefined
    hashes['AGENTS.md'] = digest(section)
  }
  const manifest = Object.keys(hashes).sort().map((key) => key + '\t' + hashes[key]).join('\n')
  if (!LEGACY_DIGESTS[target].has(digest(manifest))) {
    const extra = `.${target}/skills/flowneo-multi-agent-discussion/SKILL.md`
    const data = plan.read(extra)
    if (!data) return undefined
    hashes[extra] = digest(data)
    if (digest(Object.keys(hashes).sort().map(k => k + '\t' + hashes[k]).join('\n')) !== LEGACY_080[target]) return undefined
    files[extra] = hashes[extra]
  }
  return { files, section: hashes['AGENTS.md'] }
}

function skillFiles(pluginRoot: string, target: Target): Map<string, Buffer> {
  const files = new Map<string, Buffer>()
  for (const name of SKILL_PATHS) {
    const path = `skills/${name}`
    files.set(`.${target}/${path}`, readFileSync(join(pluginRoot, path)))
  }
  return files
}

const MODULE_FILE = '.claude/flowneo/hooks/package.json'
function hookFiles(pluginRoot: string, target: Target = 'claude'): Map<string, Buffer> {
  const files = new Map<string, Buffer>()
  for (const { script } of Object.values(HOOKS)) {
    files.set(`.${target}/flowneo/hooks/${script}`, readFileSync(join(pluginRoot, 'dist/hooks', script)))
  }
  files.set(`.${target}/flowneo/hooks/package.json`, Buffer.from(json({ type: 'module' })))
  return files
}

function receiptPath(target: Target): string {
  return `.flow-neo/install/${target}.json`
}

function loadReceipt(plan: InstallPlan, target: Target): Receipt | undefined {
  const path = receiptPath(target)
  const bytes = plan.read(path)
  if (!bytes) return undefined
  const data = parseObject(path, bytes)
  const validHash = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
  if (data.format !== 1 || !isObject(data.files)
    || (target === 'codex' && !validHash(data.section))
    || (data.separator !== undefined && (typeof data.separator !== 'string' || !/^(\r?\n){0,2}$/.test(data.separator)))) {
    throw new Error(`安装清单格式无效 ${path}`)
  }
  const files: Record<string, string> = {}
  for (const [key, hash] of Object.entries(data.files)) {
    const skill = SKILL_PATHS.some((path) => key === `.${target}/skills/${path}`)
    const hook = key === `.${target}/flowneo/hooks/package.json` ||
      Object.values(HOOKS).some(({ script }) => key === `.${target}/flowneo/hooks/${script}`)
    if ((!skill && !hook) || !validHash(hash)) throw new Error(`安装清单中存在无效记录 ${key}`)
    files[key] = hash
  }
  return {
    files, section: data.section as string | undefined, separator: data.separator as string | undefined,
    emptyAgents: typeof data.emptyAgents === 'boolean' ? data.emptyAgents : undefined,
    preserveSection: data.preserveSection === true ? true : undefined,
  }
}

function planFiles(plan: InstallPlan, assets: Map<string, Buffer>, receipt: Receipt, legacy = false): void {
  for (const [path, source] of assets) {
    const current = plan.read(path)
    const owned = receipt.files[path]
    if (current && !current.equals(source) && (!owned || digest(current) !== owned)) {
      throw new Error(`文件冲突，已保留本地内容 ${path}`)
    }
    // 已有同内容文件不自动认领。完整匹配的旧版安装可迁移到清单机制。
    if (!current || owned || legacy && path !== MODULE_FILE) receipt.files[path] = digest(source)
    plan.set(path, source)
  }
}

export function copySkills(cwd: string, pluginRoot: string, target: Target): void {
  const plan = new InstallPlan(cwd)
  planFiles(plan, skillFiles(pluginRoot, target), { files: {} })
  plan.apply()
}

export function copyHooks(cwd: string, pluginRoot: string): void {
  const plan = new InstallPlan(cwd)
  planFiles(plan, hookFiles(pluginRoot), { files: {} })
  plan.apply()
}

function targets(opts: InitOpts): Target[] {
  if (opts.scope !== 'project') throw new Error('暂不支持 --user，请明确选择 --project')
  return opts.target === 'all' ? ['claude', 'codex'] : [opts.target]
}

export function init(opts: InitOpts, cwd: string, pluginRoot: string): string[] {
  const plan = new InstallPlan(cwd)
  const done: string[] = []
  for (const t of targets(opts)) {
    const hasHooks = planSettings(plan, true, t)
    const previous = loadReceipt(plan, t) ?? (hasHooks || t === 'codex' ? legacyReceipt(plan, t) : undefined)
    const receipt = previous ?? { files: {} }
    const assets = skillFiles(pluginRoot, t)
    for (const [key, data] of hookFiles(pluginRoot, t)) assets.set(key, data)
    const registered = t === 'claude' ? hasHooks : planAgents(plan, pluginRoot, receipt)
    const legacy = !previous && registered && [...assets].every(([path, bytes]) =>
      path === MODULE_FILE || path.startsWith('.codex/flowneo/hooks/') || plan.read(path)?.equals(bytes))
    if (t === 'codex' && !previous && registered && !legacy) receipt.preserveSection = true
    planFiles(plan, assets, receipt, legacy)
    plan.set(receiptPath(t), json({ format: 1, version, ...receipt }))
    done.push(`${t} skills`, t === 'claude' ? 'claude hooks + settings' : 'codex AGENTS.md 标记段')
  }
  const runtime = readFileSync(join(pluginRoot, 'dist/cli.js'))
  const current = plan.read(RUNTIME)
  const owned = plan.read(RUNTIME_RECEIPT)?.toString()
  if (current && !current.equals(runtime) && digest(current) !== owned) throw Error('文件冲突 ' + RUNTIME)
  if (!current || owned) plan.set(RUNTIME_RECEIPT, digest(runtime))
  plan.set(RUNTIME, runtime)
  planConfig(plan, pluginRoot)
  plan.apply()
  done.push('.flow-neo/config')
  return done
}

export function remove(opts: InitOpts, cwd: string): string[] {
  const plan = new InstallPlan(cwd)
  const done: string[] = []
  const dirs = new Set<string>()
  const removed = new Set<Target>()
  for (const t of targets(opts)) {
    const receipt = loadReceipt(plan, t)
    if (!receipt) {
      done.push(`${t} 无安装清单，保留现有文件。旧版可先执行 init 迁移`)
      continue
    }
    for (const [path, hash] of Object.entries(receipt.files)) {
      const current = plan.read(path)
      if (!current) continue
      if (digest(current) !== hash) {
        done.push(`保留本地修改 ${path}`)
        continue
      }
      plan.set(path, undefined)
      dirs.add(path.slice(0, path.lastIndexOf('/')))
    }
    done.push(`${t} skills`)
    removed.add(t)
    planSettings(plan, false, t)
    if (t === 'claude') {
      done.push('claude hooks 注销')
    } else if (planRemoveAgents(plan, receipt)) {
      done.push('codex AGENTS.md 标记段移除')
    } else if (plan.read('AGENTS.md')?.includes(MARK_BEGIN)) {
      done.push('保留本地修改 AGENTS.md 标记段')
    }
    plan.set(receiptPath(t), undefined)
  }
  if (removed.size && (['claude','codex'] as const).every(t => removed.has(t) || !plan.read(receiptPath(t)))) {
    const owned = plan.read(RUNTIME_RECEIPT)?.toString()
    const local = plan.read(RUNTIME)
    if (owned && local && digest(local) === owned) plan.set(RUNTIME, undefined)
    else if (local) done.push('保留本地修改 ' + RUNTIME)
    if (owned) plan.set(RUNTIME_RECEIPT, undefined)
  }
  plan.apply()
  for (const t of removed) if (dirs.has('.' + t + '/flowneo/hooks')) dirs.add('.' + t + '/flowneo')
  for (const dir of dirs) removeEmptyDir(join(cwd, dir))
  return done
}
