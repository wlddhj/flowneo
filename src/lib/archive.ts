import { randomUUID } from 'node:crypto'
import { rejected } from './input-receipts.ts'
import { requireSettled } from './observations.ts'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { checkUser, currentRequest, validDecision } from './approval.ts'
import { drift, verifyProofs } from './design.ts'
import type { Command } from './engine.ts'
import { record, requireFlow, type Workflow } from './workflow.ts'
import { digest, readProjectFile } from './install-files.ts'
import {
  hash,
  json,
  load,
  matches,
  names,
  pastTasks,
  projectLock,
  put,
  read,
  save,
  taskLock,
  taskRoot,
  unbind,
} from './workflow-store.ts'
import { safeName } from './tasks.ts'

function inventory(cwd: string, root: string) {
  const entries: [string, string][] = []
  function visit(path: string) {
    for (const f of readdirSync(join(cwd, root, path), { withFileTypes: true }).sort((a, b) =>
      a.name.localeCompare(b.name),
    )) {
      const rel = path + f.name
      if (rel === 'workflow.json' || rel === 'status.md') continue
      if (f.isDirectory()) visit(rel + '/')
      else entries.push([rel, digest(readProjectFile(cwd, root + '/' + rel)!)])
    }
  }
  visit('')
  return hash(entries)
}
const pointer = (slug: string) => '.flow-neo/runtime/archive-' + safeName(slug) + '.json'

function transfer(cwd: string, w: Workflow, source: string, journal: string) {
  const tx = w.archive!
  const target = '.flow-neo/history/' + safeName(tx.target)
  const atSource = existsSync(join(cwd, source))
  const root = atSource ? source : target
  requireFlow(w.state === 'archiving' && inventory(cwd, root) === tx.manifest, 'RECOVERY_REQUIRED 清单不一致')
  if (atSource) {
    // 同一文件系统内预留私有目标，非空目录不会被 rename 覆盖。
    if (!existsSync(join(cwd, target))) {
      names(cwd, '.flow-neo/history')
      mkdirSync(join(cwd, '.flow-neo/history'), { recursive: true })
      mkdirSync(join(cwd, target))
    }
    requireFlow(!names(cwd, target).length, 'RECOVERY_REQUIRED 两处均有内容')
    renameSync(join(cwd, source), join(cwd, target))
  }
  requireFlow(inventory(cwd, target) === tx.manifest, 'RECOVERY_REQUIRED 清单不一致')
  record(w, { actionId: tx.id, fingerprint: tx.manifest }, 'archived', 'archived', tx.target)
  save(cwd, w, target)
  unbind(cwd, w)
  rmSync(join(cwd, journal), { force: true })
  return w
}

export function archive(cwd: string, slug: string, c?: Command, interrupt?: () => void) {
  return projectLock(cwd, () =>
    taskLock(cwd, slug, () => {
      const source = taskRoot(slug)
      const journal = pointer(slug)
      const raw = read(cwd, journal)
      if (raw) {
        const tx = JSON.parse(raw)
        const target = '.flow-neo/history/' + safeName(tx.target)
        const root = existsSync(join(cwd, source)) ? source : target
        const w = load(cwd, slug, root)
        requireFlow(w.taskId === tx.taskId, 'RECOVERY_REQUIRED 任务不符')
        if (!w.archive && root === source) {
          // 事务记录已写，但尚未发布迁移状态。可安全回到原选择。
          rmSync(join(cwd, journal))
          return w
        }
        requireFlow(w.archive?.id === tx.id && w.archive?.target === tx.target, 'RECOVERY_REQUIRED 事务不符')
        if (w.state === 'archived' && root === target) {
          unbind(cwd, w)
          rmSync(join(cwd, journal))
          return w
        }
        return transfer(cwd, w, source, journal)
      }
      if (c) {
        for (const archived of pastTasks(cwd, slug)) {
          if (archived.taskId !== c.taskId) continue
          const move = archived.log.find((e) => e.event === 'move' && e.actionId === c.actionId)
          requireFlow(move && move.fingerprint === hash(c), 'ACTION_CONFLICT 归档请求不一致')
          return { ...archived, replay: { firstSeq: move.seq, lastSeq: archived.seq } }
        }
      }
      const w = load(cwd, slug)
      requireFlow(
        c?.action === 'move' &&
          w.taskId === c.taskId &&
          w.seq === c.expected &&
          ['retained', 'archive_pending'].includes(w.state),
        'INVALID_TRANSITION 归档请求已过期',
      )
      if (w.policy.archiveStrategy !== 'auto') {
        checkUser(w, c.evidence)
        requireFlow(
          currentRequest(w, c) && (matches(cwd, w, c.session) || c.evidence.source === 'local_interactive'),
          'STALE_REQUEST',
        )
      }
      requireFlow(!w.holds.length && validDecision(w) && !drift(cwd, w) && w.checks[5], 'VALIDATION_FAILED 归档')
      requireSettled(cwd, w)
      verifyProofs(cwd, w)
      const date = new Date()
      const base =
        new Date(+date - date.getTimezoneOffset() * 60000).toISOString().slice(0, 10).replaceAll('-', '') + '-' + slug
      const used = names(cwd, '.flow-neo/history')
      let target = base
      for (let i = 2; used.includes(target); i++) target = base + '-' + i
      w.archive = { id: randomUUID(), target: safeName(target), manifest: inventory(cwd, source) }
      requireFlow(!rejected(cwd, w, c.request), 'STALE_REQUEST 旧号已拒绝，请重新取号')
      put(cwd, journal, json({ ...w.archive, taskId: w.taskId }))
      record(
        w,
        {
          actionId: c.actionId,
          fingerprint: hash(c),
          cliFingerprint: c.cliFingerprint,
          inputSeq: c.expected,
        },
        'move',
        'archiving',
        w.policy.archiveStrategy,
        c.evidence,
      )
      save(cwd, w)
      interrupt?.()
      return transfer(cwd, w, source, journal)
    }),
  )
}
