import { describe, expect, it, beforeEach, afterEach } from 'vitest'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readConfig } from '../src/lib/config.ts'
import { InstallPlan } from '../src/lib/install-files.ts'
import {
  copySkills,
  copyHooks,
  mergeHooksSettings,
  updateAgentsMd,
  removeAgentsSection,
  removeHooksSettings,
  ensureFlowNeoConfig,
  init,
  remove,
} from '../src/lib/installer.ts'

const MARK_BEGIN = '<!-- FLOWNEO:BEGIN -->'
const MARK_END = '<!-- FLOWNEO:END -->'
const SECTION = `${MARK_BEGIN}\nRouter v1 内容\n${MARK_END}`
const SECTION_V2 = `${MARK_BEGIN}\nRouter v2 内容\n${MARK_END}`

let pluginRoot: string
let cwd: string

function makePluginRepo(): string {
  const root = mkdtempSync(join(tmpdir(), 'flowneo-plugin-'))
  for (const s of ['_router', '01-need-explore', '02-design-plan', '03-task-execute', '04-code-review', '05-git-archive', 'flowneo-multi-agent-discussion']) {
    mkdirSync(join(root, `skills/${s}`), { recursive: true })
    writeFileSync(join(root, `skills/${s}/${s === '_router' ? 'router.md' : 'SKILL.md'}`), `# ${s}`)
  }
  mkdirSync(join(root, 'config'), { recursive: true })
  writeFileSync(join(root, 'config/plugin.config.json'), JSON.stringify({ lint: { routerLimit: 1500 } }))
  mkdirSync(join(root, 'dist/hooks'), { recursive: true })
  writeFileSync(join(root, 'dist/cli.js'), 'console.log("flowneo")')
  for (const h of ['pre-tool-use.js','session-start.js', 'user-prompt-submit.js', 'post-tool-use.js']) {
    writeFileSync(join(root, `dist/hooks/${h}`), `console.log('${h}')`)
  }
  writeFileSync(join(root, 'AGENTS-flowneo.md'), SECTION)
  return root
}

beforeEach(() => {
  pluginRoot = makePluginRepo()
  cwd = mkdtempSync(join(tmpdir(), 'flowneo-target-'))
})
afterEach(() => {
  rmSync(pluginRoot, { recursive: true, force: true })
  rmSync(cwd, { recursive: true, force: true })
})

describe('copySkills', () => {
  it('claude 端复制到 .claude/skills', () => {
    copySkills(cwd, pluginRoot, 'claude')
    expect(existsSync(join(cwd, '.claude/skills/_router/router.md'))).toBe(true)
    expect(existsSync(join(cwd, '.claude/skills/05-git-archive/SKILL.md'))).toBe(true)
  })
  it('codex 端复制到 .codex/skills', () => {
    copySkills(cwd, pluginRoot, 'codex')
    expect(existsSync(join(cwd, '.codex/skills/01-need-explore/SKILL.md'))).toBe(true)
    expect(existsSync(join(cwd, '.claude'))).toBe(false)
  })
})

describe('copyHooks', () => {
  it('复制 dist/hooks 到 .claude/flowneo/hooks', () => {
    copyHooks(cwd, pluginRoot)
    expect(existsSync(join(cwd, '.claude/flowneo/hooks/session-start.js'))).toBe(true)
    expect(existsSync(join(cwd, '.claude/flowneo/hooks/post-tool-use.js'))).toBe(true)
  })
})

