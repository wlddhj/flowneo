import { expect, it } from 'vitest'
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync, cpSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { execFileSync, spawnSync } from 'node:child_process'

function sandbox(test: (cwd: string) => void) {
  const cwd = mkdtempSync(join(tmpdir(), 'flowneo-release-'))
  try {
    test(cwd)
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
}
const run = (cwd: string, script: string, ...args: string[]) =>
  spawnSync(process.execPath, [resolve('scripts/' + script + '.mjs'), ...args], { cwd, encoding: 'utf8' })
it('六个版本字段逐一校验，缺失或类型错误都拒绝', () =>
  sandbox((cwd) => {
    const config = readFileSync('.version-bump.json', 'utf8')
    writeFileSync(join(cwd, '.version-bump.json'), config)
    const files: string[] = JSON.parse(config).files
    for (const file of files) {
      if (file.includes('/')) mkdirSync(join(cwd, file.split('/')[0]), { recursive: true })
      writeFileSync(join(cwd, file), readFileSync(file))
    }
    const check = () => run(cwd, 'bump-version', '--check')
    expect(check().status).toBe(0)
    for (const file of [...files, 'lock-root']) {
      const path = join(cwd, file === 'lock-root' ? 'package-lock.json' : file)
      const old = readFileSync(path, 'utf8'),
        doc = JSON.parse(old)
      const target = file === 'lock-root' ? doc.packages[''] : doc.plugins ? doc.plugins[0] : doc
      target.version = file === 'lock-root' ? '0.0.0' : undefined
      writeFileSync(path, JSON.stringify(doc))
      expect(check().status).toBe(1)
      writeFileSync(path, old)
    }
    const path = join(cwd, 'package-lock.json'),
      lock = JSON.parse(readFileSync(path, 'utf8'))
    for (const value of [undefined, 42]) {
      lock.packages[''].version = value
      writeFileSync(path, JSON.stringify(lock))
      expect(check().stderr).toContain('packages[""].version')
    }
  }))
it(
  'Git、实际目录和打包清单逐项比对，包含被忽略的额外文件',
  () =>
    sandbox((cwd) => {
      const env = { ...process.env }
      for (const key of Object.keys(env)) if (key.startsWith('GIT_')) delete env[key]
      const git = (...args: string[]) => execFileSync('git', args, { cwd, env })
      git('init', '-q')
      mkdirSync(join(cwd, 'dist/hooks'), { recursive: true })
      const list = [
        'cli',
        'bench',
        'hooks/pre-tool-use',
        'hooks/post-tool-use',
        'hooks/user-prompt-submit',
        'hooks/session-start',
      ]
      for (const name of list) writeFileSync(join(cwd, 'dist', name + '.js'), '// fixture')
      for (const file of [
        'package.json',
        'LICENSE',
        'README.md',
        'AGENTS-flowneo.md',
        'hooks',
        'config',
        '.claude-plugin',
        '.codex-plugin',
        'skills',
      ]) {
        cpSync(file, join(cwd, file), { recursive: true })
      }
      writeFileSync(join(cwd, '.gitignore'), '*.log\n')
      git('add', '.')
      const verify = () =>
        spawnSync(process.execPath, [resolve('scripts/verify-dist.mjs')], { cwd, encoding: 'utf8', env })
      const first = verify()
      expect(first.status, first.stderr).toBe(0)
      for (const name of ['untracked.txt', 'ignored.log']) {
        const path = join(cwd, 'dist', name)
        writeFileSync(path, 'extra')
        expect(verify().stderr).toContain(name)
        expect(readFileSync(path, 'utf8')).toBe('extra')
        rmSync(path)
      }
      const hooks = join(cwd, 'hooks/hooks.json')
      const original = readFileSync(hooks, 'utf8')
      rmSync(hooks)
      expect(verify().stderr).toContain('hooks/hooks.json')
      symlinkSync('../package.json', hooks)
      expect(verify().stderr).toContain('hooks/hooks.json')
      rmSync(hooks)
      writeFileSync(hooks, original.replace('user-prompt-submit.js', 'session-start.js'))
      expect(verify().stderr).toContain('UserPromptSubmit')
      writeFileSync(hooks, original)
      writeFileSync(join(cwd, 'skills', 'extra.md'), 'extra')
      expect(verify().stderr).toContain('extra.md')
      git('add', 'skills/extra.md')
      expect(verify().stderr).toContain('extra.md')
      rmSync(join(cwd, 'dist/cli.js'))
      expect(verify().stderr).toContain('cli.js')
    }),
  30000,
)
