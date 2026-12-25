import { readProjectFile } from './install-files.ts'

export const DEFAULT_CONFIG = {
  reminders: { perTurn: true },
  archive: { strategy: 'prompt' as 'auto' | 'manual' | 'prompt' },
  lint: { routerLimit: 1500 },
  schema: { strictness: 'loose' as 'strict' | 'loose' },
  stages: { skipDesign: false, skipReview: false, multiAgentDiscussion: false },
  workflow: { guard: 'auto' as 'auto' | 'required' },
}
export type Config = typeof DEFAULT_CONFIG
const enums: Record<string, string[]> = {
  'archive.strategy': ['auto', 'manual', 'prompt'],
  'schema.strictness': ['strict', 'loose'],
  'workflow.guard': ['auto', 'required'],
}
const record = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

export function inspectConfig(cwd: string) {
  const config = structuredClone(DEFAULT_CONFIG)
  const errors: string[] = []
  try {
    const file = readProjectFile(cwd, '.flow-neo/config/plugin.config.json')
    const raw = file ? JSON.parse(file.toString()) : {}
    if (!record(raw)) throw Error('配置必须为对象')
    for (const [group, fields] of Object.entries(config)) {
      const section = raw[group]
      if (section === undefined) continue
      if (!record(section)) {
        errors.push(group)
        continue
      }
      for (const [key, fallback] of Object.entries(fields)) {
        const name = group + '.' + key
        const v = section[key]
        if (v === undefined) continue
        if (
          typeof v !== typeof fallback ||
          (typeof v === 'string' && !enums[name]?.includes(v)) ||
          (typeof v === 'number' && (!Number.isSafeInteger(v) || v <= 0))
        )
          errors.push(name)
        else Object.assign(fields, { [key]: v })
      }
    }
  } catch (e) {
    errors.push(String(e))
  }
  return { config, errors }
}

export function readConfig(cwd: string): Config {
  return inspectConfig(cwd).config
}
export function checkedConfig(cwd: string): Config {
  const { config, errors } = inspectConfig(cwd)
  if (errors.length) throw Error('INVALID_CONFIG ' + errors.join(', '))
  return config
}