describe('mergeHooksSettings', () => {
  it('settings.json 不存在时创建并写入四个事件 hooks（相对路径）', () => {
    mergeHooksSettings(cwd)
    const settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.hooks.SessionStart[0].hooks[0].command).toBe('node .claude/flowneo/hooks/session-start.js')
    expect(settings.hooks.UserPromptSubmit[0].hooks[0].command).toBe('node .claude/flowneo/hooks/user-prompt-submit.js')
    expect(settings.hooks.PostToolUse[0].hooks[0].command).toBe('node .claude/flowneo/hooks/post-tool-use.js')
  })
  it('保留用户既有 hooks（非 FlowNeo 事件）与其他顶层字段', () => {
    mkdirSync(join(cwd, '.claude'), { recursive: true })
    writeFileSync(join(cwd, '.claude/settings.json'), JSON.stringify({
      permissions: { allow: ['Bash'] },
      hooks: { PreCompact: [{ hooks: [{ type: 'command', command: 'echo user-hook' }] }] },
    }))
    mergeHooksSettings(cwd)
    const settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.permissions.allow).toEqual(['Bash'])
    expect(settings.hooks.PreCompact[0].hooks[0].command).toBe('echo user-hook')
    expect(settings.hooks.SessionStart).toBeDefined()
  })
  it('重复执行幂等（FlowNeo 项整体替换而非叠加）', () => {
    mergeHooksSettings(cwd)
    mergeHooksSettings(cwd)
    const settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.hooks.SessionStart).toHaveLength(1)
    expect(settings.hooks.PostToolUse).toHaveLength(1)
  })
  it('用户同事件 hook 保留（数组级合并，不整组替换）', () => {
    mkdirSync(join(cwd, '.claude'), { recursive: true })
    writeFileSync(join(cwd, '.claude/settings.json'), JSON.stringify({
      hooks: { SessionStart: [{ hooks: [{ type: 'command', command: 'echo user-hook' }] }] },
    }))
    mergeHooksSettings(cwd)
    let settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.hooks.SessionStart).toHaveLength(2)
    const cmds = settings.hooks.SessionStart.map((e: { hooks: { command: string }[] }) => e.hooks[0].command)
    expect(cmds).toContain('echo user-hook')
    expect(cmds).toContain('node .claude/flowneo/hooks/session-start.js')
    // 重复 init：用户项与 FlowNeo 项均不叠加
    mergeHooksSettings(cwd)
    settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.hooks.SessionStart).toHaveLength(2)
  })
  it('settings.json 损坏时拒绝写入并保留原文', () => {
    mkdirSync(join(cwd, '.claude'), { recursive: true })
    writeFileSync(join(cwd, '.claude/settings.json'), 'not json')
    expect(() => mergeHooksSettings(cwd)).toThrow(/settings.json/)
    expect(readFileSync(join(cwd, '.claude/settings.json'), 'utf8')).toBe('not json')
  })
})

describe('updateAgentsMd', () => {
  it('AGENTS.md 不存在时写入标记段', () => {
    updateAgentsMd(cwd, pluginRoot)
    const content = readFileSync(join(cwd, 'AGENTS.md'), 'utf8')
    expect(content).toBe(`${SECTION}\n`)
  })
  it('已有用户内容时追加（保留用户内容在前）', () => {
    writeFileSync(join(cwd, 'AGENTS.md'), '# 项目约定\n\n自述内容')
    updateAgentsMd(cwd, pluginRoot)
    const content = readFileSync(join(cwd, 'AGENTS.md'), 'utf8')
    expect(content.startsWith('# 项目约定\n\n自述内容\n\n')).toBe(true)
    expect(content.endsWith(`${SECTION}\n`)).toBe(true)
  })
  it('已存在标记段时原位替换且保留前后用户内容', () => {
    writeFileSync(join(cwd, 'AGENTS.md'), `# 项目约定\n\n${SECTION}\n\n自述内容\n`)
    writeFileSync(join(pluginRoot, 'AGENTS-flowneo.md'), SECTION_V2)
    updateAgentsMd(cwd, pluginRoot)
    const content = readFileSync(join(cwd, 'AGENTS.md'), 'utf8')
    expect(content).toBe(`# 项目约定\n\n${SECTION_V2}\n\n自述内容\n`)
    expect(content).not.toContain('Router v1')
  })
  it('保留 AGENTS.md 已有空白字符', () => {
    writeFileSync(join(cwd, 'AGENTS.md'), '  \n')
    updateAgentsMd(cwd, pluginRoot)
    const content = readFileSync(join(cwd, 'AGENTS.md'), 'utf8')
    expect(content).toBe(`  \n\n${SECTION}\n`)
  })
})

