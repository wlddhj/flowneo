// src/hooks/session-start.ts
import { readFileSync as readFileSync3 } from "node:fs";

// src/lib/inject.ts
function hookContext(event, context2) {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: event, additionalContext: context2 }
  });
}

// src/lib/router.ts
import { existsSync as existsSync2, readFileSync as readFileSync2 } from "node:fs";
import { join as join4 } from "node:path";

// src/lib/workflow-store.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { join as join3, resolve } from "node:path";

// src/lib/install-files.ts
import { randomUUID, createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
function readProjectFile(cwd2, rel) {
  const parts = rel.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\:]/.test(part))) {
    throw new Error(`\u65E0\u6548\u5B89\u88C5\u8DEF\u5F84 ${rel}`);
  }
  let path = cwd2;
  for (const [i, part] of parts.entries()) {
    path = join(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return void 0;
    if (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) {
      throw new Error(`\u5B89\u88C5\u8DEF\u5F84\u5B58\u5728\u94FE\u63A5\u6216\u7C7B\u578B\u51B2\u7A81 ${path}`);
    }
  }
  try {
    return readFileSync(path);
  } catch (error) {
    if (error.code === "ENOENT") return void 0;
    throw error;
  }
}
function replaceFile(path, data, mode) {
  if (!data) {
    rmSync(path);
    return;
  }
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, data, { flag: "wx", mode });
    renameSync(tmp, path);
  } finally {
    rmSync(tmp, { force: true });
  }
}

// src/lib/tasks.ts
import { existsSync, mkdirSync as mkdirSync2, readdirSync, rmSync as rmSync2, lstatSync as lstatSync2, utimesSync, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join2 } from "node:path";

// src/lib/workflow.ts
var stages = {
  exploring: 1,
  draft: 2,
  pending: 2,
  approved: 2,
  implementing: 3,
  reviewing: 4,
  delivering: 5,
  archive_pending: 5,
  retained: 5,
  archiving: 5,
  archived: 5,
  cancelled: 0
};
function requireFlow(condition, message) {
  if (!condition) throw Error(message);
}
var stageOf = (w) => stages[w.cancelledFrom ?? w.state];
var openQuestions = (d) => d?.questions.filter((q) => !d.answers[q.id]).map((q) => q.id) ?? [];
var nextSteps = {
  exploring: "\u5B8C\u6210 01 \u540E\u8FDB\u5165\u8BBE\u8BA1\uFF0C\u8C41\u514D\u4ECD\u9700\u7528\u6237\u5B9E\u65BD\u6307\u4EE4",
  draft: "\u51C6\u5907\u5E76\u63D0\u4EA4 02 \u65B9\u6848",
  pending: "\u5C55\u793A\u5168\u6587\u3001\u9009\u9879\u548C\u8BF7\u6C42\u7F16\u53F7\uFF0C\u7B49\u5F85\u7528\u6237\u660E\u786E\u6279\u51C6",
  approved: "\u65B9\u6848\u5DF2\u6279\u51C6\uFF0C\u7B49\u5F85\u5F00\u5DE5\u6307\u4EE4",
  implementing: "\u53EA\u5728\u6388\u6743\u8303\u56F4\u5B9E\u65BD\uFF0C\u63D0\u4EA4 03 \u81EA\u6D4B\u7ED3\u679C",
  reviewing: "\u53EA\u8BFB\u5BA1\u67E5\uFF0C\u660E\u786E\u901A\u8FC7\u6216\u9000\u56DE",
  delivering: "\u586B\u5199\u5E76\u6838\u5BF9 05 \u4EA4\u4ED8\u6458\u8981",
  archive_pending: "\u7B49\u5F85\u7528\u6237\u5355\u72EC\u9009\u62E9\u5F52\u6863\u6216\u4FDD\u7559",
  retained: "\u5DF2\u4EA4\u4ED8\u4FDD\u7559\uFF0C\u53EF\u53E6\u884C\u5F52\u6863",
  archiving: "\u6062\u590D\u672A\u5B8C\u6210\u7684\u5F52\u6863",
  archived: "\u5DF2\u5F52\u6863\uFF0C\u53EA\u8BFB",
  cancelled: "\u5DF2\u53D6\u6D88\uFF0C\u53EA\u8BFB"
};

