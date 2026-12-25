import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const temp = mkdtempSync(join(tmpdir(), 'flowneo package-'))
const tools = join(temp, 'tools')
const installed = join(tools, 'node_modules/flowneo')
const bin = join(tools, 'node_modules/.bin/flowneo')
const env = { ...process.env }
delete env.CLAUDE_PLUGIN_ROOT
delete env.NODE_OPTIONS
const run = (cwd, cmd, args, options) =>
  execFileSync(cmd, args, { cwd, env, encoding: 'utf8', stdio: 'pipe', timeout: 60_000, ...options })
const read = path => readFileSync(path, 'utf8')
const json = path => JSON.parse(read(path))
function put(file, data) {
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, data)
}

function install(dir, archive) {
  put(join(dir, 'package.json'), '{"private":true}')
  run(dir, 'npm', ['install', '--offline', '--ignore-scripts', '--no-save', '--no-audit', '--no-fund', '--package-lock=false', archive])
}

// 发版时可显式提供可信的旧版 tgz。旧版仅用来初始化临时项目，绝不运行旧评分器。
function checkUpgrade(archive, index) {
  assert.ok(archive.endsWith('.tgz') && existsSync(archive))
  const old = join(temp, 'old-' + index)
  const dir = join(temp, 'upgrade-' + index)
  const file = path => join(dir, path)
  install(old, resolve(archive))
  put(file('AGENTS.md'), '# 用户约定\n')
  run(dir, join(old, 'node_modules/.bin/flowneo'), ['init', '--all'])
  const config = file('.flow-neo/config/plugin.config.json')
  const skill = file('.codex/skills/02-design-plan/SKILL.md')
  const hook = file('.claude/flowneo/hooks/user-prompt-submit.js')
  const note = file('.codex/skills/02-design-plan/notes.md')
  put(note, '本地笔记')
  put(config, '{"custom":true}')
  const original = read(skill)
  const oldHook = read(hook)
  const receipt = file('.flow-neo/install/claude.json')
  const beforeReceipt = existsSync(receipt) ? read(receipt) : null
  put(skill, original + '\nlocal')
  assert.throws(() => run(dir, bin, ['init']), /已修改|文件冲突/)
  assert.equal(read(skill), original + '\nlocal')
  assert.equal(read(hook), oldHook)
  assert.equal(existsSync(receipt) ? read(receipt) : null, beforeReceipt)
  put(skill, original)
  run(dir, bin, ['init'])
  run(dir, bin, ['init'])
  assert.equal(read(skill), read(join(installed, 'skills/02-design-plan/SKILL.md')))
  assert.equal(read(hook), read(join(installed, 'dist/hooks/user-prompt-submit.js')))
  run(dir, bin, ['remove'])
  assert.ok(!existsSync(skill) && !existsSync(hook))
  assert.equal(read(note), '本地笔记')
  assert.equal(read(config), '{"custom":true}')
  assert.equal(read(file('AGENTS.md')), '# 用户约定\n')
  console.log(json(join(old, 'node_modules/flowneo/package.json')).version, '历史版本升级和冲突保护通过')
}

