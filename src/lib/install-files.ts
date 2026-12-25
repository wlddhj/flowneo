import { randomUUID, createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, rmdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

export const digest = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex')

/** 安装器只操作项目内的普通文件。逐段检查，避免沿目录链接写入其他项目。 */
export function readProjectFile(cwd: string, rel: string): Buffer | undefined {
  const parts = rel.split('/')
  if (parts.some((part) => !part || part === '.' || part === '..' || /[\\:]/.test(part))) {
    throw new Error(`无效安装路径 ${rel}`)
  }
  let path = cwd
  for (const [i, part] of parts.entries()) {
    path = join(path, part)
    const stat = lstatSync(path, { throwIfNoEntry: false })
    if (!stat) return undefined
    if (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) {
      throw new Error(`安装路径存在链接或类型冲突 ${path}`)
    }
  }
  try {
    return readFileSync(path)
  } catch (error) {
    // 并发释放的锁或临时文件可能在检查与读取之间消失。
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
    throw error
  }
}

type Change = { path: string; before?: Buffer; after?: Buffer; mode?: number }

export function replaceFile(path: string, data?: Buffer, mode?: number): void {
  if (!data) {
    rmSync(path)
    return
  }
  mkdirSync(dirname(path), { recursive: true })
  const tmp = `${path}.${randomUUID()}.tmp`
  try {
    writeFileSync(tmp, data, { flag: 'wx', mode })
    renameSync(tmp, path)
  } finally {
    rmSync(tmp, { force: true })
  }
}

/** 先做所有目标的冲突检查，再按文件原子替换。中途失败时倒序恢复已写入文件。 */
export class InstallPlan {
  private readonly changes: Change[] = []
  private readonly originals = new Map<string, Buffer | undefined>()

  constructor(readonly cwd: string) {}

  read(rel: string): Buffer | undefined {
    if (!this.originals.has(rel)) this.originals.set(rel, readProjectFile(this.cwd, rel))
    return this.originals.get(rel)
  }

  set(rel: string, data?: Buffer | string): void {
    const before = this.read(rel)
    const after = typeof data === 'string' ? Buffer.from(data) : data
    if (before ? after && before.equals(after) : !after) return
    const mode = before ? lstatSync(join(this.cwd, rel)).mode & 0o777 : undefined
    this.changes.push({ path: rel, before, after, mode })
  }

  apply(): void {
    const done: Change[] = []
    try {
      for (const change of this.changes) {
        const current = readProjectFile(this.cwd, change.path)
        if (current ? !change.before?.equals(current) : change.before) {
          throw new Error(`安装期间文件已变化 ${change.path}`)
        }
        replaceFile(join(this.cwd, change.path), change.after, change.mode)
        done.push(change)
      }
    } catch (error) {
      const failures: unknown[] = []
      for (const { path, before, after, mode } of done.reverse()) {
        try {
          const current = readProjectFile(this.cwd, path)
          if (current ? !after?.equals(current) : after) throw new Error(`回滚期间文件已变化 ${path}`)
          replaceFile(join(this.cwd, path), before, mode)
        } catch (restoreError) {
          failures.push(restoreError)
        }
      }
      if (failures.length) throw new AggregateError([error, ...failures], '安装回滚未完成，请检查项目文件')
      throw error
    }
  }
}

export function removeEmptyDir(path: string): void {
  try {
    rmdirSync(path)
  } catch (e) {
    if (!['ENOTEMPTY', 'EEXIST', 'ENOENT'].includes((e as NodeJS.ErrnoException).code ?? '')) throw e
  }
}