describe('removeAgentsSection', () => {
  it('文件不存在返回 false', () => {
    expect(removeAgentsSection(cwd)).toBe(false)
  })
  it('无标记返回 false 且不动文件', () => {
    writeFileSync(join(cwd, 'AGENTS.md'), '# 用户内容\n')
    expect(removeAgentsSection(cwd)).toBe(false)
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).toBe('# 用户内容\n')
  })
  it('移除标记段且保留用户内容（段连同两侧空行折叠为单个换行）', () => {
    writeFileSync(join(cwd, 'AGENTS.md'), `# 用户内容\n\n${SECTION}\n\n尾部说明\n`)
    expect(removeAgentsSection(cwd)).toBe(true)
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).toBe('# 用户内容\n尾部说明\n')
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).not.toContain(MARK_BEGIN)
  })
  it('标记段位于文件开头时结果无前导空行', () => {
    writeFileSync(join(cwd, 'AGENTS.md'), `${SECTION}\n\n# 用户内容\n`)
    expect(removeAgentsSection(cwd)).toBe(true)
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).toBe('# 用户内容\n')
  })
  it('文件仅含标记段时清理后近似为空', () => {
    writeFileSync(join(cwd, 'AGENTS.md'), `${SECTION}\n`)
    expect(removeAgentsSection(cwd)).toBe(true)
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).toBe('\n')
  })
})

describe('removeHooksSettings', () => {
  it('注销 FlowNeo hooks 且保留用户其他 hooks 与顶层字段', () => {
    mkdirSync(join(cwd, '.claude'), { recursive: true })
    writeFileSync(join(cwd, '.claude/settings.json'), JSON.stringify({
      permissions: { allow: ['Bash'] },
      hooks: {
        SessionStart: [
          { hooks: [{ type: 'command', command: 'node .claude/flowneo/hooks/session-start.js' }] },
          { hooks: [{ type: 'command', command: 'echo user-start' }] },
        ],
        UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'node .claude/flowneo/hooks/user-prompt-submit.js' }] }],
        PreCompact: [{ hooks: [{ type: 'command', command: 'echo keep' }] }],
      },
    }))
    removeHooksSettings(cwd)
    const settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.permissions.allow).toEqual(['Bash'])
    expect(settings.hooks.SessionStart).toHaveLength(1)
    expect(settings.hooks.SessionStart[0].hooks[0].command).toBe('echo user-start')
    expect(settings.hooks.UserPromptSubmit).toBeUndefined()
    expect(settings.hooks.PreCompact).toHaveLength(1)
  })
  it('文件不存在时静默跳过', () => {
    expect(() => removeHooksSettings(cwd)).not.toThrow()
  })
})

describe('ensureFlowNeoConfig', () => {
  it('从模板复制到 .flow-neo/config', () => {
    ensureFlowNeoConfig(cwd, pluginRoot)
    expect(existsSync(join(cwd, '.flow-neo/config/plugin.config.json'))).toBe(true)
  })
  it('已存在则跳过不覆盖', () => {
    ensureFlowNeoConfig(cwd, pluginRoot)
    writeFileSync(join(cwd, '.flow-neo/config/plugin.config.json'), '{"custom":true}')
    ensureFlowNeoConfig(cwd, pluginRoot)
    expect(readFileSync(join(cwd, '.flow-neo/config/plugin.config.json'), 'utf8')).toBe('{"custom":true}')
  })
})