function checkProject(type) {
  const dir = join(temp, type)
  const file = path => join(dir, path)
  const cli = (...args) => run(dir, bin, args)
  if (type !== 'no-package') put(file('package.json'), JSON.stringify({ type }))
  const userSettings = { permissions: { allow: [] }, hooks: { SessionStart: [
    { hooks: [{ type: 'command', command: 'echo custom' }] },
  ] } }
  const original = '项目约定\r\n'
  put(file('AGENTS.md'), original)
  put(file('.claude/settings.json'), JSON.stringify(userSettings))
  put(file('.codex/skills/own/SKILL.md'), 'custom')
  assert.throws(() => cli('init', '--user'), /--user/)
  assert.throws(() => cli('init', '--codex', '--claude'), /请选择|请只选择/)
  assert.equal(existsSync(file('.flow-neo')), false)
  cli('init', '--all', '--project')
  for (const target of ['claude', 'codex']) {
    assert.equal(json(file('.flow-neo/install/' + target + '.json')).version, json(join(installed, 'package.json')).version)
  }
  const config = file('.flow-neo/config/plugin.config.json')
  assert.ok(json(config).reminders.perTurn)
  put(config, '{"reminders":{"perTurn":true},"custom":"preserve"}')
  cli('init')
  assert.match(cli('lint'), /通过/)
  assert.throws(() => cli('remove', '--user'), /--user/)
  assert.throws(() => cli('remove', '--cluade'), /--cluade/)
  assert.throws(() => cli('remove', ''), /不支持参数/)
  assert.equal(read(file('AGENTS.md')).split('<!-- FLOWNEO:BEGIN -->').length, 2)
  assert.equal(json(file('.claude/flowneo/hooks/package.json')).type, 'module')
  put(file('.flow-neo/tasks/demo/status.md'), 'task: 演示\nstage: 2\n')
  put(file('.flow-neo/sessions/test-session.md'), 'task: demo\n')
  const artifact = file('.flow-neo/tasks/demo/01-need-explore.md')
  put(artifact, '# 未完成\n')
  const input = JSON.stringify({ session_id: 'test-session', tool_name: 'Write', tool_input: { file_path: artifact } })
  const router = read(join(installed, 'skills/_router/router.md'))
  assert.ok(router.trim())
  assert.equal(read(file('.codex/skills/_router/router.md')), router)
  const hooks = json(file('.claude/settings.json')).hooks
  const definitions = json(join(installed, 'hooks/hooks.json')).hooks
  const validate = (event, output) => {
    const { hookEventName, additionalContext } = JSON.parse(output).hookSpecificOutput
    assert.equal(hookEventName, event)
    if (event === 'SessionStart') {
      assert.ok(additionalContext.includes(router))
      assert.match(additionalContext, /bound: demo/)
    } else if (event === 'UserPromptSubmit') assert.match(additionalContext, /当前阶段 2/)
    else assert.match(additionalContext, /缺失章节/)
  }
  for (const event of ['SessionStart', 'UserPromptSubmit', 'PostToolUse']) {
    const entries = hooks[event].filter(e => e.hooks.some(h => h.command.startsWith('node ')))
    assert.equal(entries.length, 1)
    assert.equal(entries[0].matcher, definitions[event][0].matcher)
    const [cmd, script] = entries[0].hooks[0].command.split(' ')
    assert.equal(cmd, 'node')
    assert.match(script, /^\.claude\/flowneo\/hooks\/[a-z-]+\.js$/)
    validate(event, run(dir, cmd, [script], { input }))
    const command = definitions[event][0].hooks[0].command
    const pluginScript = command.match(/^node "\$\{CLAUDE_PLUGIN_ROOT\}\/(dist\/hooks\/[a-z-]+\.js)"$/)?.[1]
    assert.ok(pluginScript)
    validate(event, run(dir, cmd, [join(installed, pluginScript)], { input, env: { ...env, CLAUDE_PLUGIN_ROOT: installed } }))
  }
  const runtime = file('.flow-neo/runtime/flowneo.mjs')
  const task = JSON.parse(run(dir, process.execPath, [runtime, 'task', 'new', 'guard-check', '--session', 'guard-sid']))
  assert.equal(task.state, 'exploring')
  for (const platform of ['claude', 'codex']) {
    const settings = platform === 'claude' ? hooks : json(file('.codex/hooks.json')).hooks
    const cmd = settings.PreToolUse[0].hooks[0].command
    assert.equal(cmd, 'node .' + platform + '/flowneo/hooks/pre-tool-use.js')
    const sid = 'probe-' + platform
    cli('task', 'new', sid, '--session', sid)
    const event = { session_id:sid, tool_use_id:'call1', tool_name:'Write', tool_input:{file_path:'business.js'} }
    const hook = (script, data) => run(dir, process.execPath, [script], {input:JSON.stringify(data)})
    assert.equal(JSON.parse(hook(cmd.slice(5), event)).hookSpecificOutput.permissionDecision,'deny')
    event.tool_input.file_path = '.flow-neo/tasks/' + sid + '/01-need-explore.md'
    assert.equal(hook(cmd.slice(5), event),'')
    const plugin = join(installed,'dist/hooks/pre-tool-use.js')
    const response = hook(plugin, {...event,session_id:'guard-sid',tool_input:{file_path:'business.js'}})
    assert.equal(JSON.parse(response).hookSpecificOutput.permissionDecision,'deny')
  }
  cli('remove', '--codex')
  assert.equal(json(file('.codex/hooks.json')).hooks.PreToolUse,undefined)
  assert.ok(existsSync(runtime))
  assert.equal(read(file('AGENTS.md')), original)
  assert.equal(read(file('.codex/skills/own/SKILL.md')), 'custom')
  assert.ok(!existsSync(file('.codex/skills/_router/router.md')))
  assert.ok(existsSync(file('.claude/flowneo/hooks/session-start.js')))
  cli('remove', '--claude')
  cli('remove', '--all')
  assert.deepEqual(json(file('.claude/settings.json')), userSettings)
  assert.ok(!existsSync(file('.claude/flowneo/hooks')))
  assert.ok(!existsSync(runtime))
  assert.equal(json(config).custom, 'preserve')
  assert.equal(read(artifact), '# 未完成\n')
  put(file('.claude/settings.json'), '{broken')
  assert.throws(() => cli('init'), /JSON 解析失败/)
  assert.equal(read(file('.claude/settings.json')), '{broken')
  assert.ok(!existsSync(file('.codex/skills/_router/router.md')))
  console.log(type, '安装、重复安装、lint、双端 4 个项目 Hook、4 个插件 Hook 和卸载通过')
}

