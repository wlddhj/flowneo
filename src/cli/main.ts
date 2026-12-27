import { runWorkflow } from './workflow.ts'
import { fileURLToPath } from 'node:url'
import { lintAll, lintManifestUris } from '../lib/lint.ts'
import { init, remove, type InitOpts } from '../lib/installer.ts'
import { readConfig } from '../lib/config.ts'

const command = process.argv[2]
const args = process.argv.slice(3)
// 产物 dist/cli.js 位于仓库根下一级，故回退一层即插件仓库根
const pluginRoot = fileURLToPath(new URL('../', import.meta.url))

function parseOpts(): InitOpts {
  const targets = new Set(args.filter((arg) => ['--claude', '--codex', '--all'].includes(arg)))
  const unknown = args.find((arg) => !targets.has(arg) && arg !== '--project')
  if (unknown !== undefined) throw new Error(`不支持参数 ${JSON.stringify(unknown)}，仅支持项目级 --project 安装与卸载`)
  if (targets.size > 1) throw new Error('请只选择 --claude、--codex、--all 之一')
  const target = targets.has('--claude') ? 'claude' : targets.has('--codex') ? 'codex' : 'all'
  return { target, scope: 'project' }
}

if (['task', 'design', 'review', 'archive', 'doctor'].includes(command)) {
  try {
    const result = await runWorkflow(process.cwd(), command, args)
    console.log(JSON.stringify(result, null, 2))
    if (
      command === 'doctor' &&
      (('partial' in result && result.partial) ||
        (args.includes('--check-create') && 'creationHealth' in result && result.creationHealth.blocked))
    ) {
      process.exitCode = 1
      if (args.includes('--repair-summary')) console.error('INVALID_STATE 请核对诊断中的 repair 和 issues')
    }
  } catch (e) {
    console.error(
      JSON.stringify({
        error:
          e instanceof SyntaxError
            ? 'INVALID_STATE 依赖记录不可读，请执行 doctor --check-create'
            : e instanceof Error
              ? e.message
              : String(e),
      }),
    )
    process.exitCode = 1
  }
} else if (command === 'lint') {
  // routerLimit 优先读当前项目 .flow-neo/config（接线 lint.routerLimit），无配置回落默认 1500
  const errors = [
    ...lintAll(
      fileURLToPath(new URL('../skills/', import.meta.url)),
      fileURLToPath(new URL('../AGENTS-flowneo.md', import.meta.url)),
      readConfig(process.cwd()).lint.routerLimit,
    ),
    ...lintManifestUris(pluginRoot),
  ]
  if (errors.length > 0) {
    console.error('flowneo lint 失败：\n' + errors.map((e) => ` - ${e}`).join('\n'))
    process.exit(1)
  }
  console.log('flowneo lint 通过')
} else if (command === 'init' || command === 'remove') {
  try {
    const opts = parseOpts()
    const done = command === 'init' ? init(opts, process.cwd(), pluginRoot) : remove(opts, process.cwd())
    console.log(`flowneo ${command} 完成（target=${opts.target}，scope=${opts.scope}）`)
    for (const d of done) console.log(` - ${d}`)
  } catch (error) {
    console.error(`flowneo ${command} 失败，${error instanceof Error ? error.message : String(error)}`)
    process.exitCode = 1
  }
} else {
  console.error(
    '用法：flowneo <lint | init | remove | task | design | review | archive | doctor> [--claude|--codex|--all] [--project]',
  )
  console.error('  review inspect SLUG --session SID [--run-id ID] [--limit 1..500] [--cursor TOKEN] 只读核验送审变更')
  console.error('  task list          [--group active|paused|awaiting|closed|legacy|invalid]')
  console.error(
    '  doctor             --session ID 或 --task SLUG [--revision N] 检查入口、任务与历史，--repair-summary 修复摘要',
  )
  console.error('  task reconcile     在独立终端核对未闭合的文件调用和交付异常')
  console.error('  task reconcile-stop --session SID  或  task reconcile-result --record ID  独立终端核对')
  console.error('  design show|diff SLUG --read-only [--revision N]  不刷新工作流')
  console.error('  lint               校验技能、Router 与 AGENTS 同步')
  console.error('  init               安装 FlowNeo 到当前项目（默认 --all --project）')
  console.error('  remove             从当前项目安全卸载（保留用户自有技能/hooks/AGENTS 内容）')
  process.exit(1)
}
