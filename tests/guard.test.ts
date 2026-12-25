import { it, expect } from 'vitest'
import { symlinkSync, mkdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { postTool, preTool, verifyGuard } from '../src/lib/guard.ts'
import { hash, put, read } from '../src/lib/workflow-store.ts'
import { doc, fixture, manifest, temp } from './flow-fixture.ts'

const write = (file_path = 'src/lib.ts', tool_use_id = 'call') => ({
  tool_name: 'Write',
  tool_use_id,
  tool_input: { file_path },
  tool_response: { success: true },
})
const shell = (command: string) => ({ tool_name: 'Bash', tool_input: { command }, tool_use_id: 'bash' })
const patch = (...paths: string[]) => ({
  tool_name: 'apply_patch',
  tool_use_id: 'patch',
  tool_input: { command: '*** Begin Patch\n' + paths.map((p) => '*** ' + p).join('\n') + '\n*** End Patch\n' },
})

it('按阶段保护工件，冻结正文，无编号和跨会话不得使用待确认范围', () => {
  const f = fixture()
  const can = (p: string) => preTool(f.cwd, 's1', write(p))
  expect(can(f.root + '/01-need-explore.md')).toBeUndefined()
  expect(can(f.root + '/02-design-plan.md')).toMatch('START_REQUIRED')
  f.pending()
  expect(can(f.root + '/02-design-plan.md')).toMatch('START_REQUIRED')
  for (const name of ['workflow.json', 'status.md', 'revisions/R1/manifest.json'])
    expect(can(f.root + '/' + name)).toBeTruthy()
  expect(preTool(f.cwd, 's1', shell('cat README.md'))).toBeUndefined()
  expect(
    preTool(f.cwd, 's1', shell('node .flow-neo/runtime/flowneo.mjs task status demo --session s1')),
  ).toBeUndefined()
  expect(preTool(f.cwd, 's1', shell('ls; echo x > README.md'))).toBeTruthy()
  expect(preTool(f.cwd, 's1', shell('echo hi'))).toBeTruthy()
  expect(preTool(f.cwd, 's1', { tool_name: 'Agent' })).toBeTruthy()
  expect(preTool(f.cwd, null, write())).toMatch('BINDING_CONFLICT')
  expect(preTool(f.cwd, 'other', write())).toMatch('BINDING_CONFLICT')
  expect(preTool(f.cwd, 'other', write('unrelated.ts'))).toBeUndefined()
})
it('一次性校验补丁、移动两端、链接、未知工具与写后结果', () => {
  const f = fixture()
  f.run()
  const pre = (input: Parameters<typeof preTool>[2]) => preTool(f.cwd, 's1', input)
  expect(pre(patch('Add File: src/x', 'Delete File: test.js'))).toBeUndefined()
  expect(pre(patch('Update File: src/x', 'Move to: outside.ts'))).toMatch('OUT_OF_SCOPE')
  expect(pre(patch('Add File: src/x', 'Add File: ' + f.root + '/03-task-record.md'))).toMatch('OUT_OF_SCOPE')
  expect(pre(patch('Unknown: src/x'))).toMatch('INVALID_PATCH')
  expect(pre(write('/etc/hosts'))).toMatch('OUT_OF_SCOPE')
  expect(pre(write('src/../x'))).toMatch('OUT_OF_SCOPE')
  expect(pre({ tool_name: 'mcp__unlisted' })).toMatch('UNVERIFIED_TOOL')
  mkdirSync(join(f.cwd, 'src'))
  symlinkSync(temp(), join(f.cwd, 'src/escape'), 'dir')
  expect(pre(write('src/escape/file'))).toMatch('OUT_OF_SCOPE')
  expect(pre(write('src/a', 'unreadable'))).toContain('OUT_OF_SCOPE')
  unlinkSync(join(f.cwd, 'src/escape'))
  const op = write('src/a', 'file')
  expect(pre(op)).toBeUndefined()
  expect(postTool(f.cwd, 's1', op)).toBeUndefined()
  expect(f.current().execution?.firstObservedWrite).toBe(hash('file'))
  f.step('revoke')
  expect(pre(write())).toMatch('START_REQUIRED')
})
it('未收到对应写前检查的成功写入暂停，保留用户文件', () => {
  const f = fixture()
  f.pending()
  expect(postTool(f.cwd, 's1', write())).toContain('暂停')
  expect(f.current().holds).toContain('unverified-write')
  expect(() => f.step('approve-start', { recommend: true })).toThrow('INVALID_TRANSITION')
})
it('required 要求探测且只授权同工具，双入口拒绝', () => {
  const f = fixture({ config: { workflow: { guard: 'required' } } })
  expect(() => f.run()).toThrow('GUARD_UNAVAILABLE')
  expect(f.current().state).toBe('approved')
  expect(preTool(f.cwd, 's1', write('.flow-neo/runtime/probe-' + hash('s1')))).toMatch('FLOWNEO_PROBE')
  verifyGuard(f.cwd, 's1', 'Write')
  expect(f.step('start').state).toBe('implementing')
  expect(preTool(f.cwd, 's1', write())).toBeUndefined()
  expect(preTool(f.cwd, 's1', shell('npm test'))).toMatch('GUARD_UNAVAILABLE')
  expect(preTool(f.cwd, 's1', write(), 'other-plugin')).toMatch('GUARD_UNAVAILABLE')
})
it('手改需求导致旧批准失效，拒绝伪造摘要', () => {
  const f = fixture()
  f.run()
  put(f.cwd, f.root + '/status.md', 'stage: 3')
  f.write(1, doc(1) + '\n更改范围')
  expect(preTool(f.cwd, 's1', write())).toMatch('START_REQUIRED')
  expect(f.current().state).toBe('exploring')
  expect(f.current().decision).toBeUndefined()
  f.write(2, doc(2, manifest))
  expect(preTool(f.cwd, 's1', write())).toBeTruthy()
})

it('其他会话不能以不同大小写覆盖当前受管路径', () => {
  const f = fixture()
  f.pending()
  expect(preTool(f.cwd, 'other', write('SRC/lib.ts'))).toMatch('BINDING_CONFLICT')
})
it('当前任务的文件覆盖相同路径前后，过期观测不能沿用', () => {
  const f = fixture()
  f.run()
  const input = write('test.js', 'repeat')
  expect(preTool(f.cwd, 's1', input)).toBeUndefined()
  expect(postTool(f.cwd, 's1', input)).toBeUndefined()
  expect(preTool(f.cwd, 's1', input)).toMatch('DUPLICATE_TOOL_CALL')
})

it('带中文和空格的任务创建命令不会被误判为业务写入，部分引号或复合命令仍不放行', () => {
  const f = fixture()
  const cmd = 'node .flow-neo/runtime/flowneo.mjs task new "数据 处理" --session s1'
  expect(postTool(f.cwd, 's1', shell(cmd))).toBeUndefined()
  expect(f.current().holds).toEqual([])
  expect(preTool(f.cwd, 's1', shell(cmd + ' && touch out'))).toBeTruthy()
  expect(preTool(f.cwd, 's1', shell(cmd.replace('数据 处理', '$(touch out)')))).toBeTruthy()
})

it.each([
  ['Exit code: 0\nWall time: 0.1 seconds\nOutput:\nSuccess. Updated the following files:\nA test.js\n', 'success'],
  [
    'Exit code: 0\nWall time: 0.1 seconds\nOutput:\nSuccess. Updated the following files:\nA different.js\n',
    'unknown',
  ],
  ['Exit code: 1\nOutput:\nerror', 'failure'],
  ['Exit code: 0', 'unknown'],
  ['Success. Updated the following files:\nA test.js', 'unknown'],
])('Codex 补丁只在明确成功且路径相符时登记 %s', (response, expected) => {
  const f = fixture()
  f.run()
  const data = { ...patch('Add File: test.js'), tool_use_id: 'fixture', tool_response: response }
  expect(preTool(f.cwd, 's1', data)).toBeUndefined()
  postTool(f.cwd, 's1', data)
  const saved = JSON.parse(read(f.cwd, f.root + '/observations/' + hash('fixture') + '.post.json')!)
  expect(saved.event).toBe(expected)
})
