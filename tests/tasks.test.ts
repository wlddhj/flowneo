import * as projectFiles from '../src/lib/install-files.ts'
import { queueSessionStop } from '../src/lib/claims.ts'
import { create, hash } from '../src/lib/workflow-store.ts'
import { postTool } from '../src/lib/guard.ts'
import { describe, expect, it, beforeEach, afterEach, vi } from 'vitest'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, utimesSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  makeSlug, readBinding, writeBinding, listTasks, cleanSessions, parseSessionId,
} from '../src/lib/tasks.ts'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'flowneo-tasks-'))
})
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true })
})

describe('makeSlug', () => {
  it('空格/下划线/斜杠转连字符并压缩', () => {
    expect(makeSlug('用户中心 重构', [])).toBe('用户中心-重构')
    expect(makeSlug('a_b/c..d', [])).toBe('a-b-c-d')
  })
  it('空结果回退 task', () => {
    expect(makeSlug('///', [])).toBe('task')
  })
  it('与既有冲突时递增后缀', () => {
    expect(makeSlug('login', ['login'])).toBe('login-2')
    expect(makeSlug('login', ['login', 'login-2'])).toBe('login-3')
  })
})

describe('readBinding/writeBinding', () => {
  it('写入后可读回，未绑定返回 null', () => {
    expect(readBinding(dir, 's1')).toBeNull()
    writeBinding(dir, 's1', 'user-center')
    expect(readBinding(dir, 's1')).toBe('user-center')
    expect(readBinding(dir, 's2')).toBeNull()
  })
})

describe('listTasks', () => {
  it('读取各任务摘要并按 slug 排序', () => {
    for (const [slug, task, stage] of [['b-task', '任务B', '2'], ['a-task', '任务A', '1']] as const) {
      mkdirSync(join(dir, '.flow-neo/tasks', slug), { recursive: true })
      writeFileSync(join(dir, '.flow-neo/tasks', slug, 'status.md'), `task: ${task}\nslug: ${slug}\nstage: ${stage}\n`)
    }
    const legacy = { state: 'legacy', group: 'legacy', paused: false, needsAttention: true }
    expect(listTasks(dir)).toEqual([
      { slug: 'a-task', task: '任务A', stage: '1', ...legacy },
      { slug: 'b-task', task: '任务B', stage: '2', ...legacy },
    ])
  })
  it('tasks 目录不存在返回空数组', () => {
    expect(listTasks(dir)).toEqual([])
  })
})

describe('cleanSessions', () => {
  it('删除超龄绑定文件，保留新文件，返回删除数', () => {
    mkdirSync(join(dir, '.flow-neo/sessions'), { recursive: true })
    const old = join(dir, '.flow-neo/sessions', 'old.md')
    const fresh = join(dir, '.flow-neo/sessions', 'fresh.md')
    writeFileSync(old, 'task: a')
    writeFileSync(fresh, 'task: b')
    const week = 7 * 24 * 3600 * 1000
    utimesSync(old, new Date(Date.now() - week - 1000), new Date(Date.now() - week - 1000))
    expect(cleanSessions(dir, week)).toBe(1)
    expect(readBinding(dir, 'old')).toBeNull()
    expect(readBinding(dir, 'fresh')).toBe('b')
  })
})

describe('parseSessionId', () => {
  it('从 stdin JSON 提取 session_id', () => {
    expect(parseSessionId('{"session_id":"abc-123","prompt":"hi"}')).toBe('abc-123')
  })
  it('非法 JSON 或缺字段返回 null', () => {
    expect(parseSessionId('not json')).toBeNull()
    expect(parseSessionId('{"foo":1}')).toBeNull()
    expect(parseSessionId('')).toBeNull()
  })
})

it('单次任务列表只遍历一次待归属记录，下次查询仍看到新增记录', () => {
  for (let i = 0; i < 10; i++) create(dir, 'task' + i, 's' + i)
  const report = (id: number) => postTool(dir, 'other', {
    tool_name: 'Write', tool_use_id: String(id), tool_input: { file_path: 'lib/a' }, tool_response: { success: true },
  })
  for (let n = 0; n < 40; n++) report(n)
  const reads = vi.spyOn(projectFiles, 'readProjectFile')
  try {
    for (const count of [40, 41]) {
      reads.mockClear()
      expect(listTasks(dir)).toHaveLength(10)
      expect(reads.mock.calls.filter(([, file]) => file.includes('/runtime/unassigned/') && file.endsWith('.json'))).toHaveLength(count)
      report(count)
    }
  } finally {
    reads.mockRestore()
  }
})

it('列表只读一次会话停写集合，新查询可见新增事件且不会误伤其他会话', () => {
  for (let i = 0; i < 10; i++) create(dir, 'task' + i, 's' + i)
  for (let i = 0; i < 40; i++) queueSessionStop(dir, 's0', hash(i), 'all-files')
  const reads = vi.spyOn(projectFiles, 'readProjectFile')
  try {
    for (const count of [40, 41]) {
      reads.mockClear()
      const paused = listTasks(dir).filter((t) => t.paused).map((t) => t.slug)
      expect(paused).toEqual(count === 40 ? ['task0'] : ['task0', 'task1'])
      expect(reads.mock.calls.filter(([, file]) => file.includes('/session-stops/') && file.endsWith('.json'))).toHaveLength(count)
      queueSessionStop(dir, 's1', hash(count), 'all-files')
    }
  } finally {
    reads.mockRestore()
  }
})
