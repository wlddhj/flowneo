import { randomUUID } from 'node:crypto'
import { pruneAnswers, approvalHash } from './design.ts'
import { hash, operationCode } from './workflow-store.ts'
import {
  openQuestions,
  record,
  requestCode,
  requireFlow,
  type Action,
  type Evidence,
  type Operation,
  type Workflow,
} from './workflow.ts'

export interface Intent {
  reservation?: string
  action: Action
  request?: string
  answers?: Record<string, string>
  recommend?: boolean
  reason?: string
  reviewDigest?: string
  designOnly?: boolean
  allFiles?: boolean
}
export const code = operationCode
export function currentRequest(w: Workflow, input: Intent & { actionId?: string }) {
  if (input.reservation)
    return (
      w.attempt?.token === input.reservation && w.attempt.ref === input.actionId && w.attempt.request === input.request
    )
  return input.request === code(w)
}

// 自然语言只收紧权限。引用、条件和功能讨论不能构成肯定操作。
function instructions(text: string) {
  return text
    .replace(
      /~{3}[\s\S]*?~{3}|`{3}[\s\S]*?`{3}|‘[^’]*’|“[^”]*”|「[^」]*」|《[^》]*》|['"][^'"\n]*['"]|`[^`\n]*`/g,
      (_, offset: number) =>
        // 引用中的编号不能被抹去后变成一条无号全停指令。
        /全部停写[ \t]*$/u.test(text.slice(0, offset)) ? '\uFFFC' : '',
    )
    .split(/[。！!；;\n]/u)
    .map((x) => x.trim())
    .filter((x) => !/^(?:如果|假如|假设|要是|示例|例如|比如|>|#)/u.test(x))
}
function designRequested(parts: string[]) {
  return parts.some(
    (part) =>
      !/[?？]$/.test(part) &&
      /(?:^|[，,])\s*(?:请你|请|现在|还是)?(?:先(?!(?:别|不|勿|禁止|暂不|停止|暂停))[^，,?？]{0,16}(?:设计|方案)|(?:等我)?(?:确认|批准)后再(?:开发|实施|开工|写|改|继续|编码)|暂不(?:编码|开发)|只(?:做|看)方案|重新(?:审阅|确认|查看|看|审查)(?:完整)?(?:设计|方案))/u.test(
        part,
      ),
  )
}
function allFilesStop(parts: string[]) {
  return parts.some((part) =>
    part.split(/[，,]/u).some((clause) => {
      const s = clause.trim()
      if (/[?？]$|(?:后|时|会)(?:如何|怎么|什么|有何|有什么)/u.test(s)) return false
      if (
        /^(?:请你|请|现在|立即|马上|先)*(?:全部停写|(?:所有|全部|任何)文件都?(?:先)?(?:别|不要|禁止)(?:再)?(?:修改|改动|改|动|编辑|写入)|不要对项目(?:里|中|内)的(?:任何|所有|全部)文件(?:做|进行)?(?:修改|改动|编辑|写入))$/u.test(
          s,
        )
      )
        return true
      return (
        /^(?:请你|请|麻烦你?|现在|先|暂时|立即|立刻|马上|务必)*(?:(?:别|不要|不许|勿|禁止|暂不|不用|不)(?:再|继续|进行)?(?:修改|改动|更改|改|动|写入?|编辑)(?:项目中|项目内)?的?(?:任何|所有|全部|一切)?的?文件|(?:别|不要|禁止|不许)对(?:任何|所有|全部)文件(?:做|进行)?(?:修改|改动|编辑|写入)|(?:暂停|停止)(?:所有|一切|全部|任何)(?:文件)?(?:写入|改动|修改|编辑))/.test(
          s,
        ) ||
        /^(?:please\s+)?(?:(?:do not|don't)\s+(?:modify|change|edit|write)|(?:stop|pause)\s+(?:editing|writing))\s+(?:(?:any|all)\s+)?files?[. ]*$/i.test(
          s,
        )
      )
    }),
  )
}
function ordinaryStop(parts: string[], text: string) {
  if (
    parts.some(
      (p) =>
        /(?:^|[，,])\s*(?:请|请你|麻烦|现在)?先(?:确认|核对|审阅|检查)[^，,?？]{0,18}[，,]?\s*再(?:写|改|修改|动|开发|实施|执行|编码|开工)/u.test(
          p,
        ) && !/[?？]$/.test(p),
    )
  )
    return true
  const prose = parts.join('\n')
  return prose.split(/[，,。！!；;\n]/u).some((part) => {
    const s = part.trim().replace(/^(?:但(?:是)?|不过|现在|请你|请|麻烦你?|先|暂时|立即|立刻|马上|务必)+/u, '')
    if (
      !s ||
      /^(?:如果|假如|是否|比如|例如|当|如何|怎么|不要暂停|不必暂停|>|#)/u.test(s) ||
      /[?？]$|(?:后|时|会)(?:如何|怎么|什么|有何|有什么)/u.test(s)
    )
      return false
    return (
      /^(?:please\s+)?(?:stop|pause)\s+(?:editing|coding|implementation|development|writing)(?:\s+(?:code|files))?[. ]*$/i.test(
        s,
      ) ||
      /^(?:please\s+)?(?:do not|don't)\s+(?:modify|change|edit|write)(?:\s+(?:any|all))?\s+(?:files?|code)[. ]*$/i.test(
        s,
      ) ||
      /^(?:别|不要|不许|勿|禁止|暂不|不用|不)(?:再|继续|进行)?(?:修改|改动|更改|改|动|写|编辑|做任何改动|做任何修改)/u.test(
        s,
      ) ||
      /^(?:暂停|停止|停下|停写|停|撤回|取消任务)(?:一下|所有|一切|继续|当前|本次|这次|开发|实施|编码|写入|修改|执行|任务|授权|审批|批准|工作|代码|\s|$|了)/u.test(
        s,
      ) ||
      /^(?:别|不要|不许|禁止|暂不|不用)(?:再|继续|动手|进行)?(?:改|写|动|开发|编码|实施|执行|操作|开工|提交|更新|继续)/u.test(
        s,
      ) ||
      (/^(?:给我|让我|重新|再|需要|要|只|重)*(?:看|审阅|确认|检查|核对|审查).{0,16}(?:方案|设计)(?:$|[再后])/u.test(
        s,
      ) &&
        /(?:先|暂|重新|确认后|审阅后)/u.test(text)) ||
      /^(?:等我|待我|经我)?(?:确认|批准|同意)(?:以|之)?后再(?:开工|开发|实施|写|改|继续)/u.test(s)
    )
  })
}

// 同一份去除引文的文本分别产生冻结等级和设计要求，不能让较弱的判断过滤掉强停写。
export function restrictions(text: string) {
  const parts = instructions(text)
    .map((part) => part.replace(/(?:^|[，,])[^，,]*[?？]$/u, ''))
    .filter(Boolean)
  const design = designRequested(parts)
  // “先不要修改方案，先给我看方案”仍须冻结文稿，不能按只要求查看来处理。
  const pauseDraft = parts.some(
    (part) =>
      /(?:^|[，,])\s*(?:请你|请)?(?:方案|设计|文稿)(?:先|暂时)?(?:别|不要|禁止)(?:再)?(?:修改|改动|改|动|编辑|写入)\s*(?:$|[，,])/u.test(
        part,
      ) ||
      /(?:^|[，,])\s*(?:请你|请|麻烦你?|现在|先|暂时|立即|立刻|马上|务必)*(?:别|不要|不许|勿|禁止|暂不|不用|不|停止|暂停)(?:再|继续|进行)?(?:修改|改动|更改|改|动|写入?|编辑)[^，,?？]{0,12}(?:方案|设计|文稿)/u.test(
        part,
      ),
  )
  const level: NonNullable<Workflow['stopLevel']> = allFilesStop(parts)
    ? 'all-files'
    : design && !pauseDraft
      ? 'design'
      : 'development'
  return {
    design,
    level,
    draftFrozen: pauseDraft,
    stop: level !== 'development' || pauseDraft || ordinaryStop(parts, text),
  }
}
export function stopRequested(text: string) {
  return restrictions(text).stop
}

// 整条用户指令匹配。拒绝代码块、引文、条件句和模糊肯定。
export function parseIntent(prompt: string): Intent | undefined {
  const text = prompt.trim()
  const simple: Record<string, Action> = {
    批准: 'approve',
    批准并开工: 'approve-start',
    开工: 'start',
    撤回: 'revoke',
    退回: 'revise',
    暂停: 'pause',
    全部停写: 'pause',
    恢复: 'resume',
    取消: 'cancel',
    归档: 'move',
    保留: 'keep',
  }
  const m = text.match(/^(按推荐)?(批准并开工|批准|开工|撤回|退回|暂停|全部停写|恢复|取消|归档|保留) +([A-F0-9]{10})$/u)
  if (m && (!m[1] || m[2].startsWith('批准')))
    return {
      action: simple[m[2]],
      recommend: !!m[1],
      request: m[3],
      ...(m[2] === '全部停写' ? { allFiles: true } : {}),
    }
  const a = text.match(/^(Q\d+) +选 *([A-Z][A-Z0-9_-]*) +([A-F0-9]{10})$/)
  if (a) return { action: 'answer', request: a[3], answers: { [a[1]]: a[2] } }
}

export function checkUser(w: Workflow, evidence?: Evidence): asserts evidence is Evidence {
  requireFlow(
    evidence?.ref &&
      (w.context === 'simulation'
        ? evidence.source === 'simulation'
        : ['host_input', 'local_interactive'].includes(evidence.source)),
    'APPROVAL_REQUIRED 缺少用户指令',
  )
}
export function decide(w: Workflow, op: Operation, input: Intent, evidence: Evidence) {
  const d = w.design!
  requireFlow(currentRequest(w, input) && w.bindingEpoch === d.issuedTo, 'STALE_REQUEST')
  pruneAnswers(d)
  const before = hash(d.answers)
  for (const [id, choice] of Object.entries(input.answers ?? {})) {
    const q = d.questions.find((q) => q.id === id)
    requireFlow(q && Object.hasOwn(q.options, choice), 'INVALID_ANSWER ' + id)
    requireFlow(
      (q.depends ?? []).every((dep) => d.answers[dep]),
      'INVALID_ANSWER 请先回答依赖问题 ' + id,
    )
    if (d.answers[id] !== choice) {
      const changed = new Set([id])
      for (let prev = 0; prev < changed.size; ) {
        prev = changed.size
        for (const child of d.questions)
          if (child.depends?.some((dep) => changed.has(dep))) {
            delete d.answers[child.id]
            changed.add(child.id)
          }
      }
    }
    d.answers[id] = choice
  }
  if (input.action === 'answer') {
    requireFlow(hash(d.answers) !== before, 'INVALID_ANSWER 选项未变化')
    d.requestId = requestCode()
    record(w, op, 'answer', 'pending', '', evidence)
    return
  }
  if (input.recommend) {
    let progress = true
    while (progress) {
      progress = false
      for (const q of d.questions)
        if (!d.answers[q.id] && !q.manual && q.recommended && (q.depends ?? []).every((dep) => d.answers[dep])) {
          d.answers[q.id] = q.recommended
          progress = true
        }
    }
  }
  requireFlow(!openQuestions(d).length, 'APPROVAL_REQUIRED 待答 ' + openQuestions(d).join(','))
  d.requestId = input.request!
  authorize(w, op, evidence, false)
}
export function authorize(w: Workflow, op: Operation, evidence: Evidence, waiver: boolean) {
  const d = w.design!
  if (w.designReview) {
    requireFlow(
      !waiver && d.designDigest && d.revision >= w.designReview.minimumRevision,
      'APPROVAL_REQUIRED 请重新提交设计',
    )
    delete w.designReview
  }
  w.decision = {
    decisionId: randomUUID(),
    kind: waiver ? 'policy_waiver' : 'approval',
    source: waiver ? 'policy' : evidence.source,
    requestId: d.requestId,
    approvedDigest: approvalHash(d),
    evidenceRef: waiver ? 'stages.skipDesign' : evidence.ref,
    seq: w.seq + 1,
    decidedAt: new Date().toISOString(),
  }
  record(w, op, waiver ? 'policy_waiver' : 'approve', waiver ? 'exploring' : 'approved', w.decision.kind, evidence)
}

export function validDecision(w: Workflow) {
  const d = w.design
  const a = w.decision
  if (
    w.designReview ||
    !d ||
    !a ||
    a.requestId !== d.requestId ||
    a.approvedDigest !== approvalHash(d) ||
    openQuestions(d).length
  )
    return false
  const e = w.log[a.seq - 1]
  if (e?.decision?.decisionId !== a.decisionId || e.revision !== d.revision || e.requestId !== d.requestId) return false
  if (a.kind === 'policy_waiver')
    return a.source === 'policy' && w.policy.designMode === 'waiver' && !d.designDigest && e.event === 'policy_waiver'
  return (
    e.event === 'approve' &&
    d.designDigest !== null &&
    d.submittedSeq < a.seq &&
    (w.context === 'ordinary' ? ['host_input', 'local_interactive'].includes(a.source) : a.source === 'simulation')
  )
}
