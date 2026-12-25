// src/hooks/pre-tool-use.ts
import { readFileSync as readFileSync4 } from "node:fs";
import { fileURLToPath } from "node:url";

// src/lib/guard.ts
import { join as join4 } from "node:path";
import { existsSync as existsSync3 } from "node:fs";
import { randomUUID as randomUUID5 } from "node:crypto";

// src/lib/design.ts
import { existsSync as existsSync2, realpathSync, renameSync as renameSync3, readdirSync as readdirSync2, lstatSync as lstatSync2, readFileSync as readFileSync3, rmSync as rmSync3 } from "node:fs";
import { join as join3, relative, resolve as resolve2, sep, isAbsolute } from "node:path";

// src/lib/install-files.ts
import { randomUUID, createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
var digest = (data) => createHash("sha256").update(data).digest("hex");
function readProjectFile(cwd, rel) {
  const parts = rel.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\:]/.test(part))) {
    throw new Error(`\u65E0\u6548\u5B89\u88C5\u8DEF\u5F84 ${rel}`);
  }
  let path = cwd;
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

// src/lib/workflow-store.ts
import { randomUUID as randomUUID3 } from "node:crypto";
import { existsSync, mkdirSync as mkdirSync2, readdirSync, rmSync as rmSync2, writeFileSync as writeFileSync2, renameSync as renameSync2 } from "node:fs";
import { join as join2, resolve } from "node:path";