describe('init 端到端', () => {
  it('真实插件安装后两端 Router 均能找到讨论技能，升级与卸载保留用户配置和其他技能', () => {
    const root = fileURLToPath(new URL('../', import.meta.url))
    const opts = { target: 'all', scope: 'project' } as const
    const discussion = 'flowneo-multi-agent-discussion'
    const config = join(cwd, '.flow-neo/config/plugin.config.json')
    init(opts, cwd, root)
    expect(JSON.parse(readFileSync(config, 'utf8')).stages.multiAgentDiscussion).toBe(false)
    const legacy = '{ "stages": { "skipDesign": true }, "custom": 1 }\n'
    writeFileSync(config, legacy)
    init(opts, cwd, root)
    expect(readFileSync(config, 'utf8')).toBe(legacy)
    expect(readConfig(cwd).stages).toEqual({ skipDesign: true, skipReview: false, multiAgentDiscussion: false })
    for (const router of ['AGENTS.md', '.claude/skills/_router/router.md']) {
      expect(readFileSync(join(cwd, router), 'utf8')).toContain(discussion)
    }
    for (const platform of ['.codex', '.claude']) {
      const skills = join(cwd, platform, 'skills')
      const entry = readFileSync(join(skills, discussion, 'SKILL.md'), 'utf8')
      expect(entry).toContain(`name: ${discussion}\n`)
      expect(readFileSync(join(skills, '01-need-explore/SKILL.md'), 'utf8')).toContain(discussion)
      mkdirSync(join(skills, 'multi-agent-discussion'))
      writeFileSync(join(skills, 'multi-agent-discussion/SKILL.md'), 'user skill')
    }
    remove(opts, cwd)
    for (const platform of ['.codex', '.claude']) {
      const skills = join(cwd, platform, 'skills')
      expect(existsSync(join(skills, discussion))).toBe(false)
      expect(readFileSync(join(skills, 'multi-agent-discussion/SKILL.md'), 'utf8')).toBe('user skill')
    }
    expect(readFileSync(config, 'utf8')).toBe(legacy)
  })
  it('claude 端：skills + hooks + settings + .flow-neo/config', () => {
    const done = init({ target: 'claude', scope: 'project' }, cwd, pluginRoot)
    expect(existsSync(join(cwd, '.claude/skills/_router/router.md'))).toBe(true)
    expect(existsSync(join(cwd, '.claude/flowneo/hooks/session-start.js'))).toBe(true)
    const settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.hooks.SessionStart).toBeDefined()
    expect(existsSync(join(cwd, '.flow-neo/config/plugin.config.json'))).toBe(true)
    expect(existsSync(join(cwd, '.codex'))).toBe(false)
    expect(done).toContain('claude skills')
    expect(done).toContain('claude hooks + settings')
    expect(done).toContain('.flow-neo/config')
  })
  it('codex 端：skills + AGENTS.md 标记段', () => {
    const done = init({ target: 'codex', scope: 'project' }, cwd, pluginRoot)
    expect(existsSync(join(cwd, '.codex/skills/_router/router.md'))).toBe(true)
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).toBe(`${SECTION}\n`)
    expect(existsSync(join(cwd, '.claude'))).toBe(false)
    expect(done).toContain('codex AGENTS.md 标记段')
  })
  it('all：双端齐装', () => {
    init({ target: 'all', scope: 'project' }, cwd, pluginRoot)
    expect(existsSync(join(cwd, '.claude/skills/_router/router.md'))).toBe(true)
    expect(existsSync(join(cwd, '.codex/skills/_router/router.md'))).toBe(true)
    expect(existsSync(join(cwd, '.claude/settings.json'))).toBe(true)
    expect(existsSync(join(cwd, 'AGENTS.md'))).toBe(true)
  })
  it('重复 init 幂等（AGENTS 段原位替换不增长、hooks 不叠加）', () => {
    writeFileSync(join(cwd, 'AGENTS.md'), '# 用户约定\n')
    init({ target: 'all', scope: 'project' }, cwd, pluginRoot)
    const agentsOnce = readFileSync(join(cwd, 'AGENTS.md'), 'utf8')
    init({ target: 'all', scope: 'project' }, cwd, pluginRoot)
    const settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.hooks.SessionStart).toHaveLength(1)
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).toBe(agentsOnce)
  })
})