// src/lib/tasks.ts
function safeName(s) {
  if (!s || !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,159}$/u.test(s) || s.endsWith(".")) throw Error("INVALID_NAME");
  return s;
}
function assertSessionId(s) {
  if (typeof s !== "string" || s === "unknown" || !/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,159}$/.test(s))
    throw new Error("invalid sessionId");
}
function readBinding(cwd2, sessionId2) {
  assertSessionId(sessionId2);
  const raw = readProjectFile(cwd2, ".flow-neo/sessions/" + sessionId2 + ".md")?.toString();
  const slug = raw?.match(/^task:\s*(\S+)\s*$/m)?.[1];
  return slug ? safeName(slug) : null;
}
var RE_TASK = /^task:\s*(.*)$/m;
var RE_STAGE = /^stage:\s*(.*)$/m;
function managedTraces(cwd2, root) {
  return ["revisions", "runs", "observations", "legacy"].some((name) => existsSync(join2(cwd2, root, name))) || !!readProjectFile(cwd2, root.replace(/\/$/, "") + "/status.md")?.toString().includes(" \xB7 seq ");
}
function listTasks(cwd2) {
  readProjectFile(cwd2, ".flow-neo/tasks/.flowneo-check");
  const dir = join2(cwd2, ".flow-neo/tasks");
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const root = ".flow-neo/tasks/" + safeName(entry.name) + "/";
      const current = readProjectFile(cwd2, root + "workflow.json");
      if (current) {
        const w = JSON.parse(current.toString());
        if (!w.taskId || !stageOf(w)) throw Error("INVALID_STATE");
        out.push({ slug: entry.name, task: w.task, stage: String(stageOf(w)) });
        continue;
      }
      if (managedTraces(cwd2, root)) throw Error("INVALID_STATE");
      const raw = readProjectFile(cwd2, root + "status.md")?.toString();
      if (raw)
        out.push({
          slug: entry.name,
          task: raw.match(RE_TASK)?.[1]?.trim() ?? "",
          stage: raw.match(RE_STAGE)?.[1]?.trim() ?? ""
        });
    } catch {
      out.push({ slug: entry.name, task: "\u72B6\u6001\u635F\u574F\uFF0C\u8BF7\u8BCA\u65AD", stage: "?" });
    }
  }
  return out.sort((a, b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}
function cleanSessions(cwd2, maxAgeMs, active) {
  readProjectFile(cwd2, ".flow-neo/sessions/.flowneo-check");
  const dir = join2(cwd2, ".flow-neo/sessions");
  if (!existsSync(dir)) return 0;
  let removed = 0;
  const cutoff = Date.now() - maxAgeMs;
  for (const f of readdirSync(dir)) {
    if (!f.endsWith(".md")) continue;
    const file = join2(dir, f);
    const stat = lstatSync2(file, { throwIfNoEntry: false });
    if (!stat?.isFile()) continue;
    if (f === active + ".md" && active) {
      utimesSync(file, /* @__PURE__ */ new Date(), /* @__PURE__ */ new Date());
    } else if (stat.mtimeMs < cutoff) {
      rmSync2(file);
      removed++;
    }
  }
  return removed;
}
function parseSessionId(input) {
  try {
    const v = JSON.parse(input)?.session_id;
    assertSessionId(v);
    return v;
  } catch {
    return null;
  }
}

// src/lib/schema.ts
var ARTIFACT_SCHEMAS = {
  "01-need-explore.md": [
    "## \u7528\u6237\u539F\u59CB\u9700\u6C42",
    "## \u6838\u5FC3\u5F00\u53D1\u76EE\u6807",
    "## \u9700\u6C42\u8FB9\u754C\u4E0E\u4E0D\u505A\u4E8B\u9879",
    "## \u8FD0\u884C\u73AF\u5883\u4E0E\u517C\u5BB9\u8981\u6C42",
    "## \u9A8C\u6536\u6807\u51C6",
    "## \u5F85\u786E\u8BA4\u95EE\u9898\u4E0E\u7ED3\u8BBA"
  ],
  "02-design-plan.md": ["## \u4E00\u3001\u9700\u6C42\u89C4\u683C", "## \u4E8C\u3001\u529F\u80FD\u8BBE\u8BA1", "## \u4E09\u3001\u67B6\u6784/\u6570\u636E\u8BBE\u8BA1", "## \u56DB\u3001\u4EFB\u52A1\u62C6\u89E3"],
  "03-task-record.md": ["## \u81EA\u6D4B\u7ED3\u679C"],
  "04-code-review.md": ["## \u5BA1\u67E5\u8303\u56F4", "## \u5BA1\u67E5\u7ED3\u679C", "## \u8BBE\u8BA1\u4E00\u81F4\u6027\u6BD4\u5BF9"],
  "05-archive-summary.md": [
    "## \u529F\u80FD\u603B\u7ED3",
    "## \u53D8\u66F4\u6587\u4EF6\u6E05\u5355",
    "## \u6838\u5FC3\u5B9E\u73B0\u590D\u76D8",
    "## \u9057\u7559\u95EE\u9898\u4E0E\u8FED\u4EE3\u5EFA\u8BAE",
    "## \u5DE5\u4EF6\u7D22\u5F15"
  ]
};

// src/lib/design.ts
var files = Object.keys(ARTIFACT_SCHEMAS);

// src/lib/workflow-store.ts
var taskRoot = (slug) => ".flow-neo/tasks/" + safeName(slug);
function put(cwd2, path, data) {
  readProjectFile(cwd2, path);
  replaceFile(join3(cwd2, path), Buffer.from(data), 384);
}
function read(cwd2, path) {
  return readProjectFile(cwd2, path)?.toString("utf8");
}
function projectId(cwd2, create = false) {
  const rel = ".flow-neo/runtime/project-id";
  const id = read(cwd2, rel);
  if (!id && create && id === void 0) {
    const value = randomUUID2();
    put(cwd2, rel, value);
    return value;
  }
  requireFlow(id && /^[a-f0-9-]{36}$/.test(id), "INVALID_PROJECT");
  return id;
}
function isSimulation(cwd2) {
  const id = process.env.FLOWNEO_BENCH_RUN;
  return !!id && /^bench-cell-[\w-]+$/.test(resolve(cwd2).split(/[\\/]/).pop()) && read(cwd2, ".git/flowneo-benchmark") === id;
}
function load(cwd2, slug, root = taskRoot(slug)) {
  const raw = read(cwd2, root + "/workflow.json");
  if (raw === void 0)
    throw Error((managedTraces(cwd2, root) ? "INVALID_STATE \u4E3B\u72B6\u6001\u4E22\u5931 " : "MIGRATION_REQUIRED ") + slug);
  let w;
  try {
    w = JSON.parse(raw);
  } catch {
    throw Error("INVALID_STATE " + slug);
  }
  requireFlow(
    w?.schemaVersion === 1 && w.slug === slug && Object.hasOwn(stages, w.state) && w.projectId === projectId(cwd2) && typeof w.task === "string" && w.task.trim() && typeof w.taskId === "string" && /^[a-f0-9-]{36}$/.test(w.taskId) && Number.isInteger(w.bindingEpoch) && w.bindingEpoch > 0 && Number.isInteger(w.revision) && w.revision >= 0 && (!w.execution || /^[a-f0-9-]{36}$/.test(w.execution.runId)) && (w.batches === void 0 || Array.isArray(w.batches) && w.batches.every((b) => /^[a-f0-9-]{36}$/.test(b?.runId) && /^[a-f0-9]{64}$/.test(b.digest))) && (!w.pause || w.holds?.includes(w.pause.reason) && /^[A-F0-9]{10}$/.test(w.pause.id) && typeof w.pause.signature === "string") && (!w.design || Array.isArray(w.design.scope) && Array.isArray(w.design.tasks) && Array.isArray(w.design.questions) && w.design.answers && typeof w.design.answers === "object") && (!["pending", "approved", "implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(
      w.state
    ) || w.design) && (!["approved", "implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(w.state) || w.decision) && (!["implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(w.state) || w.execution) && /^[A-F0-9]{10}$/.test(w.requestId) && w.seq > 0 && w.seq === w.log?.length && Array.isArray(w.log) && w.checks && typeof w.checks === "object" && !Array.isArray(w.checks) && w.log.every((e, i) => e?.seq === i + 1 && e.from === (i ? w.log[i - 1].to : "exploring")) && w.log.at(-1)?.to === w.state && Array.isArray(w.holds) && w.holds.every((h) => typeof h === "string" && h.length > 0) && Array.isArray(w.artifacts) && ["required", "waiver"].includes(w.policy?.designMode) && ["required", "waiver"].includes(w.policy.reviewMode) && ["prompt", "auto", "manual"].includes(w.policy.archiveStrategy) && ["auto", "required"].includes(w.policy.guard) && ["ordinary", "simulation"].includes(w.context) && w.context === "simulation" === isSimulation(cwd2),
    "INVALID_STATE " + slug
  );
  if (w.ownerSession !== null) assertSessionId(w.ownerSession);
  return w;
}
function summary(w) {
  return [
    "task: " + w.task,
    "slug: " + w.slug,
    "stage: " + stageOf(w),
    "artifacts: [" + w.artifacts.join(", ") + "]",
    "updated: " + w.updated,
    "",
    "\u72B6\u6001 " + w.state + " \xB7 seq " + w.seq + " \xB7 R" + w.revision,
    "\u4E0B\u4E00\u6B65 " + (w.holds.length ? "\u6682\u505C " + w.holds.join(", ") : nextSteps[w.state]),
    "\u8BBE\u8BA1 " + (w.decision?.kind ?? w.policy.designMode) + " \xB7 \u5BA1\u67E5 " + w.policy.reviewMode,
    ...w.pause ? ["\u6838\u5BF9\u7F16\u53F7 " + w.pause.id] : [],
    ...w.design ? [
      "\u8BF7\u6C42 " + w.design.requestId + " \xB7 \u5F85\u7B54 " + openQuestions(w.design).join(", "),
      "\u5DF2\u9009 " + JSON.stringify(w.design.answers)
    ] : []
  ].join("\n") + "\n";
}

// src/lib/router.ts
function routerPath(cwd2, pluginRoot) {
  const candidates = pluginRoot ? [join4(pluginRoot, "skills/_router/router.md"), join4(cwd2, ".claude/skills/_router/router.md")] : [join4(cwd2, ".claude/skills/_router/router.md"), join4(cwd2, ".codex/skills/_router/router.md")];
  return candidates.find((p) => existsSync2(p)) ?? null;
}
var RE_TASK2 = /^task:\s*(.*)$/m;
var RE_STAGE2 = /^stage:\s*(.*)$/m;
function readStatus(cwd2, slug) {
  if (read(cwd2, taskRoot(slug) + "/workflow.json") !== void 0 || managedTraces(cwd2, taskRoot(slug))) {
    const w = load(cwd2, slug);
    return { task: w.task, slug, stage: String(stageOf(w)), raw: summary(w) };
  }
  const raw = read(cwd2, taskRoot(slug) + "/status.md");
  if (!raw) return null;
  return {
    task: raw.match(RE_TASK2)?.[1]?.trim() ?? "",
    slug,
    stage: raw.match(RE_STAGE2)?.[1]?.trim() ?? "",
    raw
  };
}
function formatTaskList(cwd2) {
  const tasks = listTasks(cwd2);
  if (tasks.length === 0) return "\u65E0\u8FDB\u884C\u4E2D\u4EFB\u52A1";
  return tasks.map((t) => `${t.slug}\uFF08\u9636\u6BB5 ${t.stage || "?"}\uFF09`).join("\u3001");
}
function buildSessionContext(cwd2, pluginRoot, sessionId2) {
  const rp = routerPath(cwd2, pluginRoot);
  const router = rp ? readFileSync2(rp, "utf8") : "";
  const cli = pluginRoot ? 'node "' + join4(pluginRoot, "dist/cli.js") + '"' : "node .flow-neo/runtime/flowneo.mjs";
  const head = `<FLOWNEO_ROUTER>
${router}
</FLOWNEO_ROUTER>`;
  const sid = sessionId2 ?? "unknown";
  const sessionBlock = (bound) => `<FLOWNEO_SESSION>
session_id: ${sid}
bound: ${bound}
cli: ${cli}
</FLOWNEO_SESSION>`;
  try {
    const slug = sessionId2 ? readBinding(cwd2, sessionId2) : null;
    if (slug) {
      const status = readStatus(cwd2, slug);
      if (status) return `${head}

${sessionBlock(slug)}

<FLOWNEO_STATUS>
${status.raw}
</FLOWNEO_STATUS>`;
    }
  } catch {
    return head + "\n" + sessionBlock("invalid") + "\nFlowNeo \u7ED1\u5B9A\u6216\u4EFB\u52A1\u5F02\u5E38\uFF0C\u8BF7\u8FD0\u884C doctor";
  }
  return `${head}

${sessionBlock("none")}

<FLOWNEO_TASKS>
${formatTaskList(cwd2)}
</FLOWNEO_TASKS>`;
}
function safeSessionContext(cwd2, pluginRoot, sessionId2) {
  try {
    return buildSessionContext(cwd2, pluginRoot, sessionId2);
  } catch {
    return "FlowNeo \u65E0\u6CD5\u8BFB\u53D6\u4EFB\u52A1\u72B6\u6001\uFF0C\u8BF7\u8FD0\u884C doctor";
  }
}

// src/hooks/session-start.ts
var cwd = process.cwd();
var sessionId = null;
try {
  sessionId = parseSessionId(readFileSync3(0, "utf8"));
} catch {
  sessionId = null;
}
try {
  cleanSessions(cwd, 7 * 24 * 3600 * 1e3, sessionId);
} catch {
}
var context = safeSessionContext(cwd, process.env.PLUGIN_ROOT ?? process.env.CLAUDE_PLUGIN_ROOT, sessionId);
process.stdout.write(hookContext("SessionStart", context));
