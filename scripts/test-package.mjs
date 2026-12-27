import { verifyPackage } from './verify-dist.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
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

// 在独立项目中用旧包创建真实的主状态、设计快照和批次，升级前后逐字核对。
function oldWorkflows(dir, old, version) {
  const file = (path) => join(dir, path)
  const cli = (...args) => JSON.parse(run(dir, bin, args))
  if (version === '0.8.1') {
    const base = '.flow-neo/tasks/classic/'
    const status = 'task: classic\nslug: classic\nstage: 3\nartifacts: []\nupdated: 2026-01-01\n'
    put(file(base + 'status.md'), status)
    put(file(base + '01-need-explore.md'), 'original')
    put(file(base + '03-task-record.md'), 'legacy')
    return () => {
      const preview = cli('task', 'migrate', 'classic')
      assert.equal(read(file(base + 'status.md')), status)
      const state = cli('task', 'migrate', 'classic', '--apply', preview.token)
      assert.equal(state.state, 'draft')
      assert.ok(!state.decision)
      assert.equal(read(file(base + state.legacy.backup + '/03-task-record.md')), 'legacy')
    }
  }
  if (!['0.9.0', '0.9.1', '0.9.2', '0.9.3', '0.9.4', '0.9.5', '0.9.6', '0.9.7', '0.9.8', '0.9.9'].includes(version)) return () => {}
  const sections = (titles) => titles.map((s) => '## ' + s + '\nA1 文件变更检查\n').join('\n')
  const data = (value) => '\n~~~flowneo\n' + JSON.stringify(value) + '\n~~~\n'
  const samples = []
  const tasks = ['running', 'sealed', 'paused', 'approved', 'retained']
  const recent = ['0.9.5', '0.9.6', '0.9.7', '0.9.8', '0.9.9'].includes(version)
  if (version === '0.9.4' || recent) tasks.push('queued', 'review-again')
  for (const name of tasks) {
    const base = '.flow-neo/tasks/' + name + '/'
    const call = (group, action) =>
      JSON.parse(run(dir, join(old, 'node_modules/.bin/flowneo'), [group, action, name, '--session', name]))
    call('task', 'new')
    put(
      file(base + '01-need-explore.md'),
      sections([
        '用户原始需求',
        '核心开发目标',
        '需求边界与不做事项',
        '运行环境与兼容要求',
        '验收标准',
        '待确认问题与结论',
      ]),
    )
    call('task', 'finish')
    const plan = { tasks: [{ id: 'T1', needs: [], checks: ['A1'] }], scope: [name + '.txt'], questions: [] }
    put(
      file(base + '02-design-plan.md'),
      sections(['一、需求规格', '二、功能设计', '三、架构/数据设计', '四、任务拆解']) + data(plan),
    )
    const pending = call('design', 'submit')
    run(dir, process.execPath, [file('.claude/flowneo/hooks/user-prompt-submit.js')], {
      input: JSON.stringify({
        session_id: name,
        turn_id: 'fixture',
        prompt: (name === 'approved' ? '批准 ' : '批准并开工 ') + pending.requestId,
      }),
    })
    const state = call('task', 'status')
    assert.equal(state.state, name === 'approved' ? 'approved' : 'implementing')
    if (name !== 'approved') put(file(name + '.txt'), 'prior work')
    if (name === 'paused') call('task', 'pause')
    if (name === 'sealed' || name === 'retained') {
      put(
        file(base + '03-task-record.md'),
        '## 自测结果\n检查通过\n' +
          data({ runId: state.runId, tasks: ['T1'], tests: 'fixture', passed: true, changed: [name + '.txt'] }),
      )
      call('task', 'finish')
      put(
        file(base + '04-code-review.md'),
        sections(['审查范围', '审查结果', '设计一致性比对']).replace('## 审查结果', '## 审查结果\n结论：通过') +
          '\nrunId: ' +
          state.runId,
      )
      call('review', 'pass')
      put(
        file(base + '05-archive-summary.md'),
        sections(['功能总结', '变更文件清单', '核心实现复盘', '遗留问题与迭代建议', '工件索引']) +
          (version !== '0.9.0' ? data({ runId: state.runId, changed: [name + '.txt'] }) : ''),
      )
      const delivered = call('task', 'finish')
      assert.equal(delivered.state, 'archive_pending')
      if (name === 'retained')
        run(dir, process.execPath, [file('.claude/flowneo/hooks/user-prompt-submit.js')], {
          input: JSON.stringify({ session_id: name, turn_id: 'keep', prompt: '保留 ' + delivered.requestId }),
        })
    }
    if (name === 'queued' || name === 'review-again') {
      const lock = file('.flow-neo/runtime/task-' + name + '.lock')
      if (name === 'queued') put(lock, JSON.stringify({ pid: process.pid }))
      try {
        const result = run(dir, process.execPath, [file('.claude/flowneo/hooks/user-prompt-submit.js')], {
          input: JSON.stringify({
            session_id: name, turn_id: 'before-upgrade',
            prompt: name === 'queued' ? '请先不要修改任何文件' : '先给我看完整方案，确认后再开发',
          }),
        })
        assert.match(result, name === 'queued' ? /已登记停写/ : /已停写/)
      } finally {
        if (name === 'queued') rmSync(lock)
      }
    }
    samples.push({
      name,
      base,
      raw: read(file(base + 'workflow.json')),
      plan: read(file(base + 'revisions/R1/manifest.json')),
    })
  }
  return () => {
    for (const { name, base, raw, plan } of samples) {
      if (name === 'queued' || name === 'review-again') {
        const before = cli('task', 'status', name, '--session', name, '--read-only')
        assert.equal(before.refreshRequired, name === 'queued' || version === '0.9.4')
        if (recent) {
          const same = version === json(join(installed, 'package.json')).version
          assert.equal(before.inputEvidence.status, same ? 'observed' : 'historical')
          assert.equal(before.channels.hostInput, same)
          assert.equal(before.bindingStatus, 'matched')
        }
        assert.equal(before.effectiveStopLevel, name === 'queued' ? 'all-files' : 'design')
        assert.equal(read(file(base + 'workflow.json')), raw)
      }
      const state = cli('task', 'status', name, '--session', name)
      const after = read(file(base + 'workflow.json'))
      const previousState = JSON.parse(raw)
      assert.notEqual(state.requestId, previousState.pause?.id ?? previousState.design?.requestId)
      assert.equal(state.verificationScope, 'content-only')
      assert.equal(state.runId, previousState.execution?.runId)
      assert.deepEqual(state.decision, previousState.decision)
      if (name === 'queued' || name === 'review-again') {
        assert.equal(state.canImplement, false)
        assert.equal(state.seq, previousState.seq + (recent && name === 'review-again' ? 0 : 1))
        assert.equal(read(file(base + 'revisions/R1/manifest.json')), plan)
        assert.equal(state.stopLevel, name === 'queued' ? 'all-files' : 'design')
        if (name === 'review-again') assert.equal(state.designReview.minimumRevision, 2)
        run(dir, process.execPath, [file('.claude/flowneo/hooks/user-prompt-submit.js')], {
          input: JSON.stringify({
            session_id: name, turn_id: 'before-upgrade',
            prompt: name === 'queued' ? '请先不要修改任何文件' : '先给我看完整方案，确认后再开发',
          }),
        })
        assert.equal(cli('task', 'status', name, '--session', name).seq, state.seq)
        assert.equal(read(file(base + 'workflow.json')), after)
        continue
      }
      if (version === '0.9.0' && name === 'paused') {
        // 0.9.0 尚无暂停编号。首次查询补发编号，原有事件和实施依据必须保留。
        const previous = JSON.parse(raw)
        const updated = JSON.parse(after)
        assert.equal(previous.pause, undefined)
        assert.equal(updated.seq, previous.seq + 1)
        assert.equal(updated.log.pop().event, 'checkpoint')
        assert.deepEqual(updated.log, previous.log)
        assert.deepEqual(updated.execution, previous.execution)
        assert.deepEqual(updated.decision, previous.decision)
        assert.equal(cli('task', 'status', name, '--session', name).pause.id, state.pause.id)
        assert.equal(read(file(base + 'workflow.json')), after)
      } else assert.equal(after, raw)
      assert.equal(read(file(base + 'revisions/R1/manifest.json')), plan)
      assert.equal(state.taskId, JSON.parse(raw).taskId)
      if (['approved', 'paused', 'retained'].includes(name)) {
        assert.equal(state.state, name === 'paused' ? 'implementing' : name)
        assert.equal(state.canImplement, false)
        if (name === 'paused') assert.ok(state.pause.id)
      } else if (name === 'running') {
        assert.deepEqual(state.changes.cumulative, ['running.txt'])
        const args = ['task', 'pause', name, '--session', name, '--action-id', 'upgrade']
        const paused = cli(...args)
        assert.ok(paused.pause.id)
        assert.equal(cli(...args).seq, paused.seq)
        assert.equal(read(file('running.txt')), 'prior work')
      } else {
        const text = read(file(base + '05-archive-summary.md'))
        put(file('sealed.txt'), 'later work')
        run(dir, process.execPath, [file('.claude/flowneo/hooks/user-prompt-submit.js')], {
          input: JSON.stringify({ session_id: name, turn_id: 'archive-test', prompt: '归档 ' + state.requestId }),
        })
        assert.ok(!existsSync(file(base)))
        assert.equal(read(file('sealed.txt')), 'later work')
        const folder = readdirSync(file('.flow-neo/history')).find((name) => name.endsWith('-sealed'))
        assert.equal(read(file('.flow-neo/history/' + folder + '/05-archive-summary.md')), text)
      }
    }
  }
}

