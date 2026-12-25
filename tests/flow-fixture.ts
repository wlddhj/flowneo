import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach } from 'vitest'
import { create, json, load, put, taskRoot } from '../src/lib/workflow-store.ts'
import { command, execute } from '../src/lib/engine.ts'
import { code } from '../src/lib/approval.ts'
import { files } from '../src/lib/design.ts'
import { ARTIFACT_SCHEMAS } from '../src/lib/schema.ts'
import type { Action, Manifest, Workflow } from '../src/lib/workflow.ts'
const roots: string[] = []
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true })
})
export function temp() {
  const dir = mkdtempSync(join(tmpdir(), 'flowneo-flow-'))
  roots.push(dir)
  return dir
}
export const user = { source: 'host_input', ref: 'user-turn' } as const
export const manifest: Manifest = {
  scope: ['src/', 'test.js'],
  tasks: [{ id: 'T1', checks: ['A1'], needs: [] }],
  questions: ['Q1', 'Q2'].map((id) => ({
    id,
    title: '选择' + id,
    options: { A: '方案一', B: '方案二' },
    recommended: 'A',
  })),
}
export function doc(n: number, data?: unknown) {
  return (
    ARTIFACT_SCHEMAS[files[n - 1]]
      .map(
        (h) => h + '\n' + (h === '## 审查结果' ? '结论：通过' : h === '## 验收标准' ? 'A1 导出成功' : '具体内容'),
      )
      .join('\n') + (data ? '\n~~~flowneo\n' + json(data) + '~~~\n' : '')
  )
}
export function fixture(opts: { config?: unknown; sid?: string; name?: string; cwd?: string } = {}) {
  const cwd = opts.cwd ?? temp()
  if (opts.config) put(cwd, '.flow-neo/config/plugin.config.json', json(opts.config))
  const w = create(cwd, opts.name ?? 'demo', opts.sid ?? 's1')
  const root = taskRoot(w.slug)
  function current() {
    return load(cwd, w.slug)
  }
  function write(n: number, content: string) {
    put(cwd, root + '/' + files[n - 1], content)
  }
  function step(action: Action, extra = {}, from: Workflow = current()) {
    return execute(cwd, w.slug, command(from, { action, request: code(from), ...extra }, user))
  }
  function pending(data = manifest) {
    write(1, doc(1))
    step('finish')
    write(2, doc(2, data))
    return step('submit')
  }
  function run() {
    pending()
    return step('approve-start', { recommend: true })
  }
  function finish(changed: string[] = []) {
    write(3, doc(3, { tests: 'npm test', passed: true, tasks: ['T1'], changed, runId: current().execution!.runId }))
    return step('finish')
  }
  function review() {
    write(4, doc(4) + '\nrunId: ' + current().execution!.runId)
    return step('pass')
  }
  function deliver() {
    const w = current()
    write(5, doc(5, { runId: w.execution!.runId, changed: JSON.parse(w.checks.changes ?? '[]') }))
    return step('finish')
  }
  return { cwd, current, root, write, step, pending, run, finish, review, deliver }
}
