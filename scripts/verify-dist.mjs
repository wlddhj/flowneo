import { execFileSync } from 'node:child_process'
import { lstatSync, readdirSync } from 'node:fs'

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
function compare(label, files) {
  const missing = expected.filter((path) => !files.includes(path))
  const extra = files.filter((path) => !expected.includes(path))
  if (missing.length || extra.length) throw Error(label + ' 清单异常 ' + JSON.stringify({ missing, extra }))
}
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
const extra = paths.filter((path) => !tracked.has(path))
if (extra.length) throw Error('未跟踪的打包文件 ' + extra.join(', '))
console.log('构建、Git 与 npm 清单通过，共 ' + expected.length + ' 个构建文件，' + paths.length + ' 个打包文件')