// 发版时可显式提供可信的旧版 tgz。旧版仅用来初始化临时项目，绝不运行旧评分器。
function checkUpgrade(archive, index) {
  assert.ok(archive.endsWith('.tgz') && existsSync(archive))
  const old = join(temp, 'old-' + index)
  const dir = join(temp, 'upgrade-' + index)
  const file = (path) => join(dir, path)
  install(old, resolve(archive))
  put(file('AGENTS.md'), '# 用户约定\n')
  run(dir, join(old, 'node_modules/.bin/flowneo'), ['init', '--all'])
  const config = file('.flow-neo/config/plugin.config.json')
  const skill = file('.codex/skills/02-design-plan/SKILL.md')
  const hook = file('.claude/flowneo/hooks/user-prompt-submit.js')
  const note = file('.codex/skills/02-design-plan/notes.md')
  put(note, '本地笔记')
  put(config, '{"custom":true}')
  const version = json(join(old, 'node_modules/flowneo/package.json')).version
  const validateUpgrade = oldWorkflows(dir, old, version)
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
  if (version === '0.8.1') {
    run(dir, bin, ['init', '--claude'])
    const mixed = JSON.parse(run(dir, bin, ['doctor']))
    assert.ok(mixed.issues.some((s) => s.includes('0.8.1')))
  }
  run(dir, bin, ['init'])
  run(dir, bin, ['init'])
  assert.equal(read(skill), read(join(installed, 'skills/02-design-plan/SKILL.md')))
  assert.equal(read(hook), read(join(installed, 'dist/hooks/user-prompt-submit.js')))
  assert.deepEqual(JSON.parse(run(dir, bin, ['doctor'])).issues, [])
  validateUpgrade()
  run(dir, bin, ['remove'])
  assert.ok(!existsSync(skill) && !existsSync(hook))
  assert.equal(read(note), '本地笔记')
  assert.equal(read(config), '{"custom":true}')
  assert.equal(read(file('AGENTS.md')), '# 用户约定\n')
  console.log(version, version === json(join(installed, 'package.json')).version ? '同版本重装与冲突保护通过' : '历史版本升级和冲突保护通过')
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
  assert.deepEqual(JSON.parse(cli('doctor')).issues,[])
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
  assert.deepEqual(JSON.parse(cli('doctor')).installed,['claude'])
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
  const home = join(temp, 'bench-home')
  mkdirSync(home)
  const bench = (...args) => run(tools, process.execPath, [join(installed, 'dist/bench.js'), ...args], {
    env: { ...env, HOME: home, USERPROFILE: home, PATH: mock, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
    timeout: 120_000,
  })
  assert.throws(() => bench('--report', '--stamp', '..'), /--stamp/)
  assert.throws(() => bench('--rescore', '--stamp'), /--stamp/)
  assert.throws(() => bench('--run', '--task', 'fix-offbyone'), /未知或重复参数/)
  assert.throws(() => bench('--run', '--workers', '0'), /正整数/)
  const stamp = ['--stamp', 'offline']
  const batch = join(home, '.flowneo/benchmarks/runs/offline')
  const result = arm => join(batch, 'fix-offbyone', arm + '-1/result.json')
  assert.throws(() => bench('--run', ...stamp, '--model', 'mock', '--tasks', 'fix-offbyone',
    '--arms', 'baseline,verbal', '--runs', '1', '--workers', '2'), e => {
    if (e.status !== 1 || !e.stdout.includes('ok 1 / 共 2')) throw e
    assert.ok(e.stdout.includes(batch))
    return true
  })
  assert.ok(existsSync(join(batch, 'fix-offbyone/baseline-1/workspace/.git')))
  assert.equal(json(result('baseline')).hiddenHits, 3)
  const failed = read(result('verbal'))
  assert.equal(JSON.parse(failed).status, 'error')
  assert.throws(() => bench('--run', ...stamp, '--model', 'other'), /--model 不一致/)
  assert.match(bench('--rescore', ...stamp), /重算 1 格，保留失败记录 1 格/)
  assert.equal(read(result('verbal')), failed)
  bench('--report', ...stamp)
  assert.ok(existsSync(join(installed, 'benchmarks/results/offline-bench.md')))
  assert.ok(!existsSync(join(installed, 'benchmarks/runs')))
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
  verifyPackage(installed, pack.files.map(f => f.path))
  assert.equal(json(join(installed, 'package.json')).version, json(join(root, 'package.json')).version)
  for (const type of ['no-package', 'commonjs', 'module']) checkProject(type)
  process.argv.slice(2).forEach(checkUpgrade)
  checkBench()
  console.log(pack.filename, process.version, 'npm 安装验收通过')
} finally {
  rmSync(temp, { recursive: true, force: true })
}
