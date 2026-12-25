import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { preTool } from '../lib/guard.ts'
import { parseSessionId } from '../lib/tasks.ts'

let reason
try {
  const raw = readFileSync(0, 'utf8')
  const input = JSON.parse(raw)
  reason = preTool(process.cwd(), parseSessionId(raw), input, fileURLToPath(import.meta.url))
} catch (e) {
  reason = 'FlowNeo 写前检查失败 ' + String(e)
}
if (reason)
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: 'PreToolUse',
        permissionDecision: 'deny',
        permissionDecisionReason: reason,
      },
    }),
  )
