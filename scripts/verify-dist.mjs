import { execFileSync } from 'node:child_process'
import { lstatSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const expected = [
  'dist/bench.js',
  'dist/cli.js',
  ...['pre-tool-use', 'post-tool-use', 'session-start', 'user-prompt-submit'].map(
    (name) => 'dist/hooks/' + name + '.js',
  ),
]
function collect(path) {
  if (!lstatSync(path).isDirectory()) throw Error('构建目录类型异常 ' + path)
  return readdirSync(path, { withFileTypes: true }).flatMap((entry) => {
    const file = path + '/' + entry.name
    if (entry.isDirectory()) return collect(file)
    if (!entry.isFile()) throw Error('构建产物类型异常 ' + file)
    return [file]
  })
}
function compare(label, files, required = expected) {
  const missing = required.filter((path) => !files.includes(path))
  const extra = files.filter((path) => !required.includes(path))
  if (missing.length || extra.length) throw Error(label + ' 清单异常 ' + JSON.stringify({ missing, extra }))
}
// 独立于 package.json 的 files，避免漏掉整个资源目录时检查仍然通过。
const resources = [
  ...expected,
  'package.json',
  'LICENSE',
  'README.md',
  'AGENTS-flowneo.md',
  'config/plugin.config.json',
  'hooks/hooks.json',
  '.codex-plugin/plugin.json',
  '.claude-plugin/plugin.json',
  '.claude-plugin/marketplace.json',
  'skills/_router/router.md',
  ...[
    '01-need-explore',
    '02-design-plan',
    '03-task-execute',
    '04-code-review',
    '05-git-archive',
    'flowneo-multi-agent-discussion',
  ].map((name) => 'skills/' + name + '/SKILL.md'),
]
export function verifyPackage(root, paths) {
  compare('npm 资源', paths, resources)
  for (const path of resources) {
    const parts = path.split('/')
    let current = root
    for (const [i, part] of parts.entries()) {
      current = join(current, part)
      const info = lstatSync(current)
      if (!(i === parts.length - 1 ? info.isFile() : info.isDirectory())) throw Error('资源类型异常 ' + path)
    }
  }
  const read = (path) => JSON.parse(readFileSync(join(root, path), 'utf8'))
  const check = (value, path) => {
    if (!value) throw Error('入口引用异常 ' + path)
  }
  check(read('package.json').bin?.flowneo === 'dist/cli.js', 'package.json')
  const codex = read('.codex-plugin/plugin.json')
  check(
    codex.hooks === './hooks/hooks.json' && codex.skills === './skills/' && codex.name === 'flowneo',
    '.codex-plugin/plugin.json',
  )
  check(read('.claude-plugin/plugin.json').name === 'flowneo', '.claude-plugin/plugin.json')
  const plugin = read('.claude-plugin/marketplace.json').plugins?.find((p) => p.name === 'flowneo')
  check(plugin?.source === './', '.claude-plugin/marketplace.json')
  read('config/plugin.config.json')
  const hooks = read('hooks/hooks.json').hooks
  const entries = {
    SessionStart: 'session-start',
    UserPromptSubmit: 'user-prompt-submit',
    PreToolUse: 'pre-tool-use',
    PostToolUse: 'post-tool-use',
  }
  compare('hooks/hooks.json', Object.keys(hooks), Object.keys(entries))
  for (const [event, file] of Object.entries(entries)) {
    const groups = hooks[event]
    const entry = groups?.[0]?.hooks?.[0]
    check(
      groups?.length === 1 &&
        groups[0].hooks?.length === 1 &&
        entry?.type === 'command' &&
        entry.async === false &&
        entry.command === 'node "${CLAUDE_PLUGIN_ROOT}/dist/hooks/' + file + '.js"',
      'hooks/hooks.json ' + event,
    )
  }
}
if (resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const tracked = new Set(execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' }).split('\0').filter(Boolean))
  const dist = (path) => path.startsWith('dist/')
  compare('dist', collect('dist'))
  compare('Git', [...tracked].filter(dist))
  const npm = process.env.npm_execpath
  const args = ['pack', '--dry-run', '--ignore-scripts', '--json']
  const [pack] = JSON.parse(
    execFileSync(npm ? process.execPath : 'npm', npm ? [npm, ...args] : args, { encoding: 'utf8' }),
  )
  const paths = pack.files.map((f) => f.path)
  compare('npm', paths.filter(dist))
  verifyPackage('.', paths)
  const extra = paths.filter((path) => !tracked.has(path))
  if (extra.length) throw Error('未跟踪的打包文件 ' + extra.join(', '))
  console.log('构建、Git 与 npm 清单通过，共 ' + expected.length + ' 个构建文件，' + paths.length + ' 个打包文件')
}