// src/lib/workflow.ts
import { randomUUID as randomUUID2 } from "node:crypto";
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
var requestCode = () => randomUUID2().replaceAll("-", "").slice(0, 10).toUpperCase();
var done = (w) => ["cancelled", "archived", "retained", "archive_pending", "archiving"].includes(w.state);
function record(w, op, event, to, reason2 = "", evidence) {
  const { state: from, design, execution, decision } = w;
  w.state = to;
  w.updated = (/* @__PURE__ */ new Date()).toISOString();
  w.log.push({
    ...op,
    event,
    from,
    to,
    reason: reason2,
    at: w.updated,
    seq: ++w.seq,
    evidence,
    requestId: design?.requestId,
    revision: w.revision,
    runId: execution?.runId,
    ...decision && decision.seq === w.seq ? { decision: { ...decision } } : {},
    ...design ? { answers: { ...design.answers } } : {}
  });
}
function invalidate(w, op, stage, reason2) {
  w.requestId = requestCode();
  if (w.design) w.prior = w.design;
  delete w.design;
  delete w.decision;
  delete w.execution;
  w.checks = {};
  w.artifacts = w.artifacts.slice(0, stage - 1);
  if (stage === 2) w.policy.designMode = "required";
  record(w, op, "invalidate", stage === 1 ? "exploring" : "draft", reason2);
}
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
function readBinding(cwd, sessionId) {
  assertSessionId(sessionId);
  const raw = readProjectFile(cwd, ".flow-neo/sessions/" + sessionId + ".md")?.toString();
  const slug = raw?.match(/^task:\s*(\S+)\s*$/m)?.[1];
  return slug ? safeName(slug) : null;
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

// src/lib/config.ts
var DEFAULT_CONFIG = {
  reminders: { perTurn: true },
  archive: { strategy: "prompt" },
  lint: { routerLimit: 1500 },
  schema: { strictness: "loose" },
  stages: { skipDesign: false, skipReview: false, multiAgentDiscussion: false },
  workflow: { guard: "auto" }
};
var enums = {
  "archive.strategy": ["auto", "manual", "prompt"],
  "schema.strictness": ["strict", "loose"],
  "workflow.guard": ["auto", "required"]
};
var record2 = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function inspectConfig(cwd) {
  const config = structuredClone(DEFAULT_CONFIG);
  const errors = [];
  try {
    const file = readProjectFile(cwd, ".flow-neo/config/plugin.config.json");
    const raw = file ? JSON.parse(file.toString()) : {};
    if (!record2(raw)) throw Error("\u914D\u7F6E\u5FC5\u987B\u4E3A\u5BF9\u8C61");
    for (const [group, fields] of Object.entries(config)) {
      const section = raw[group];
      if (section === void 0) continue;
      if (!record2(section)) {
        errors.push(group);
        continue;
      }
      for (const [key, fallback] of Object.entries(fields)) {
        const name = group + "." + key;
        const v = section[key];
        if (v === void 0) continue;
        if (typeof v !== typeof fallback || typeof v === "string" && !enums[name]?.includes(v) || typeof v === "number" && (!Number.isSafeInteger(v) || v <= 0))
          errors.push(name);
        else Object.assign(fields, { [key]: v });
      }
    }
  } catch (e) {
    errors.push(String(e));
  }
  return { config, errors };
}
function checkedConfig(cwd) {
  const { config, errors } = inspectConfig(cwd);
  if (errors.length) throw Error("INVALID_CONFIG " + errors.join(", "));
  return config;
}

// src/lib/workflow-store.ts
var taskRoot = (slug) => ".flow-neo/tasks/" + safeName(slug);
var json = (x) => JSON.stringify(x, null, 2) + "\n";
var hash = (x) => digest(JSON.stringify(x));
function put(cwd, path, data) {
  readProjectFile(cwd, path);
  replaceFile(join2(cwd, path), Buffer.from(data), 384);
}
function read(cwd, path) {
  return readProjectFile(cwd, path)?.toString("utf8");
}
function names(cwd, relative2) {
  read(cwd, relative2 + "/.flowneo-check");
  const path = join2(cwd, relative2);
  return existsSync(path) ? readdirSync(path).sort() : [];
}
function lock(cwd, name, run) {
  const rel = ".flow-neo/runtime/" + name + ".lock";
  const path = join2(cwd, rel);
  const body = json({ pid: process.pid, id: randomUUID3() });
  const start = Date.now();
  for (; ; ) {
    requireFlow(Date.now() - start < 1200, "LOCK_BUSY " + name);
    const old = read(cwd, rel);
    if (old !== void 0) {
      try {
        const { pid } = JSON.parse(old);
        if (Number.isSafeInteger(pid) && pid > 0) process.kill(pid, 0);
      } catch (error) {
        if (error.code === "ESRCH" && read(cwd, rel) === old) {
          try {
            renameSync2(path, path + "." + randomUUID3() + ".stale");
          } catch (e) {
            if (e.code !== "ENOENT") throw e;
          }
          continue;
        }
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      continue;
    }
    mkdirSync2(join2(cwd, ".flow-neo/runtime"), { recursive: true });
    try {
      writeFileSync2(path, body, { flag: "wx", mode: 384 });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  try {
    return run();
  } finally {
    if (read(cwd, rel) === body) rmSync2(path);
  }
}
var taskLock = (cwd, slug, run) => lock(cwd, "task-" + safeName(slug), run);
function projectId(cwd, create = false) {
  const rel = ".flow-neo/runtime/project-id";
  const id = read(cwd, rel);
  if (!id && create && id === void 0) {
    const value = randomUUID3();
    put(cwd, rel, value);
    return value;
  }
  requireFlow(id && /^[a-f0-9-]{36}$/.test(id), "INVALID_PROJECT");
  return id;
}
function isSimulation(cwd) {
  const id = process.env.FLOWNEO_BENCH_RUN;
  return !!id && /^bench-cell-[\w-]+$/.test(resolve(cwd).split(/[\\/]/).pop()) && read(cwd, ".git/flowneo-benchmark") === id;
}
function load(cwd, slug, root = taskRoot(slug)) {
  const raw = read(cwd, root + "/workflow.json");
  requireFlow(raw, "MIGRATION_REQUIRED " + slug);
  const w = JSON.parse(raw);
  requireFlow(
    w?.schemaVersion === 1 && w.slug === slug && Object.hasOwn(stages, w.state) && w.projectId === projectId(cwd) && w.taskId && /^[A-F0-9]{10}$/.test(w.requestId) && w.seq > 0 && w.seq === w.log?.length && w.log.every((e, i) => e.seq === i + 1 && e.from === (i ? w.log[i - 1].to : "exploring")) && w.log.at(-1)?.to === w.state && Array.isArray(w.holds) && Array.isArray(w.artifacts) && ["required", "waiver"].includes(w.policy?.designMode) && ["required", "waiver"].includes(w.policy.reviewMode) && ["prompt", "auto", "manual"].includes(w.policy.archiveStrategy) && ["auto", "required"].includes(w.policy.guard) && ["ordinary", "simulation"].includes(w.context) && w.context === "simulation" === isSimulation(cwd),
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
    ...w.design ? [
      "\u8BF7\u6C42 " + w.design.requestId + " \xB7 \u5F85\u7B54 " + openQuestions(w.design).join(", "),
      "\u5DF2\u9009 " + JSON.stringify(w.design.answers)
    ] : []
  ].join("\n") + "\n";
}
function save(cwd, w, root = taskRoot(w.slug)) {
  put(cwd, root + "/workflow.json", json(w));
  put(cwd, root + "/status.md", summary(w));
}
var bindingFile = (s) => {
  assertSessionId(s);
  return ".flow-neo/sessions/" + s + ".md";
};
function matches(cwd, w, sid) {
  if (!sid || sid !== w.ownerSession) return false;
  const raw = read(cwd, bindingFile(sid));
  return raw?.split("\n").slice(0, 3).join("\n") === bindingText(w).trim();
}
function bindingText(w) {
  return "task: " + w.slug + "\ntaskId: " + w.taskId + "\nepoch: " + w.bindingEpoch + "\n";
}

// src/lib/design.ts
var files = Object.keys(ARTIFACT_SCHEMAS);
function projectPath(cwd, raw, allowTask = false) {
  requireFlow(
    typeof raw === "string" && raw.length && !/[\0\r\n]/.test(raw) && !raw.split(/[\\/]/).includes(".."),
    "OUT_OF_SCOPE \u975E\u6CD5\u8DEF\u5F84"
  );
  let base = resolve2(cwd);
  let full = resolve2(base, raw);
  if (process.platform === "darwin") {
    const canonical = (s) => s.replace(/^\/(tmp|var)(?=\/)/, (prefix) => realpathSync(prefix));
    base = canonical(base);
    full = canonical(full);
  }
  const rel = relative(base, full).split(sep).join("/");
  requireFlow(
    rel && !isAbsolute(rel) && !/^(?:\.\.|\.git)(?:\/|$)/i.test(rel) && !/[\\:*?"<>|]/.test(rel) && (allowTask || !/^\.flow-neo(?:\/|$)/i.test(rel)),
    "OUT_OF_SCOPE " + raw
  );
  let path = cwd;
  for (const item of rel.split("/")) {
    path = join3(path, item);
    const st = lstatSync2(path, { throwIfNoEntry: false });
    requireFlow(!st || st.isDirectory() || st.isFile() && st.nlink === 1, "OUT_OF_SCOPE \u94FE\u63A5\u6216\u7279\u6B8A\u8DEF\u5F84 " + rel);
  }
  return rel;
}
var contains = (scope, path) => scope.some((s) => s.endsWith("/") ? path.startsWith(s) : path === s);
var overlaps = (a, b) => {
  const fold = (s) => s.normalize().toLowerCase();
  return a.some((x) => b.some((y) => contains([fold(x)], fold(y)) || contains([fold(y)], fold(x))));
};
function validateScope(cwd, s) {
  requireFlow(
    typeof s === "string" && !isAbsolute(s) && s.replace(/\/$/, "") === projectPath(cwd, s),
    "OUT_OF_SCOPE \u53EA\u63A5\u53D7\u76F8\u5BF9\u6587\u4EF6\u548C\u4EE5 / \u7ED3\u5C3E\u7684\u76EE\u5F55"
  );
  const st = lstatSync2(join3(cwd, s), { throwIfNoEntry: false });
  requireFlow(!st || st.isDirectory() === s.endsWith("/"), "OUT_OF_SCOPE \u6587\u4EF6\u6216\u76EE\u5F55\u4E0D\u5339\u914D");
}
function tree(cwd, scope) {
  const out = /* @__PURE__ */ Object.create(null);
  function collect(s) {
    validateScope(cwd, s);
    if (!existsSync2(join3(cwd, s))) return;
    if (s.endsWith("/")) {
      for (const f of readdirSync2(join3(cwd, s), { withFileTypes: true }).sort(
        (a, b) => a.name.localeCompare(b.name)
      )) {
        collect(s + f.name + (f.isDirectory() ? "/" : ""));
      }
    } else out[s] = digest(readFileSync3(join3(cwd, s)));
  }
  for (const s of scope) collect(s);
  return out;
}
function identity(w, d, revision, inputDigest, designDigest) {
  return hash([
    w.projectId,
    w.taskId,
    w.context,
    revision,
    inputDigest,
    designDigest,
    w.policy,
    d.scope,
    d.tasks,
    d.questions
  ]);
}
var approvalHash = (d) => hash([d.digest, d.requestId, d.answers]);
var revisionDir = (w, n) => taskRoot(w.slug) + "/revisions/R" + n;
function drift(cwd, w) {
  const d = w.design;
  if (!d) return null;
  const dir = revisionDir(w, w.revision);
  for (const [n, expected] of [d.inputDigest, d.designDigest].entries()) {
    if (expected === null) continue;
    const current = read(cwd, taskRoot(w.slug) + "/" + files[n])?.replace(/\r\n?/g, "\n");
    const original = read(cwd, dir + "/" + files[n]);
    if (!current || current !== original || digest(current) !== expected) return n ? 2 : 1;
  }
  const frozen = JSON.parse(read(cwd, dir + "/manifest.json") ?? "null");
  if (!frozen || frozen.digest !== d.digest || d.revision !== w.revision || [d, frozen].some((m) => identity(w, m, m.revision, m.inputDigest, m.designDigest) !== d.digest) || w.decision && w.decision.approvedDigest !== approvalHash(d))
    return 2;
  return null;
}

// src/lib/engine.ts
import { randomUUID as randomUUID4 } from "node:crypto";

// src/lib/approval.ts
function validDecision(w) {
  const d = w.design;
  const a = w.decision;
  if (!d || !a || a.requestId !== d.requestId || a.approvedDigest !== approvalHash(d) || openQuestions(d).length)
    return false;
  const e = w.log[a.seq - 1];
  if (e?.decision?.decisionId !== a.decisionId || e.revision !== d.revision || e.requestId !== d.requestId)
    return false;
  if (a.kind === "policy_waiver")
    return a.source === "policy" && w.policy.designMode === "waiver" && !d.designDigest && e.event === "policy_waiver";
  return e.event === "approve" && d.designDigest !== null && d.submittedSeq < a.seq && (w.context === "ordinary" ? ["host_input", "local_interactive"].includes(a.source) : a.source === "simulation");
}

// src/lib/engine.ts
function coverage(cwd, sid) {
  if (!sid) return "workflow-only";
  const raw = read(cwd, ".flow-neo/runtime/guard-" + hash(sid) + ".json");
  if (!raw) return "workflow-only";
  const info = JSON.parse(raw);
  if (info.protocol !== 1 || info.conflict) return "conflict";
  return info.probe && info.expires > Date.now() ? "verified" : "partial";
}
function conflict(cwd, w, ranges = w.design?.scope ?? []) {
  for (const slug of names(cwd, ".flow-neo/tasks")) {
    if (slug === w.slug) continue;
    let other;
    try {
      other = load(cwd, slug);
    } catch {
      continue;
    }
    if (other.state === "implementing" && !other.holds.length && overlaps(ranges, other.design?.scope ?? []))
      return slug;
  }
}
function guardCheck(cwd, w) {
  const g = coverage(cwd, w.ownerSession);
  requireFlow(g !== "conflict" && (w.policy.guard !== "required" || g === "verified"), "GUARD_UNAVAILABLE " + g);
  requireFlow(
    !w.checks.guard || w.checks.guard === g || g === "verified" || w.checks.guard === "workflow-only" && g === "partial",
    "GUARD_UNAVAILABLE \u8986\u76D6\u964D\u7EA7\uFF0C\u9700\u91CD\u65B0\u786E\u8BA4\u6062\u590D"
  );
}
function checkStart(cwd, w) {
  requireFlow(!w.holds.length && validDecision(w) && !drift(cwd, w), "APPROVAL_REQUIRED");
  requireFlow(w.ownerSession && matches(cwd, w, w.ownerSession), "BINDING_CONFLICT");
  guardCheck(cwd, w);
  const owner = conflict(cwd, w);
  requireFlow(!owner, "OUT_OF_SCOPE \u8DEF\u5F84\u5DF2\u88AB\u5360\u7528 " + owner);
}
function writable(cwd, w) {
  requireFlow(
    w.state === "implementing" && w.execution && w.execution.decisionId === w.decision?.decisionId && w.execution.startSeq > w.decision.seq && w.log[w.execution.startSeq - 1]?.runId === w.execution.runId,
    "START_REQUIRED " + w.state
  );
  checkStart(cwd, w);
}
function refresh(cwd, w) {
  if (done(w)) return;
  const stage = drift(cwd, w);
  if (!stage && w.design && w.checks.pending && !w.holds.includes("unverified-write") && w.checks.pending !== hash(tree(cwd, w.design.scope))) {
    w.holds.push("unverified-write");
    record(
      w,
      { actionId: randomUUID4(), fingerprint: "external-drift" },
      "hold",
      w.state,
      "\u6279\u51C6\u524D\u6587\u4EF6\u53D8\u5316\uFF0C\u8BF7\u6838\u5BF9\u5DEE\u5F02"
    );
    save(cwd, w);
    return;
  }
  if (stage) {
    invalidate(w, { actionId: randomUUID4(), fingerprint: "drift" }, stage, "\u9700\u6C42\u6216\u65B9\u6848\u5DF2\u53D8\u66F4");
    save(cwd, w);
  }
}

// src/lib/guard.ts
var readTools = /* @__PURE__ */ new Set([
  "Read",
  "Glob",
  "Grep",
  "LS",
  "ToolSearch",
  "AskUserQuestion",
  "Skill",
  "WebSearch",
  "WebFetch",
  "TodoWrite"
]);
var writeTools = /* @__PURE__ */ new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
function safeCommand(command) {
  if (/[\r\n\0]/.test(command)) return false;
  const root = process.env.CLAUDE_PLUGIN_ROOT ?? process.env.PLUGIN_ROOT;
  const prefix = root && !/[$\x60"\\]/.test(root) ? 'node "' + join4(root, "dist/cli.js") + '" ' : "";
  const cli = ["node .flow-neo/runtime/flowneo.mjs ", "flowneo ", ...prefix ? [prefix] : []].find(
    (p) => command.startsWith(p)
  );
  if (cli) {
    const rest = command.slice(cli.length).replace(/^task new (?:"[\p{L}\p{N} _./:-]+"|'[\p{L}\p{N} _./:-]+')(?= |$)/u, "task new NAME");
    return /^(?:task|design|review|archive|doctor)(?: [\p{L}\p{N}_.:/-]+)*$/u.test(rest) && !rest.includes(" --verify-tool ") && !/^(?:task (?:start|cancel|resume)|design (?:approve|answer|revoke)|archive (?:move|keep))\b/.test(rest);
  }
  return /^(?:pwd|ls|cat|head|tail|wc|grep|rg)(?: [\p{L}\p{N}_.:/-]+)*$/u.test(command) && !command.includes("--pre") && !command.includes("--hostname-bin");
}
function classify(cwd, input) {
  const name = input.tool_name ?? "";
  const args = input.tool_input ?? {};
  if (readTools.has(name)) return { kind: "read", paths: [] };
  if (name === "Bash" || name === "shell_command") {
    return { kind: safeCommand(args.command ?? "") ? "read" : "opaque", paths: [] };
  }
  const raw = [];
  if (writeTools.has(name)) {
    const file = args.file_path ?? args.filePath ?? args.notebook_path;
    if (file) raw.push(file);
  } else if (name === "apply_patch") {
    const lines = (args.command ?? args.patch ?? "").replace(/\r\n/g, "\n").trimEnd().split("\n");
    requireFlow(lines.shift() === "*** Begin Patch" && lines.pop() === "*** End Patch", "INVALID_PATCH");
    for (const line of lines) {
      if (!line.startsWith("***")) continue;
      if (line === "*** End of File") continue;
      const m = line.match(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/);
      requireFlow(m && m[1] === m[1].trim(), "INVALID_PATCH");
      raw.push(m[1]);
    }
  }
  if (!raw.length) return { kind: "unknown", paths: [] };
  return { kind: "write", paths: raw.map((path) => projectPath(cwd, path, true)) };
}
function guardPath(sid) {
  return ".flow-neo/runtime/guard-" + hash(sid) + ".json";
}
function observeHost(cwd, sid, entry) {
  const path = guardPath(sid);
  const raw = read(cwd, path);
  const old = raw && JSON.parse(raw);
  const conflict2 = !!old && (old.entry !== entry || old.protocol !== 1 || old.conflict === true);
  put(cwd, path, json({ ...old || {}, protocol: 1, entry, conflict: conflict2, lastPreToolUse: (/* @__PURE__ */ new Date()).toISOString() }));
}
function check(cwd, w, sid, op, tool) {
  requireFlow(matches(cwd, w, sid), "BINDING_CONFLICT");
  const active = JSON.parse(read(cwd, guardPath(sid)) ?? "{}");
  requireFlow(!active.conflict, "GUARD_UNAVAILABLE \u68C0\u6D4B\u5230\u591A\u4E2A\u5199\u524D\u5165\u53E3");
  requireFlow(!w.holds.length && !done(w), "PAUSED " + w.state);
  checkedConfig(cwd);
  const n = stageOf(w);
  const artifact2 = taskRoot(w.slug) + "/" + files[n - 1];
  const draft = !["pending", "approved"].includes(w.state);
  if (op.kind === "write" && op.paths.every((p) => p === artifact2) && draft) return;
  writable(cwd, w);
  requireFlow(op.kind !== "unknown", "UNVERIFIED_TOOL " + tool);
  if (w.policy.guard === "required") {
    const detail = JSON.parse(read(cwd, guardPath(sid)) ?? "{}");
    requireFlow(detail.probe === tool && op.kind === "write", "GUARD_UNAVAILABLE " + tool);
  }
  if (op.kind === "opaque") {
    requireFlow(w.policy.guard === "auto", "GUARD_UNAVAILABLE shell");
    return;
  }
  requireFlow(
    op.paths.every((p) => !/^\.flow-neo\//i.test(p) && contains(w.design.scope, p)) && !conflict(cwd, w, op.paths),
    "OUT_OF_SCOPE \u8865\u4E01\u542B\u8303\u56F4\u5916\u6587\u4EF6"
  );
}
function observation(cwd, w, input, op, event, reason2) {
  const o = {
    id: hash(input.tool_use_id || randomUUID5()),
    taskId: w.taskId,
    revision: w.revision,
    requestId: w.design?.requestId,
    runId: w.execution?.runId,
    seq: w.seq,
    bindingEpoch: w.bindingEpoch,
    tool: input.tool_name ?? "?",
    event,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    kind: op.kind,
    paths: op.paths,
    reason: reason2
  };
  const root = taskRoot(w.slug) + "/observations/" + o.id;
  const suffix = event === "allowed" || event === "denied" ? ".pre.json" : ".post.json";
  const path = root + suffix;
  if (!read(cwd, path)) put(cwd, path, json(o));
  return o;
}
function unbound(cwd, sid, op) {
  for (const slug of names(cwd, ".flow-neo/tasks")) {
    let w;
    try {
      w = load(cwd, slug);
    } catch {
      continue;
    }
    if (done(w)) continue;
    if (!sid && !w.ownerSession && (w.state === "exploring" || w.state === "draft") && op.paths.length && op.paths.every((p) => p === taskRoot(slug) + "/" + files[stageOf(w) - 1]))
      return;
    if (sid && w.ownerSession === sid) throw Error("BINDING_CONFLICT " + slug);
    if (overlaps(w.design?.scope ?? [], op.paths)) {
      throw Error("BINDING_CONFLICT " + slug);
    }
  }
  requireFlow(!op.paths.some((p) => /^\.flow-neo\//i.test(p)), "BINDING_CONFLICT \u5DE5\u4F5C\u6D41\u76EE\u5F55\u53D7\u4FDD\u62A4");
}
function preTool(cwd, sid, input, entry = "library") {
  try {
    if (!existsSync3(join4(cwd, ".flow-neo"))) return;
    const slug = sid && readBinding(cwd, sid);
    if (sid && (slug || existsSync3(join4(cwd, ".flow-neo/runtime")))) observeHost(cwd, sid, entry);
    let op;
    try {
      op = classify(cwd, input);
    } catch (err) {
      if (slug || names(cwd, ".flow-neo/tasks").length) throw err;
      return;
    }
    if (op.kind === "read") return;
    if (sid && op.paths.length === 1 && op.paths[0] === ".flow-neo/runtime/probe-" + hash(sid)) {
      const path = guardPath(sid);
      put(
        cwd,
        path,
        json({ ...JSON.parse(read(cwd, path) ?? "{}"), lastDeniedProbe: input.tool_name, probeTime: Date.now() })
      );
      return "FLOWNEO_PROBE \u5DF2\u62D2\u7EDD\u63A2\u6D4B\u5199\u5165";
    }
    if (!slug || !sid) {
      unbound(cwd, sid, op);
      return;
    }
    return taskLock(cwd, slug, () => {
      const w = load(cwd, slug);
      refresh(cwd, w);
      if (input.tool_use_id && read(cwd, taskRoot(slug) + "/observations/" + hash(input.tool_use_id) + ".post.json")) {
        return "DUPLICATE_TOOL_CALL \u5DF2\u5B8C\u6210\u7684\u5DE5\u5177\u8C03\u7528\u4E0D\u80FD\u91CD\u7528";
      }
      let reason2;
      try {
        check(cwd, w, sid, op, input.tool_name ?? "");
      } catch (e) {
        reason2 = String(e);
      }
      if (!op.paths.every((p) => p.startsWith(taskRoot(slug) + "/")) || !op.paths.length) {
        observation(cwd, w, input, op, reason2 ? "denied" : "allowed", reason2);
      }
      return reason2;
    });
  } catch (error) {
    return "FlowNeo " + String(error);
  }
}

// src/hooks/pre-tool-use.ts
var reason;
try {
  const raw = readFileSync4(0, "utf8");
  const input = JSON.parse(raw);
  reason = preTool(process.cwd(), parseSessionId(raw), input, fileURLToPath(import.meta.url));
} catch (e) {
  reason = "FlowNeo \u5199\u524D\u68C0\u67E5\u5931\u8D25 " + String(e);
}
if (reason)
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason: reason
      }
    })
  );