describe('remove 端到端', () => {
  it('claude 端：只删 FlowNeo 技能目录，保留用户技能与目录', () => {
    init({ target: 'claude', scope: 'project' }, cwd, pluginRoot)
    mkdirSync(join(cwd, '.claude/skills/my-own-skill'), { recursive: true })
    writeFileSync(join(cwd, '.claude/skills/my-own-skill/SKILL.md'), '# mine')
    const done = remove({ target: 'claude', scope: 'project' }, cwd)
    expect(existsSync(join(cwd, '.claude/skills/my-own-skill/SKILL.md'))).toBe(true)
    expect(existsSync(join(cwd, '.claude/skills/01-need-explore'))).toBe(false)
    expect(existsSync(join(cwd, '.claude/skills/_router'))).toBe(false)
    expect(existsSync(join(cwd, '.claude/flowneo'))).toBe(false)
    expect(existsSync(join(cwd, '.claude/settings.json'))).toBe(true)
    const settings = JSON.parse(readFileSync(join(cwd, '.claude/settings.json'), 'utf8'))
    expect(settings.hooks.SessionStart).toBeUndefined()
    expect(done).toContain('claude hooks 注销')
  })
  it('codex 端：移除技能目录与 AGENTS.md 标记段（保留用户内容）', () => {
    init({ target: 'codex', scope: 'project' }, cwd, pluginRoot)
    writeFileSync(join(cwd, 'AGENTS.md'), `# 用户约定\n\n${SECTION}\n`)
    const done = remove({ target: 'codex', scope: 'project' }, cwd)
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).toBe('# 用户约定\n')
    expect(existsSync(join(cwd, '.codex/skills/_router'))).toBe(false)
    expect(existsSync(join(cwd, '.codex/skills'))).toBe(true)
    expect(done).toContain('codex AGENTS.md 标记段移除')
  })
  it('codex 端无标记段时 done 不含 AGENTS 项', () => {
    const done = remove({ target: 'codex', scope: 'project' }, cwd)
    expect(done).not.toContain('codex AGENTS.md 标记段移除')
  })
  it('all：init 后 remove 双端清理，.flow-neo/config 保留', () => {
    init({ target: 'all', scope: 'project' }, cwd, pluginRoot)
    remove({ target: 'all', scope: 'project' }, cwd)
    expect(existsSync(join(cwd, '.claude/skills/02-design-plan'))).toBe(false)
    expect(existsSync(join(cwd, '.codex/skills/03-task-execute'))).toBe(false)
    expect(existsSync(join(cwd, '.claude/flowneo'))).toBe(false)
    expect(readFileSync(join(cwd, 'AGENTS.md'), 'utf8')).toBe('\n')
    expect(existsSync(join(cwd, '.flow-neo/config/plugin.config.json'))).toBe(true)
  })
  it('remove 保留用户自有 hooks', () => {
    init({ target: 'claude', scope: 'project' }, cwd, pluginRoot)
    const file = join(cwd, '.claude/settings.json')
    const settings = JSON.parse(readFileSync(file, 'utf8'))
    settings.hooks.PreCompact = [{ hooks: [{ type: 'command', command: 'echo user' }] }]
    writeFileSync(file, JSON.stringify(settings, null, 2))
    remove({ target: 'claude', scope: 'project' }, cwd)
    const after = JSON.parse(readFileSync(file, 'utf8'))
    expect(after.hooks.PreCompact).toHaveLength(1)
    expect(after.hooks.SessionStart).toBeUndefined()
  })
})