// 在安装包副本中验证 --run 的失败退出码、逐格数据、重算和报告。
// PATH 只含临时替身和必要的本地工具，无法回退到用户机器上的 claude。
function checkBench() {
  const mock = join(temp, 'mock')
  mkdirSync(mock)
  symlinkSync(process.execPath, join(mock, 'node'))
  for (const tool of ['git', 'grep']) {
    const path = run(temp, '/bin/sh', ['-c', 'command -v ' + tool]).trim()
    symlinkSync(path, join(mock, tool))
  }
  const cli = join(mock, 'claude')
  put(cli, `#!/usr/bin/env node
const fs = require('node:fs')
const path = 'lib/pager.js'
fs.writeFileSync(path, fs.readFileSync(path, 'utf8').replace('size - 1)', 'size)'))
console.log(JSON.stringify({type:'system', subtype:'init', session_id:'id', model:'mock'}))
console.log(JSON.stringify({type:'result', subtype:'success', is_error:false, total_cost_usd:0.1}))
if (process.argv.includes('--append-system-prompt')) process.exitCode = 7
`)
  chmodSync(cli, 0o755)
  const bench = (...args) => run(tools, process.execPath, [join(installed, 'dist/bench.js'), ...args], {
    env: { ...env, PATH: mock, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    timeout: 120_000,
  })
  assert.throws(() => bench('--report', '--stamp', '..'), /--stamp/)
  assert.throws(() => bench('--rescore', '--stamp'), /--stamp/)
  assert.throws(() => bench('--run', '--task', 'fix-offbyone'), /未知或重复参数/)
  assert.throws(() => bench('--run', '--workers', '0'), /正整数/)
  const stamp = ['--stamp', 'offline']
  const batch = join(installed, 'benchmarks/runs/offline')
  const result = arm => join(batch, 'fix-offbyone', arm + '-1/result.json')
  assert.throws(() => bench('--run', ...stamp, '--model', 'mock', '--tasks', 'fix-offbyone',
    '--arms', 'baseline,verbal', '--runs', '1', '--workers', '2'), e => {
    if (e.status !== 1 || !e.stdout.includes('ok 1 / 共 2')) throw e
    return true
  })
  assert.equal(json(result('baseline')).hiddenHits, 3)
  const failed = read(result('verbal'))
  assert.equal(JSON.parse(failed).status, 'error')
  assert.throws(() => bench('--run', ...stamp, '--model', 'other'), /--model 不一致/)
  assert.match(bench('--rescore', ...stamp), /重算 1 格，保留失败记录 1 格/)
  assert.equal(read(result('verbal')), failed)
  bench('--report', ...stamp)
  const summary = json(join(batch, 'summary.json'))
  assert.equal(summary.ok, 1)
  assert.equal(summary.error, 1)
  assert.equal(summary.costs.length, 1)
  const meta = join(batch, 'fix-offbyone/baseline-1/meta.json')
  put(meta, JSON.stringify({ ...json(meta), taskRevision: 'old' }))
  assert.throws(() => bench('--run', ...stamp, '--model', 'mock'), /任务定义已变更/)
  console.log('离线基准 CLI 运行、失败退出、重算与报告通过')
}

try {
  const [pack] = JSON.parse(run(root, 'npm', ['pack', '--offline', '--ignore-scripts', '--json', '--pack-destination', temp]))
  install(tools, join(temp, pack.filename))
  assert.equal(json(join(installed, 'package.json')).version, json(join(root, 'package.json')).version)
  for (const type of ['no-package', 'commonjs', 'module']) checkProject(type)
  process.argv.slice(2).forEach(checkUpgrade)
  checkBench()
  console.log(pack.filename, process.version, 'npm 安装验收通过')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
