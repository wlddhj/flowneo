import { managedTraces } from './tasks.ts'
import { randomUUID } from 'node:crypto'
import { checkedConfig } from './config.ts'
import { files } from './design.ts'
import { initial, record, requireFlow } from './workflow.ts'
import {
  hash,
  isSimulation,
  projectId,
  projectLock,
  put,
  read,
  save,
  taskLock,
  taskRoot,
} from './workflow-store.ts'

export function migrate(cwd: string, slug: string, expected?: string) {
  const root = taskRoot(slug)
  function preview() {
    requireFlow(read(cwd, root + '/workflow.json') === undefined, 'ALREADY_MANAGED')
    const status = read(cwd, root + '/status.md')
    requireFlow(!managedTraces(cwd, root), 'INVALID_STATE 主状态丢失')
    const stage = Number(status?.match(/^stage:\s*([1-5])\s*$/m)?.[1])
    const name = status?.match(/^task:\s*(.+)$/m)?.[1]?.trim()
    requireFlow(status && name && stage, 'INVALID_LEGACY')
    const snapshots = ['status.md', ...files].map((f) => [f, read(cwd, root + '/' + f)] as const)
    return { name, stage, snapshots, token: hash([slug, snapshots]) }
  }
  if (!expected) {
    const { name, stage, token } = preview()
    return { name, stage, token, next: '备份旧工件并重新确认后续执行范围，不追认既有改动' }
  }
  return projectLock(cwd, () =>
    taskLock(cwd, slug, () => {
      const { name, stage, token, snapshots } = preview()
      requireFlow(token === expected, 'STALE_REQUEST 请重新预览迁移')
      const w = initial(name, slug, projectId(cwd, true), null, checkedConfig(cwd), true, isSimulation(cwd))
      w.legacy = { stage, backup: 'legacy/' + randomUUID() }
      for (const [file, content] of snapshots)
        if (content !== undefined) put(cwd, root + '/' + w.legacy.backup + '/' + file, content)
      w.policy.policySource = 'legacy'
      const draft = stage > 1 && !!snapshots[1][1]
      if (draft) w.artifacts = [files[0]]
      record(w, { actionId: randomUUID(), fingerprint: token }, 'migrate', draft ? 'draft' : 'exploring', 'legacy')
      save(cwd, w)
      return w
    }),
  )
}