describe('安装数据保护', () => {
  const both = { target: 'all', scope: 'project' } as const
  const claude = { target: 'claude', scope: 'project' } as const
  const codex = { target: 'codex', scope: 'project' } as const
  const skill = '.codex/skills/01-need-explore/SKILL.md'
  const settings = '.claude/settings.json'
  const hookFile = '.claude/flowneo/hooks/session-start.js'
  function put(path: string, content: string) {
    const file = join(cwd, path)
    mkdirSync(join(file, '..'), { recursive: true })
    writeFileSync(file, content)
  }
  const read = (path: string) => readFileSync(join(cwd, path), 'utf8')
  const exists = (path: string) => existsSync(join(cwd, path))

  it.each(['{"permissions":[],}', 'null', '[]', '{"hooks":false}', '{"hooks":{"SessionStart":{}}}'])(
    '配置损坏或结构无效时双端均不写入 %s', (raw) => {
      put(settings, raw)
      expect(() => init(both, cwd, pluginRoot)).toThrow(/settings.json/)
      expect(read(settings)).toBe(raw)
      expect(exists(hookFile)).toBe(false)
      expect(exists('AGENTS.md')).toBe(false)
      expect(exists('.flow-neo')).toBe(false)
    })

  it('第二端同名冲突时不写入第一端，也不覆盖原技能', () => {
    put(skill, 'my own skill')
    expect(() => init(both, cwd, pluginRoot)).toThrow(/01-need-explore/)
    expect(read(skill)).toBe('my own skill')
    expect(exists('.claude')).toBe(false)
    expect(exists('AGENTS.md')).toBe(false)
    remove(both, cwd)
    expect(read(skill)).toBe('my own skill')
  })

  it('同名未托管文件内容恰好相同时不会被认领', () => {
    put(skill, '# 01-need-explore')
    init(codex, cwd, pluginRoot)
    init(codex, cwd, pluginRoot)
    remove(codex, cwd)
    expect(read(skill)).toBe('# 01-need-explore')
  })

  it('升级托管文件，保护改动文件及托管目录内新增的自有文件', () => {
    init(both, cwd, pluginRoot)
    writeFileSync(join(pluginRoot, 'skills/01-need-explore/SKILL.md'), 'v2')
    init(both, cwd, pluginRoot)
    expect(read(skill)).toBe('v2')
    put(skill, 'local')
    put(hookFile, 'local hook')
    put('.claude/flowneo/hooks/note.txt', 'mine')
    put('.codex/skills/02-design-plan/note.txt', 'mine')
    expect(() => init(both, cwd, pluginRoot)).toThrow(/文件冲突/)
    expect(read(hookFile)).toBe('local hook')
    remove(claude, cwd)
    expect(exists('.codex/skills/03-task-execute/SKILL.md')).toBe(true)
    remove(both, cwd)
    remove(both, cwd)
    expect(read(skill)).toBe('local')
    expect(read(hookFile)).toBe('local hook')
    expect(read('.claude/flowneo/hooks/note.txt')).toBe('mine')
    expect(read('.codex/skills/02-design-plan/note.txt')).toBe('mine')
    expect(exists('.codex/skills/02-design-plan/SKILL.md')).toBe(false)
  })

  it('设置损坏时卸载不留下半卸载状态', () => {
    init(both, cwd, pluginRoot)
    put(settings, '{')
    expect(() => remove(both, cwd)).toThrow(/settings.json/)
    expect(exists(hookFile)).toBe(true)
    expect(exists(skill)).toBe(true)
    expect(read(settings)).toBe('{')
  })

  it('保留同组其他命令和 matcher，仅移除精确匹配的命令', () => {
    const user = { type: 'command', command: 'echo .claude/flowneo/hooks/session-start.js' }
    const own = { type: 'command', command: 'node ' + hookFile }
    put(settings, JSON.stringify({ hooks: { SessionStart: [{ matcher: 'resume', hooks: [own, user] }] } }))
    init(claude, cwd, pluginRoot)
    init(claude, cwd, pluginRoot)
    const hooks = JSON.parse(read(settings)).hooks
    expect(hooks.SessionStart).toHaveLength(2)
    expect(hooks.PostToolUse[0].matcher).toBeUndefined()
    expect(hooks.PreToolUse[0].hooks[0].command).toMatch(/pre-tool-use/)
    expect(hooks.SessionStart[1].matcher).toBe('startup|resume|clear|compact')
    remove(claude, cwd)
    expect(JSON.parse(read(settings)).hooks.SessionStart).toEqual([{ matcher: 'resume', hooks: [user] }])
  })

  it('迁移无清单但完整匹配的 v0.8.0 安装，不删除相邻用户文件', () => {
    copySkills(cwd, pluginRoot, 'codex')
    copySkills(cwd, pluginRoot, 'claude')
    copyHooks(cwd, pluginRoot)
    rmSync(join(cwd, '.claude/flowneo/hooks/package.json'))
    mergeHooksSettings(cwd)
    updateAgentsMd(cwd, pluginRoot)
    put('.claude/flowneo/keep', 'user')
    init(both, cwd, pluginRoot)
    expect(JSON.parse(read('.claude/flowneo/hooks/package.json')).type).toBe('module')
    remove(both, cwd)
    expect(exists(hookFile)).toBe(false)
    expect(exists(skill)).toBe(false)
    expect(read('.claude/flowneo/keep')).toBe('user')
  })

  it('安装及卸载均拒绝目录链接，链接外的文件保持不变', () => {
    mkdirSync(join(cwd, '.codex'))
    symlinkSync(join(pluginRoot, 'skills'), join(cwd, '.codex/skills'), 'dir')
    expect(() => init(both, cwd, pluginRoot)).toThrow(/链接/)
    expect(exists('.claude')).toBe(false)
    rmSync(join(cwd, '.codex/skills'))
    init(codex, cwd, pluginRoot)
    rmSync(join(cwd, '.codex/skills'), { recursive: true })
    symlinkSync(join(pluginRoot, 'skills'), join(cwd, '.codex/skills'), 'dir')
    expect(() => remove(codex, cwd)).toThrow(/链接/)
    expect(read(skill)).toBe('# 01-need-explore')
  })

  it('篡改清单不能将卸载范围扩大到其他文件', () => {
    init(codex, cwd, pluginRoot)
    const path = '.flow-neo/install/codex.json'
    const receipt = JSON.parse(read(path))
    receipt.files['.codex/skills/../../keep'] = receipt.files[skill]
    put('keep', read(skill))
    put(path, JSON.stringify(receipt))
    expect(() => remove(codex, cwd)).toThrow(/清单/)
    expect(read('keep')).toBe(read(skill))
  })

  it.each(['# 指令', '# 指令  \n\n', '# 指令\r\n', '  \n', ''])('安装升级卸载往返保留 AGENTS 原文 %j', (text) => {
    put('AGENTS.md', text)
    init(codex, cwd, pluginRoot)
    writeFileSync(join(pluginRoot, 'AGENTS-flowneo.md'), SECTION_V2)
    init(codex, cwd, pluginRoot)
    remove(codex, cwd)
    expect(read('AGENTS.md')).toBe(text)
    init(codex, cwd, pluginRoot)
    remove(codex, cwd)
    expect(read('AGENTS.md')).toBe(text)
  })

  it('保护已修改和残缺的 AGENTS 标记段', () => {
    put('AGENTS.md', MARK_BEGIN + '\nuser text')
    expect(() => init(both, cwd, pluginRoot)).toThrow(/标记/)
    expect(exists(settings)).toBe(false)
    put('AGENTS.md', SECTION.replace('v1', 'local'))
    expect(() => init(both, cwd, pluginRoot)).toThrow(/已修改/)
    expect(read('AGENTS.md')).toContain('local')
    put('AGENTS.md', '# User\n')
    init(both, cwd, pluginRoot)
    const changed = read('AGENTS.md').replace('v1', 'edited')
    put('AGENTS.md', changed)
    expect(() => init(both, cwd, pluginRoot)).toThrow(/已修改/)
    remove(both, cwd)
    expect(read('AGENTS.md')).toBe(changed)
  })

  it('未托管的同内容 AGENTS 段不会在升级或卸载时被覆盖', () => {
    const custom = '# 原文\n\n' + SECTION + '\n\n# 补充\n'
    put('AGENTS.md', custom)
    init(codex, cwd, pluginRoot)
    init(codex, cwd, pluginRoot)
    writeFileSync(join(pluginRoot, 'AGENTS-flowneo.md'), SECTION_V2)
    expect(() => init(codex, cwd, pluginRoot)).toThrow(/已修改/)
    remove(codex, cwd)
    expect(read('AGENTS.md')).toBe(custom)
  })

  it.each(['\n', '\r\n'])('卸载时保留用户在标记段前后写入的空行 %j', (eol) => {
    const head = '# 正文' + eol.repeat(3)
    const tail = eol + '# 追加说明' + eol
    put('AGENTS.md', head)
    init(codex, cwd, pluginRoot)
    put('AGENTS.md', read('AGENTS.md') + tail)
    remove(codex, cwd)
    expect(read('AGENTS.md')).toBe(head + tail)
  })

  it('写入中途发现并发编辑时保留编辑，回滚已写文件', () => {
    put('earlier', 'original')
    put('conflict', 'before')
    const plan = new InstallPlan(cwd)
    plan.set('earlier', 'changed')
    plan.set('new', 'created')
    plan.read('conflict')
    put('conflict', 'user edit')
    plan.set('conflict', 'override')
    expect(() => plan.apply()).toThrow(/已变化/)
    expect(read('earlier')).toBe('original')
    expect(exists('new')).toBe(false)
    expect(read('conflict')).toBe('user edit')
  })

  it('清单中混入合法路径的第三方技能时拒绝卸载', () => {
    init(codex, cwd, pluginRoot)
    const path = '.flow-neo/install/codex.json'
    const other = '.codex/skills/extra/SKILL.md'
    const receipt = JSON.parse(read(path))
    receipt.files[other] = receipt.files[skill]
    put(other, read(skill))
    put(path, JSON.stringify(receipt))
    expect(() => remove(codex, cwd)).toThrow(/清单/)
    expect(read(other)).toBe(read(skill))
  })
})

