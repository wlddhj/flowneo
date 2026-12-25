/** 工件必需章节清单（01~05）；纯 TS 校验，工件为 markdown 非结构化数据，不引入 zod */
export const ARTIFACT_SCHEMAS: Record<string, string[]> = {
  '01-need-explore.md': [
    '## 用户原始需求',
    '## 核心开发目标',
    '## 需求边界与不做事项',
    '## 运行环境与兼容要求',
    '## 验收标准',
    '## 待确认问题与结论',
  ],
  '02-design-plan.md': ['## 一、需求规格', '## 二、功能设计', '## 三、架构/数据设计', '## 四、任务拆解'],
  '03-task-record.md': ['## 自测结果'],
  '04-code-review.md': ['## 审查范围', '## 审查结果', '## 设计一致性比对'],
  '05-archive-summary.md': [
    '## 功能总结',
    '## 变更文件清单',
    '## 核心实现复盘',
    '## 遗留问题与迭代建议',
    '## 工件索引',
  ],
}

/** 精简档标注识别：独占一行的「档位：精简」（全/半角冒号、冒号后零或多个空白）；m 标志使 ^ 匹配每行行首 */
export function liteTier(content: string) {
  return markdown(content).lines.some((line) => /^档位[：:]\s*精简\s*$/.test(line))
}

/** 校验工件章节完整性，返回缺失章节警告；非清单内文件返回空（不校验） */
export function validateArtifact(fileName: string, content: string): string[] {
  const required = ARTIFACT_SCHEMAS[fileName]
  if (!required) return []
  const list =
    fileName === '02-design-plan.md' && liteTier(content)
      ? required.map((h) => (h === '## 三、架构/数据设计' ? '## 三、技术要点' : h))
      : required
  const headers = sections(content)
  return list.filter((h) => !headers.has(h)).map((h) => `缺失章节：${h}`)
}

// 共享同一次围栏解析语义，示例、注释与正文中的裁决不会相互混用。
export function markdown(content: string) {
  const lines: string[] = []
  const manifests: string[] = []
  let fence = ''
  let manifest: string[] | undefined
  let comment = false
  for (let line of content.split(/\r?\n/)) {
    if (fence) {
      const plain = line.trimEnd().replace(/^ {0,3}/, '')
      if (plain.startsWith(fence) && /^(`+|~+)$/.test(plain)) {
        if (manifest) manifests.push(manifest.join('\n'))
        manifest = undefined
        fence = ''
      } else manifest?.push(line)
      continue
    }
    if (comment) {
      const end = line.indexOf('-->')
      if (end < 0) continue
      line = line.slice(end + 3)
      comment = false
    }
    line = line.replace(/<!--[\s\S]*?-->/g, '')
    if (line.includes('<!--')) {
      comment = true
      line = line.slice(0, line.indexOf('<!--'))
    }
    const code = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1]
    if (code) {
      fence = code
      if (/^~~~flowneo[ \t]*$/.test(line)) manifest = []
    } else if (!/^(?: {4}|\t)/.test(line)) lines.push(line)
  }
  return { lines, manifests }
}

export function sections(content: string) {
  const result = new Map<string, string[]>()
  let section = ''
  for (const line of markdown(content).lines) {
    if (/^##\s/.test(line)) {
      section = line.trim()
      if (!result.has(section)) result.set(section, [])
    } else if (section) result.get(section)!.push(line)
  }
  return result
}

export function assertArtifact(file: string, content: string) {
  const errors = validateArtifact(file, content)
  const parts = sections(content)
  for (const h of ARTIFACT_SCHEMAS[file] ?? []) {
    const title = h === '## 三、架构/数据设计' && liteTier(content) ? '## 三、技术要点' : h
    const lines = parts.get(title)
    if (!lines) continue
    const body = lines
      .filter((_, i) => !/^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? ''))
      .map((line) =>
        line
          .replace(/<[^>]*>/g, '')
          .replace(/^\s*[-*]?\s*(档位|理由|边界|Q|A)\s*[:：]/, '')
          .trim(),
      )
      .filter((line) => !/^(#|待补|待定|待填|未填写|TODO|TBD|N\/A|占位)/i.test(line))
      .join('')
      .replace(/[^\p{L}\p{N}]/gu, '')
    if (!body || /^(?:TODO|TBD|待填|待定|占位)+$/i.test(body)) errors.push('空章节 ' + title)
  }
  if (errors.length) throw Error('VALIDATION_FAILED ' + file + ' ' + errors.join(', '))
}

// 仅统计定义。正文引用、示例和注释不应扩充验收范围。
export function acceptanceIds(body: string) {
  const ids = new Set<string>()
  for (const row of sections(body).get('## 验收标准') ?? []) {
    const line = row
      .trim()
      .replace(/^(?:[-*+]|\d+[.)、])\s+/, '')
      .replace(/^\|\s*/, '')
    const match = line.match(/^(?:\*\*|\x60)?(A\d+)(?:\*\*|\x60)?(?=\s|[|.、：:）)]|$)/)
    if (!match) continue
    const id = match[1]
    if (ids.has(id)) throw Error('VALIDATION_FAILED 验收编号重复 ' + id)
    if (!/[\p{L}\p{N}]/u.test(line.slice(match[0].length))) throw Error('VALIDATION_FAILED 验收内容缺失 ' + id)
    ids.add(id)
  }
  if (!ids.size) throw Error('VALIDATION_FAILED 验收章节需在行首、列表或表格首列定义 A 编号')
  return ids
}