describe('双端 Hook 与共用 CLI 的所有权', () => {
  it('重复注册与分端卸载保留第三方 Codex Hook 和共用 CLI', () => {
    mkdirSync(join(cwd,'.codex'),{recursive:true})
    const file=join(cwd,'.codex/hooks.json')
    const custom={type:'command',command:'echo keep'}
    writeFileSync(file,JSON.stringify({hooks:{PreToolUse:[{hooks:[custom]}]}}))
    for (const target of ['codex','claude','codex'] as const) init({target,scope:'project'},cwd,pluginRoot)
    expect(JSON.parse(readFileSync(file,'utf8')).hooks.PreToolUse).toHaveLength(2)
    remove({target:'codex',scope:'project'},cwd)
    expect(JSON.parse(readFileSync(file,'utf8')).hooks).toEqual({PreToolUse:[{hooks:[custom]}]})
    const runtime=join(cwd,'.flow-neo/runtime/flowneo.mjs')
    expect(existsSync(runtime)).toBe(true)
    writeFileSync(runtime,'local')
    expect(() => init({target:'claude',scope:'project'},cwd,pluginRoot)).toThrow('冲突')
    remove({target:'claude',scope:'project'},cwd)
    expect(readFileSync(runtime,'utf8')).toBe('local')
  })
})
