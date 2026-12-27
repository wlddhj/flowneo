#!/usr/bin/env node

// src/cli/workflow.ts
import { createInterface } from "node:readline/promises";
import { randomUUID as randomUUID13 } from "node:crypto";

// src/lib/creation-recovery.ts
import { mkdirSync as mkdirSync4, realpathSync as realpathSync4, rmSync as rmSync7 } from "node:fs";
import { join as join7 } from "node:path";

// src/lib/session-constraints.ts
import { realpathSync as realpathSync3, rmSync as rmSync6 } from "node:fs";
import { join as join6 } from "node:path";

// src/lib/workflow-store.ts
import { randomUUID as randomUUID5 } from "node:crypto";
import { existsSync as existsSync3, mkdirSync as mkdirSync3, readdirSync as readdirSync3, rmSync as rmSync5, writeFileSync as writeFileSync3, renameSync as renameSync3 } from "node:fs";
import { join as join5, resolve as resolve2 } from "node:path";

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
  let path2 = cwd;
  for (const [i, part] of parts.entries()) {
    path2 = join(path2, part);
    const stat = lstatSync(path2, { throwIfNoEntry: false });
    if (!stat) return void 0;
    if (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) {
      throw new Error(`\u5B89\u88C5\u8DEF\u5F84\u5B58\u5728\u94FE\u63A5\u6216\u7C7B\u578B\u51B2\u7A81 ${path2}`);
    }
  }
  try {
    return readFileSync(path2);
  } catch (error) {
    if (error.code === "ENOENT") return void 0;
    throw error;
  }
}
function replaceFile(path2, data, mode) {
  if (!data) {
    rmSync(path2);
    return;
  }
  mkdirSync(dirname(path2), { recursive: true });
  const tmp = `${path2}.${randomUUID()}.tmp`;
  try {
    writeFileSync(tmp, data, { flag: "wx", mode });
    renameSync(tmp, path2);
  } finally {
    rmSync(tmp, { force: true });
  }
}
var InstallPlan = class {
  constructor(cwd) {
    this.cwd = cwd;
  }
  changes = [];
  originals = /* @__PURE__ */ new Map();
  read(rel) {
    if (!this.originals.has(rel)) this.originals.set(rel, readProjectFile(this.cwd, rel));
    return this.originals.get(rel);
  }
  set(rel, data) {
    const before = this.read(rel);
    const after = typeof data === "string" ? Buffer.from(data) : data;
    if (before ? after && before.equals(after) : !after) return;
    const mode = before ? lstatSync(join(this.cwd, rel)).mode & 511 : void 0;
    this.changes.push({ path: rel, before, after, mode });
  }
  apply() {
    const done2 = [];
    try {
      for (const change of this.changes) {
        const current = readProjectFile(this.cwd, change.path);
        if (current ? !change.before?.equals(current) : change.before) {
          throw new Error(`\u5B89\u88C5\u671F\u95F4\u6587\u4EF6\u5DF2\u53D8\u5316 ${change.path}`);
        }
        replaceFile(join(this.cwd, change.path), change.after, change.mode);
        done2.push(change);
      }
    } catch (error) {
      const failures = [];
      for (const { path: path2, before, after, mode } of done2.reverse()) {
        try {
          const current = readProjectFile(this.cwd, path2);
          if (current ? !after?.equals(current) : after) throw new Error(`\u56DE\u6EDA\u671F\u95F4\u6587\u4EF6\u5DF2\u53D8\u5316 ${path2}`);
          replaceFile(join(this.cwd, path2), before, mode);
        } catch (restoreError) {
          failures.push(restoreError);
        }
      }
      if (failures.length) throw new AggregateError([error, ...failures], "\u5B89\u88C5\u56DE\u6EDA\u672A\u5B8C\u6210\uFF0C\u8BF7\u68C0\u67E5\u9879\u76EE\u6587\u4EF6");
      throw error;
    }
  }
};
function removeEmptyDir(path2) {
  try {
    rmdirSync(path2);
  } catch (e) {
    if (!["ENOTEMPTY", "EEXIST", "ENOENT"].includes(e.code ?? "")) throw e;
  }
}

// src/lib/tasks.ts
import { existsSync as existsSync2, mkdirSync as mkdirSync2, readdirSync as readdirSync2, rmSync as rmSync4, lstatSync as lstatSync3, utimesSync, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join4 } from "node:path";

// src/lib/design.ts
import { existsSync, realpathSync, renameSync as renameSync2, readdirSync, lstatSync as lstatSync2, readFileSync as readFileSync2, rmSync as rmSync2 } from "node:fs";
import { join as join2, relative, resolve, sep, isAbsolute } from "node:path";
import { randomUUID as randomUUID3 } from "node:crypto";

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
function liteTier(content) {
  return markdown(content).lines.some((line) => /^档位[：:]\s*精简\s*$/.test(line));
}
function validateArtifact(fileName, content) {
  const required = ARTIFACT_SCHEMAS[fileName];
  if (!required) return [];
  const list = fileName === "02-design-plan.md" && liteTier(content) ? required.map((h) => h === "## \u4E09\u3001\u67B6\u6784/\u6570\u636E\u8BBE\u8BA1" ? "## \u4E09\u3001\u6280\u672F\u8981\u70B9" : h) : required;
  const headers = sections(content);
  return list.filter((h) => !headers.has(h)).map((h) => `\u7F3A\u5931\u7AE0\u8282\uFF1A${h}`);
}
function markdown(content) {
  const lines = [];
  const manifests = [];
  let fence = "";
  let manifest2;
  let comment = false;
  for (let line of content.split(/\r?\n/)) {
    if (fence) {
      const plain = line.trimEnd().replace(/^ {0,3}/, "");
      if (plain.startsWith(fence) && /^(`+|~+)$/.test(plain)) {
        if (manifest2) manifests.push(manifest2.join("\n"));
        manifest2 = void 0;
        fence = "";
      } else manifest2?.push(line);
      continue;
    }
    if (comment) {
      const end = line.indexOf("-->");
      if (end < 0) continue;
      line = line.slice(end + 3);
      comment = false;
    }
    line = line.replace(/<!--[\s\S]*?-->/g, "");
    if (line.includes("<!--")) {
      comment = true;
      line = line.slice(0, line.indexOf("<!--"));
    }
    const code2 = line.match(/^ {0,3}(`{3,}|~{3,})/)?.[1];
    if (code2) {
      fence = code2;
      if (/^~~~flowneo[ \t]*$/.test(line)) manifest2 = [];
    } else if (!/^(?: {4}|\t)/.test(line)) lines.push(line);
  }
  return { lines, manifests };
}
function sections(content) {
  const result = /* @__PURE__ */ new Map();
  let section = "";
  for (const line of markdown(content).lines) {
    if (/^##\s/.test(line)) {
      section = line.trim();
      if (!result.has(section)) result.set(section, []);
    } else if (section) result.get(section).push(line);
  }
  return result;
}
function assertArtifact(file, content) {
  const errors = validateArtifact(file, content);
  const parts = sections(content);
  for (const h of ARTIFACT_SCHEMAS[file] ?? []) {
    const title = h === "## \u4E09\u3001\u67B6\u6784/\u6570\u636E\u8BBE\u8BA1" && liteTier(content) ? "## \u4E09\u3001\u6280\u672F\u8981\u70B9" : h;
    const lines = parts.get(title);
    if (!lines) continue;
    const body = lines.filter((_, i) => !/^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")).map(
      (line) => line.replace(/<[^>]*>/g, "").replace(/^\s*[-*]?\s*(档位|理由|边界|Q|A)\s*[:：]/, "").trim()
    ).filter((line) => !/^(#|待补|待定|待填|未填写|TODO|TBD|N\/A|占位)/i.test(line)).join("").replace(/[^\p{L}\p{N}]/gu, "");
    if (!body || /^(?:TODO|TBD|待填|待定|占位)+$/i.test(body)) errors.push("\u7A7A\u7AE0\u8282 " + title);
  }
  if (errors.length) throw Error("VALIDATION_FAILED " + file + " " + errors.join(", "));
}
function acceptanceIds(body) {
  const ids = /* @__PURE__ */ new Set();
  for (const row of sections(body).get("## \u9A8C\u6536\u6807\u51C6") ?? []) {
    const line = row.trim().replace(/^(?:[-*+]|\d+[.)、])\s+/, "").replace(/^\|\s*/, "");
    const match = line.match(/^(?:\*\*|\x60)?(A\d+)(?:\*\*|\x60)?(?=\s|[|.、：:）)]|$)/);
    if (!match) continue;
    const id = match[1];
    if (ids.has(id)) throw Error("VALIDATION_FAILED \u9A8C\u6536\u7F16\u53F7\u91CD\u590D " + id);
    if (!/[\p{L}\p{N}]/u.test(line.slice(match[0].length))) throw Error("VALIDATION_FAILED \u9A8C\u6536\u5185\u5BB9\u7F3A\u5931 " + id);
    ids.add(id);
  }
  if (!ids.size) throw Error("VALIDATION_FAILED \u9A8C\u6536\u7AE0\u8282\u9700\u5728\u884C\u9996\u3001\u5217\u8868\u6216\u8868\u683C\u9996\u5217\u5B9A\u4E49 A \u7F16\u53F7");
  return ids;
}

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
var transitions = {
  exploring: ["finish", "start"],
  draft: ["submit", "rescope"],
  pending: ["answer", "approve", "approve-start", "revise", "rescope"],
  approved: ["start", "revoke", "revise", "rescope"],
  implementing: ["finish", "revoke", "revise", "rescope"],
  reviewing: ["pass", "return", "revoke", "revise", "rescope"],
  delivering: ["finish", "return", "revoke", "revise", "rescope"],
  archive_pending: ["keep", "move"],
  retained: ["move"],
  archiving: ["recover"],
  archived: [],
  cancelled: []
};
function requireFlow(condition, message) {
  if (!condition) throw Error(message);
}
var stageOf = (w) => stages[w.cancelledFrom ?? w.state];
var openQuestions = (d) => d?.questions.filter((q) => !d.answers[q.id]).map((q) => q.id) ?? [];
var requestCode = () => randomUUID2().replaceAll("-", "").slice(0, 10).toUpperCase();
var done = (w) => ["cancelled", "archived", "retained", "archive_pending", "archiving"].includes(w.state);
function actions(w) {
  if (done(w)) {
    if (w.holds.length && ["retained", "archive_pending"].includes(w.state)) return ["reconcile"];
    return [...transitions[w.state]];
  }
  if (w.holds.length)
    return [
      "resume",
      "cancel",
      "bind",
      "reconcile",
      ...w.decision ? ["revoke"] : [],
      ...w.design && !w.draftFrozen && w.stopLevel !== "all-files" ? ["revise", "rescope"] : []
    ];
  const allowed = [...transitions[w.state], "pause", "cancel", "bind"];
  return allowed.filter(
    (a) => !(a === "start" && w.state === "exploring" && (w.policy.designMode !== "waiver" || !!w.designReview))
  );
}
function initial(task, slug, projectId2, session, config, requireDesign, simulation) {
  requireFlow(task.trim() && !/[\r\n\0]/.test(task), "INVALID_TASK");
  return {
    schemaVersion: 1,
    projectId: projectId2,
    taskId: randomUUID2(),
    task,
    slug,
    ownerSession: session,
    bindingEpoch: 1,
    context: simulation ? "simulation" : "ordinary",
    state: "exploring",
    requestId: requestCode(),
    revision: 0,
    seq: 0,
    updated: (/* @__PURE__ */ new Date()).toISOString(),
    policy: {
      designMode: !requireDesign && config.stages.skipDesign ? "waiver" : "required",
      reviewMode: config.stages.skipReview ? "waiver" : "required",
      archiveStrategy: config.archive.strategy,
      guard: config.workflow.guard,
      policySource: requireDesign ? "explicit" : "project"
    },
    holds: [],
    batches: [],
    artifacts: [],
    checks: {},
    log: []
  };
}
function record(w, op, event, to, reason = "", evidence) {
  const { state: from, design, execution, decision } = w;
  delete w.attempt;
  w.state = to;
  w.updated = (/* @__PURE__ */ new Date()).toISOString();
  w.log.push({
    ...op,
    event,
    from,
    to,
    reason,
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
function invalidate(w, op, stage, reason, evidence) {
  const revokedDecisionId = w.decision?.decisionId;
  w.requestId = requestCode();
  if (w.design) w.prior = w.design;
  delete w.design;
  delete w.decision;
  delete w.execution;
  w.checks = {};
  w.artifacts = w.artifacts.slice(0, stage - 1);
  if (stage === 2 || w.designReview) w.policy.designMode = "required";
  record(w, op, "invalidate", stage === 1 ? "exploring" : "draft", reason, evidence);
  if (revokedDecisionId) w.log.at(-1).revokedDecisionId = revokedDecisionId;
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

// src/lib/design.ts
var files = Object.keys(ARTIFACT_SCHEMAS);
function artifact(cwd, w, n, check = true) {
  const name = files[n - 1];
  const body = read(cwd, taskRoot(w.slug) + "/" + name)?.replace(/\r\n?/g, "\n");
  requireFlow(body, "VALIDATION_FAILED \u7F3A\u5C11 " + name);
  if (check) assertArtifact(name, body);
  return body;
}
function projectPath(cwd, raw, allowTask = false) {
  requireFlow(
    typeof raw === "string" && raw.length && !/[\0\r\n]/.test(raw) && !raw.split(/[\\/]/).includes(".."),
    "OUT_OF_SCOPE \u975E\u6CD5\u8DEF\u5F84"
  );
  let base = resolve(cwd);
  let full = resolve(base, raw);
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
  let path2 = cwd;
  for (const item2 of rel.split("/")) {
    path2 = join2(path2, item2);
    const st = lstatSync2(path2, { throwIfNoEntry: false });
    requireFlow(!st || st.isDirectory() || st.isFile() && st.nlink === 1, "OUT_OF_SCOPE \u94FE\u63A5\u6216\u7279\u6B8A\u8DEF\u5F84 " + rel);
  }
  return rel;
}
var contains = (scope, path2) => scope.some((s) => s.endsWith("/") ? path2.startsWith(s) : path2 === s);
var overlaps = (a, b) => {
  const fold = (s) => s.normalize().toLowerCase();
  return a.some((x) => b.some((y) => contains([fold(x)], fold(y)) || contains([fold(y)], fold(x))));
};
function validateScope(cwd, s) {
  requireFlow(
    typeof s === "string" && !isAbsolute(s) && s.replace(/\/$/, "") === projectPath(cwd, s),
    "OUT_OF_SCOPE \u53EA\u63A5\u53D7\u76F8\u5BF9\u6587\u4EF6\u548C\u4EE5 / \u7ED3\u5C3E\u7684\u76EE\u5F55"
  );
  const st = lstatSync2(join2(cwd, s), { throwIfNoEntry: false });
  requireFlow(!st || st.isDirectory() === s.endsWith("/"), "OUT_OF_SCOPE \u6587\u4EF6\u6216\u76EE\u5F55\u4E0D\u5339\u914D");
}
function tree(cwd, scope) {
  const out = /* @__PURE__ */ Object.create(null);
  function collect(s) {
    validateScope(cwd, s);
    if (!existsSync(join2(cwd, s))) return;
    if (s.endsWith("/")) {
      for (const f of readdirSync(join2(cwd, s), { withFileTypes: true }).sort(
        (a, b) => a.name.localeCompare(b.name)
      )) {
        collect(s + f.name + (f.isDirectory() ? "/" : ""));
      }
    } else out[s] = digest(readFileSync2(join2(cwd, s)));
  }
  for (const s of scope) collect(s);
  return out;
}
function differences(before, after) {
  const keys = Object.keys(after).sort();
  return {
    added: keys.filter((k) => !Object.hasOwn(before, k)),
    modified: keys.filter((k) => Object.hasOwn(before, k) && before[k] !== after[k]),
    removed: Object.keys(before).filter((k) => !Object.hasOwn(after, k)).sort()
  };
}
function changed(before, after) {
  return Object.values(differences(before, after)).flat().sort();
}
var within = (files2, scope) => Object.fromEntries(Object.entries(files2).filter(([path2]) => contains(scope, path2)));
var batchPath = (w, id) => taskRoot(w.slug) + "/runs/" + id + "/";
function snapshot(cwd, path2, expected) {
  const raw = read(cwd, path2);
  requireFlow(raw && digest(raw) === expected, "VALIDATION_FAILED \u6279\u6B21\u4F9D\u636E\u7F3A\u5931\u6216\u6539\u53D8 " + path2);
  return JSON.parse(raw);
}
function batch(cwd, w) {
  const ref = w.batches?.at(-1);
  if (!ref) return;
  return snapshot(cwd, batchPath(w, ref.runId) + "baseline.json", ref.digest);
}
function adoptBatch(cwd, w) {
  if (!w.execution || !w.design || !w.checks.baseline || w.batches?.length) return;
  const { runId } = w.execution;
  const scope = w.design.scope, original = JSON.parse(w.checks.baseline);
  const data = json({ scope, known: scope, start: original, original, retired: [], uncertain: [] });
  put(cwd, batchPath(w, runId) + "baseline.json", data);
  w.batches = [{ runId, revision: w.revision, digest: digest(data) }];
}
function beginBatch(cwd, w, runId) {
  const scope = w.design.scope;
  const start2 = tree(cwd, scope);
  if (w.checks.pending) requireFlow(hash(start2) === w.checks.pending, "STALE_REQUEST \u5F00\u5DE5\u65F6\u73B0\u573A\u518D\u6B21\u53D8\u5316");
  const prior = batch(cwd, w);
  const ref = w.batches?.at(-1);
  let original = start2, known = scope, retired = [], uncertain = [];
  if (prior && ref) {
    const end = ref.closed ? snapshot(cwd, batchPath(w, ref.runId) + "end.json", ref.closed) : prior.start;
    const old = changed(within(prior.original, prior.scope), end);
    known = [.../* @__PURE__ */ new Set([...prior.known, ...scope])];
    retired = [.../* @__PURE__ */ new Set([...prior.retired, ...old])].filter((p) => !contains(scope, p)).sort();
    original = {
      ...prior.original,
      ...Object.fromEntries(Object.entries(start2).filter(([p]) => !contains(prior.known, p)))
    };
    uncertain = [
      .../* @__PURE__ */ new Set([
        ...prior.uncertain,
        ...[...Object.keys(original), ...Object.keys(start2), ...prior.retired].filter(
          (p) => contains(scope, p) && contains(prior.known, p) && !contains(prior.scope, p)
        ),
        ...changed(within(end, scope), within(start2, prior.scope))
      ])
    ].sort();
  } else if (w.checks.baseline) {
    original = JSON.parse(w.checks.baseline);
  }
  const data = json({ scope, known, start: start2, original, retired, uncertain });
  put(cwd, batchPath(w, runId) + "baseline.json", data);
  w.batches ??= [];
  w.batches.push({ runId, revision: w.revision, digest: digest(data) });
  return JSON.stringify(within(original, scope));
}
function closeBatch(cwd, w, delivering = false) {
  adoptBatch(cwd, w);
  const ref = w.batches?.at(-1);
  if (!w.execution || !w.design || !ref || ref.runId !== w.execution.runId || ref.closed) return;
  const end = tree(cwd, w.design.scope);
  if (delivering) requireFlow(w.checks.tree === hash(end), "VALIDATION_FAILED \u4EA4\u4ED8\u671F\u95F4\u73B0\u573A\u6539\u53D8");
  const data = json(end);
  put(cwd, batchPath(w, ref.runId) + "end.json", data);
  ref.closed = digest(data);
}
function changeSet(cwd, w, current = tree(cwd, w.design.scope)) {
  const active = batch(cwd, w);
  if (active) requireFlow(w.batches?.at(-1)?.runId === w.execution?.runId, "VALIDATION_FAILED \u6279\u6B21\u5F15\u7528\u4E0D\u7B26");
  const original = active ? within(active.original, active.scope) : JSON.parse(w.checks.baseline);
  return {
    batch: changed(active?.start ?? original, current),
    cumulative: changed(original, current),
    retired: active?.retired ?? [],
    uncertain: active?.uncertain ?? []
  };
}
function pendingTree(cwd, w) {
  if (!w.checks.pending) return;
  const raw = read(cwd, revisionDir(w, w.revision) + "/pending-" + w.checks.pending + ".json");
  if (!raw) return;
  const data = JSON.parse(raw);
  requireFlow(hash(data) === w.checks.pending, "VALIDATION_FAILED \u5F85\u786E\u8BA4\u57FA\u7EBF\u5F02\u5E38");
  return data;
}
function acceptTree(cwd, w, current) {
  const id = hash(current);
  put(cwd, revisionDir(w, w.revision) + "/pending-" + id + ".json", json(current));
  w.checks.pending = id;
}
function block(body) {
  const matches2 = markdown(body).manifests;
  requireFlow(matches2.length === 1, "VALIDATION_FAILED \u9700\u8981\u552F\u4E00\u7684 ~~~flowneo JSON \u6E05\u5355");
  try {
    return JSON.parse(matches2[0]);
  } catch {
    throw Error("VALIDATION_FAILED \u6E05\u5355 JSON \u975E\u6CD5");
  }
}
function graph(items, pattern) {
  requireFlow(
    items.every((t) => typeof t?.id === "string"),
    "VALIDATION_FAILED \u7F16\u53F7\u5FC5\u987B\u662F\u5B57\u7B26\u4E32"
  );
  const left = new Map(items.map((t) => [t.id, t.needs]));
  requireFlow(
    left.size === items.length && items.every((t) => pattern.test(t.id) && Array.isArray(t.needs) && t.needs.every((id) => left.has(id))),
    "VALIDATION_FAILED \u7F16\u53F7\u91CD\u590D\u6216\u4F9D\u8D56\u7F3A\u5931"
  );
  while (left.size) {
    const entry = [...left].find(([, deps]) => deps.every((d) => !left.has(d)));
    requireFlow(entry, "VALIDATION_FAILED \u5FAA\u73AF\u4F9D\u8D56");
    left.delete(entry[0]);
  }
}
function manifest(cwd, body, need) {
  const m = block(body);
  requireFlow(
    Array.isArray(m?.scope) && m.scope.length && Array.isArray(m.questions) && Array.isArray(m.tasks) && m.tasks.length,
    "VALIDATION_FAILED scope/questions/tasks"
  );
  m.scope.forEach((s) => validateScope(cwd, s));
  graph(m.tasks, /^T\d+$/);
  graph(
    m.questions.map((q) => ({ id: q?.id, needs: q?.depends ?? [] })),
    /^Q\d+$/
  );
  for (const q of m.questions) {
    requireFlow(
      typeof q.title === "string" && q.title.trim() && q.options && !Array.isArray(q.options) && Object.keys(q.options).length > 0 && Object.entries(q.options).every(
        ([k, v]) => /^[A-Z][A-Z0-9_-]*$/.test(k) && typeof v === "string" && v.trim()
      ) && (q.manual === void 0 || typeof q.manual === "boolean") && (q.recommended === void 0 || typeof q.recommended === "string" && Object.hasOwn(q.options, q.recommended)),
      "VALIDATION_FAILED " + q.id
    );
  }
  const ids = acceptanceIds(need);
  for (const t of m.tasks) {
    requireFlow(Array.isArray(t.checks) && t.checks.length, "VALIDATION_FAILED \u9A8C\u6536\u9879 A \u7F16\u53F7\u672A\u8986\u76D6 " + t.id);
    for (const id of t.checks)
      requireFlow(ids.has(id), "VALIDATION_FAILED \u9A8C\u6536\u9879 A \u7F16\u53F7\u672A\u8986\u76D6 " + t.id + " \u5F15\u7528\u672A\u5B9A\u4E49 " + id);
  }
  const missing = [...ids].filter((id) => !m.tasks.some((t) => t.checks.includes(id)));
  requireFlow(!missing.length, "VALIDATION_FAILED \u9A8C\u6536\u9879 A \u7F16\u53F7\u672A\u8986\u76D6 " + missing.join("\u3001"));
  return m;
}
function identity(w, d, revision2, inputDigest, designDigest) {
  return hash([
    w.projectId,
    w.taskId,
    w.context,
    revision2,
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
function submit(cwd, w, waiver) {
  const need = artifact(cwd, w, 1);
  const plan = waiver ? null : artifact(cwd, w, 2);
  if (plan) requireFlow(liteTier(plan) === liteTier(need), "VALIDATION_FAILED \u6863\u4F4D\u4E0D\u4E00\u81F4");
  const { questions, tasks, scope } = manifest(cwd, plan ?? need, need);
  requireFlow(!waiver || !questions.length, "APPROVAL_REQUIRED \u6709\u672A\u51B3\u95EE\u9898\uFF0C\u5148\u8D70\u8BBE\u8BA1");
  const revision2 = w.revision + 1;
  const pending2 = tree(cwd, scope);
  w.checks.pending = hash(pending2);
  const inputDigest = digest(need);
  const designDigest = plan ? digest(plan) : null;
  const d = {
    revision: revision2,
    inputDigest,
    designDigest,
    scope,
    tasks,
    questions,
    answers: {},
    digest: "",
    submittedSeq: w.seq + 1,
    requestId: requestCode(),
    issuedTo: w.bindingEpoch
  };
  d.digest = identity(w, d, revision2, inputDigest, designDigest);
  const old = w.prior;
  if (old && old.inputDigest === inputDigest && hash(old.scope) === hash(scope) && hash(old.tasks) === hash(tasks)) {
    const same = (id) => {
      const q = questions.find((q2) => q2.id === id);
      const prev = old.questions.find((p) => p.id === id);
      return !!q && !!prev && hash(q) === hash(prev) && (q.depends ?? []).every(same);
    };
    for (const [id, answer] of Object.entries(old.answers)) if (same(id)) d.answers[id] = answer;
  }
  pruneAnswers(d);
  const dir = revisionDir(w, revision2);
  const tmp = dir + "." + randomUUID3();
  try {
    put(cwd, tmp + "/" + files[0], need);
    if (plan) put(cwd, tmp + "/" + files[1], plan);
    put(cwd, tmp + "/manifest.json", json(d));
    put(cwd, tmp + "/pending-" + w.checks.pending + ".json", json(pending2));
    if (existsSync(join2(cwd, dir))) renameSync2(join2(cwd, dir), join2(cwd, dir + ".orphan-" + randomUUID3()));
    renameSync2(join2(cwd, tmp), join2(cwd, dir));
  } finally {
    if (existsSync(join2(cwd, tmp))) rmSync2(join2(cwd, tmp), { recursive: true });
  }
  w.design = d;
  w.revision = revision2;
  w.artifacts = files.slice(0, waiver ? 1 : 2);
}
function drift(cwd, w) {
  const d = w.design;
  if (!d) return null;
  const dir = revisionDir(w, w.revision);
  for (const [n, expected] of [d.inputDigest, d.designDigest].entries()) {
    if (expected === null) continue;
    const current = read(cwd, taskRoot(w.slug) + "/" + files[n])?.replace(/\r\n?/g, "\n");
    const original = read(cwd, dir + "/" + files[n]);
    requireFlow(original && digest(original) === expected, "INVALID_STATE \u7F3A\u5C11\u6216\u635F\u574F\u7684\u8BBE\u8BA1\u5FEB\u7167 " + files[n]);
    if (current !== original) return n ? 2 : 1;
  }
  let frozen;
  try {
    frozen = JSON.parse(read(cwd, dir + "/manifest.json") ?? "null");
  } catch {
    throw Error("INVALID_STATE \u8BBE\u8BA1\u6E05\u5355\u65E0\u6CD5\u89E3\u6790");
  }
  if (!frozen || frozen.digest !== d.digest || !!w.log[d.submittedSeq - 1]?.snapshotDigest && hash(frozen) !== w.log[d.submittedSeq - 1].snapshotDigest || d.revision !== w.revision || [d, frozen].some((m) => identity(w, m, m.revision, m.inputDigest, m.designDigest) !== d.digest) || w.decision && w.decision.approvedDigest !== approvalHash(d))
    throw Error("INVALID_STATE \u8BBE\u8BA1\u6E05\u5355\u6216\u6279\u51C6\u4F9D\u636E\u4E0D\u7B26");
  return null;
}
function proof(cwd, w, n) {
  const body = artifact(cwd, w, n);
  if (n === 3) {
    const results = block(body);
    const current = tree(cwd, w.design.scope);
    const paths = changeSet(cwd, w, current).cumulative;
    requireFlow(
      results?.runId === w.execution.runId && results.passed === true && typeof results.tests === "string" && results.tests.trim() && Array.isArray(results.tasks) && hash([...results.tasks].sort()) === hash(w.design.tasks.map((t) => t.id).sort()) && Array.isArray(results.changed) && hash([...results.changed].sort()) === hash(paths),
      "VALIDATION_FAILED \u81EA\u6D4B\u3001\u4EFB\u52A1\u6216\u53D8\u66F4\u6E05\u5355\u4E0D\u7B26"
    );
    w.checks.tree = hash(current);
    if (Object.keys(current).length <= 1e4) {
      const data = json(current);
      if (Buffer.byteLength(data) <= 2 * 1024 * 1024) {
        put(cwd, batchPath(w, w.execution.runId) + "submitted.json", data);
        w.checks.submitted = digest(data);
      }
    }
    w.checks.changes = json(paths);
  } else if (n === 4) {
    const batches = markdown(body).lines.filter((line) => /^runId:/.test(line));
    requireFlow(batches.length === 1 && batches[0] === "runId: " + w.execution.runId, "VALIDATION_FAILED \u5BA1\u67E5\u6279\u6B21");
    const verdicts = sections(body).get("## \u5BA1\u67E5\u7ED3\u679C").map((line) => line.trim()).filter((line) => /^结论[：:]/.test(line));
    requireFlow(verdicts.length === 1 && /^结论[：:]\s*通过$/.test(verdicts[0]), "VALIDATION_FAILED \u5BA1\u67E5\u672A\u901A\u8FC7");
  } else {
    const seal2 = block(body);
    const current = tree(cwd, w.design.scope);
    requireFlow(hash(current) === w.checks.tree, "VALIDATION_FAILED \u4EA4\u4ED8\u671F\u95F4\u73B0\u573A\u6539\u53D8");
    const changes = changeSet(cwd, w, current);
    if (w.checks.changes)
      requireFlow(json(changes.cumulative) === w.checks.changes, "VALIDATION_FAILED 03 \u7D2F\u8BA1\u53D8\u66F4\u4E0D\u7B26");
    requireFlow(
      seal2?.runId === w.execution.runId && Array.isArray(seal2.changed) && hash([...seal2.changed].sort()) === hash(changes.cumulative),
      "VALIDATION_FAILED 05 \u6279\u6B21\u6216\u7D2F\u8BA1\u53D8\u66F4\u6E05\u5355\u4E0D\u7B26"
    );
    const data = json({
      runId: seal2.runId,
      execution: w.checks[3],
      review: w.policy.reviewMode === "waiver" ? "waiver" : w.checks[4],
      changes,
      summary: digest(body)
    });
    put(cwd, batchPath(w, seal2.runId) + "delivery.json", data);
    w.checks.delivery = digest(data);
  }
  w.checks[n] = digest(body);
  if (!w.artifacts.includes(files[n - 1])) w.artifacts.push(files[n - 1]);
  put(cwd, taskRoot(w.slug) + "/runs/" + w.execution.runId + "/" + files[n - 1], body);
}
function submittedTree(cwd, w) {
  if (!w.checks.submitted) return;
  const data = snapshot(cwd, batchPath(w, w.execution.runId) + "submitted.json", w.checks.submitted);
  requireFlow(hash(data) === w.checks.tree, "INVALID_STATE 03 \u6587\u4EF6\u6E05\u5355\u5F02\u5E38");
  return data;
}
function verifyProofs(cwd, w, live) {
  const delivered = w.state === "retained" || w.state === "archive_pending";
  requireFlow(w.execution && w.checks.tree, "VALIDATION_FAILED \u7F3A\u5C11\u6267\u884C\u8BB0\u5F55");
  if (!delivered) submittedTree(cwd, w);
  const required = [3];
  if (w.state !== "reviewing" && w.policy.reviewMode !== "waiver") required.push(4);
  if (delivered) required.push(5);
  for (const n of required) {
    const body = artifact(cwd, w, n);
    const frozen = read(cwd, taskRoot(w.slug) + "/runs/" + w.execution.runId + "/" + files[n - 1]);
    requireFlow(body === frozen && digest(body) === w.checks[n], "VALIDATION_FAILED \u5DE5\u4EF6\u6539\u53D8 " + n);
  }
  if (delivered && w.checks.delivery) {
    const ref = w.batches?.at(-1);
    requireFlow(ref?.closed && ref.runId === w.execution.runId, "VALIDATION_FAILED \u7F3A\u5C11\u4EA4\u4ED8\u6279\u6B21");
    const end = snapshot(cwd, batchPath(w, ref.runId) + "end.json", ref.closed);
    requireFlow(hash(end) === w.checks.tree, "VALIDATION_FAILED \u4EA4\u4ED8\u73B0\u573A\u4E0D\u7B26");
    const seal2 = snapshot(cwd, batchPath(w, w.execution.runId) + "delivery.json", w.checks.delivery);
    requireFlow(
      hash(seal2.changes) === hash(changeSet(cwd, w, end)) && seal2.runId === w.execution.runId && seal2.execution === w.checks[3] && seal2.review === (w.policy.reviewMode === "waiver" ? "waiver" : w.checks[4]) && seal2.summary === w.checks[5],
      "VALIDATION_FAILED \u4EA4\u4ED8\u5173\u8054\u4E0D\u7B26"
    );
  } else if (delivered && w.batches?.length) throw Error("VALIDATION_FAILED \u7F3A\u5C11\u4EA4\u4ED8\u5173\u8054");
  if (!delivered)
    requireFlow(
      !w.checks.reviewChanged && w.checks.tree === hash(live ?? tree(cwd, w.design.scope)),
      "VALIDATION_FAILED \u6210\u679C\u6539\u53D8\uFF0C\u8BF7\u9000\u56DE 03"
    );
}
function pruneAnswers(d) {
  let again = true;
  while (again) {
    again = false;
    for (const q of d.questions) {
      if (d.answers[q.id] && q.depends?.some((id) => !d.answers[id])) {
        delete d.answers[q.id];
        again = true;
      }
    }
  }
}
function revision(cwd, w, n) {
  requireFlow(Number.isInteger(n) && n > 0 && n <= w.revision, "INVALID_REVISION");
  const dir = revisionDir(w, n);
  const need = read(cwd, dir + "/" + files[0]), plan = read(cwd, dir + "/" + files[1]);
  let d;
  try {
    d = JSON.parse(read(cwd, dir + "/manifest.json") ?? "null");
  } catch {
    throw Error("INVALID_STATE \u6E05\u5355\u635F\u574F R" + n);
  }
  const error = "INVALID_STATE \u5FEB\u7167\u6216\u88C1\u51B3\u635F\u574F R" + n;
  const policy = d?.designDigest === null ? { ...w.policy, designMode: "waiver", policySource: "project" } : w.policy;
  requireFlow(
    d?.revision === n && need && digest(need) === d.inputDigest && (d.designDigest === null ? plan === void 0 : plan && digest(plan) === d.designDigest) && identity({ ...w, policy }, d, n, d.inputDigest, d.designDigest) === d.digest,
    error
  );
  const events = w.log.filter((e) => e.revision === n);
  const first = events.find((e) => e.event === "submit" || e.event === "policy_waiver");
  const approved = events.find((e) => e.decision);
  const approvals = events.filter((e) => e.event === "approve" || e.event === "policy_waiver");
  requireFlow(
    approvals.length <= 1 && events.filter((e) => e.decision).length <= 1 && (!approved || approved === approvals[0]),
    error
  );
  for (const e of events) {
    if (!e.answers) continue;
    requireFlow(
      Object.entries(e.answers).every(([id, v]) => {
        const q = d.questions.find((q2) => q2.id === id);
        return q && Object.hasOwn(q.options, v);
      }),
      error
    );
  }
  const revoked = events.find((e) => e.revokedDecisionId);
  if (first) {
    requireFlow(
      first.seq === d.submittedSeq && first.requestId === d.requestId && (!first.answers || hash(first.answers) === hash(d.answers)) && (!first.snapshotDigest || first.snapshotDigest === hash(d)),
      error
    );
  }
  if (approved?.decision && approved.answers)
    requireFlow(
      approved.decision.seq === approved.seq && approved.requestId === approved.decision.requestId && approvalHash({ ...d, requestId: approved.decision.requestId, answers: approved.answers }) === approved.decision.approvedDigest,
      error
    );
  if (revoked && approved?.decision) requireFlow(revoked.revokedDecisionId === approved.decision.decisionId, error);
  const latest = [...events].reverse().find((e) => e.answers);
  if (approved?.answers && latest?.answers) requireFlow(hash(approved.answers) === hash(latest.answers), error);
  const previous = [...w.log].reverse().find((e) => e.revision === n - 1 && e.answers);
  const carriedFrom = Object.fromEntries(
    Object.entries(d.answers).map(([id, value]) => [id, previous?.answers?.[id] === value ? n - 1 : null])
  );
  const integrity = first?.snapshotDigest && first.answers && (!approvals.length || approved?.answers) && (!revoked || approved?.decision) && events.filter((e) => e.event === "answer").every((e) => e.answers) ? "verified" : "partial";
  return {
    revision: n,
    need,
    plan,
    manifest: d,
    integrity,
    carriedFrom,
    decisions: {
      submitted: d.answers,
      last: latest?.answers ?? null,
      approved: approved?.answers ?? null,
      status: revoked ? "revoked" : approved ? approved.event : first && !approvals.length ? "not-approved" : "unknown",
      decisionId: approved?.decision?.decisionId,
      revokedAt: revoked?.seq
    }
  };
}

// src/lib/claims.ts
import { realpathSync as realpathSync2, rmSync as rmSync3 } from "node:fs";
import { join as join3 } from "node:path";

// src/lib/observations.ts
var directory = (w) => taskRoot(w.slug) + "/observations/";
var exceptions = (taskId) => ".flow-neo/runtime/exceptions/" + hash(taskId);
var item = (cwd, path2) => {
  const raw = read(cwd, path2);
  return raw === void 0 ? void 0 : JSON.parse(raw);
};
function sameCall(taskId, id, pre, post) {
  return pre.id === id && post.id === id && pre.taskId === taskId && post.taskId === taskId && pre.runId === post.runId && pre.revision === post.revision && pre.requestId === post.requestId && pre.bindingEpoch === post.bindingEpoch && pre.session === post.session && pre.kind === post.kind && pre.seq <= post.seq && pre.tool === post.tool && JSON.stringify(pre.paths) === JSON.stringify(post.paths);
}
function legacyIssue(w) {
  if (w.legacyGap) return w.legacyGap;
  if (w.batches !== void 0 || done(w)) return;
  const starts = w.log.filter((e) => e.event === "start" || e.event === "rework");
  if (starts.length > 1 || starts.length === 1 && !w.execution || w.execution && !w.checks.baseline)
    return "LEGACY_BASELINE_UNKNOWN \u65E7\u4EFB\u52A1\u7F3A\u5C11\u8DE8\u8F6E\u6216\u672C\u8F6E\u7684\u8D77\u59CB\u4F9D\u636E";
}
function receiptDir(w) {
  return ".flow-neo/runtime/cancelled/" + w.taskId;
}
function pendingEvidence(cwd, w) {
  const list = [];
  const resolved = /* @__PURE__ */ new Set();
  if (w.state === "cancelled")
    for (const file of names(cwd, receiptDir(w))) {
      if (!file.endsWith(".json")) continue;
      const receipt2 = JSON.parse(read(cwd, receiptDir(w) + "/" + file));
      requireFlow(
        receipt2.taskId === w.taskId && receipt2.source === "local_interactive" && file === hash(receipt2.actionId) + ".json",
        "INVALID_STATE \u53D6\u6D88\u6838\u5BF9"
      );
      for (const fp of receipt2.fingerprints) resolved.add(fp);
    }
  function add(id, reason, paths, data, source) {
    const fingerprint = hash(data);
    if (!resolved.has(fingerprint) && w.reconciled?.[id] !== fingerprint)
      list.push({ id, reason, paths, fingerprint, runId: source?.runId, revision: source?.revision });
  }
  const dir = directory(w);
  for (const id of new Set(names(cwd, dir.slice(0, -1)).map((f) => f.split(".")[0]))) {
    const pre = item(cwd, dir + id + ".pre.json"), post = item(cwd, dir + id + ".post.json");
    if ((pre ?? post)?.kind !== "write") continue;
    if (!post && pre?.event === "denied") continue;
    if (pre && post && sameCall(w.taskId, id, pre, post) && (post.event === "failure" || post.event === "success" && pre.event === "allowed"))
      continue;
    add(
      id,
      post ? post.reason ?? "UNKNOWN_RESULT" : "MISSING_RESULT",
      [.../* @__PURE__ */ new Set([...pre?.paths ?? [], ...post?.paths ?? []])],
      [pre, post],
      pre ?? post
    );
  }
  for (const file of names(cwd, exceptions(w.taskId))) {
    const o = item(cwd, exceptions(w.taskId) + "/" + file);
    if (o) {
      const count = list.length;
      add(file, o.reason ?? "CONFLICTING_RESULT", o.paths, o, o);
      if (list.length > count) list[count].callId = o.id;
    }
  }
  const gap = legacyIssue(w);
  if (gap) add("legacy", gap, [], gap);
  return list;
}
function requireSettled(cwd, w) {
  requireResultFree(cwd, (w.design ?? w.prior)?.scope ?? []);
  const pending2 = pendingEvidence(cwd, w);
  requireFlow(!pending2.length, "RECONCILE_REQUIRED " + pending2.length + " \u9879\uFF0C\u8BF7\u6267\u884C task reconcile " + w.slug);
}
function groupCalls(items) {
  const groups = /* @__PURE__ */ new Map();
  for (const item2 of items) {
    const id = item2.callId ?? item2.id;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(item2);
  }
  return [...groups].map(([id, entries]) => ({
    id,
    paths: [...new Set(entries.flatMap((e) => e.paths))],
    evidenceCount: entries.length,
    reasons: entries.map((e) => e.reason),
    fingerprints: entries.map((e) => e.fingerprint)
  }));
}
var unknownDir = ".flow-neo/runtime/unassigned";
var reviewDir = ".flow-neo/runtime/result-receipts";
function unknownRecord(cwd, id) {
  requireFlow(/^[a-f0-9]{64}$/.test(id), "INVALID_ARGUMENT --record");
  const raw = read(cwd, unknownDir + "/" + id + ".json");
  if (raw === void 0) return;
  const row = JSON.parse(raw);
  const reports = [row, ...Object.values(row.conflicts ?? {})];
  requireFlow(
    typeof row.id === "string" && reports.every(
      (r) => Array.isArray(r.paths) && r.paths.every((p) => typeof p === "string") && typeof r.result === "string"
    ),
    "INVALID_STATE \u672A\u5F52\u5C5E\u56DE\u8C03"
  );
  const fingerprint = hash(row);
  const receipt2 = read(cwd, reviewDir + "/" + id + "/" + fingerprint + ".json");
  if (receipt2 !== void 0) {
    const saved = JSON.parse(receipt2);
    requireFlow(
      saved.record === id && saved.fingerprint === fingerprint && saved.source === "local_interactive",
      "INVALID_STATE \u56DE\u8C03\u6838\u5BF9\u8BB0\u5F55"
    );
    return;
  }
  return {
    record: id,
    origin: row.origin,
    fingerprint,
    paths: [...new Set(reports.flatMap((r) => r.paths))],
    evidenceCount: reports.length,
    tool: row.tool,
    at: row.at
  };
}
function resultHolds(cwd, ranges) {
  return names(cwd, unknownDir).filter((f) => f.endsWith(".json")).flatMap((f) => {
    const item2 = unknownRecord(cwd, f.slice(0, -5));
    return item2 && (!ranges || overlaps(ranges, item2.paths)) ? [item2] : [];
  });
}
function requireResultFree(cwd, ranges, opaque = false) {
  const item2 = resultHolds(cwd, opaque ? void 0 : ranges)[0];
  if (item2) throw Error("UNASSIGNED_RESULT \u8BF7\u7531\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile-result --record " + item2.record);
}
function resultPreview(cwd, id) {
  const entry = unknownRecord(cwd, id);
  requireFlow(entry, "INVALID_ARGUMENT \u8BB0\u5F55\u4E0D\u5B58\u5728\u6216\u5DF2\u7ECF\u6838\u5BF9");
  const paths = entry.paths.filter((p) => !/^\.flow-neo(?:\/|$)/i.test(p));
  const current = tree(cwd, paths);
  const affected = workflowDirectories(cwd, ".flow-neo/tasks").flatMap((slug) => {
    let w;
    try {
      w = load(cwd, slug);
    } catch (e) {
      if (String(e).includes("MIGRATION_REQUIRED")) return [];
      throw e;
    }
    const scope = (w.design ?? w.prior)?.scope ?? [];
    if (!overlaps(scope, paths)) return [];
    const baseline = w.checks.baseline && JSON.parse(w.checks.baseline);
    return [
      {
        slug,
        taskId: w.taskId,
        seq: w.seq,
        epoch: w.bindingEpoch,
        state: w.state,
        changes: paths.filter((p) => overlaps(scope, [p])).map((p) => ({
          path: p,
          before: baseline ? baseline[p] ?? null : "unknown",
          current: current[p] ?? null
        }))
      }
    ];
  });
  const data = { entry, current, affected };
  return { ...data, digest: hash(data) };
}
function reconcileResult(cwd, id, digest2) {
  return projectLock(cwd, () => {
    const view = resultPreview(cwd, id);
    requireFlow(view.digest === digest2, "STALE_REQUEST \u8BC1\u636E\u6216\u73B0\u573A\u6539\u53D8");
    const receipt2 = {
      record: id,
      fingerprint: view.entry.fingerprint,
      digest: digest2,
      source: "local_interactive",
      at: (/* @__PURE__ */ new Date()).toISOString()
    };
    put(cwd, reviewDir + "/" + id + "/" + receipt2.fingerprint + ".json", json(receipt2));
    return { ...receipt2, origin: view.entry.origin ?? "unknown" };
  });
}

// src/lib/claims.ts
var closingLock = (cwd, w, fn) => inputLock(cwd, "closing:" + w.taskId, fn);
var stopDir = (w) => ".flow-neo/runtime/stops/" + w.taskId;
function saveStop(cwd, w, ref, level, requireDesign, draftFrozen = false) {
  const event = {
    taskId: w.taskId,
    projectId: w.projectId,
    epoch: w.bindingEpoch,
    ref,
    level,
    requireDesign,
    ...draftFrozen ? { draftFrozen } : {}
  };
  put(cwd, stopDir(w) + "/" + hash(ref) + ".json", json(event));
}
var stopReceiptPath = (ref) => ".flow-neo/runtime/stop-receipts/" + ref + ".json";
var pendingDir = ".flow-neo/runtime/session-stops";
function candidates(cwd, sid, targetDigest) {
  const candidates2 = [];
  const invalid = [];
  for (const slug of workflowDirectories(cwd, ".flow-neo/tasks")) {
    try {
      const w = load(cwd, slug);
      if (w.ownerSession === sid && !done(w) && (!targetDigest || hash(operationCode(w)) === targetDigest))
        candidates2.push({ slug, taskId: w.taskId, epoch: w.bindingEpoch });
    } catch (e) {
      if (!String(e).includes("MIGRATION_REQUIRED")) invalid.push(slug);
    }
  }
  return { candidates: candidates2, invalid };
}
function sessionEntries(cwd) {
  return names(cwd, pendingDir).filter((f) => f.endsWith(".json")).flatMap((file) => {
    const raw = read(cwd, pendingDir + "/" + file);
    if (raw === void 0) return [];
    requireFlow(raw, "INVALID_STATE \u4F1A\u8BDD\u505C\u5199");
    const e = JSON.parse(raw);
    requireFlow(
      e.project === projectId(cwd) && /^[0-9a-f]{64}$/.test(e.ref) && file === e.ref + ".json" && /^[0-9a-f]{64}$/.test(e.session) && (e.targetDigest === void 0 || /^[0-9a-f]{64}$/.test(e.targetDigest)) && validStop(e) && Array.isArray(e.candidates) && e.candidates.every(
        (c) => typeof c?.taskId === "string" && typeof c.slug === "string" && Number.isSafeInteger(c.epoch)
      ) && Array.isArray(e.invalid) && e.invalid.every((s) => typeof s === "string"),
      "INVALID_STATE \u4F1A\u8BDD\u505C\u5199"
    );
    return [e];
  });
}
function sessionStopIndex(cwd) {
  const index = /* @__PURE__ */ new Map();
  for (const event of sessionEntries(cwd)) {
    const keys = [
      "sid:" + event.session,
      ...event.candidates.map((c) => "task:" + c.taskId),
      ...event.invalid.map((s) => "invalid:" + s)
    ];
    if (!event.targetDigest) keys.push("owner:" + event.session);
    for (const k of keys) {
      const items = index.get(k) ?? [];
      items.push(event);
      index.set(k, items);
    }
  }
  return index;
}
function relevant(index, sid, w) {
  if (!w) return sid ? index.get("sid:" + hash(sid)) ?? [] : [];
  return [
    ...sid ? index.get("owner:" + hash(sid)) ?? [] : [],
    ...index.get("task:" + w.taskId) ?? [],
    ...index.get("invalid:" + w.slug) ?? []
  ];
}
function sessionPending(cwd, sid, w) {
  return relevant(sessionStopIndex(cwd), sid, w).length > 0;
}
function committedStop(cwd, sid, event) {
  const raw = read(cwd, stopReceiptPath(event.ref));
  if (raw === void 0) return;
  try {
    const prior = JSON.parse(raw);
    const { targets: targets2, disposition } = prior;
    requireFlow(
      prior.source === "local_interactive" && /^[a-f0-9]{64}$/.test(prior.digest) && (prior.workspace === void 0 || prior.workspace === hash(realpathSync2(cwd))) && hash(prior.event) === hash(event) && Array.isArray(targets2),
      "INVALID_STATE"
    );
    const proof2 = [];
    if (disposition === "paused") {
      requireFlow(
        targets2.length > 0 && new Set(targets2.map((t) => t.taskId)).size === targets2.length,
        "INVALID_STATE"
      );
      for (const target of targets2) {
        requireFlow(prior.target === "*" || prior.target === target.slug, "INVALID_STATE");
        let w;
        if (read(cwd, taskRoot(target.slug) + "/workflow.json") !== void 0) w = load(cwd, target.slug);
        if (w?.taskId !== target.taskId) w = [...pastTasks(cwd, target.slug)].find((t) => t.taskId === target.taskId);
        requireFlow(w && w.ownerSession === sid && w.bindingEpoch === target.epoch, "INVALID_STATE");
        const found = w.log.find((e) => e.actionId === event.ref && ["stop", "require-design"].includes(e.fingerprint));
        const queued = taskStops(cwd, w).find((e) => e.item.ref === event.ref)?.item;
        requireFlow(
          found || queued && queued.epoch === target.epoch && queued.level === event.level && queued.requireDesign === event.requireDesign && !!queued.draftFrozen === !!event.draftFrozen,
          "INVALID_STATE"
        );
        proof2.push([w.taskId, w.seq, w.state, found, queued]);
      }
    } else if (disposition === "retained") {
      const e = constraints(cwd, sid)?.events.find((e2) => e2.ref === event.ref);
      const outcome = constraintOutcome(cwd, sid, event.ref);
      requireFlow(
        !event.targetDigest && !targets2.length && (outcome || e && e.level === (event.level ?? "development") && e.requireDesign === (event.requireDesign ?? event.level === "design") && e.draftFrozen === !!event.draftFrozen),
        "INVALID_STATE"
      );
      proof2.push(e, outcome);
    } else requireFlow(disposition === "unmatched" && event.targetDigest && !targets2.length, "INVALID_STATE");
    return {
      ref: event.ref,
      targets: targets2.map((t) => t.slug),
      disposition: "cleanupOnly",
      original: disposition,
      proof: hash([raw, proof2])
    };
  } catch {
    return { ref: event.ref, targets: [], disposition: "unresolved", proof: hash(raw) };
  }
}
function stopPreview(cwd, sid) {
  const pending2 = sessionEntries(cwd).filter((e) => e.session === hash(sid));
  if (!pending2.length) return;
  const committed = new Map(pending2.map((e) => [e.ref, committedStop(cwd, sid, e)]));
  const undecided = pending2.filter((e) => !committed.get(e.ref));
  const entries = candidates(cwd, sid);
  const applies = (e, w) => !e.targetDigest || e.candidates.some((c) => c.taskId === w.taskId && c.epoch === w.bindingEpoch) || e.invalid.includes(w.slug) && hash(operationCode(w)) === e.targetDigest;
  const ids = new Set(undecided.flatMap((e) => e.candidates.map((c) => c.taskId)));
  const targets2 = entries.candidates.flatMap((c) => {
    const w = load(cwd, c.slug);
    const events = undecided.filter((e) => applies(e, w));
    if (!events.length) return [];
    ids.delete(w.taskId);
    const paths = (w.design ?? w.prior)?.scope ?? [];
    let treeDigest;
    try {
      treeDigest = hash(tree(cwd, paths));
    } catch {
      entries.invalid.push(c.slug);
    }
    return {
      ...c,
      refs: events.map((e) => e.ref),
      seq: w.seq,
      state: w.state,
      holds: w.holds,
      paths,
      treeDigest,
      pending: pendingEvidence(cwd, w)
    };
  });
  for (const entry of pending2)
    for (const c of entry.candidates) {
      if (!ids.has(c.taskId)) continue;
      try {
        const w = load(cwd, c.slug);
        if (w.taskId === c.taskId && done(w)) ids.delete(c.taskId);
      } catch {
      }
    }
  const data = {
    pending: pending2,
    targets: targets2,
    invalid: entries.invalid,
    missing: [...ids],
    binding: read(cwd, bindingFile(sid)),
    waiting: constraints(cwd, sid)?.digest,
    dispositions: pending2.map((e) => {
      const decision = committed.get(e.ref);
      if (decision) return decision;
      const slugs = targets2.filter((t) => t.refs.includes(e.ref)).map((t) => t.slug);
      const unresolved = entries.invalid.length > 0 || e.candidates.some((c) => ids.has(c.taskId));
      return {
        ref: e.ref,
        targets: slugs,
        disposition: unresolved ? "unresolved" : slugs.length ? "pause" : e.targetDigest ? "unmatched" : "retain"
      };
    })
  };
  return { ...data, digest: hash(data) };
}
function reconcileStop(cwd, sid, digest2, target) {
  return projectLock(
    cwd,
    () => constraintLock(cwd, sid, () => {
      const view = stopPreview(cwd, sid);
      requireFlow(view && digest2 === view.digest, "STALE_REQUEST \u505C\u5199\u5019\u9009\u53D8\u5316");
      const unresolved = view.dispositions.filter((d) => d.disposition === "unresolved").map((d) => d.ref);
      requireFlow(!unresolved.length, "RECOVERY_REQUIRED \u8BF7\u5148\u6838\u5B9E\u5F02\u5E38\u5019\u9009\uFF0C\u6240\u6709\u9650\u5236\u5DF2\u4FDD\u7559");
      const selected = view.targets.filter((t) => target === "*" || t.slug === target);
      requireFlow(selected.length || target === "*", "INVALID_ARGUMENT \u672A\u627E\u5230\u5019\u9009");
      requireFlow(
        view.pending.every(
          (e) => !e.targetDigest || !view.targets.some((t) => t.refs.includes(e.ref)) || selected.some((t) => t.refs.includes(e.ref))
        ),
        "INVALID_ARGUMENT \u9700\u6838\u5BF9\u5E26\u53F7\u6682\u505C\u7684\u76EE\u6807"
      );
      const cleanupOnly = view.dispositions.filter((d) => d.disposition === "cleanupOnly").map((d) => d.ref);
      const decisions = view.pending.filter((e) => !cleanupOnly.includes(e.ref)).map((event) => {
        const targets2 = selected.filter((t) => t.refs.includes(event.ref)).map(({ slug, taskId, epoch }) => ({ slug, taskId, epoch }));
        const disposition = targets2.length ? "paused" : event.targetDigest ? "unmatched" : "retained";
        const path2 = stopReceiptPath(event.ref);
        requireFlow(read(cwd, path2) === void 0, "STALE_REQUEST \u5904\u7406\u51ED\u636E\u5DF2\u53D8\u5316");
        return { event, targets: targets2, disposition, path: path2 };
      });
      for (const t of selected)
        taskLock(cwd, t.slug, () => {
          const w = load(cwd, t.slug);
          requireFlow(w.ownerSession === sid && w.taskId === t.taskId && w.seq === t.seq, "STALE_REQUEST");
          for (const event of view.pending)
            if (t.refs.includes(event.ref))
              saveStop(cwd, w, event.ref, event.level, event.requireDesign, event.draftFrozen);
        });
      requireFlow(stopPreview(cwd, sid)?.digest === digest2, "STALE_REQUEST \u8BF7\u91CD\u65B0\u6838\u5BF9");
      const retained = [], unmatched = [];
      for (const { event, targets: targets2, disposition, path: path2 } of decisions) {
        if (disposition === "retained") {
          requireFlow(
            retainConstraint(
              cwd,
              sid,
              event.ref,
              event.level ?? "development",
              event.requireDesign ?? event.level === "design",
              !!event.draftFrozen
            ),
            "RECOVERY_REQUIRED \u8BF7\u6838\u5BF9\u539F\u5904\u7406\u51ED\u636E"
          );
          retained.push(event.ref);
        }
        if (disposition === "unmatched") unmatched.push(event.ref);
        put(
          cwd,
          path2,
          json({
            event,
            workspace: hash(realpathSync2(cwd)),
            target,
            targets: targets2,
            disposition,
            digest: digest2,
            source: "local_interactive",
            at: (/* @__PURE__ */ new Date()).toISOString()
          })
        );
      }
      for (const event of view.pending) {
        const file = pendingDir + "/" + event.ref + ".json";
        const raw = read(cwd, file);
        requireFlow(raw && hash(JSON.parse(raw)) === hash(event), "STALE_REQUEST \u539F\u961F\u5217\u5DF2\u53D8\u5316");
        if (cleanupOnly.includes(event.ref)) {
          const before = view.dispositions.find((d) => d.ref === event.ref);
          const current = committedStop(cwd, sid, event);
          requireFlow(
            current?.disposition === "cleanupOnly" && hash(current) === hash(before),
            "STALE_REQUEST \u5DF2\u63D0\u4EA4\u51B3\u5B9A\u53D8\u5316"
          );
        }
        rmSync3(join3(cwd, file));
      }
      const remaining = constraints(cwd, sid)?.events.length ?? 0;
      return {
        cleanupOnly,
        paused: selected.map((t) => t.slug),
        retained,
        unresolved,
        unmatched,
        remaining,
        nextAction: retained.length ? "\u5DF2\u4FDD\u7559 " + retained.length + " \u6761\u4F1A\u8BDD\u9650\u5236\uFF0C\u5C1A\u672A\u89E3\u9664\u3002\u8BF7\u6838\u5BF9 doctor --session " + sid : unmatched.length ? "\u7F16\u53F7\u672A\u547D\u4E2D\uFF0C\u4E0D\u4F1A\u8F6C\u6295\u3002\u8BF7\u6838\u5BF9\u539F\u4EFB\u52A1\u53CA\u5176\u4F59\u9650\u5236\u3002" : !selected.length && cleanupOnly.length ? "\u5DF2\u6E05\u7406\u539F\u51B3\u5B9A\u5BF9\u5E94\u7684\u6B8B\u7559\u961F\u5217\uFF0C\u6CA1\u6709\u91CD\u653E\u6682\u505C\u6216\u6062\u590D\u3002" : "\u67E5\u8BE2\u4EFB\u52A1\u72B6\u6001\uFF0C\u6838\u5B9E\u6682\u505C\u548C\u7ED1\u5B9A\u540E\u518D\u5355\u72EC\u6062\u590D"
      };
    })
  );
}
function stops(cwd, w) {
  return names(cwd, stopDir(w)).filter((f) => f.endsWith(".json"));
}
function stopping(cwd, w, index) {
  return stops(cwd, w).length > 0 || relevant(index ?? sessionStopIndex(cwd), w.ownerSession, w).length > 0;
}
function taskStops(cwd, w, files2 = stops(cwd, w)) {
  return files2.map((file) => {
    const path2 = stopDir(w) + "/" + file;
    const raw = read(cwd, path2);
    if (!raw) throw Error("INVALID_STATE \u505C\u5199\u8BB0\u5F55");
    const item2 = JSON.parse(raw);
    requireFlow(
      item2.taskId === w.taskId && item2.projectId === w.projectId && item2.epoch <= w.bindingEpoch && typeof item2.ref === "string" && file === hash(item2.ref) + ".json" && validStop(item2),
      "INVALID_STATE \u505C\u5199\u8BB0\u5F55"
    );
    return { path: path2, item: item2 };
  });
}
function validStop(e) {
  return (e.level === void 0 || ["all-files", "development", "design"].includes(e.level)) && (e.draftFrozen === void 0 || e.draftFrozen === true) && (e.requireDesign === void 0 || typeof e.requireDesign === "boolean");
}
function stronger(a, b) {
  const levels = ["development", "design", "all-files"];
  return levels.indexOf(b ?? "") > levels.indexOf(a ?? "") ? b : a;
}
function stopStatus(cwd, w) {
  const events = [
    ...taskStops(cwd, w).map((x) => x.item),
    ...new Set(relevant(sessionStopIndex(cwd), w.ownerSession, w))
  ];
  let level = w.stopLevel;
  for (const e of events) level = stronger(level, e.level);
  return {
    pending: events.length > 0,
    level,
    draftFrozen: !!w.draftFrozen || events.some((e) => e.draftFrozen),
    requireDesign: events.some((e) => e.requireDesign || e.level === "design"),
    digest: events.length ? hash(events) : void 0
  };
}
function drainStops(cwd, w, apply) {
  const priority = (e) => e.level === "all-files" ? 2 : e.draftFrozen ? 1 : 0;
  const entries = taskStops(cwd, w).sort((a, b) => priority(b.item) - priority(a.item));
  for (const { item: item2 } of entries) {
    if (done(w) || w.log.some((e) => e.actionId === item2.ref)) continue;
    apply(item2);
  }
  return () => {
    for (const { path: path2 } of entries) rmSync3(join3(cwd, path2), { force: true });
  };
}
function mergeStop(w, item2) {
  if (!w.holds.includes("paused")) w.holds.push("paused");
  if (item2.draftFrozen) w.draftFrozen = true;
  w.stopLevel = stronger(w.stopLevel, item2.level);
  record(w, { actionId: item2.ref, fingerprint: "stop" }, "pause", w.state, "\u7528\u6237\u8BF7\u6C42\u505C\u5199", {
    source: w.context === "simulation" ? "simulation" : "host_input",
    ref: item2.ref
  });
}
var protectedStage = (w) => ["implementing", "reviewing", "delivering"].includes(w.state);
function claims(cwd, w) {
  const pending2 = pendingEvidence(cwd, w);
  const paths = pending2.flatMap((p) => p.paths);
  let unknown = false;
  let released = false;
  if (protectedStage(w) && w.holds.length === 1 && w.holds[0] === "paused" && !pending2.length) {
    try {
      if (stopStatus(cwd, w).level !== "all-files") {
        const latest = load(cwd, w.slug);
        released = latest.taskId === w.taskId && latest.seq === w.seq;
      }
    } catch {
    }
  }
  if (protectedStage(w) && !released) {
    try {
      requireFlow(w.design?.scope?.length, "INVALID_STATE \u7F3A\u5C11\u5360\u7528\u8303\u56F4");
      drift(cwd, w);
      paths.push(...w.design.scope);
    } catch {
      unknown = true;
    }
  }
  if (!done(w) && !w.design && w.prior && w.log.some((e) => e.revision === w.prior.revision && !!e.runId) && stopStatus(cwd, w).level === "all-files")
    paths.push(...w.prior.scope);
  if (pending2.some((p) => !p.paths.length)) {
    const scope = (w.design ?? w.prior)?.scope;
    if (scope?.length) paths.push(...scope);
    else unknown = true;
  }
  return { paths: [...new Set(paths)], pending: pending2.length, unknown };
}
function occupation(cwd, w, ranges = w.design?.scope ?? [], acquiring = true) {
  if (!ranges.length) return;
  let unknown;
  for (const slug of workflowDirectories(cwd, ".flow-neo/tasks")) {
    if (slug === w.slug) continue;
    try {
      const other = load(cwd, slug);
      const { paths, pending: pending2, unknown: incomplete } = claims(cwd, other);
      const overlap = paths.filter((p) => overlaps(ranges, [p]));
      if (overlap.length)
        return {
          slug,
          paths: overlap,
          reason: pending2 ? "\u5F85\u6838\u5BF9\u5199\u5165" : "\u4EFB\u52A1\u5C1A\u672A\u8BA9\u51FA\u8303\u56F4",
          state: other.state
        };
      if (incomplete && acquiring)
        unknown = { slug, paths: [], reason: "CLAIM_UNKNOWN \u8BF7\u6062\u590D\u4EFB\u52A1\u72B6\u6001", state: "invalid" };
    } catch (e) {
      if (acquiring && !String(e).includes("MIGRATION_REQUIRED"))
        unknown = { slug, paths: [], reason: "CLAIM_UNKNOWN \u8BF7\u6062\u590D\u4EFB\u52A1\u72B6\u6001", state: "invalid" };
    }
  }
  return unknown;
}
function occupationReason(owner) {
  return "OUT_OF_SCOPE \u8DEF\u5F84\u5DF2\u88AB\u5360\u7528 " + owner.slug + " " + owner.reason + " " + owner.paths.slice(0, 3).join("\u3001") + (owner.state === "invalid" ? "" : owner.reason === "\u5F85\u6838\u5BF9\u5199\u5165" ? "\uFF0C\u786E\u8BA4\u539F\u64CD\u4F5C\u5DF2\u505C\u6B62\u540E\u7531\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile " + owner.slug : "\uFF0C\u8BF7\u7B49\u5F85\u5C01\u5B58\u6216\u7531\u539F\u4EFB\u52A1\u4E3B\u52A8\u6682\u505C");
}
function requireFree(cwd, w, acquiring = true) {
  const owner = occupation(cwd, w, void 0, acquiring);
  if (owner) throw Error(occupationReason(owner));
}

// src/lib/tasks.ts
function safeName(s) {
  if (!s || !/^[\p{L}\p{N}_-][\p{L}\p{N}_.-]{0,159}$/u.test(s) || s.endsWith(".")) throw Error("INVALID_NAME");
  return s;
}
function makeSlug(name, existing) {
  const clean = name.trim().replace(/[^\p{L}\p{N}-]+/gu, "-").replace(/-+/g, "-").replace(/^-|-$/g, "") || "task";
  let base = "";
  for (const char of clean.normalize()) {
    if (Buffer.byteLength(base + char) > 128) break;
    base += char;
  }
  const used = new Set(existing.map((s) => s.normalize().toLowerCase()));
  if (!used.has(base.toLowerCase())) return base;
  let n = 2;
  while (used.has(base.toLowerCase() + "-" + n)) n++;
  return `${base}-${n}`;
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
var RE_TASK = /^task:\s*(.*)$/m;
var RE_STAGE = /^stage:\s*(.*)$/m;
function managedTraces(cwd, root3) {
  return ["revisions", "runs", "observations", "legacy"].some((name) => existsSync2(join4(cwd, root3, name))) || !!readProjectFile(cwd, root3.replace(/\/$/, "") + "/status.md")?.toString().includes(" \xB7 seq ");
}
function listTasks(cwd) {
  readProjectFile(cwd, ".flow-neo/tasks/.flowneo-check");
  const dir = join4(cwd, ".flow-neo/tasks");
  if (!existsSync2(dir)) return [];
  const out = [];
  let stops2;
  let results;
  const shared = [];
  try {
    stops2 = sessionStopIndex(cwd);
  } catch {
    shared.push("SESSION_STOP_INVALID");
  }
  try {
    results = resultHolds(cwd);
  } catch {
    shared.push("RESULT_INVALID");
  }
  for (const slug of workflowDirectories(cwd, ".flow-neo/tasks")) {
    try {
      const root3 = ".flow-neo/tasks/" + safeName(slug) + "/";
      const current = readProjectFile(cwd, root3 + "workflow.json");
      if (current) {
        const w = load(cwd, slug);
        const unavailable = [...shared];
        let paused = !!w.holds.length;
        try {
          paused ||= stopping(cwd, w, stops2 ?? /* @__PURE__ */ new Map());
        } catch {
          unavailable.push("TASK_STOP_INVALID");
        }
        let pending2 = false;
        try {
          pending2 = pendingEvidence(cwd, w).length > 0;
        } catch {
          unavailable.push("EVIDENCE_INVALID");
        }
        const group = ["retained", "cancelled", "archived"].includes(w.state) ? "closed" : paused ? "paused" : ["pending", "approved", "archive_pending", "archiving"].includes(w.state) ? "awaiting" : "active";
        const needsAttention = paused || group === "awaiting" || unavailable.length > 0 || pending2 || (results ?? []).some((r) => overlaps((w.design ?? w.prior)?.scope ?? [], r.paths));
        out.push({
          slug,
          task: w.task,
          stage: String(stageOf(w)),
          state: w.state,
          group,
          paused,
          needsAttention,
          ...unavailable.length ? { unavailable } : {}
        });
        continue;
      }
      if (managedTraces(cwd, root3)) throw Error("INVALID_STATE");
      const raw = readProjectFile(cwd, root3 + "status.md")?.toString();
      if (raw)
        out.push({
          slug,
          state: "legacy",
          group: "legacy",
          paused: false,
          needsAttention: true,
          task: raw.match(RE_TASK)?.[1]?.trim() ?? "",
          stage: raw.match(RE_STAGE)?.[1]?.trim() ?? ""
        });
    } catch {
      out.push({
        slug,
        task: "\u72B6\u6001\u635F\u574F\uFF0C\u8BF7\u8BCA\u65AD",
        stage: "?",
        state: "invalid",
        group: "invalid",
        paused: false,
        needsAttention: true
      });
    }
  }
  return out.sort((a, b) => a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0);
}
function touchBinding(cwd, w, sid) {
  if (!sid || !matches(cwd, w, sid)) return;
  const path2 = join4(cwd, bindingFile(sid));
  const stat = lstatSync3(path2, { throwIfNoEntry: false });
  if (stat?.isFile() && Date.now() - stat.mtimeMs >= 6e4) utimesSync(path2, /* @__PURE__ */ new Date(), /* @__PURE__ */ new Date());
}

// src/lib/recovery-options.ts
import { randomUUID as randomUUID4 } from "node:crypto";
function nextReason(w) {
  return w.holds.includes("unverified-write") ? "unverified-write" : w.holds.find((h) => h !== "paused" && h !== "handoff") ?? (w.holds.includes("handoff") ? "handoff" : w.holds[0]);
}
function recoveryOptions(w, blocked, occupied, guarded) {
  const options = [];
  if (blocked || done(w) || !w.pause || w.pause.unavailable || !w.ownerSession || !w.holds.length) return options;
  const reason = nextReason(w);
  const remaining = w.holds.filter((h) => h !== reason);
  const reopen = remaining.length === 0;
  const review = protectedStage(w) && (!!w.designReview || w.stopLevel === "design");
  if (!reopen || !review && !(occupied && protectedStage(w)) && !(guarded && w.state === "implementing"))
    options.push({
      action: "resume",
      reason,
      remaining,
      returnsToDraft: false,
      mayWriteProduct: reopen && w.state === "implementing"
    });
  if (reopen && reason === "paused" && (w.stopLevel === "all-files" || w.draftFrozen)) {
    options.push({ action: "design-only", reason, remaining, returnsToDraft: true, mayWriteProduct: false });
  }
  return options;
}
function stopContext(cwd, w, pendingPaths = [], live) {
  try {
    const scope = w.design?.scope ?? w.prior?.scope ?? [];
    const current = live ?? tree(cwd, [.../* @__PURE__ */ new Set([...scope, ...pendingPaths])]);
    const before = pendingTree(cwd, w) ?? (w.checks.baseline ? JSON.parse(w.checks.baseline) : void 0);
    return {
      treeDigest: hash(current),
      changes: before ? differences(before, current) : void 0,
      ...scope.length && !before ? { unknown: "\u7F3A\u5C11\u539F\u59CB\u8DEF\u5F84\u660E\u7EC6\uFF0C\u4EC5\u53EF\u6838\u5BF9\u5F53\u524D\u73B0\u573A", currentPaths: Object.keys(current).sort() } : {},
      baselineAt: w.design && w.log[(w.execution?.startSeq ?? w.design.submittedSeq) - 1]?.at
    };
  } catch {
    return { treeDigest: void 0, unavailable: "WORKTREE_UNAVAILABLE \u8BF7\u6838\u5BF9\u8303\u56F4\u3001\u6587\u4EF6\u7C7B\u578B\u6216\u5386\u53F2\u4F9D\u636E" };
  }
}
function pauseObservation(cwd, w, live) {
  let context;
  let events;
  try {
    context = stopContext(cwd, w, [], live);
    events = hash(pendingEvidence(cwd, w));
  } catch {
    context = { treeDigest: void 0, unavailable: "EVIDENCE_UNAVAILABLE" };
    events = "invalid";
  }
  const signature = () => hash([
    w.taskId,
    w.seq,
    w.ownerSession,
    w.bindingEpoch,
    w.state,
    w.revision,
    w.execution?.runId,
    w.holds,
    ...w.draftFrozen || w.holds.length > 1 ? [w.draftFrozen, w.stopLevel, nextReason(w), w.designReview] : [],
    context,
    events
  ]);
  return { context, signature };
}
function updatePause(cwd, w, external = false) {
  if (!w.holds.includes("paused")) {
    delete w.stopLevel;
    delete w.draftFrozen;
    delete w.pauseNote;
  }
  if (!w.holds.length || done(w)) {
    delete w.pause;
    return;
  }
  const { context, signature } = pauseObservation(cwd, w);
  if (w.pause?.signature === signature()) return;
  if (external)
    record(w, { actionId: randomUUID4(), fingerprint: signature() }, "checkpoint", w.state, "\u73B0\u573A\u6216\u6838\u5BF9\u5BF9\u8C61\u5DF2\u53D8\u5316");
  w.pause = {
    id: requestCode(),
    at: (/* @__PURE__ */ new Date()).toISOString(),
    reason: nextReason(w),
    signature: signature(),
    ...context
  };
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
function readConfig(cwd) {
  return inspectConfig(cwd).config;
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
function put(cwd, path2, data) {
  readProjectFile(cwd, path2);
  replaceFile(join5(cwd, path2), Buffer.from(data), 384);
}
function read(cwd, path2) {
  return readProjectFile(cwd, path2)?.toString("utf8");
}
function names(cwd, relative2) {
  read(cwd, relative2 + "/.flowneo-check");
  const path2 = join5(cwd, relative2);
  return existsSync3(path2) ? readdirSync3(path2).sort() : [];
}
function workflowDirectories(cwd, relative2) {
  read(cwd, relative2 + "/.flowneo-check");
  const path2 = join5(cwd, relative2);
  return existsSync3(path2) ? readdirSync3(path2, { withFileTypes: true }).filter((e) => !e.isFile()).map((e) => e.name).sort() : [];
}
function lock(cwd, name, run) {
  const rel = ".flow-neo/runtime/" + name + ".lock";
  const path2 = join5(cwd, rel);
  const body = json({ pid: process.pid, id: randomUUID5() });
  const start2 = Date.now();
  for (; ; ) {
    requireFlow(Date.now() - start2 < 1200, "LOCK_BUSY " + name);
    const old = read(cwd, rel);
    if (old !== void 0) {
      try {
        const { pid } = JSON.parse(old);
        if (Number.isSafeInteger(pid) && pid > 0) process.kill(pid, 0);
      } catch (error) {
        if (error.code === "ESRCH" && read(cwd, rel) === old) {
          try {
            renameSync3(path2, path2 + "." + randomUUID5() + ".stale");
          } catch (e) {
            if (e.code !== "ENOENT") throw e;
          }
          continue;
        }
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      continue;
    }
    mkdirSync3(join5(cwd, ".flow-neo/runtime"), { recursive: true });
    try {
      writeFileSync3(path2, body, { flag: "wx", mode: 384 });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  try {
    return run();
  } finally {
    if (read(cwd, rel) === body) rmSync5(path2);
  }
}
var projectLock = (cwd, run) => lock(cwd, "project", run);
var taskLock = (cwd, slug, run) => lock(cwd, "task-" + safeName(slug), run);
var inputLock = (cwd, key, run) => lock(cwd, "input-" + hash(key), run);
var attemptFile = (w) => ".flow-neo/runtime/attempts/" + w.taskId + "/" + w.seq + ".json";
function operationCode(w) {
  return hash([
    "intent-v1",
    w.projectId,
    w.taskId,
    w.bindingEpoch,
    w.revision,
    w.state,
    w.seq,
    w.requestId,
    w.execution?.runId,
    w.pause?.id,
    w.attempt?.token
  ]).slice(0, 10).toUpperCase();
}
function projectId(cwd, create2 = false) {
  const rel = ".flow-neo/runtime/project-id";
  const id = read(cwd, rel);
  if (!id && create2 && id === void 0) {
    const value = randomUUID5();
    put(cwd, rel, value);
    return value;
  }
  requireFlow(id && /^[a-f0-9-]{36}$/.test(id), "INVALID_PROJECT");
  return id;
}
function isSimulation(cwd) {
  const id = process.env.FLOWNEO_BENCH_RUN;
  return !!id && /^bench-cell-[\w-]+$/.test(resolve2(cwd).split(/[\\/]/).pop()) && read(cwd, ".git/flowneo-benchmark") === id;
}
function load(cwd, slug, root3 = taskRoot(slug)) {
  const raw = read(cwd, root3 + "/workflow.json");
  if (raw === void 0)
    throw Error((managedTraces(cwd, root3) ? "INVALID_STATE \u4E3B\u72B6\u6001\u4E22\u5931 " : "MIGRATION_REQUIRED ") + slug);
  return parseWorkflow(cwd, slug, raw);
}
function parseWorkflow(cwd, slug, raw) {
  let w;
  try {
    w = JSON.parse(raw);
  } catch {
    throw Error("INVALID_STATE " + slug);
  }
  requireFlow(
    w?.schemaVersion === 1 && w.slug === slug && Object.hasOwn(stages, w.state) && w.projectId === projectId(cwd) && typeof w.task === "string" && w.task.trim() && typeof w.taskId === "string" && /^[a-f0-9-]{36}$/.test(w.taskId) && Number.isInteger(w.bindingEpoch) && w.bindingEpoch > 0 && Number.isInteger(w.revision) && w.revision >= 0 && (!w.execution || /^[a-f0-9-]{36}$/.test(w.execution.runId)) && (w.batches === void 0 || Array.isArray(w.batches) && w.batches.every((b) => /^[a-f0-9-]{36}$/.test(b?.runId) && /^[a-f0-9]{64}$/.test(b.digest))) && (!w.pause || w.holds?.includes(w.pause.reason) && /^[A-F0-9]{10}$/.test(w.pause.id) && typeof w.pause.signature === "string") && (!w.design || Array.isArray(w.design.scope) && Array.isArray(w.design.tasks) && Array.isArray(w.design.questions) && w.design.answers && typeof w.design.answers === "object") && (!["pending", "approved", "implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(
      w.state
    ) || w.design) && (!["approved", "implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(w.state) || w.decision) && (!["implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(w.state) || w.execution) && /^[A-F0-9]{10}$/.test(w.requestId) && w.seq > 0 && w.seq === w.log?.length && Array.isArray(w.log) && w.checks && typeof w.checks === "object" && !Array.isArray(w.checks) && w.log.every((e, i) => e?.seq === i + 1 && e.from === (i ? w.log[i - 1].to : "exploring")) && w.log.at(-1)?.to === w.state && Array.isArray(w.holds) && (w.designReview === void 0 || typeof w.designReview?.ref === "string" && w.designReview.ref.length > 0 && Number.isSafeInteger(w.designReview.revision) && w.designReview.revision >= 0 && w.designReview.revision <= w.revision && Number.isSafeInteger(w.designReview.minimumRevision) && w.designReview.minimumRevision >= 1 && w.designReview.minimumRevision <= w.revision + 1 && w.designReview.minimumRevision >= w.designReview.revision) && (w.draftFrozen === void 0 || w.draftFrozen === true && w.holds.includes("paused")) && (w.pauseNote === void 0 || typeof w.pauseNote === "string") && (w.stopLevel === void 0 || ["all-files", "development", "design"].includes(w.stopLevel) && w.holds.includes("paused")) && w.holds.every((h) => typeof h === "string" && h.length > 0) && Array.isArray(w.artifacts) && ["required", "waiver"].includes(w.policy?.designMode) && ["required", "waiver"].includes(w.policy.reviewMode) && ["prompt", "auto", "manual"].includes(w.policy.archiveStrategy) && ["auto", "required"].includes(w.policy.guard) && ["ordinary", "simulation"].includes(w.context) && w.context === "simulation" === isSimulation(cwd),
    "INVALID_STATE " + slug
  );
  if (w.ownerSession !== null) assertSessionId(w.ownerSession);
  delete w.attempt;
  const attempt = read(cwd, attemptFile(w));
  if (attempt !== void 0) {
    const item2 = JSON.parse(attempt);
    requireFlow(
      /^[0-9A-F]{10}$/.test(item2?.request) && typeof item2.token === "string" && item2.token && typeof item2.ref === "string",
      "INVALID_STATE \u64CD\u4F5C\u767B\u8BB0"
    );
    w.attempt = item2;
  }
  return w;
}
function* pastTasks(cwd, slug) {
  for (const entry of workflowDirectories(cwd, ".flow-neo/history")) {
    const root3 = ".flow-neo/history/" + entry;
    try {
      const w = JSON.parse(read(cwd, root3 + "/workflow.json") ?? "null");
      if (w?.state !== "archived" || slug && w.slug !== slug) continue;
      yield load(cwd, w.slug, root3);
    } catch {
      continue;
    }
  }
}
function summary(w, legacy = false) {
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
    ...legacy && w.pause ? ["\u6838\u5BF9\u7F16\u53F7 " + w.pause.id] : [],
    ...!legacy && (w.design || w.pause) ? ["\u5F53\u524D\u64CD\u4F5C\u7F16\u53F7\u8BF7\u67E5 task status " + w.slug] : [],
    ...w.design ? [
      (legacy ? "\u8BF7\u6C42 " + w.design.requestId + " \xB7 " : "") + "\u5F85\u7B54 " + openQuestions(w.design).join(", "),
      "\u5DF2\u9009 " + JSON.stringify(w.design.answers)
    ] : []
  ].join("\n") + "\n";
}
function save(cwd, w, root3 = taskRoot(w.slug)) {
  put(cwd, root3 + "/workflow.json", json({ ...w, attempt: void 0 }));
  put(cwd, root3 + "/status.md", summary(w));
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
function bindingStatus(cwd, w) {
  const sid = w.ownerSession;
  if (!sid) return "unbound";
  try {
    const raw = read(cwd, bindingFile(sid));
    if (raw === void 0) {
      const multiple = workflowDirectories(cwd, ".flow-neo/tasks").some((slug) => {
        if (slug === w.slug) return false;
        try {
          const other = load(cwd, slug);
          return other.ownerSession === sid && !["retained", "cancelled", "archived"].includes(other.state);
        } catch {
          return false;
        }
      });
      return multiple ? "ambiguous" : "missing";
    }
    if (matches(cwd, w, sid)) return "matched";
    const indexed = readBinding(cwd, sid);
    if (!indexed) return "invalid";
    return indexed === w.slug ? "stale" : "switched";
  } catch {
    return "invalid";
  }
}
function bindingText(w) {
  return "task: " + w.slug + "\ntaskId: " + w.taskId + "\nepoch: " + w.bindingEpoch + "\n";
}
function bindIndex(cwd, w) {
  if (w.ownerSession) put(cwd, bindingFile(w.ownerSession), bindingText(w));
}
function unbind(cwd, w) {
  if (w.ownerSession && matches(cwd, w, w.ownerSession)) rmSync5(join5(cwd, bindingFile(w.ownerSession)));
}
function canSwitch(cwd, sid, slug) {
  const active = readBinding(cwd, sid);
  if (active === slug) return true;
  if (!active) {
    for (const name of workflowDirectories(cwd, ".flow-neo/tasks")) {
      if (name === slug) continue;
      const root3 = taskRoot(name);
      if (read(cwd, root3 + "/workflow.json") === void 0) continue;
      let w2;
      try {
        w2 = load(cwd, name);
      } catch {
        continue;
      }
      if (w2.ownerSession !== sid || w2.state === "retained" || w2.state === "cancelled") continue;
      requireSettled(cwd, w2);
      if (!w2.holds.length || w2.stopLevel === "all-files" || stopping(cwd, w2)) return false;
    }
    return true;
  }
  const w = load(cwd, active);
  requireFlow(w.state !== "archive_pending", "BINDING_CONFLICT " + active + " \u5DF2\u4EA4\u4ED8\uFF0C\u8BF7\u5148\u9009\u62E9\u4FDD\u7559\u6216\u5F52\u6863");
  requireFlow(w.state !== "archiving", "RECOVERY_REQUIRED \u8BF7\u5148\u6062\u590D\u5F52\u6863 " + active);
  requireSettled(cwd, w);
  if (w.state === "cancelled" || w.state === "retained") return true;
  return w.holds.length > 0 && w.stopLevel !== "all-files" && !stopping(cwd, w);
}
function create(cwd, name, sid, requireDesign = false, actionId = randomUUID5(), explicitDesign = requireDesign, options = []) {
  if (sid) assertSessionId(sid);
  return projectLock(cwd, () => {
    const config = checkedConfig(cwd);
    const existing = names(cwd, ".flow-neo/tasks");
    const op = { actionId, fingerprint: hash([name, sid, explicitDesign, ...options]) };
    const { published, reserved, stagedOwners, claimed } = uniqueCreation(cwd, actionId);
    if (claimed) {
      const prior = published ?? reserved?.w;
      if (prior) requireFlow(prior.log[0].fingerprint === op.fingerprint, "ACTION_CONFLICT");
      const replay = (w) => ({ ...w, replay: { firstSeq: 1, lastSeq: 1 } });
      if (!sid && reserved) return replay(finishUnbound(cwd, reserved.w));
      if (sid && (!prior || prior.ownerSession === sid && prior.bindingEpoch === 1 && prior.state === "exploring")) {
        const completed = constraintLock(cwd, sid, () => {
          const preview = creationPreview(cwd, sid);
          if (preview?.creationId !== actionId) return;
          requireFlow(preview.creationFingerprint === op.fingerprint, "ACTION_CONFLICT");
          finishCreation(cwd, sid, preview.slug, preview.digest);
          return load(cwd, preview.slug);
        });
        if (completed) return replay(completed);
      }
      requireFlow(published, "RECOVERY_REQUIRED \u7F3A\u5C11\u539F\u521B\u5EFA\u51ED\u636E\uFF0C\u8BF7\u6838\u5BF9\u539F\u5DE5\u4F5C\u533A");
      return replay(published);
    }
    const publish = () => {
      requireFlow(!sessionPending(cwd, sid), "STOP_PENDING \u6838\u5BF9\u4F1A\u8BDD\u505C\u5199");
      requireFlow(
        !sid || !creating(cwd, sid) && !stagedOwners.has(sid),
        "RECOVERY_REQUIRED \u8BF7\u5148\u6267\u884C doctor --session " + sid + " \u6838\u5BF9\u539F\u521B\u5EFA"
      );
      requireFlow(!sid || canSwitch(cwd, sid), "BINDING_CONFLICT \u8BF7\u5148\u6682\u505C\u6216\u4EA4\u63A5\u5F53\u524D\u4EFB\u52A1");
      const moving = names(cwd, ".flow-neo/runtime").filter((f) => /^archive-.+\.json$/.test(f)).map((f) => f.slice(8, -5));
      const slug = safeName(makeSlug(name, [...existing, ...moving, ...reservedCreations(cwd).map((e) => e.w.slug)]));
      const marker = sid ? designMarker(cwd, sid) : void 0;
      const view = constraints(cwd, sid);
      if (view && sid) requireUnclaimed(cwd, sid, view);
      const w = initial(
        name,
        slug,
        projectId(cwd, true),
        sid,
        config,
        requireDesign || !!marker || !!view?.requireDesign,
        isSimulation(cwd)
      );
      record(w, op, "create", "exploring");
      if (view) {
        for (const event of view.events) {
          if (event.requireDesign || event.level === "design")
            w.designReview = { ref: event.ref, revision: 0, minimumRevision: 1 };
          if (event.level === "design" && !event.draftFrozen)
            record(
              w,
              { actionId: event.ref, fingerprint: "require-design" },
              "require-design",
              w.state,
              "\u627F\u63A5\u4F1A\u8BDD\u5148\u5BA1\u8981\u6C42"
            );
          else mergeStop(w, event);
        }
        updatePause(cwd, w);
      }
      read(cwd, taskRoot(slug) + "/workflow.json");
      publishCreation(cwd, w, view, () => save(cwd, w));
      if (marker && read(cwd, marker.path) === marker.raw) rmSync5(join5(cwd, marker.path), { force: true });
      return w;
    };
    return sid ? constraintLock(cwd, sid, publish) : publish();
  });
}

// src/lib/session-constraints.ts
var root = (sid) => ".flow-neo/runtime/constraints/" + hash(sid);
var workspace = (cwd) => hash(realpathSync3(cwd));
var pending = (sid, ref) => root(sid) + "/pending/" + ref + ".json";
var receipt = (sid, ref) => root(sid) + "/receipts/" + ref + ".json";
var constraintLock = (cwd, sid, fn) => inputLock(cwd, "constraints:" + sid, fn);
var designMarkerPath = (sid) => ".flow-neo/runtime/input-" + hash(sid) + ".json";
function designMarker(cwd, sid) {
  const path2 = designMarkerPath(sid);
  const raw = read(cwd, path2);
  if (raw === void 0) return;
  const error = "INVALID_STATE \u5148\u5BA1\u6807\u8BB0\u635F\u574F\uFF0C\u8BF7\u6838\u5BF9 " + path2;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    throw Error(error);
  }
  requireFlow(value?.design === true, error);
  return { path: path2, raw };
}
function managedProject(cwd) {
  return ["runtime/project-id", "config/plugin.config.json", "install/runtime.json"].some(
    (path2) => read(cwd, ".flow-neo/" + path2) !== void 0
  );
}
function identity2(cwd) {
  return read(cwd, ".flow-neo/runtime/project-id") === void 0 ? void 0 : projectId(cwd);
}
function constraintOutcome(cwd, sid, ref) {
  const raw = read(cwd, receipt(sid, ref));
  if (raw === void 0) return false;
  const item2 = JSON.parse(raw);
  requireFlow(
    item2?.event?.ref === ref && item2.event.session === hash(sid) && item2.event.workspace === workspace(cwd) && (item2.event.project === void 0 || item2.event.project === identity2(cwd)) && (item2.source === "local_interactive" ? /^[a-f0-9]{64}$/.test(item2.digest) : item2.taskId && item2.project === identity2(cwd) && item2.creation && Number.isSafeInteger(item2.epoch)),
    "INVALID_STATE \u9650\u5236\u5904\u7406\u51ED\u636E\u5F02\u5E38"
  );
  return item2.source === "local_interactive" ? "SESSION_CONSTRAINT_RELEASED" : "SESSION_CONSTRAINT_INHERITED";
}
function retainConstraint(cwd, sid, ref, level, requireDesign, draftFrozen) {
  requireFlow(managedProject(cwd) && /^[a-f0-9]{64}$/.test(ref), "INVALID_PROJECT \u672A\u542F\u7528\u9879\u76EE");
  if (read(cwd, receipt(sid, ref)) !== void 0) return false;
  if (read(cwd, pending(sid, ref)) === void 0) {
    const item2 = {
      schema: 1,
      workspace: workspace(cwd),
      project: identity2(cwd),
      session: hash(sid),
      ref,
      level,
      requireDesign,
      draftFrozen,
      at: (/* @__PURE__ */ new Date()).toISOString()
    };
    put(cwd, pending(sid, ref), json(item2));
  } else {
    const prior = constraints(cwd, sid)?.events.find((event) => event.ref === ref);
    requireFlow(
      prior && prior.level === level && prior.requireDesign === requireDesign && prior.draftFrozen === draftFrozen,
      "INVALID_STATE \u505C\u5199\u8BB0\u5F55\u4E0D\u4E00\u81F4"
    );
  }
  return true;
}
function constraints(cwd, sid) {
  if (!sid) return;
  const files2 = names(cwd, root(sid) + "/pending").filter((n) => n.endsWith(".json"));
  if (!files2.length) return;
  const project = identity2(cwd), base = workspace(cwd);
  const events = [];
  for (const file of files2) {
    const raw = read(cwd, root(sid) + "/pending/" + file);
    if (raw === void 0) continue;
    const e = JSON.parse(raw);
    requireFlow(
      e?.schema === 1 && e.workspace === base && (e.project === void 0 || e.project === project) && e.session === hash(sid) && /^[a-f0-9]{64}$/.test(e.ref) && file === e.ref + ".json" && ["all-files", "development", "design"].includes(e.level) && typeof e.draftFrozen === "boolean" && typeof e.requireDesign === "boolean" && typeof e.at === "string",
      "INVALID_STATE \u672A\u5173\u8054\u9650\u5236\uFF0C\u8BF7\u6838\u5BF9\u539F\u9879\u76EE\u548C\u4F1A\u8BDD"
    );
    const settled = read(cwd, receipt(sid, e.ref));
    if (settled !== void 0) {
      requireFlow(
        hash(JSON.parse(settled)?.event) === hash(e) && constraintOutcome(cwd, sid, e.ref),
        "INVALID_STATE \u9650\u5236\u5904\u7406\u51ED\u636E\u5F02\u5E38"
      );
      continue;
    }
    events.push(e);
  }
  if (!events.length) return;
  const level = events.some((e) => e.level === "all-files") ? "all-files" : events.some((e) => e.level === "development") ? "development" : "design";
  return {
    events,
    level,
    requireDesign: events.some((e) => e.requireDesign || e.level === "design"),
    draftFrozen: level === "all-files" || events.some((e) => e.draftFrozen),
    digest: hash([base, project, events])
  };
}
function claimedTask(cwd, sid, view) {
  let found;
  const refs = new Set(view.events.map((e) => e.ref));
  for (const slug of workflowDirectories(cwd, ".flow-neo/tasks")) {
    let w;
    try {
      w = load(cwd, slug);
    } catch (e) {
      if (String(e).includes("MIGRATION_REQUIRED")) continue;
      throw e;
    }
    if (w.state !== "cancelled" && w.ownerSession === sid && w.log.some((item2) => refs.has(item2.actionId))) {
      requireFlow(!found, "RECOVERY_REQUIRED \u591A\u4E2A\u4EFB\u52A1\u547D\u4E2D\u539F\u4E8B\u4EF6");
      found = w;
    }
  }
  return found;
}
function requireUnclaimed(cwd, sid, view) {
  const found = claimedTask(cwd, sid, view);
  requireFlow(!found, "RECOVERY_REQUIRED \u8BF7\u7528\u539F\u521B\u5EFA\u53C2\u6570\u91CD\u8BD5\u6216\u6838\u5BF9 task recover-create " + found?.slug);
}
function settledBy(cwd, w, ref, digest2) {
  const raw = read(cwd, receipt(w.ownerSession, ref));
  if (!raw) return false;
  const stored = JSON.parse(raw);
  return stored.taskId === w.taskId && stored.project === w.projectId && stored.epoch === w.bindingEpoch && stored.creation === w.log[0].actionId && hash(stored.event) === digest2;
}
function settle(cwd, sid, e, result) {
  const path2 = receipt(sid, e.ref);
  if (read(cwd, path2) === void 0) put(cwd, path2, json({ event: e, at: (/* @__PURE__ */ new Date()).toISOString(), ...result }));
  rmSync6(join6(cwd, pending(sid, e.ref)), { force: true });
}
function completeInheritance(cwd, w, view, original) {
  const sid = w.ownerSession;
  if (!sid) return;
  for (const ref of original ?? []) {
    const raw = read(cwd, pending(sid, ref));
    if (raw !== void 0 && settledBy(cwd, w, ref, hash(JSON.parse(raw))))
      rmSync6(join6(cwd, pending(sid, ref)), { force: true });
  }
  if (!view) return;
  const refs = new Set(
    w.log.filter((e) => e.fingerprint === "stop" || e.fingerprint === "require-design").map((e) => e.actionId)
  );
  for (const e of view.events)
    if (refs.has(e.ref) && (!original || original.includes(e.ref)))
      settle(cwd, sid, e, {
        taskId: w.taskId,
        epoch: w.bindingEpoch,
        creation: w.log[0].actionId,
        project: w.projectId
      });
}
function releaseConstraint(cwd, sid, digest2, ref) {
  return projectLock(
    cwd,
    () => constraintLock(cwd, sid, () => {
      const view = constraints(cwd, sid);
      requireFlow(view && view.digest === digest2, "STALE_REQUEST \u672A\u5173\u8054\u9650\u5236\u5DF2\u53D8\u5316");
      requireUnclaimed(cwd, sid, view);
      const event = view.events.find((e) => e.ref === ref);
      requireFlow(event, "INVALID_ARGUMENT \u8BF7\u9010\u9879\u6838\u5BF9\u672A\u5173\u8054\u9650\u5236");
      settle(cwd, sid, event, { source: "local_interactive", digest: digest2 });
      return {
        released: ref,
        remaining: constraints(cwd, sid)?.events.length ?? 0,
        nextAction: "\u4EC5\u5904\u7406\u9009\u4E2D\u8BB0\u5F55\uFF0C\u8BF7\u91CD\u65B0\u67E5\u8BE2\u3002\u6CA1\u6709\u6279\u51C6\u3001\u6062\u590D\u6216\u5F00\u5DE5\u3002"
      };
    })
  );
}

// src/lib/creation-recovery.ts
var path = (sid) => ".flow-neo/runtime/creating/" + hash(sid) + ".json";
var location = (cwd) => hash(realpathSync4(cwd));
var reservations = ".flow-neo/runtime/creation-actions";
var actionPath = (id) => reservations + "/" + hash(id) + ".json";
var stagePath = (slug) => taskRoot(slug) + "/.creating.json";
function reservation(cwd, file) {
  const raw = read(cwd, file);
  if (raw === void 0) return;
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw Error("INVALID_STATE \u521B\u5EFA\u52A8\u4F5C\u51ED\u636E\u4E0D\u53EF\u8BFB\uFF0C\u8BF7\u6267\u884C doctor --check-create");
  }
  const { data, record: record3 } = payload ?? {};
  requireFlow(
    record3?.workspace === location(cwd) && typeof data === "string" && hash(data) === record3.initial,
    "INVALID_STATE \u521B\u5EFA\u52A8\u4F5C\u51ED\u636E\u635F\u574F\uFF0C\u8BF7\u6267\u884C doctor --check-create"
  );
  const w = parseWorkflow(cwd, record3.slug, data);
  const action = w.log[0];
  requireFlow(
    action.event === "create" && w.state === "exploring" && file === actionPath(action.actionId) && record3.session === hash(w.ownerSession) && record3.project === w.projectId && record3.taskId === w.taskId && record3.creation === hash(action) && Array.isArray(record3.events),
    "INVALID_STATE \u521B\u5EFA\u52A8\u4F5C\u8EAB\u4EFD\u51B2\u7A81"
  );
  return { w, record: record3, data };
}
function creationReader(cwd) {
  let files2;
  const entries = /* @__PURE__ */ new Map();
  return {
    names: () => files2 ??= names(cwd, reservations),
    get(file) {
      const prior = entries.get(file);
      if (prior) return prior;
      const entry = reservation(cwd, file);
      requireFlow(entry, "STALE_REQUEST \u521B\u5EFA\u9884\u7559\u5DF2\u53D8\u5316\uFF0C\u8BF7\u6267\u884C doctor --check-create");
      entries.set(file, entry);
      return entry;
    }
  };
}
function reservedCreations(cwd, reader = creationReader(cwd)) {
  return reader.names().filter((n) => n.endsWith(".json")).flatMap((n) => {
    const entry = reader.get(reservations + "/" + n);
    const { w } = entry;
    if (read(cwd, taskRoot(w.slug) + "/workflow.json") !== void 0) {
      const current = load(cwd, w.slug);
      if (current.state === "cancelled" && current.taskId === w.taskId && hash(current.log[0]) === entry.record.creation)
        return [];
    }
    return [entry];
  });
}
function creationSource(cwd, root3, slug) {
  try {
    const raw = read(cwd, root3 + "/workflow.json");
    if (raw === void 0) {
      if (!managedTraces(cwd, root3)) return;
      throw Error("\u4E3B\u72B6\u6001\u7F3A\u5931");
    }
    const w = parseWorkflow(cwd, slug ?? JSON.parse(raw).slug, raw);
    requireFlow(typeof w.log[0].actionId === "string" && w.log[0].actionId, "\u521B\u5EFA\u7F16\u53F7\u7F3A\u5931");
    return w;
  } catch {
    throw Error("RECOVERY_REQUIRED \u65E0\u6CD5\u6838\u5B9E\u521B\u5EFA\u8EAB\u4EFD\uFF0C\u8BF7\u6838\u5BF9 " + root3 + " \u7684\u4E3B\u72B6\u6001\u4E0E\u5907\u4EFD");
  }
}
function visitSources(cwd, visit, onError) {
  function check(code2, file, fn) {
    try {
      return fn();
    } catch (e) {
      if (!onError) throw e;
      onError(code2, file);
    }
  }
  for (const kind of ["active", "history"]) {
    const root3 = kind === "active" ? ".flow-neo/tasks" : ".flow-neo/history";
    const code2 = kind === "active" ? "WORKFLOW_INVALID" : "HISTORY_INVALID";
    for (const name of check(code2, root3, () => workflowDirectories(cwd, root3)) ?? []) {
      const dir = root3 + "/" + name;
      check(code2, dir + "/workflow.json", () => {
        const w = creationSource(cwd, dir, kind === "active" ? name : void 0);
        if (w) visit(w, kind, dir + "/workflow.json");
      });
      if (kind === "active")
        check("CREATION_INVALID", dir + "/.creating.json", () => {
          const stage = read(cwd, stagePath(name));
          if (stage !== void 0) visit(parseWorkflow(cwd, name, stage), "stage", stagePath(name));
        });
    }
  }
}
function creationClaims(cwd, id) {
  const claims2 = /* @__PURE__ */ new Map();
  const stagedOwners = /* @__PURE__ */ new Set();
  let published;
  const add = (w, committed = false) => {
    if (w.log[0].actionId !== id) return;
    const key = w.taskId + "@" + w.slug;
    requireFlow(!claims2.has(key) || hash(claims2.get(key).log[0]) === hash(w.log[0]), "ACTION_CONFLICT \u521B\u5EFA\u65E5\u5FD7\u4E0D\u4E00\u81F4");
    claims2.set(key, w);
    if (committed) published = w;
  };
  visitSources(cwd, (w, kind) => {
    if (kind === "stage" && w.ownerSession) stagedOwners.add(w.ownerSession);
    if (kind === "history" && w.log[0].actionId === id)
      requireFlow(w.state === "archived", "RECOVERY_REQUIRED \u8BF7\u5148\u6838\u5B9E\u5F52\u6863\u4E8B\u52A1 " + w.slug);
    add(w, kind !== "stage");
  });
  const reserved = reservation(cwd, actionPath(id));
  if (reserved) add(reserved.w);
  const conflicts = [...claims2.values()].map((w) => ({ slug: w.slug, taskId: w.taskId }));
  return { published, reserved, stagedOwners, conflicts, claimed: claims2.size > 0 };
}
function uniqueCreation(cwd, id) {
  const result = creationClaims(cwd, id);
  requireFlow(result.conflicts.length <= 1, "ACTION_CONFLICT \u591A\u4E2A\u521B\u5EFA\u8EAB\u4EFD " + json(result.conflicts));
  return result;
}
function clearReservation(cwd, w) {
  const file = actionPath(w.log[0].actionId);
  const prior = reservation(cwd, file);
  if (!prior) return;
  requireFlow(prior.w.taskId === w.taskId && prior.w.slug === w.slug, "ACTION_CONFLICT");
  rmSync7(join7(cwd, file));
}
function pendingUnbound(cwd, w) {
  return !w.ownerSession && w.state === "exploring" && read(cwd, actionPath(w.log[0].actionId)) !== void 0;
}
function finishUnbound(cwd, expected) {
  return taskLock(cwd, expected.slug, () => {
    const entry = uniqueCreation(cwd, expected.log[0].actionId).reserved;
    requireFlow(entry && !entry.w.ownerSession && entry.w.taskId === expected.taskId, "RECOVERY_REQUIRED");
    const { w, data } = entry;
    const root3 = taskRoot(w.slug);
    const current = read(cwd, root3 + "/workflow.json"), status = read(cwd, root3 + "/status.md");
    requireFlow(
      current === void 0 ? names(cwd, root3).length === 0 : current === data && (status === void 0 || status === summary(w)),
      "RECOVERY_REQUIRED \u8BF7\u6838\u5B9E\u672A\u7ED1\u5B9A\u4EFB\u52A1"
    );
    if (current === void 0) put(cwd, root3 + "/workflow.json", data);
    if (status === void 0) put(cwd, root3 + "/status.md", summary(w));
    clearReservation(cwd, w);
    return w;
  });
}
function bySession(cwd, sid, reader) {
  const matches2 = reservedCreations(cwd, reader).filter((e) => e.w.ownerSession === sid);
  requireFlow(matches2.length <= 1, "ACTION_CONFLICT \u540C\u4F1A\u8BDD\u6709\u591A\u6B21\u672A\u5B8C\u6210\u521B\u5EFA");
  return matches2[0];
}
function creationInventory(cwd, reader = creationReader(cwd)) {
  const remaining = reservedCreations(cwd, reader);
  const entries = remaining.map(({ w }) => ({
    slug: w.slug,
    taskId: w.taskId,
    creationId: w.log[0].actionId,
    unbound: !w.ownerSession,
    orphan: false
  }));
  for (const slug of workflowDirectories(cwd, ".flow-neo/tasks")) {
    const raw = read(cwd, stagePath(slug));
    if (raw === void 0) continue;
    const w = parseWorkflow(cwd, slug, raw);
    if (entries.some((e) => e.taskId === w.taskId && e.slug === slug)) continue;
    const marker = w.ownerSession ? read(cwd, path(w.ownerSession)) : void 0;
    const orphan = !marker || JSON.parse(marker).taskId !== w.taskId;
    entries.push({ slug, taskId: w.taskId, creationId: w.log[0].actionId, unbound: !w.ownerSession, orphan });
  }
  return entries;
}
function journal(cwd, sid, reader = creationReader(cwd)) {
  const raw = read(cwd, path(sid));
  if (raw === void 0) {
    const entry = bySession(cwd, sid, reader);
    return entry && json(entry.record);
  }
  try {
    const r = JSON.parse(raw);
    const w = load(cwd, r.slug);
    if (w.state === "cancelled" && w.ownerSession === sid && w.bindingEpoch === 1 && r.workspace === location(cwd) && r.session === hash(sid) && r.project === w.projectId && r.taskId === w.taskId && r.creation === hash(w.log[0]))
      return;
  } catch {
  }
  return raw;
}
var creating = (cwd, sid, reader = creationReader(cwd)) => journal(cwd, sid, reader) !== void 0;
function awaitingCreation(cwd, w) {
  if (!w.ownerSession || w.state !== "exploring") return false;
  const raw = journal(cwd, w.ownerSession);
  return raw !== void 0 && JSON.parse(raw)?.taskId === w.taskId;
}
function publishCreation(cwd, w, view, save2) {
  const sid = w.ownerSession;
  const prior = sid ? read(cwd, bindingFile(sid)) : void 0;
  const initial2 = json(w);
  const record3 = {
    workspace: location(cwd),
    session: hash(sid),
    project: w.projectId,
    taskId: w.taskId,
    slug: w.slug,
    creation: hash(w.log[0]),
    initial: hash(initial2),
    prior: hash(prior ?? null),
    events: view?.events.map((e) => ({ ref: e.ref, digest: hash(e) })) ?? []
  };
  const file = actionPath(w.log[0].actionId);
  requireFlow(read(cwd, file) === void 0, "ACTION_CONFLICT");
  put(cwd, file, json({ record: record3, data: initial2 }));
  mkdirSync4(join7(cwd, ".flow-neo/tasks"), { recursive: true });
  mkdirSync4(join7(cwd, taskRoot(w.slug)));
  if (sid) {
    put(cwd, stagePath(w.slug), initial2);
    put(cwd, path(sid), json(record3));
  }
  save2();
  if (sid) {
    rmSync7(join7(cwd, stagePath(w.slug)), { force: true });
    bindIndex(cwd, w);
    completeInheritance(cwd, w, view);
    rmSync7(join7(cwd, path(sid)), { force: true });
  }
  clearReservation(cwd, w);
}
function creationPreview(cwd, sid, view = constraints(cwd, sid), reader = creationReader(cwd)) {
  const raw = journal(cwd, sid, reader);
  const legacy = raw === void 0 && view ? claimedTask(cwd, sid, view) : void 0;
  if (!legacy && raw === void 0) return;
  const record3 = raw === void 0 ? void 0 : JSON.parse(raw);
  if (raw !== void 0)
    requireFlow(
      record3?.workspace === location(cwd) && record3.session === hash(sid) && Array.isArray(record3.events),
      "INVALID_STATE \u521B\u5EFA\u51ED\u636E\u5F02\u5E38"
    );
  const slug = legacy?.slug ?? record3.slug;
  const root3 = taskRoot(slug);
  const entry = record3 ? bySession(cwd, sid, reader) : void 0;
  if (entry) requireFlow(hash(entry.record) === hash(record3), "INVALID_STATE \u521B\u5EFA\u51ED\u636E\u51B2\u7A81");
  const staged = record3 ? read(cwd, stagePath(slug)) : void 0;
  const source = staged ?? (read(cwd, path(sid)) === void 0 ? entry?.data : void 0);
  const workflowSaved = !!legacy || read(cwd, root3 + "/workflow.json") !== void 0;
  if (staged !== void 0) requireFlow(hash(staged) === record3.initial, "INVALID_STATE \u6682\u5B58\u6458\u8981\u4E0D\u5339\u914D");
  if (!workflowSaved)
    requireFlow(
      source !== void 0 && names(cwd, root3).every((n) => n === ".creating.json"),
      "INVALID_STATE \u539F\u59CB\u6682\u5B58\u65E0\u6CD5\u6838\u5B9E"
    );
  const w = legacy ?? (workflowSaved ? load(cwd, slug) : parseWorkflow(cwd, slug, source));
  const binding = read(cwd, bindingFile(sid)), bound = matches(cwd, w, sid);
  const status = read(cwd, root3 + "/status.md");
  const action = w.log[0];
  const refs = new Set(
    w.log.slice(1).filter((e) => ["stop", "require-design"].includes(e.fingerprint)).map((e) => e.actionId)
  );
  const pending2 = view?.events.filter((e) => refs.has(e.ref)) ?? [];
  if (record3) {
    requireFlow(
      w.taskId === record3.taskId && w.projectId === record3.project && hash(action) === record3.creation,
      "INVALID_STATE \u521B\u5EFA\u8EAB\u4EFD\u51B2\u7A81"
    );
    for (const { ref, digest: digest3 } of record3.events) {
      requireFlow(/^[a-f0-9]{64}$/.test(ref) && /^[a-f0-9]{64}$/.test(digest3), "INVALID_STATE \u521B\u5EFA\u4E8B\u4EF6\u5F02\u5E38");
      const event = pending2.find((e) => e.ref === ref);
      requireFlow(
        refs.has(ref) && (event ? hash(event) === digest3 : settledBy(cwd, w, ref, digest3)),
        "INVALID_STATE \u539F\u627F\u63A5\u4E8B\u4EF6\u7F3A\u5931\u6216\u53D8\u5316"
      );
    }
  }
  const { conflicts } = creationClaims(cwd, action.actionId);
  const gaps = [
    ...!workflowSaved ? ["workflow"] : [],
    ...status === void 0 ? ["summary"] : [],
    ...!bound ? ["binding"] : [],
    ...pending2.length ? ["receipts"] : [],
    ...record3 ? ["cleanup"] : []
  ];
  const onlyCreation = w.log.slice(1).every((e) => refs.has(e.actionId));
  const original = w.ownerSession === sid && w.bindingEpoch === 1 && action.event === "create" && w.state === "exploring" && onlyCreation;
  const allowedIndex = bound || (record3 ? record3.prior === hash(binding ?? null) : binding === void 0) && canSwitch(cwd, sid, slug);
  const stops2 = stopStatus(cwd, w);
  const recoverable = original && conflicts.length === 1 && (!record3 || record3.initial === hash(json(w)) && record3.events.length === refs.size && new Set(record3.events.map((e) => e.ref)).size === refs.size) && (workflowSaved || !bound && record3.prior === hash(binding ?? null)) && allowedIndex && !sessionPending(cwd, sid) && !sessionPending(cwd, sid, w) && (status === void 0 || status === summary(w));
  const digest2 = hash([
    location(cwd),
    sid,
    raw,
    w,
    workflowSaved,
    staged,
    binding,
    status,
    view?.digest,
    stops2.digest,
    conflicts,
    !!entry,
    recoverable
  ]);
  return {
    slug,
    taskId: w.taskId,
    creationId: action.actionId,
    creationFingerprint: action.fingerprint,
    originalRefs: record3 ? record3.events.map((e) => e.ref) : pending2.map((e) => e.ref),
    state: "incomplete",
    phase: conflicts.length > 1 ? "conflict" : !workflowSaved ? "reserved" : gaps.length === 1 && gaps[0] === "cleanup" ? "cleanup" : "published",
    conflicts: conflicts.length > 1 ? conflicts : [],
    sourceDigest: !workflowSaved ? hash(source) : void 0,
    gaps,
    workflowSaved,
    pendingStop: stops2.pending,
    stageDigest: staged === void 0 ? void 0 : hash(staged),
    bindingSaved: bound,
    recoverable,
    digest: digest2,
    nextAction: recoverable ? "\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6838\u5BF9 task recover-create " + slug + " --session " + sid : "RECOVERY_REQUIRED \u8BF7\u6838\u5BF9\u521B\u5EFA\u8BB0\u5F55\u3001\u539F\u7ED1\u5B9A\u548C\u5F85\u5904\u7406\u505C\u5199"
  };
}
function finishCreation(cwd, sid, slug, digest2) {
  return taskLock(cwd, slug, () => {
    const view = constraints(cwd, sid);
    const preview = creationPreview(cwd, sid, view);
    requireFlow(preview && preview.slug === slug && preview.digest === digest2, "STALE_REQUEST \u521B\u5EFA\u73B0\u573A\u53D8\u5316");
    requireFlow(preview.recoverable, "RECOVERY_REQUIRED \u65E0\u6CD5\u786E\u8BA4\u539F\u521B\u5EFA");
    const root3 = taskRoot(slug);
    const stage = root3 + "/.creating.json";
    if (!preview.workflowSaved) {
      const data = read(cwd, stage) ?? reservation(cwd, actionPath(preview.creationId))?.data;
      requireFlow(
        data !== void 0 && hash(data) === preview.sourceDigest && read(cwd, root3 + "/workflow.json") === void 0,
        "STALE_REQUEST \u539F\u59CB\u6682\u5B58\u5DF2\u53D8\u5316"
      );
      put(cwd, root3 + "/workflow.json", data);
    }
    const w = load(cwd, slug);
    if (preview.gaps.includes("summary")) put(cwd, taskRoot(slug) + "/status.md", summary(w));
    if (preview.stageDigest) {
      const data = read(cwd, stage);
      requireFlow(data !== void 0 && hash(data) === preview.stageDigest, "STALE_REQUEST \u539F\u59CB\u6682\u5B58\u5DF2\u53D8\u5316");
      rmSync7(join7(cwd, stage));
    }
    if (!preview.bindingSaved) bindIndex(cwd, w);
    completeInheritance(cwd, w, view, preview.originalRefs);
    rmSync7(join7(cwd, path(sid)), { force: true });
    clearReservation(cwd, w);
    return {
      slug,
      taskId: w.taskId,
      completed: preview.gaps,
      remaining: constraints(cwd, sid)?.events.length ?? 0,
      nextAction: "\u5DF2\u5B8C\u6210\u539F\u521B\u5EFA\uFF0C\u8BF7\u91CD\u65B0\u67E5\u8BE2\u3002\u672A\u6279\u51C6\u3001\u6062\u590D\u6216\u5F00\u5DE5\u3002"
    };
  });
}
function recoverCreation(cwd, sid, slug, digest2) {
  return projectLock(cwd, () => constraintLock(cwd, sid, () => finishCreation(cwd, sid, slug, digest2)));
}
function checkCreation(cwd, sid, reader = creationReader(cwd)) {
  const issues = [];
  const problem = (code2, path2, impact = "\u65B0\u5EFA\u53CA\u91CD\u8BD5", incomplete = true) => {
    issues.push({ code: code2, path: path2, impact, incomplete });
  };
  function check(code2, file, fn, impact) {
    try {
      return fn();
    } catch {
      problem(code2, file, impact);
    }
  }
  const runtime = ".flow-neo/runtime/";
  check("INVALID_CONFIG", ".flow-neo/config/plugin.config.json", () => checkedConfig(cwd));
  check("INVALID_PROJECT", runtime + "project-id", () => {
    if (read(cwd, runtime + "project-id") !== void 0) projectId(cwd);
  });
  const actions2 = /* @__PURE__ */ new Map();
  const identities = /* @__PURE__ */ new Map();
  const stagedOwners = /* @__PURE__ */ new Set();
  const register2 = (w, file) => {
    const id = w.log[0].actionId;
    const identity3 = hash([w.slug, w.taskId, w.log[0]]);
    const prior = actions2.get(id);
    if (prior && prior.identity !== identity3 || identities.has(w.taskId) && identities.get(w.taskId)?.identity !== identity3) {
      if (prior) problem("ACTION_CONFLICT", prior.file, "\u540C\u53F7\u91CD\u8BD5");
      problem("ACTION_CONFLICT", file, "\u540C\u53F7\u91CD\u8BD5");
    }
    actions2.set(id, { identity: identity3, file });
    identities.set(w.taskId, { identity: identity3, w });
  };
  visitSources(
    cwd,
    (w, kind, file) => {
      register2(w, file);
      if (kind === "stage") {
        if (w.ownerSession) stagedOwners.add(w.ownerSession);
        const marker = w.ownerSession && read(cwd, path(w.ownerSession));
        const reserved = reservation(cwd, actionPath(w.log[0].actionId));
        if (marker ? JSON.parse(marker)?.taskId !== w.taskId : reserved?.w.taskId !== w.taskId)
          problem("ORPHAN_STAGE", file, "\u539F\u521B\u5EFA\u6062\u590D");
      }
      if (kind === "history" && w.state !== "archived" || w.state === "archiving")
        problem("RECOVERY_REQUIRED", file, "\u5F52\u6863\u6062\u590D\u53CA\u540C\u53F7\u91CD\u8BD5", false);
    },
    problem
  );
  for (const name of check("CREATION_INVALID", reservations, reader.names) ?? []) {
    if (!name.endsWith(".json")) continue;
    const file = reservations + "/" + name;
    check("CREATION_INVALID", file, () => {
      const entry = reader.get(file);
      register2(entry.w, file);
    });
  }
  for (const name of check("ARCHIVE_INVALID", runtime, () => names(cwd, ".flow-neo/runtime")) ?? []) {
    if (!/^archive-.+\.json$/.test(name)) continue;
    const file = runtime + name;
    check("ARCHIVE_INVALID", file, () => {
      const tx = JSON.parse(read(cwd, file) ?? "null");
      const w = identities.get(tx?.taskId)?.w;
      requireFlow(
        w && w.slug === name.slice(8, -5) && tx.id && tx.target && (!w.archive || w.archive.id === tx.id && w.archive.target === tx.target),
        "INVALID_STATE"
      );
      problem("RECOVERY_REQUIRED", file, "\u540C\u540D\u5206\u914D\u53CA\u5F52\u6863\u6062\u590D", false);
    });
  }
  const markers = runtime + "creating";
  for (const name of check("CREATION_INVALID", markers, () => names(cwd, markers)) ?? []) {
    if (!name.endsWith(".json")) continue;
    const file = markers + "/" + name;
    check(
      "CREATION_INVALID",
      file,
      () => {
        const r = JSON.parse(read(cwd, file) ?? "null");
        const w = identities.get(r?.taskId)?.w;
        requireFlow(
          r?.workspace === location(cwd) && r.session + ".json" === name && Array.isArray(r.events) && w && w.slug === r.slug && w.projectId === r.project && hash(w.ownerSession) === r.session && hash(w.log[0]) === r.creation,
          "INVALID_STATE"
        );
      },
      "\u539F\u4F1A\u8BDD\u65B0\u5EFA\u53CA\u6062\u590D"
    );
  }
  check("SESSION_STOP_INVALID", runtime + "session-stops", () => {
    if (sessionPending(cwd, sid)) problem("STOP_PENDING", runtime + "session-stops", "\u672C\u4F1A\u8BDD\u65B0\u5EFA", false);
  });
  if (sid) {
    const index = bindingFile(sid);
    check(
      "BINDING_INVALID",
      index,
      () => {
        const active = readBinding(cwd, sid);
        requireFlow(active || read(cwd, index) === void 0, "INVALID_STATE");
        if (active) requireFlow(matches(cwd, load(cwd, active), sid), "INVALID_STATE");
        try {
          if (!canSwitch(cwd, sid)) problem("BINDING_CONFLICT", index, "\u672C\u4F1A\u8BDD\u65B0\u5EFA", false);
        } catch (e) {
          const code2 = e instanceof Error && e.message.split(" ")[0];
          if (code2 && ["BINDING_CONFLICT", "RECONCILE_REQUIRED", "RECOVERY_REQUIRED", "UNASSIGNED_RESULT"].includes(code2))
            problem(code2, index, "\u672C\u4F1A\u8BDD\u65B0\u5EFA", false);
          else throw e;
        }
      },
      "\u672C\u4F1A\u8BDD\u65B0\u5EFA"
    );
    check("CREATION_INVALID", path(sid), () => {
      if (creating(cwd, sid, reader) || stagedOwners.has(sid)) {
        creationPreview(cwd, sid, void 0, reader);
        problem("RECOVERY_REQUIRED", path(sid), "\u672C\u4F1A\u8BDD\u65B0\u5EFA\uFF0C\u8BF7\u5148\u6838\u5BF9\u539F\u521B\u5EFA", false);
      }
    });
    check("SESSION_CONSTRAINT_INVALID", designMarkerPath(sid), () => designMarker(cwd, sid));
    check("SESSION_CONSTRAINT_INVALID", runtime + "constraints/" + hash(sid), () => {
      const view = constraints(cwd, sid);
      if (view) {
        try {
          requireUnclaimed(cwd, sid, view);
        } catch (e) {
          if (e instanceof Error && e.message.startsWith("RECOVERY_REQUIRED"))
            problem("RECOVERY_REQUIRED", path(sid), "\u539F\u521B\u5EFA\u5C1A\u672A\u6536\u5C3E", false);
          else throw e;
        }
      }
    });
  }
  const failed = [...new Set(issues.filter((i) => i.incomplete).map((i) => i.code))];
  const nextAction = issues.length ? "\u6309\u5F71\u54CD\u8303\u56F4\u6838\u5BF9\u5217\u51FA\u7684\u539F\u4EF6\u548C\u5907\u4EFD\uFF0C\u6D89\u53CA\u4F1A\u8BDD\u8BF7\u6267\u884C doctor --session SID\u3002\u7981\u6B62\u5220\u9664\u8BB0\u5F55\u3002" : "\u4EC5\u68C0\u67E5\u516C\u5171\u4F9D\u8D56\uFF0C\u540D\u79F0\u3001\u52A8\u4F5C\u7F16\u53F7\u53CA\u53C2\u6570\u4ECD\u987B\u5728\u6267\u884C\u65F6\u91CD\u65B0\u6838\u9A8C\u3002";
  return {
    creationHealth: {
      checked: ["active", "history", "creation", "shared", ...sid ? ["session"] : []],
      blocked: !!issues.length,
      issues,
      nextAction
    },
    ...failed.length ? { partial: true, recovery: { failed, writeBlocked: true, nextAction } } : {}
  };
}

// src/lib/input-receipts.ts
import { rmSync as rmSync8, realpathSync as realpathSync5 } from "node:fs";
import { join as join8 } from "node:path";

// package.json
var version = "0.9.10";

// src/lib/input-receipts.ts
import { randomUUID as randomUUID6 } from "node:crypto";
var root2 = ".flow-neo/runtime/inputs/";
var observed = (sid) => root2 + hash(sid) + "/observed.json";
function inputEvidence(cwd, sid) {
  if (!sid) return { status: "unobserved" };
  try {
    const raw = read(cwd, observed(sid));
    if (raw === void 0) return { status: "unobserved" };
    const marker = JSON.parse(raw);
    if (typeof marker?.at !== "string" || new Date(marker.at).toISOString() !== marker.at || marker.session !== void 0 && marker.session !== hash(sid) || marker.version !== void 0 && typeof marker.version !== "string")
      return { status: "invalid" };
    return {
      status: marker.version === version && marker.session === hash(sid) ? "observed" : "historical",
      at: marker.at,
      version: marker.version
    };
  } catch {
    return { status: "invalid" };
  }
}
function inputCoverage(evidence) {
  return evidence.status === "historical" || evidence.status === "observed" ? "observed" : "unobserved";
}
var deniedPath = (project, sid, request) => ".flow-neo/runtime/rejected/" + hash([project, sid, request]) + ".json";
function rejected(cwd, w, request) {
  return !!(request && w.ownerSession && read(cwd, deniedPath(w.projectId, w.ownerSession, request)) !== void 0);
}
function refreshRejected(cwd, w) {
  const request = operationCode(w);
  if (!rejected(cwd, w, request)) return;
  inputLock(cwd, w.taskId, () => {
    const latest = load(cwd, w.slug);
    requireFlow(latest.taskId === w.taskId && latest.seq === w.seq, "STALE_REQUEST");
    if (operationCode(latest) !== request) {
      w.attempt = latest.attempt;
      return;
    }
    const attempt = { request, ref: hash(["rejected", w.taskId, request]), token: randomUUID6() };
    put(cwd, attemptFile(w), json(attempt));
    w.attempt = attempt;
  });
}
function reserve(cwd, w, input, ref) {
  if (!input.request || input.request !== operationCode(w)) return;
  return inputLock(cwd, w.taskId, () => {
    const latest = load(cwd, w.slug);
    requireFlow(
      latest.taskId === w.taskId && latest.seq === w.seq && operationCode(latest) === input.request && !rejected(cwd, latest, input.request),
      "STALE_REQUEST"
    );
    const token = randomUUID6();
    put(cwd, attemptFile(w), json({ request: input.request, ref, token }));
    return token;
  });
}
var reviewDir2 = (sid) => ".flow-neo/runtime/stop-reviews/" + hash(sid);
var reviewed = (sid, ref) => reviewDir2(sid) + "/resolved/" + ref + ".json";
function stopReceipt(cwd, sid, ref) {
  const raw = read(cwd, stopReceiptPath(ref));
  if (raw === void 0) return;
  const item2 = JSON.parse(raw);
  const event = item2?.event;
  requireFlow(
    item2?.source === "local_interactive" && (item2.workspace === void 0 || item2.workspace === hash(realpathSync5(cwd))) && event?.ref === ref && event.session === hash(sid) && event.project === projectId(cwd) && /^[a-f0-9]{64}$/.test(item2.digest) && ["development", "design", "all-files"].includes(event.level ?? "development") && [void 0, "retained", "paused", "unmatched"].includes(item2.disposition),
    "INVALID_STATE \u505C\u5199\u6838\u5BF9\u51ED\u636E\u5F02\u5E38"
  );
  if (item2.disposition !== void 0) {
    const { targets: targets2, disposition, target } = item2;
    requireFlow(
      Array.isArray(targets2) && (event.targetDigest === void 0 || /^[a-f0-9]{64}$/.test(event.targetDigest)) && (disposition === "paused" ? targets2.length > 0 && targets2.every(
        (t) => typeof t?.slug === "string" && (target === "*" || target === t.slug) && /^[a-f0-9-]{36}$/.test(t.taskId) && Number.isSafeInteger(t.epoch) && t.epoch > 0
      ) : targets2.length === 0 && disposition === "unmatched" === !!event.targetDigest),
      "INVALID_STATE \u505C\u5199\u53BB\u5411\u4E0E\u76EE\u6807\u4E0D\u5339\u914D"
    );
  }
  return item2;
}
function legacyReview(cwd, sid) {
  const file = names(cwd, reviewDir2(sid)).find((n) => /^[a-f0-9]{64}\.json$/.test(n));
  if (!file) return;
  const ref = file.slice(0, -5), path2 = reviewDir2(sid) + "/" + file;
  const receipt2 = stopReceipt(cwd, sid, ref);
  requireFlow(receipt2 && read(cwd, path2) === hash([realpathSync5(cwd), receipt2]), "INVALID_STATE \u65E7\u505C\u5199\u51ED\u636E\u5F02\u5E38");
  const event = receipt2.event;
  return {
    ref,
    level: event.level ?? "development",
    requireDesign: event.requireDesign ?? event.level === "design",
    draftFrozen: !!event.draftFrozen,
    digest: hash([receipt2, read(cwd, bindingFile(sid)), constraints(cwd, sid)?.digest, sessionPending(cwd, sid)])
  };
}
function reviewLegacyStop(cwd, sid, digest2, retain) {
  return projectLock(
    cwd,
    () => constraintLock(cwd, sid, () => {
      const v = legacyReview(cwd, sid);
      requireFlow(v && v.digest === digest2 && !sessionPending(cwd, sid), "STALE_REQUEST \u8BF7\u91CD\u65B0\u6838\u5BF9");
      if (retain)
        requireFlow(retainConstraint(cwd, sid, v.ref, v.level, v.requireDesign, v.draftFrozen), "RECOVERY_REQUIRED");
      put(
        cwd,
        reviewed(sid, v.ref),
        json({ digest: digest2, ref: v.ref, retain, source: "local_interactive", at: (/* @__PURE__ */ new Date()).toISOString() })
      );
      rmSync8(join8(cwd, reviewDir2(sid), v.ref + ".json"), { force: true });
      return { ref: v.ref, retained: retain, nextAction: "\u5DF2\u6838\u5BF9\u65E7\u8BB0\u5F55\uFF0C\u6CA1\u6709\u6062\u590D\u3001\u6279\u51C6\u6216\u5F00\u5DE5\u3002" };
    })
  );
}

// src/lib/action-guidance.ts
function configIssue(cwd) {
  const { errors } = inspectConfig(cwd);
  return errors.length ? "INVALID_CONFIG " + errors.join(", ") : void 0;
}
var requiresConfig = (action) => !["pause", "revoke", "cancel", "move", "recover"].includes(action);
function answerable(w) {
  const d = w.design;
  if (!d || w.state !== "pending") return [];
  const missing = d.questions.filter((q) => !d.answers[q.id]);
  const required = new Set(missing.filter((q) => q.manual || !q.recommended).map((q) => q.id));
  for (let prev = -1; prev !== required.size; ) {
    prev = required.size;
    for (const q of missing)
      if (required.has(q.id)) {
        for (const id of q.depends ?? []) if (!d.answers[id]) required.add(id);
      }
  }
  return missing.filter((q) => (!required.size || required.has(q.id)) && (q.depends ?? []).every((id) => d.answers[id]));
}
function questionGuidance(w, host) {
  const first = answerable(w)[0];
  if (!first) return "\u8BF7\u6838\u5BF9\u8BBE\u8BA1\u95EE\u9898\u4E0E\u5DF2\u9009\u7B54\u6848";
  const options = Object.keys(first.options).join("\u3001");
  const next = host ? "\u8BF7\u5355\u72EC\u56DE\u590D\u201C" + first.id + " \u9009 \u9009\u9879\u7F16\u53F7 \u5F53\u524D\u64CD\u4F5C\u53F7\u201D" : "\u8BF7\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C flowneo design answer " + w.slug;
  return "\u5148\u56DE\u7B54 " + first.id + " " + first.title + "\uFF08" + options + "\uFF09\u3002" + next;
}
function terminalChoice(slug, actions2) {
  for (const [action, group] of [
    ["approve", "design"],
    ["answer", "design"],
    ["start", "task"],
    ["resume", "task"]
  ])
    if (actions2.includes(action)) return "flowneo " + group + " " + action + " " + slug;
}

// src/lib/engine.ts
import { randomUUID as randomUUID9 } from "node:crypto";

// src/lib/archive.ts
import { randomUUID as randomUUID8 } from "node:crypto";
import { existsSync as existsSync4, mkdirSync as mkdirSync5, readdirSync as readdirSync4, renameSync as renameSync4, rmSync as rmSync9 } from "node:fs";
import { join as join9 } from "node:path";

// src/lib/approval.ts
import { randomUUID as randomUUID7 } from "node:crypto";
var code = operationCode;
function currentRequest(w, input) {
  if (input.reservation)
    return w.attempt?.token === input.reservation && w.attempt.ref === input.actionId && w.attempt.request === input.request;
  return input.request === code(w);
}
function parseIntent(prompt) {
  const text = prompt.trim();
  const simple = {
    \u6279\u51C6: "approve",
    \u6279\u51C6\u5E76\u5F00\u5DE5: "approve-start",
    \u5F00\u5DE5: "start",
    \u64A4\u56DE: "revoke",
    \u9000\u56DE: "revise",
    \u6682\u505C: "pause",
    \u5168\u90E8\u505C\u5199: "pause",
    \u6062\u590D: "resume",
    \u53D6\u6D88: "cancel",
    \u5F52\u6863: "move",
    \u4FDD\u7559: "keep"
  };
  const m = text.match(/^(按推荐)?(批准并开工|批准|开工|撤回|退回|暂停|全部停写|恢复|取消|归档|保留) +([A-F0-9]{10})$/u);
  if (m && (!m[1] || m[2].startsWith("\u6279\u51C6")))
    return {
      action: simple[m[2]],
      recommend: !!m[1],
      request: m[3],
      ...m[2] === "\u5168\u90E8\u505C\u5199" ? { allFiles: true } : {}
    };
  const a = text.match(/^(Q\d+) +选 *([A-Z][A-Z0-9_-]*) +([A-F0-9]{10})$/);
  if (a) return { action: "answer", request: a[3], answers: { [a[1]]: a[2] } };
}
function checkUser(w, evidence) {
  requireFlow(
    evidence?.ref && (w.context === "simulation" ? evidence.source === "simulation" : ["host_input", "local_interactive"].includes(evidence.source)),
    "APPROVAL_REQUIRED \u7F3A\u5C11\u7528\u6237\u6307\u4EE4"
  );
}
function decide(w, op, input, evidence) {
  const d = w.design;
  requireFlow(currentRequest(w, input) && w.bindingEpoch === d.issuedTo, "STALE_REQUEST");
  pruneAnswers(d);
  const before = hash(d.answers);
  for (const [id, choice] of Object.entries(input.answers ?? {})) {
    const q = d.questions.find((q2) => q2.id === id);
    requireFlow(q && Object.hasOwn(q.options, choice), "INVALID_ANSWER " + id);
    requireFlow(
      (q.depends ?? []).every((dep) => d.answers[dep]),
      "INVALID_ANSWER \u8BF7\u5148\u56DE\u7B54\u4F9D\u8D56\u95EE\u9898 " + id
    );
    if (d.answers[id] !== choice) {
      const changed2 = /* @__PURE__ */ new Set([id]);
      for (let prev = 0; prev < changed2.size; ) {
        prev = changed2.size;
        for (const child of d.questions)
          if (child.depends?.some((dep) => changed2.has(dep))) {
            delete d.answers[child.id];
            changed2.add(child.id);
          }
      }
    }
    d.answers[id] = choice;
  }
  if (input.action === "answer") {
    requireFlow(hash(d.answers) !== before, "INVALID_ANSWER \u9009\u9879\u672A\u53D8\u5316");
    d.requestId = requestCode();
    record(w, op, "answer", "pending", "", evidence);
    return;
  }
  if (input.recommend) {
    let progress = true;
    while (progress) {
      progress = false;
      for (const q of d.questions)
        if (!d.answers[q.id] && !q.manual && q.recommended && (q.depends ?? []).every((dep) => d.answers[dep])) {
          d.answers[q.id] = q.recommended;
          progress = true;
        }
    }
  }
  requireFlow(!openQuestions(d).length, "APPROVAL_REQUIRED \u5F85\u7B54 " + openQuestions(d).join(","));
  d.requestId = input.request;
  authorize(w, op, evidence, false);
}
function authorize(w, op, evidence, waiver) {
  const d = w.design;
  if (w.designReview) {
    requireFlow(
      !waiver && d.designDigest && d.revision >= w.designReview.minimumRevision,
      "APPROVAL_REQUIRED \u8BF7\u91CD\u65B0\u63D0\u4EA4\u8BBE\u8BA1"
    );
    delete w.designReview;
  }
  w.decision = {
    decisionId: randomUUID7(),
    kind: waiver ? "policy_waiver" : "approval",
    source: waiver ? "policy" : evidence.source,
    requestId: d.requestId,
    approvedDigest: approvalHash(d),
    evidenceRef: waiver ? "stages.skipDesign" : evidence.ref,
    seq: w.seq + 1,
    decidedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  record(w, op, waiver ? "policy_waiver" : "approve", waiver ? "exploring" : "approved", w.decision.kind, evidence);
}
function validDecision(w) {
  const d = w.design;
  const a = w.decision;
  if (w.designReview || !d || !a || a.requestId !== d.requestId || a.approvedDigest !== approvalHash(d) || openQuestions(d).length)
    return false;
  const e = w.log[a.seq - 1];
  if (e?.decision?.decisionId !== a.decisionId || e.revision !== d.revision || e.requestId !== d.requestId) return false;
  if (a.kind === "policy_waiver")
    return a.source === "policy" && w.policy.designMode === "waiver" && !d.designDigest && e.event === "policy_waiver";
  return e.event === "approve" && d.designDigest !== null && d.submittedSeq < a.seq && (w.context === "ordinary" ? ["host_input", "local_interactive"].includes(a.source) : a.source === "simulation");
}

// src/lib/archive.ts
function inventory(cwd, root3) {
  const entries = [];
  function visit(path2) {
    for (const f of readdirSync4(join9(cwd, root3, path2), { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const rel = path2 + f.name;
      if (rel === "workflow.json" || rel === "status.md") continue;
      if (f.isDirectory()) visit(rel + "/");
      else entries.push([rel, digest(readProjectFile(cwd, root3 + "/" + rel))]);
    }
  }
  visit("");
  return hash(entries);
}
var pointer = (slug) => ".flow-neo/runtime/archive-" + safeName(slug) + ".json";
function transfer(cwd, w, source, journal2) {
  const tx = w.archive;
  const target = ".flow-neo/history/" + safeName(tx.target);
  const atSource = existsSync4(join9(cwd, source));
  const root3 = atSource ? source : target;
  requireFlow(w.state === "archiving" && inventory(cwd, root3) === tx.manifest, "RECOVERY_REQUIRED \u6E05\u5355\u4E0D\u4E00\u81F4");
  if (atSource) {
    if (!existsSync4(join9(cwd, target))) {
      names(cwd, ".flow-neo/history");
      mkdirSync5(join9(cwd, ".flow-neo/history"), { recursive: true });
      mkdirSync5(join9(cwd, target));
    }
    requireFlow(!names(cwd, target).length, "RECOVERY_REQUIRED \u4E24\u5904\u5747\u6709\u5185\u5BB9");
    renameSync4(join9(cwd, source), join9(cwd, target));
  }
  requireFlow(inventory(cwd, target) === tx.manifest, "RECOVERY_REQUIRED \u6E05\u5355\u4E0D\u4E00\u81F4");
  record(w, { actionId: tx.id, fingerprint: tx.manifest }, "archived", "archived", tx.target);
  save(cwd, w, target);
  unbind(cwd, w);
  rmSync9(join9(cwd, journal2), { force: true });
  return w;
}
function archive(cwd, slug, c, interrupt) {
  return projectLock(
    cwd,
    () => taskLock(cwd, slug, () => {
      const source = taskRoot(slug);
      const journal2 = pointer(slug);
      const raw = read(cwd, journal2);
      if (raw) {
        const tx = JSON.parse(raw);
        const target2 = ".flow-neo/history/" + safeName(tx.target);
        const root3 = existsSync4(join9(cwd, source)) ? source : target2;
        const w2 = load(cwd, slug, root3);
        requireFlow(w2.taskId === tx.taskId, "RECOVERY_REQUIRED \u4EFB\u52A1\u4E0D\u7B26");
        if (!w2.archive && root3 === source) {
          rmSync9(join9(cwd, journal2));
          return w2;
        }
        requireFlow(w2.archive?.id === tx.id && w2.archive?.target === tx.target, "RECOVERY_REQUIRED \u4E8B\u52A1\u4E0D\u7B26");
        if (w2.state === "archived" && root3 === target2) {
          unbind(cwd, w2);
          rmSync9(join9(cwd, journal2));
          return w2;
        }
        return transfer(cwd, w2, source, journal2);
      }
      if (c) {
        for (const archived of pastTasks(cwd, slug)) {
          if (archived.taskId !== c.taskId) continue;
          const move = archived.log.find((e) => e.event === "move" && e.actionId === c.actionId);
          requireFlow(move && move.fingerprint === hash(c), "ACTION_CONFLICT \u5F52\u6863\u8BF7\u6C42\u4E0D\u4E00\u81F4");
          return { ...archived, replay: { firstSeq: move.seq, lastSeq: archived.seq } };
        }
      }
      const w = load(cwd, slug);
      requireFlow(
        c?.action === "move" && w.taskId === c.taskId && w.seq === c.expected && ["retained", "archive_pending"].includes(w.state),
        "INVALID_TRANSITION \u5F52\u6863\u8BF7\u6C42\u5DF2\u8FC7\u671F"
      );
      if (w.policy.archiveStrategy !== "auto") {
        checkUser(w, c.evidence);
        requireFlow(
          currentRequest(w, c) && (matches(cwd, w, c.session) || c.evidence.source === "local_interactive"),
          "STALE_REQUEST"
        );
      }
      requireFlow(!w.holds.length && validDecision(w) && !drift(cwd, w) && w.checks[5], "VALIDATION_FAILED \u5F52\u6863");
      requireSettled(cwd, w);
      verifyProofs(cwd, w);
      const date = /* @__PURE__ */ new Date();
      const base = new Date(+date - date.getTimezoneOffset() * 6e4).toISOString().slice(0, 10).replaceAll("-", "") + "-" + slug;
      const used = names(cwd, ".flow-neo/history");
      let target = base;
      for (let i = 2; used.includes(target); i++) target = base + "-" + i;
      w.archive = { id: randomUUID8(), target: safeName(target), manifest: inventory(cwd, source) };
      requireFlow(!rejected(cwd, w, c.request), "STALE_REQUEST \u65E7\u53F7\u5DF2\u62D2\u7EDD\uFF0C\u8BF7\u91CD\u65B0\u53D6\u53F7");
      put(cwd, journal2, json({ ...w.archive, taskId: w.taskId }));
      record(
        w,
        {
          actionId: c.actionId,
          fingerprint: hash(c),
          cliFingerprint: c.cliFingerprint,
          inputSeq: c.expected
        },
        "move",
        "archiving",
        w.policy.archiveStrategy,
        c.evidence
      );
      save(cwd, w);
      interrupt?.();
      return transfer(cwd, w, source, journal2);
    })
  );
}

// src/lib/engine.ts
function command(w, input, evidence) {
  return {
    ...input,
    taskId: w.taskId,
    session: w.ownerSession,
    expected: w.seq,
    actionId: randomUUID9(),
    evidence
  };
}
function coverage(cwd, sid) {
  if (!sid) return "workflow-only";
  const raw = read(cwd, ".flow-neo/runtime/guard-" + hash(sid) + ".json");
  if (!raw) return "workflow-only";
  const info = JSON.parse(raw);
  if (info.protocol !== 1 || info.conflict || info.version && info.version !== version) return "conflict";
  return info.version === version && info.probe && info.expires > Date.now() ? "verified" : "partial";
}
function guardCheck(cwd, w) {
  const g = coverage(cwd, w.ownerSession);
  requireFlow(g !== "conflict" && (w.policy.guard !== "required" || g === "verified"), "GUARD_UNAVAILABLE " + g);
  requireFlow(
    !w.checks.guard || w.checks.guard === g || g === "verified" || w.checks.guard === "workflow-only" && g === "partial",
    "GUARD_UNAVAILABLE \u8986\u76D6\u964D\u7EA7\uFF0C\u9700\u91CD\u65B0\u786E\u8BA4\u6062\u590D"
  );
}
function checkStart(cwd, w, acquiring = true) {
  requireFlow(!stopping(cwd, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
  requireFlow(!w.holds.length && validDecision(w) && !drift(cwd, w), "APPROVAL_REQUIRED");
  requireFlow(w.ownerSession && matches(cwd, w, w.ownerSession), "BINDING_CONFLICT");
  guardCheck(cwd, w);
  if (acquiring) requireResultFree(cwd, w.design.scope);
  requireFree(cwd, w, acquiring);
}
function start(cwd, w, op, evidence, rework = false) {
  checkStart(cwd, w);
  if (rework) closeBatch(cwd, w);
  const runId = randomUUID9();
  const baseline = beginBatch(cwd, w, runId);
  w.checks = { baseline, guard: coverage(cwd, w.ownerSession) };
  w.artifacts = w.artifacts.filter((a) => files.indexOf(a) < 2);
  w.execution = {
    startSeq: w.seq + 1,
    runId,
    decisionId: w.decision.decisionId,
    startEvidence: evidence
  };
  record(w, op, rework ? "rework" : "start", "implementing", "", evidence);
}
function writable(cwd, w, validated = false) {
  requireFlow(
    w.state === "implementing" && w.execution && w.execution.decisionId === w.decision?.decisionId && w.execution.startSeq > w.decision.seq && w.log[w.execution.startSeq - 1]?.runId === w.execution.runId,
    "START_REQUIRED " + w.state
  );
  checkStart(cwd, w, false);
  if (validated) return;
  if (w.batches?.length) changeSet(cwd, w);
  else tree(cwd, w.design.scope);
}
function legacyGap(w) {
  if (w.batches !== void 0 || done(w)) return;
  w.legacyGap = legacyIssue(w);
  w.batches = [];
}
function reconciliation(cwd, w) {
  const items = pendingEvidence(cwd, w);
  const context = done(w) && w.state !== "cancelled" ? {
    runId: w.execution?.runId,
    holds: w.holds,
    sealed: {
      execution: w.checks[3],
      review: w.policy.reviewMode === "waiver" ? "waiver" : w.checks[4],
      summary: w.checks[5],
      delivery: w.checks.delivery
    },
    directory: taskRoot(w.slug) + "/runs/" + w.execution?.runId
  } : stopContext(
    cwd,
    w,
    items.flatMap((item2) => item2.paths)
  );
  const digest2 = hash([w.taskId, w.seq, w.bindingEpoch, w.state, w.execution?.runId, w.holds, context, items]);
  return { items, pendingCalls: groupCalls(items), context, digest: digest2 };
}
function rememberRun(cwd, w) {
  try {
    closeBatch(cwd, w);
  } catch {
    w.legacyGap = "INCOMPLETE_BASELINE \u6279\u6B21\u7ED3\u675F\u65F6\u65E0\u6CD5\u6838\u5BF9\u73B0\u573A";
  }
}
function bindingReadiness(cwd, w, viewer, restricted) {
  const target = w.slug;
  let current = null;
  const deny = (reason) => ({ target, current, canBind: false, reason, requiresConfirmation: false });
  if (!viewer) return deny("SESSION_REQUIRED");
  try {
    current = readBinding(cwd, viewer);
    if (done(w)) return deny("CLOSED");
    if (sessionPending(cwd, viewer) || restricted) return deny("STOP_PENDING");
    if (current && current !== target) {
      const old = load(cwd, current);
      if (old.state === "archive_pending") return deny("ARCHIVE_PENDING");
      if (old.state === "archiving") return deny("RECOVERY_REQUIRED");
      if (!done(old) && old.stopLevel === "all-files") return deny("ALL_FILES");
    }
    if (!canSwitch(cwd, viewer, target)) return deny("ACTIVE_BINDING");
    return {
      target,
      current,
      canBind: true,
      requiresConfirmation: !!w.ownerSession && !matches(cwd, w, viewer),
      reason: current === target && matches(cwd, w, viewer) ? "MATCHED" : "READY"
    };
  } catch (error) {
    return deny(String(error).match(/[A-Z][A-Z_]{3,}/)?.[0] ?? "BINDING_CONFLICT");
  }
}
function inspect(cwd, w, viewer = w.ownerSession, reader = creationReader(cwd)) {
  const blockers = [...w.holds];
  const invalidConfig = configIssue(cwd);
  if (invalidConfig) blockers.push(invalidConfig);
  const sessionConstraints = constraints(cwd, viewer);
  const restricted = !!(sessionConstraints || viewer && creating(cwd, viewer, reader));
  const creationRecovery = viewer && restricted ? creationPreview(cwd, viewer, sessionConstraints, reader) : void 0;
  const incomplete = pendingUnbound(cwd, w);
  if (incomplete) blockers.push("RECOVERY_REQUIRED");
  const constrained = !!(sessionConstraints || creationRecovery) && viewer === w.ownerSession && !done(w);
  if (constrained) blockers.push("SESSION_CONSTRAINT");
  const stops2 = done(w) ? void 0 : stopStatus(cwd, w);
  let liveTree;
  const reviewRequired = !!w.designReview && !!w.decision;
  if (reviewRequired) blockers.push("DESIGN_REVIEW_REQUIRED");
  const pendingRejection = rejected(cwd, w, code(w));
  if (pendingRejection) blockers.push("REJECTED_REQUEST");
  if (stops2?.pending) blockers.push("STOP_PENDING");
  const evidence = inputEvidence(cwd, viewer);
  const input = inputCoverage(evidence);
  const binding = bindingStatus(cwd, w);
  const role = !w.ownerSession ? "unbound" : !viewer ? "observer" : viewer === w.ownerSession ? "owner" : "other-session";
  const bound = role === "unbound" || role === "owner" && binding === "matched";
  if (!done(w) && !bound)
    blockers.push(binding === "matched" ? role === "observer" ? "OBSERVER" : "OTHER_SESSION" : "BINDING_CONFLICT");
  let guardCoverage = "workflow-only";
  let observedTree;
  let matchesSubmission;
  let changes;
  let pending2 = [];
  const reasons = [];
  try {
    guardCoverage = coverage(cwd, w.ownerSession);
    if (!["archived", "archiving", "cancelled"].includes(w.state) && drift(cwd, w)) blockers.push("STALE_REQUEST");
    if (!["archived", "archiving"].includes(w.state)) pending2 = pendingEvidence(cwd, w);
    if (["archive_pending", "retained"].includes(w.state)) verifyProofs(cwd, w);
    if (!done(w) && w.execution && w.design && w.checks.baseline) {
      const live = liveTree = tree(cwd, w.design.scope);
      observedTree = hash(live);
      changes = changeSet(cwd, w, live);
      if (["reviewing", "delivering"].includes(w.state)) {
        matchesSubmission = observedTree === w.checks.tree && !w.checks.reviewChanged;
        if (!matchesSubmission) blockers.push("RESULT_CHANGED");
        else
          try {
            verifyProofs(cwd, w, live);
          } catch (e) {
            blockers.push("PROOF_INVALID " + String(e));
          }
      }
    } else if (!done(w) && w.design && w.checks.pending && (observedTree = hash(liveTree = tree(cwd, w.design.scope))) !== w.checks.pending && !w.holds.includes("unverified-write"))
      blockers.push("STALE_REQUEST");
  } catch (e) {
    blockers.push("WORKTREE_UNAVAILABLE " + String(e));
  }
  if (!done(w) && w.holds.length && w.pause?.signature !== pauseObservation(cwd, w, liveTree).signature())
    blockers.push("STALE_REQUEST");
  if (!done(w) && guardCoverage === "conflict") blockers.push("GUARD_UNAVAILABLE conflict");
  if (!done(w) && w.policy.guard === "required" && guardCoverage !== "verified")
    blockers.push("GUARD_UNAVAILABLE " + guardCoverage);
  const invalidProof = blockers.some((b) => b.startsWith("PROOF_INVALID"));
  const owner = w.design && (protectedStage(w) || ["approved", "pending"].includes(w.state)) ? occupation(cwd, w, void 0, !protectedStage(w) || !!w.holds.length) : void 0;
  if (owner) blockers.push(occupationReason(owner));
  if (w.state === "pending") blockers.push("APPROVAL_REQUIRED");
  if (w.state === "approved") blockers.push("START_REQUIRED");
  if (w.state === "implementing" || w.state === "approved") {
    try {
      if (!invalidConfig && !w.holds.length) {
        if (w.state === "implementing") writable(cwd, w, !!changes);
        else checkStart(cwd, w);
      }
    } catch (e) {
      blockers.push(e instanceof Error ? e.message : String(e));
    }
  }
  const unresolved = resultHolds(cwd, (w.design ?? w.prior)?.scope ?? []);
  if (unresolved.length) reasons.push("UNASSIGNED_RESULT");
  const needsReview = !!pending2.length || done(w) && w.holds.includes("unverified-write");
  if (needsReview) reasons.push("RECONCILE_REQUIRED");
  const available = actions(w);
  if (needsReview && !available.includes("reconcile") && !["archived", "archiving"].includes(w.state))
    available.push("reconcile");
  const guarded = blockers.some((b) => /GUARD_UNAVAILABLE|INVALID_CONFIG/.test(b));
  const damaged = blockers.some((b) => b.includes("WORKTREE_UNAVAILABLE"));
  const reworkOwner = available.includes("return") && !owner ? occupation(cwd, w) : void 0;
  const resumeOptions = recoveryOptions(
    w,
    !bound || !!invalidConfig || constrained || needsReview || !!unresolved.length || damaged || pendingRejection || !!stops2?.pending || blockers.includes("STALE_REQUEST"),
    !!owner,
    guarded
  );
  const readiness = bindingReadiness(cwd, w, viewer, restricted);
  const executable = available.filter((action) => {
    if (incomplete) return false;
    if (action === "bind" && !readiness.canBind) return false;
    if (invalidConfig && requiresConfig(action)) return false;
    if ((sessionConstraints || creationRecovery) && (action === "bind" || constrained && !["pause", "cancel", "revoke"].includes(action)))
      return false;
    if (reviewRequired && ["start", "return", "finish", "pass"].includes(action)) return false;
    if (action === "answer" && !w.design?.questions.length) return false;
    if (["approve", "approve-start"].includes(action) && w.design?.questions.some((q) => !w.design?.answers[q.id] && (q.manual || !q.recommended)))
      return false;
    if (!w.ownerSession && ["start", "approve-start", "resume"].includes(action)) return false;
    if (pendingRejection && !["bind", "pause"].includes(action)) return false;
    if ((matchesSubmission === false || invalidProof || blockers.includes("STALE_REQUEST")) && ["answer", "pass", "finish", "approve", "approve-start", "start"].includes(action))
      return false;
    if (blockers.includes("STOP_PENDING")) return false;
    if (action === "resume") return resumeOptions.length > 0;
    if (owner && ["approve-start", "start", "return", "pass", "finish", "bind"].includes(action)) return false;
    if ((guarded || reworkOwner) && action === "return") return false;
    if (damaged && !["pause", "cancel", "revoke", "revise", "rescope"].includes(action)) return false;
    if (!bound && !done(w) && !["bind", "reconcile", "cancel", "revoke"].includes(action)) return false;
    if ((needsReview || unresolved.length) && [
      "finish",
      "pass",
      "return",
      "move",
      "keep",
      "resume",
      "bind",
      "approve-start",
      "start",
      "revise",
      "rescope"
    ].includes(action))
      return false;
    if (guarded && (["start", "approve-start"].includes(action) || w.state === "implementing" && action === "finish"))
      return false;
    if (blockers.some((b) => b.includes("OUT_OF_SCOPE")) && ["start", "approve-start", "resume", "finish"].includes(action))
      return false;
    if (action === "reconcile" && !needsReview) return false;
    if (action === "start" && blockers.some((b) => b !== "START_REQUIRED")) return false;
    return true;
  });
  function guidance() {
    if (incomplete) return "\u521B\u5EFA\u5C1A\u672A\u5B8C\u6210\uFF0C\u8BF7\u6267\u884C doctor \u5E76\u4F7F\u7528\u539F\u53C2\u6570\u548C\u539F\u52A8\u4F5C\u7F16\u53F7\u91CD\u8BD5 task new";
    if (creationRecovery?.recoverable && creationRecovery.pendingStop)
      return "\u505C\u5199\u5DF2\u767B\u8BB0\uFF0C\u6536\u5C3E\u540E\u4ECD\u751F\u6548\u3002" + creationRecovery.nextAction;
    if (blockers.includes("STOP_PENDING"))
      return sessionPending(cwd, w.ownerSession, w) ? "\u4F1A\u8BDD\u505C\u5199\u5F85\u6838\u5B9E\uFF0C\u8BF7\u8FD0\u884C doctor --session " + (w.ownerSession ?? "ID") + "\uFF0C\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile-stop" : "\u505C\u5199\u5DF2\u767B\u8BB0\uFF0C\u8BF7\u7A0D\u540E\u67E5\u8BE2\u4EFB\u52A1\u72B6\u6001";
    if (sessionConstraints && w.state === "archive_pending" && (executable.includes("keep") || executable.includes("move")))
      return "\u4F1A\u8BDD\u9650\u5236\u5DF2\u4FDD\u7559\u3002\u8BF7\u5355\u72EC\u51B3\u5B9A\u4FDD\u7559\u6216\u5F52\u6863\uFF0C\u968F\u540E\u6838\u5BF9 doctor --session " + viewer;
    if (creationRecovery) return creationRecovery.nextAction;
    if (constrained || sessionConstraints && !w.ownerSession && !done(w))
      return "\u8BF7\u5148\u6838\u5BF9\u672A\u5173\u8054\u7684\u4F1A\u8BDD\u9650\u5236\uFF0C\u6267\u884C doctor --session " + viewer;
    if (invalidConfig && !done(w)) return "\u8BF7\u5148\u4FEE\u6B63\u9879\u76EE\u914D\u7F6E " + invalidConfig + "\uFF0C\u518D\u6267\u884C doctor \u6838\u5BF9\u3002";
    if (!done(w) && binding === "matched" && !bound)
      return role === "observer" ? "\u5F53\u524D\u4E3A\u65C1\u89C2\u67E5\u8BE2\uFF0C\u8BF7\u5E26\u539F\u4F1A\u8BDD --session SID \u67E5\u770B\u53EF\u6267\u884C\u64CD\u4F5C\u3002" : executable.includes("bind") ? "\u4EFB\u52A1\u5C5E\u4E8E\u5176\u4ED6\u4F1A\u8BDD\u3002\u786E\u9700\u63A5\u7BA1\u65F6\u8BF7\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task bind " + w.slug + " --session SID\uFF0C\u4EA4\u63A5\u540E\u91CD\u65B0\u53D6\u53F7\u3002" : "\u4EFB\u52A1\u5C5E\u4E8E\u5176\u4ED6\u4F1A\u8BDD\u3002\u5F53\u524D\u4F1A\u8BDD" + (readiness.current ? "\u7ED1\u5B9A " + readiness.current : "") + " \u6682\u4E0D\u53EF\u5207\u6362\uFF08" + (readiness.canBind ? "TARGET_BLOCKED" : readiness.reason) + "\uFF09\u3002\u8BF7\u5148\u6838\u5BF9 doctor --session SID \u548C\u539F\u4EFB\u52A1\u3002";
    if (pendingRejection)
      return "\u65E7\u64CD\u4F5C\u53F7\u5DF2\u88AB\u62D2\u7EDD\uFF0C\u8BF7\u5148\u6838\u5BF9\u7ED1\u5B9A\u5E76\u6267\u884C task status " + w.slug + " \u53D6\u65B0\u53F7\uFF0C\u539F\u64CD\u4F5C\u4E0D\u4F1A\u8865\u6267\u884C";
    if (damaged || w.pause?.unavailable) return "\u73B0\u573A\u65E0\u6CD5\u6838\u9A8C\uFF0C\u8BF7\u68C0\u67E5\u76EE\u5F55\u548C\u6587\u4EF6\u7C7B\u578B\uFF0C\u8FD0\u884C doctor --task " + w.slug;
    if (blockers.includes("STALE_REQUEST"))
      return "\u73B0\u573A\u5DF2\u6539\u53D8\uFF0C\u8BF7\u5148\u6267\u884C task status " + w.slug + (viewer ? " --session SID" : "") + " \u5237\u65B0\u72B6\u6001";
    if (!w.ownerSession && !done(w))
      return "\u5F53\u524D\u6587\u7A3F\u672A\u7ED1\u5B9A\u3002" + (executable.includes("answer") && !executable.includes("approve") ? questionGuidance(w, false) + "\u3002" : "") + (executable.includes("approve") ? "\u53EF\u5728\u72EC\u7ACB\u7EC8\u7AEF\u5355\u72EC\u6279\u51C6\u3002" : "") + (executable.includes("bind") ? "\u5F00\u5DE5\u524D\u8BF7\u6838\u5BF9\u5E76\u6267\u884C task bind " + w.slug + " --session SID \u540E\u91CD\u65B0\u53D6\u53F7\u3002" : readiness.reason === "SESSION_REQUIRED" ? "\u8BF7\u5E26 --session SID \u67E5\u8BE2\u540E\u6838\u5B9E task bind \u6761\u4EF6\u3002" : "\u5F53\u524D\u4F1A\u8BDD" + (readiness.current ? "\u7ED1\u5B9A " + readiness.current : "") + "\uFF0C\u6682\u4E0D\u53EF\u5207\u6362\uFF08" + (readiness.canBind ? "\u9700\u6838\u5B9E\u4EFB\u52A1\u8BC1\u636E" : readiness.reason) + "\uFF09\u3002" + (readiness.reason === "ARCHIVE_PENDING" ? "\u8BF7\u5148\u5355\u72EC\u4FDD\u7559\u6216\u5F52\u6863\u539F\u4EFB\u52A1\u3002" : "\u8BF7\u5148\u6267\u884C doctor --session SID \u6838\u5B9E\u539F\u4EFB\u52A1\u4E0E\u9650\u5236\uFF0C\u518D\u91CD\u65B0\u67E5\u8BE2\u3002"));
    if (!bound && !done(w)) {
      return "\u7ED1\u5B9A\u5F02\u5E38 " + binding + "\uFF0C\u8BF7\u8FD0\u884C doctor --task " + w.slug + " \u5E76\u6838\u5BF9\u4EA4\u63A5";
    }
    if (unresolved.length)
      return (unresolved[0].origin ? "\u5386\u53F2\u4EFB\u52A1 " + unresolved[0].origin.slug + " \u51FA\u73B0\u65B0\u8DEF\u5F84\u3002" : "\u5B58\u5728\u672A\u5F52\u5C5E\u56DE\u8C03\u3002") + "\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile-result --record " + unresolved[0].record;
    if (needsReview) return "\u786E\u8BA4\u539F\u64CD\u4F5C\u5DF2\u7ECF\u505C\u6B62\u540E\uFF0C\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile " + w.slug + " \u6838\u5BF9\u5DEE\u5F02";
    if (resumeOptions.length) {
      const first = resumeOptions[0];
      const prefix = first.reason === "unverified-write" ? "\u5148\u6838\u5BF9\u5916\u90E8\u53D8\u5316\uFF0C\u6062\u590D\u4EC5\u63A5\u53D7\u672C\u6B21\u73B0\u573A\uFF0C\u4E0D\u8FFD\u8BA4\u5199\u5165\u3002" : "\u5F53\u524D\u539F\u56E0 " + first.reason + "\u3002";
      const remain = first.remaining.length ? "\u4ECD\u4FDD\u7559 " + first.remaining.join("\u3001") + "\u3002" : "";
      const draft = resumeOptions.some((o) => o.action === "design-only") ? "\u53EF\u5728\u72EC\u7ACB\u7EC8\u7AEF task resume " + w.slug + " \u9009\u62E9\u4EC5\u6539\u65B9\u6848\uFF0C\u539F\u6279\u51C6\u548C\u6279\u6B21\u5931\u6548\u3002" : "";
      const resume = first.action === "resume" ? evidence.status !== "observed" ? "\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6838\u5BF9\u5DEE\u5F02\u5E76\u6267\u884C task resume " + w.slug : "\u8BF7\u6838\u5BF9\u6682\u505C\u539F\u56E0\u548C\u6587\u4EF6\u53D8\u5316\uFF0C\u6062\u590D " + code(w) : "";
      return prefix + remain + draft + resume + (first.mayWriteProduct ? "\uFF0C\u6210\u529F\u540E\u6062\u590D\u4EA7\u54C1\u5199\u5165\u3002" : "");
    }
    if (owner) return occupationReason(owner);
    if (guarded) return "\u8BF7\u5148\u8FD0\u884C doctor --session " + (w.ownerSession ?? "ID") + " \u6838\u5BF9\u5165\u53E3\u548C\u63A2\u6D4B\u7ED3\u679C";
    if ((w.stopLevel === "design" || reviewRequired) && executable.includes("revise"))
      return "\u8BF7\u5148\u9000\u56DE\u8BBE\u8BA1\uFF0C\u6267\u884C design revise " + w.slug + "\uFF0C\u5C55\u793A\u65B0\u7A3F\u5E76\u91CD\u65B0\u786E\u8BA4\u3002";
    if (invalidProof || matchesSubmission === false) {
      if (reworkOwner) return occupationReason(reworkOwner);
      return invalidProof ? "\u9001\u5BA1\u51ED\u636E\u635F\u574F\uFF0C\u8BF7\u6838\u5BF9\u540E\u9000\u56DE 03 \u91CD\u65B0\u9001\u5BA1" : "\u6210\u679C\u6539\u53D8\uFF0C\u8BF7\u9000\u56DE 03 \u91CD\u65B0\u9A8C\u8BC1";
    }
    if (blockers.some((b) => b.includes("OUT_OF_SCOPE"))) return "\u8BF7\u5148\u89E3\u51B3\u8303\u56F4\u5360\u7528\u51B2\u7A81";
    if (executable.includes("answer") && !executable.includes("approve"))
      return questionGuidance(w, evidence.status === "observed");
    if (evidence.status !== "observed" && executable.includes("approve"))
      return "\u5C55\u793A\u5B8C\u6574\u8BBE\u8BA1\u3002\u5F53\u524D\u4F1A\u8BDD\u7F3A\u5C11\u540C\u7248\u8F93\u5165\u89C2\u6D4B\uFF0C\u8BF7\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C flowneo design approve " + w.slug;
    if (evidence.status !== "observed" && executable.includes("start"))
      return "\u5F53\u524D\u4F1A\u8BDD\u7F3A\u5C11\u540C\u7248\u8F93\u5165\u89C2\u6D4B\uFF0C\u8BF7\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C flowneo task start " + w.slug;
    if (evidence.status === "observed" && role === "owner" && bound) {
      if (executable.includes("approve"))
        return "\u5C55\u793A\u5B8C\u6574\u65B9\u6848\uFF0C\u5355\u72EC\u56DE\u590D\u201C" + (openQuestions(w.design).length ? "\u6309\u63A8\u8350\u6279\u51C6 " : "\u6279\u51C6 ") + code(w) + "\u201D\u4EC5\u6279\u51C6\uFF0C\u4E0D\u5F00\u5DE5\u3002";
      if (executable.includes("start")) return "\u5DF2\u6279\u51C6\uFF0C\u672A\u5F00\u5DE5\u3002\u5355\u72EC\u56DE\u590D\u201C\u5F00\u5DE5 " + code(w) + "\u201D\u3002";
    }
    return nextSteps[w.state];
  }
  return {
    task: w.task,
    slug: w.slug,
    taskId: w.taskId,
    state: w.state,
    stage: stageOf(w),
    seq: w.seq,
    policy: w.policy,
    context: w.context,
    bindingEpoch: w.bindingEpoch,
    revision: w.revision,
    requestId: code(w),
    purpose: w.pause ? "resume" : w.state === "pending" ? "approval" : w.state === "approved" ? "start" : ["archive_pending", "retained"].includes(w.state) ? "archive" : w.state,
    approvalRequestId: w.decision?.requestId ?? (w.state === "pending" && !w.pause ? code(w) : w.design?.requestId),
    archive: w.archive?.target,
    runId: w.execution?.runId,
    scope: w.design?.scope,
    questions: w.design?.questions,
    answers: w.design?.answers,
    decision: w.decision,
    openQuestions: openQuestions(w.design),
    answerableQuestions: executable.includes("answer") ? answerable(w).map((q) => q.id) : [],
    sessionConstraints,
    creationRecovery,
    waitingFor: Object.fromEntries(
      (w.design?.questions ?? []).flatMap((q) => {
        const missing = q.depends?.filter((id) => !w.design?.answers[id]);
        return missing?.length ? [[q.id, missing]] : [];
      })
    ),
    canImplement: w.state === "implementing" && !blockers.length,
    allowedActions: available,
    executableActions: executable,
    userRequired: executable.filter(
      (a) => [
        "approve",
        "approve-start",
        "answer",
        "start",
        "cancel",
        "revoke",
        "reconcile",
        "resume",
        "keep",
        "move"
      ].includes(a) || a === "bind" && !!w.ownerSession && !bound
    ),
    occupation: owner,
    reworkBlockedBy: reworkOwner,
    blockers: [...new Set(blockers)],
    guardCoverage,
    guardGuidance: guardCoverage === "workflow-only" ? "\u672C\u4F1A\u8BDD\u5C1A\u672A\u89C2\u5BDF\u5230\u6709\u6548\u5199\u524D\u68C0\u67E5\uFF0C\u8BF7\u6838\u5BF9 doctor --session \u548C Hook \u5165\u53E3\u3002\u8BF7\u5355\u72EC\u6838\u5BF9\u8F93\u5165\u6E20\u9053\u3002" : void 0,
    nextAction: guidance(),
    pause: w.pause && { ...w.pause, id: code(w) },
    changes,
    matchesSubmission,
    observedTree,
    legacyGap: legacyIssue(w),
    reviewedEvidence: Object.keys(w.reconciled ?? {}),
    pendingEvidence: pending2,
    pendingCalls: groupCalls(pending2),
    resultHolds: unresolved,
    verificationScope: "content-only",
    modeChecked: false,
    inputCoverage: input,
    inputEvidence: evidence,
    viewer: role,
    bindingStatus: binding,
    bindingReadiness: executable.includes("bind") || !readiness.canBind ? readiness : { ...readiness, canBind: false, requiresConfirmation: false, reason: "TARGET_BLOCKED" },
    refreshRequired: !!stops2?.pending || pendingRejection || blockers.includes("STALE_REQUEST") || w.stopLevel === "design" && !w.designReview,
    pendingStopDigest: stops2?.digest,
    draftFrozen: !!w.draftFrozen,
    effectiveDraftFrozen: !!(w.draftFrozen || stops2?.draftFrozen || stops2?.level === "all-files"),
    pauseNote: w.pauseNote,
    resumeOptions,
    effectiveStopLevel: stops2?.level ?? (w.holds.includes("paused") ? "unknown" : void 0),
    designReview: w.designReview,
    requireDesign: !!(w.designReview || stops2?.requireDesign || w.stopLevel === "design"),
    stopLevel: w.stopLevel ?? (w.holds.includes("paused") ? "unknown" : void 0),
    channels: { hostInput: evidence.status === "observed" && role === "owner" && bound, independentTerminal: true },
    terminalAction: bound ? terminalChoice(w.slug, executable) : void 0,
    boundaryBlockers: reasons,
    replay: w.replay
  };
}
function refresh(cwd, w) {
  if (awaitingCreation(cwd, w)) return;
  if (rejected(cwd, w, code(w)) && !sessionStopIndex(cwd).has("invalid:" + w.slug)) refreshRejected(cwd, w);
  if (done(w)) return;
  const seq = w.seq;
  if (w.stopLevel === "design" && !w.designReview) {
    const ref = randomUUID9();
    requestReview(cwd, w, ref);
    record(w, { actionId: ref, fingerprint: "require-design" }, "require-design", w.state, "\u4FDD\u7559\u65E7\u7248\u91CD\u5BA1\u8981\u6C42");
  }
  const clear = drainStops(cwd, w, (item2) => {
    if (item2.requireDesign || item2.level === "design") {
      if (requestReview(cwd, w, item2.ref, item2.level === "design" && !item2.draftFrozen)) return;
      if (item2.level === "design" && !item2.draftFrozen && !w.decision) {
        record(
          w,
          { actionId: item2.ref, fingerprint: "require-design" },
          "require-design",
          w.state,
          "\u7528\u6237\u8981\u6C42\u5148\u5BA1\u9605\u65B9\u6848"
        );
        return;
      }
    }
    mergeStop(w, item2);
  });
  if (w.seq !== seq) {
    updatePause(cwd, w);
    save(cwd, w);
  }
  clear();
  let stage;
  try {
    stage = drift(cwd, w);
  } catch {
    return;
  }
  if (stage) {
    legacyGap(w);
    rememberRun(cwd, w);
    invalidate(w, { actionId: randomUUID9(), fingerprint: "drift" }, stage, "\u9700\u6C42\u3001\u65B9\u6848\u6216\u5FEB\u7167\u5DF2\u53D8\u66F4");
  } else if (w.design && w.checks.pending && !w.holds.includes("unverified-write")) {
    let current;
    try {
      current = hash(tree(cwd, w.design.scope));
    } catch {
      return;
    }
    if (w.checks.pending !== current) {
      w.holds.push("unverified-write");
      record(
        w,
        { actionId: randomUUID9(), fingerprint: "external-drift" },
        "hold",
        w.state,
        "\u6279\u51C6\u524D\u6587\u4EF6\u53D8\u5316\uFF0C\u8BF7\u6838\u5BF9\u5DEE\u5F02"
      );
    }
  }
  updatePause(cwd, w, seq === w.seq);
  if (w.seq !== seq) save(cwd, w);
}
function requestReview(cwd, w, ref, allowReturn = true) {
  const floor = w.state === "pending" ? w.revision : w.revision + 1;
  w.designReview = { ref, revision: w.revision, minimumRevision: Math.max(w.designReview?.minimumRevision ?? 0, floor) };
  if (!w.design) {
    w.policy.designMode = "required";
    w.policy.policySource = "explicit";
  } else if (allowReturn && w.policy.designMode === "waiver" && !w.holds.length && !pendingEvidence(cwd, w).length && !resultHolds(cwd, w.design.scope).length) {
    legacyGap(w);
    rememberRun(cwd, w);
    invalidate(w, { actionId: ref, fingerprint: "require-design" }, 2, "\u7528\u6237\u8981\u6C42\u5148\u5BA1\u9605\u65B9\u6848");
    w.policy.policySource = "explicit";
    return true;
  }
  return false;
}
function handoffDigest(cwd, w, sid) {
  const current = readBinding(cwd, sid);
  const old = current && current !== w.slug ? load(cwd, current) : void 0;
  return hash([
    w,
    read(cwd, bindingFile(sid)),
    w.ownerSession && read(cwd, bindingFile(w.ownerSession)),
    old,
    old && stopStatus(cwd, old),
    old && pendingEvidence(cwd, old),
    pendingEvidence(cwd, w),
    stopStatus(cwd, w),
    sessionPending(cwd, sid),
    constraints(cwd, sid),
    creating(cwd, sid)
  ]);
}
function execute(cwd, slug, c, expectedHandoff) {
  if (c.action === "move") return archive(cwd, slug, c);
  if (c.action === "recover") return archive(cwd, slug);
  const locked = (fn) => projectLock(cwd, () => c.action === "bind" && c.session ? constraintLock(cwd, c.session, fn) : fn());
  const result = locked(
    () => taskLock(cwd, slug, () => {
      const w = load(cwd, slug);
      requireFlow(!pendingUnbound(cwd, w), "RECOVERY_REQUIRED \u8BF7\u4F7F\u7528\u539F\u53C2\u6570\u548C\u539F\u52A8\u4F5C\u7F16\u53F7\u91CD\u8BD5 task new");
      const { action, actionId, reason = "", session, evidence } = c;
      if (w.state === "cancelled" && action === "reconcile") {
        const fp = receiptDir(w) + "/" + hash(actionId) + ".json";
        const saved = read(cwd, fp);
        requireFlow(c.taskId === w.taskId && actionId, "STALE_REQUEST");
        requireFlow(!w.log.some((e) => e.actionId === actionId), "ACTION_CONFLICT");
        if (saved) {
          const receipt2 = JSON.parse(saved);
          requireFlow(receipt2.command === (c.cliFingerprint ?? hash(c)), "ACTION_CONFLICT");
          return w;
        }
        const preview = reconciliation(cwd, w);
        requireFlow(
          evidence?.source === "local_interactive" && c.expected === w.seq && currentRequest(w, c) && c.reviewDigest === preview.digest && preview.items.length && !("unavailable" in preview.context),
          "STALE_REQUEST \u6838\u5BF9\u5DF2\u53D6\u6D88\u4EFB\u52A1"
        );
        put(
          cwd,
          fp,
          json({
            taskId: w.taskId,
            actionId,
            command: c.cliFingerprint ?? hash(c),
            source: evidence.source,
            ref: evidence.ref,
            at: (/* @__PURE__ */ new Date()).toISOString(),
            digest: preview.digest,
            fingerprints: preview.items.map((i) => i.fingerprint)
          })
        );
        return w;
      }
      function verifyHandoff() {
        if (expectedHandoff !== void 0)
          requireFlow(
            session && action === "bind" && handoffDigest(cwd, load(cwd, slug), session) === expectedHandoff,
            "STALE_REQUEST \u4EA4\u63A5\u73B0\u573A\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u6838\u5BF9\u4EFB\u52A1\u548C\u4F1A\u8BDD"
          );
      }
      verifyHandoff();
      const previous = action === "bind" ? structuredClone(w) : null;
      const op = {
        actionId,
        fingerprint: hash({
          ...c,
          ...c.implicitSeq ? { expected: void 0 } : {},
          ...c.evidence?.source === "local_interactive" ? { evidence: { source: c.evidence.source } } : {}
        }),
        inputSeq: c.expected,
        cliFingerprint: c.cliFingerprint
      };
      requireFlow(w.taskId === c.taskId && actionId, "STALE_REQUEST");
      const old = w.log.find((e) => e.actionId === actionId);
      if (old) {
        requireFlow(old.fingerprint === op.fingerprint, "ACTION_CONFLICT");
        const events = w.log.filter((e) => e.actionId === actionId);
        if (!["pause", "cancel", "revoke"].includes(action)) refresh(cwd, w);
        if (action === "bind" && w.ownerSession === session && !matches(cwd, w, session) && session && !creating(cwd, session) && !constraints(cwd, session) && !sessionPending(cwd, session) && canSwitch(cwd, session, slug))
          bindIndex(cwd, w);
        return { ...w, replay: { firstSeq: old.seq, lastSeq: events.at(-1).seq } };
      }
      const checkRejected = () => requireFlow(!rejected(cwd, w, c.request), "STALE_REQUEST \u65E7\u53F7\u5DF2\u62D2\u7EDD\uFF0C\u8BF7\u91CD\u65B0\u53D6\u53F7");
      checkRejected();
      const stopping2 = ["pause", "cancel", "revoke"].includes(action);
      if (!stopping2) {
        refresh(cwd, w);
        if (w.design) drift(cwd, w);
      }
      requireFlow(c.expected === w.seq && (!c.request || currentRequest(w, c)), "STALE_REQUEST");
      legacyGap(w);
      requireFlow(
        actions(w).includes(action) || action === "reconcile" && !["cancelled", "archived", "archiving"].includes(w.state),
        "INVALID_TRANSITION " + w.state + " " + action
      );
      if (!stopping2 && ["return", "finish", "pass", "keep", "bind", "resume", "approve-start", "start", "revise", "rescope"].includes(
        action
      ))
        requireSettled(cwd, w);
      if (!stopping2 && action !== "reconcile" && w.design && w.checks.pending && !w.holds.length) {
        requireFlow(hash(tree(cwd, w.design.scope)) === w.checks.pending, "STALE_REQUEST \u73B0\u573A\u6539\u53D8");
      }
      if (action !== "bind" && !stopping2 && action !== "reconcile" && w.ownerSession && !matches(cwd, w, w.ownerSession) && !done(w))
        throw Error("BINDING_CONFLICT \u8BF7\u5148\u6838\u5BF9\u5E76\u4EA4\u63A5");
      if (action !== "bind" && !matches(cwd, w, session)) {
        requireFlow(
          evidence?.source === "local_interactive" || !session && !w.ownerSession && ["finish", "submit", "revise", "rescope"].includes(action) && stageOf(w) <= 2,
          "BINDING_CONFLICT"
        );
      }
      if (requiresConfig(action)) checkedConfig(cwd);
      if (!stopping2 && !done(w) && w.ownerSession)
        requireFlow(
          !creating(cwd, w.ownerSession) && !constraints(cwd, w.ownerSession),
          "STOP_PENDING \u672A\u5B8C\u6210\u521B\u5EFA\u6216\u672A\u5173\u8054\u9650\u5236"
        );
      touchBinding(cwd, w, session);
      if (!stopping2 && !done(w)) adoptBatch(cwd, w);
      const user = () => {
        checkUser(w, evidence);
        return evidence;
      };
      const event = (state = w.state) => record(w, op, action, state, reason, evidence);
      if (!stopping2) requireFlow(!stopping(cwd, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
      if (["finish", "pass"].includes(action) && protectedStage(w)) requireFree(cwd, w, false);
      switch (action) {
        case "bind": {
          requireFlow(session, "BINDING_CONFLICT");
          if (w.ownerSession && !matches(cwd, w, session)) user();
          requireFlow(
            !sessionPending(cwd, session) && !creating(cwd, session) && !constraints(cwd, session),
            "STOP_PENDING"
          );
          requireFlow(canSwitch(cwd, session, slug), "BINDING_CONFLICT \u8BF7\u5148\u6682\u505C\u5F53\u524D\u4EFB\u52A1");
          if (matches(cwd, w, session)) return w;
          if (protectedStage(w) && !w.holds.length) requireFree(cwd, w);
          w.bindingEpoch++;
          w.requestId = requestCode();
          w.ownerSession = session;
          if (w.state === "pending" && w.design) {
            w.design.requestId = requestCode();
            w.design.issuedTo = w.bindingEpoch;
          }
          if (w.state === "implementing" && !w.holds.includes("handoff")) w.holds.push("handoff");
          event();
          break;
        }
        case "pause":
          requireFlow(!w.holds.length, "PAUSED");
          w.holds.push("paused");
          if (reason) w.pauseNote = reason;
          w.stopLevel = "development";
          event();
          break;
        case "reconcile": {
          const actor = user();
          requireFlow(actor.source === "local_interactive" || w.context === "simulation", "INTERACTIVE_REQUIRED");
          const preview = reconciliation(cwd, w);
          requireFlow(c.reviewDigest === preview.digest && currentRequest(w, c), "STALE_REQUEST \u6838\u5BF9\u5BF9\u8C61\u53D8\u5316");
          requireFlow(
            !("unavailable" in preview.context) && (preview.items.length || w.holds.includes("unverified-write")),
            "INVALID_TRANSITION \u6CA1\u6709\u53EF\u6838\u5BF9\u9879\u6216\u73B0\u573A\u4E0D\u53EF\u8BFB"
          );
          if (done(w)) {
            requireFlow(validDecision(w) && !drift(cwd, w), "VALIDATION_FAILED");
            verifyProofs(cwd, w);
            w.holds = w.holds.filter((x) => x !== "unverified-write");
          }
          w.reconciled ??= {};
          for (const item2 of preview.items) w.reconciled[item2.id] = item2.fingerprint;
          if (w.legacyGap && w.execution && !w.checks.baseline && w.design) {
            const files2 = tree(cwd, w.design.scope);
            requireFlow(
              "treeDigest" in preview.context && hash(files2) === preview.context.treeDigest,
              "STALE_REQUEST \u57FA\u7EBF\u53D8\u5316"
            );
            w.checks.baseline = JSON.stringify(files2);
          }
          if (!done(w)) adoptBatch(cwd, w);
          record(w, op, "reconcile", w.state, "\u7528\u6237\u6838\u5BF9\uFF0C\u4FDD\u7559\u539F\u8BC1\u636E\u53CA\u672A\u77E5\u9879", actor);
          w.log.at(-1).reconciled = preview.items.map((x) => x.id);
          w.log.at(-1).checkpoint = preview.digest;
          break;
        }
        case "resume": {
          user();
          requireFlow(w.pause && !w.pause.unavailable && currentRequest(w, c), "STALE_REQUEST \u8BF7\u6838\u5BF9\u6682\u505C\u7F16\u53F7");
          requireFlow(stopContext(cwd, w).treeDigest === w.pause.treeDigest, "STALE_REQUEST \u73B0\u573A\u518D\u6B21\u53D8\u5316");
          const state = inspect(cwd, w);
          const option = state.resumeOptions.find((o) => o.action === (c.designOnly ? "design-only" : "resume"));
          if (!option) {
            if (c.designOnly) throw Error("RECONCILE_REQUIRED \u8BF7\u5148\u5904\u7406\u5176\u4ED6\u6682\u505C");
            if (state.occupation) throw Error(occupationReason(state.occupation));
            if (state.blockers.some((b) => b.startsWith("GUARD_UNAVAILABLE"))) throw Error("GUARD_UNAVAILABLE");
            throw Error("APPROVAL_REQUIRED \u8BF7\u5148\u9000\u56DE\u8BBE\u8BA1\u5E76\u91CD\u65B0\u786E\u8BA4");
          }
          if (c.designOnly) {
            requireFlow(evidence?.source === "local_interactive", "INTERACTIVE_REQUIRED");
            rememberRun(cwd, w);
            w.holds = [];
            w.policy.designMode = "required";
            w.policy.policySource = "explicit";
            invalidate(w, op, stageOf(w) === 1 ? 1 : 2, "\u7528\u6237\u89E3\u9664\u505C\u5199\uFF0C\u4EC5\u9000\u56DE\u65B9\u6848", evidence);
            break;
          }
          if (w.pause.reason === "unverified-write" && w.design && w.checks.pending) {
            const current = tree(cwd, w.design.scope);
            requireFlow(hash(current) === w.pause.treeDigest, "STALE_REQUEST");
            acceptTree(cwd, w, current);
            record(w, op, "accept_baseline", w.state, "\u7528\u6237\u6838\u5BF9\u540E\u4FDD\u7559\u73B0\u573A\uFF0C\u4E0D\u8FFD\u8BA4\u6B64\u524D\u64CD\u4F5C", evidence);
          }
          const checkpoint = w.pause.signature;
          w.holds = option.remaining;
          if (w.state === "implementing" && !w.holds.length) {
            delete w.checks.guard;
            checkStart(cwd, w);
            w.checks.guard = coverage(cwd, w.ownerSession);
          }
          if (protectedStage(w) && !w.holds.length) requireFree(cwd, w);
          if (["reviewing", "delivering"].includes(w.state) && w.pause.treeDigest !== w.checks.tree)
            w.checks.reviewChanged = "true";
          event();
          w.log.at(-1).checkpoint = checkpoint;
          break;
        }
        case "cancel":
          rememberRun(cwd, w);
          user();
          w.cancelledFrom = w.state;
          delete w.execution;
          delete w.decision;
          delete w.designReview;
          w.holds = [];
          event("cancelled");
          break;
        case "revoke":
          user();
          rememberRun(cwd, w);
          w.holds = w.holds.filter(
            (h) => h === "unverified-write" || h === "paused" && (w.stopLevel === "all-files" || !!w.draftFrozen)
          );
          invalidate(w, op, w.policy.designMode === "waiver" ? 1 : 2, "\u7528\u6237\u64A4\u56DE", evidence);
          break;
        case "rescope":
        case "revise":
          rememberRun(cwd, w);
          w.holds = w.holds.filter((h) => h === "unverified-write");
          invalidate(w, op, action === "revise" ? 2 : 1, reason || action, evidence);
          break;
        case "submit":
          submit(cwd, w, false);
          event("pending");
          w.log.at(-1).snapshotDigest = hash(w.design);
          break;
        case "answer":
        case "approve":
        case "approve-start":
          decide(w, op, c, user());
          if (action === "approve-start") {
            try {
              start(cwd, w, op, user());
            } catch (e) {
              checkRejected();
              requireFlow(!stopping(cwd, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
              save(cwd, w);
              throw e;
            }
          }
          break;
        case "start":
          requireFlow(currentRequest(w, c), "STALE_REQUEST");
          if (w.state === "exploring") {
            submit(cwd, w, true);
            authorize(w, op, user(), true);
            w.log.at(-1).snapshotDigest = hash(w.design);
          }
          start(cwd, w, op, user());
          break;
        case "finish":
          if (w.state === "exploring") {
            acceptanceIds(artifact(cwd, w, 1));
            w.artifacts = [files[0]];
            w.policy.designMode = "required";
            event("draft");
          } else if (w.state === "implementing") {
            writable(cwd, w);
            proof(cwd, w, 3);
            event(w.policy.reviewMode === "waiver" ? "delivering" : "reviewing");
            if (w.policy.reviewMode === "waiver") record(w, op, "skip_review", w.state, "stages.skipReview");
          } else {
            requireFlow(
              validDecision(w) && w.checks[3] && (w.policy.reviewMode === "waiver" || w.checks[4]),
              "VALIDATION_FAILED"
            );
            verifyProofs(cwd, w);
            proof(cwd, w, 5);
            closeBatch(cwd, w, true);
            event(w.policy.archiveStrategy === "manual" ? "retained" : "archive_pending");
          }
          break;
        case "pass":
          requireFlow(validDecision(w) && w.checks[3], "VALIDATION_FAILED");
          verifyProofs(cwd, w);
          proof(cwd, w, 4);
          event("delivering");
          break;
        case "return":
          requireFlow(reason.trim() && w.execution, "VALIDATION_FAILED \u9700\u8981\u95EE\u9898\u7F16\u53F7");
          record(w, op, "review_issue", w.state, reason);
          start(cwd, w, op, w.execution.startEvidence, true);
          break;
        case "keep":
          user();
          event("retained");
          break;
        case "move":
        case "recover":
          throw Error("RECOVERY_REQUIRED \u8BF7\u4F7F\u7528\u5F52\u6863\u4E8B\u52A1");
      }
      if (!stopping2) requireFlow(!stopping(cwd, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
      if (!stopping2 && ["start", "approve-start", "return", "resume", "finish", "pass"].includes(action) && (protectedStage(w) || action === "finish" && done(w)) && !w.holds.length)
        requireFree(cwd, w, false);
      checkRejected();
      verifyHandoff();
      updatePause(cwd, w);
      if (done(w))
        closingLock(cwd, w, () => {
          if (action === "finish") requireFlow(!stopping(cwd, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
          save(cwd, w);
        });
      else save(cwd, w);
      if (previous) {
        bindIndex(cwd, w);
        if (previous.ownerSession !== w.ownerSession) unbind(cwd, previous);
      }
      if (w.state === "cancelled" || w.state === "retained") unbind(cwd, w);
      return w;
    })
  );
  if (!result.replay && c.action === "finish" && result.state === "archive_pending" && result.policy.archiveStrategy === "auto") {
    return archive(cwd, slug, command(result, { action: "move" }));
  }
  return result;
}

// src/lib/review-view.ts
function reviewView(cwd, slug, session, flags) {
  const w = load(cwd, slug);
  requireFlow(session && matches(cwd, w, session), "BINDING_CONFLICT");
  requireFlow(["reviewing", "delivering"].includes(w.state) && w.execution && w.design, "INVALID_TRANSITION \u5C1A\u672A\u9001\u5BA1");
  const runId = w.execution.runId;
  requireFlow(!flags.has("--run-id") || flags.get("--run-id") === runId, "STALE_REQUEST \u6279\u6B21\u5DF2\u53D8\u5316");
  requireFlow(!drift(cwd, w), "STALE_REQUEST \u8BBE\u8BA1\u5DF2\u6539\u53D8");
  const limit = Number(flags.get("--limit") ?? 100);
  requireFlow(
    /^[1-9]\d*$/.test(flags.get("--limit") ?? "100") && Number.isInteger(limit) && limit >= 1 && limit <= 500,
    "INVALID_ARGUMENT --limit"
  );
  const state = inspect(cwd, w, session);
  const before = submittedTree(cwd, w);
  const current = tree(cwd, w.design.scope);
  const matchesSubmission = w.checks.tree === hash(current);
  requireFlow(
    hash(current) === state.observedTree && (matchesSubmission && !w.checks.reviewChanged) === state.matchesSubmission,
    "STALE_REQUEST \u8BF7\u91CD\u65B0\u6838\u9A8C\u73B0\u573A"
  );
  if (matchesSubmission && !w.checks.reviewChanged) verifyProofs(cwd, w, current);
  const changes = changeSet(cwd, w, current);
  const since = before && differences(before, current);
  const paths = [.../* @__PURE__ */ new Set([...Object.values(changes).flat(), ...Object.values(since ?? {}).flat()])].sort();
  const digest2 = hash([
    w.taskId,
    w.seq,
    runId,
    current,
    paths,
    state.pendingEvidence,
    state.resultHolds,
    state.blockers
  ]);
  const cursor = flags.get("--cursor") ?? "0-" + digest2;
  const [index, id, ...extra] = cursor.split("-");
  const start2 = Number(index);
  requireFlow(
    /^\d+$/.test(index) && !extra.length && id === digest2 && Number.isSafeInteger(start2) && start2 >= 0 && start2 <= paths.length,
    "STALE_REQUEST \u8BF7\u4ECE\u7B2C\u4E00\u9875\u91CD\u65B0\u67E5\u8BE2"
  );
  const set = new Set(paths.slice(start2, start2 + limit));
  const page = (obj) => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, v.filter((p) => set.has(p))]));
  const after = load(cwd, slug);
  requireFlow(hash(after) === hash(w) && matches(cwd, after, session) && !drift(cwd, after), "STALE_REQUEST \u4EFB\u52A1\u5DF2\u6539\u53D8");
  const truncated = start2 + limit < paths.length;
  return {
    slug,
    taskId: w.taskId,
    seq: w.seq,
    revision: w.revision,
    runId,
    observedAt: (/* @__PURE__ */ new Date()).toISOString(),
    matchesSubmission: state.matchesSubmission,
    submissionDetail: before ? "paths" : "digest-only",
    sinceSubmission: since && page(since),
    changes: page(changes),
    total: paths.length,
    truncated,
    nextCursor: truncated ? start2 + limit + "-" + digest2 : void 0,
    files: [...set].map((path2) => ({
      path: path2,
      current: current[path2] ?? null,
      submitted: before?.[path2] ?? null
    })),
    evidence: {
      submission: w.checks[3],
      review: w.checks[4],
      tree: w.checks.tree,
      currentTree: hash(current)
    },
    pendingCount: state.pendingEvidence.length,
    pendingCallCount: state.pendingCalls.length,
    resultHolds: state.resultHolds,
    verificationScope: state.verificationScope,
    modeChecked: state.modeChecked,
    blockers: state.blockers,
    effectiveStopLevel: state.effectiveStopLevel,
    designReview: state.designReview,
    requireDesign: state.requireDesign,
    refreshRequired: state.refreshRequired,
    occupation: state.occupation && {
      ...state.occupation,
      paths: state.occupation.paths.slice(0, limit),
      total: state.occupation.paths.length
    },
    reworkBlockedBy: state.reworkBlockedBy?.slug,
    userRequired: state.userRequired,
    executableActions: state.executableActions,
    nextAction: state.nextAction
  };
}

// src/lib/summary-repair.ts
import { randomUUID as randomUUID10 } from "node:crypto";
import { realpathSync as realpathSync6 } from "node:fs";
function seal(record3) {
  const { evidenceDigest: _, ...facts } = record3;
  if (record3.baseSeq !== void 0) record3.evidenceDigest = hash(facts);
  return json(record3);
}
var repairFile = (w) => ".flow-neo/runtime/summary-repairs/" + hash(w.taskId) + ".json";
function priorRepair(cwd, w) {
  const raw = read(cwd, repairFile(w));
  if (raw === void 0) return;
  let r;
  try {
    r = JSON.parse(raw);
  } catch {
    throw Error("INVALID_STATE \u6458\u8981\u4FEE\u590D\u51ED\u636E\u4E0D\u53EF\u8BFB");
  }
  requireFlow(
    r?.taskId === w.taskId && /^[a-f0-9-]{36}$/.test(r.operationId) && /^[a-f0-9]{64}$/.test(r.before) && /^[a-f0-9]{64}$/.test(r.after) && (r.backup === void 0 || r.backup === taskRoot(w.slug) + "/repairs/" + r.operationId + "/status.md") && (r.completed === void 0 || r.completed === true),
    "INVALID_STATE \u6458\u8981\u4FEE\u590D\u51ED\u636E\u5F02\u5E38"
  );
  const { evidenceDigest, ...facts } = r;
  const modern = ["baseSeq", "logPrefixDigest", "workspace", "backupVerified", "evidenceDigest"].some((key) => key in r);
  requireFlow(
    r.before === hash(null) === !r.backup && r.before !== r.after && (!modern || evidenceDigest === hash(facts) && r.workspace === hash(realpathSync6(cwd)) && Number.isSafeInteger(r.baseSeq) && r.baseSeq >= 1 && r.baseSeq <= w.seq && r.logPrefixDigest === hash(w.log.slice(0, r.baseSeq)) && (r.baseSeq !== w.seq || r.after === hash(summary(w))) && (r.backupVerified === void 0 || r.backupVerified === true && !!r.backup) && (!r.completed || !r.backup || r.backupVerified)),
    "INVALID_STATE \u8BF7\u6838\u5BF9\u539F\u5DE5\u4F5C\u533A\u3001\u4EFB\u52A1\u65E5\u5FD7\u548C\u4FEE\u590D\u51ED\u636E"
  );
  return r;
}
function repairResult(cwd, w, r) {
  const original = read(cwd, taskRoot(w.slug) + "/status.md");
  const now = hash(original ?? null);
  const currentSummary = original === summary(w) ? "current" : original === void 0 ? "missing" : "outdated";
  const backup = r.backup ? read(cwd, r.backup) : void 0;
  const backupState = !r.backup ? "none" : backup !== void 0 ? hash(backup) === r.before ? "verified" : "conflict" : r.backupVerified || r.completed || now === r.after ? "missing" : "planned";
  const consistent = !["conflict", "missing"].includes(backupState) && !(r.baseSeq !== void 0 && r.backup && !r.backupVerified && now === r.after);
  const advanced = r.baseSeq !== void 0 && w.seq > r.baseSeq;
  const status = r.completed ? "committed" : advanced ? "unknown" : now === r.after ? "committed" : now === r.before ? "not_applied" : "unknown";
  const superseded = !r.completed && advanced && currentSummary === "current" && consistent;
  return {
    operationId: r.operationId,
    completionRecorded: !!r.completed,
    backup: r.backup,
    backupState,
    currentSummary,
    status,
    resolution: superseded ? "superseded" : void 0,
    guidance: superseded ? "\u65E7\u4FEE\u590D\u5DF2\u7531\u540E\u7EED\u72B6\u6001\u53D6\u4EE3\uFF0C\u539F\u64CD\u4F5C\u662F\u5426\u63D0\u4EA4\u4ECD\u672A\u77E5\uFF0C\u65E0\u9700\u91CD\u590D\u4FEE\u590D\u3002" : void 0,
    blocked: !consistent || !superseded && status === "unknown"
  };
}
function repairSummary(cwd, slug, view, attempt) {
  const task = view.task;
  requireFlow(task && !view.partial, "INVALID_STATE \u6458\u8981\u4FEE\u590D\u9884\u68C0\u5931\u8D25");
  const w = load(cwd, slug);
  const path2 = taskRoot(slug) + "/status.md";
  const original = read(cwd, path2);
  const before = hash(original ?? null), expected = summary(w), after = hash(expected);
  requireFlow(
    w.taskId === task.current.taskId && w.seq === task.current.seq && task.originalDigest === before,
    "STALE_REQUEST \u8BF7\u91CD\u65B0\u6838\u5BF9\u6458\u8981"
  );
  const prior = priorRepair(cwd, w);
  if (prior) {
    const result = repairResult(cwd, w, prior);
    requireFlow(!result.blocked, "RECOVERY_REQUIRED \u6458\u8981\u6216\u5907\u4EFD\u5DF2\u53D8\u5316\uFF0C\u8BF7\u6838\u5BF9\u539F\u4EF6");
    if (result.resolution === "superseded") return result;
    if (!prior.completed) {
      if (result.status === "committed") put(cwd, repairFile(w), seal({ ...prior, completed: true }));
      else requireFlow(prior.after === after, "STALE_REQUEST \u4FEE\u590D\u73B0\u573A\u5DF2\u53D8\u5316");
    }
    if (task.summary === "current") return { ...result, status: "unchanged" };
  }
  if (task.summary === "current") return { status: "unchanged", backup: void 0, currentSummary: "current" };
  requireFlow(
    !w.archive && !view.creationRecovery && !view.sessionStop && !view.creations?.some((e) => e.slug === slug),
    "RECOVERY_REQUIRED \u8BF7\u5148\u6838\u5BF9\u521B\u5EFA\u3001\u5F52\u6863\u6216\u505C\u5199"
  );
  if (w.design) requireFlow(!drift(cwd, w) && (!w.decision || validDecision(w)), "INVALID_STATE \u8BF7\u6838\u9A8C\u539F\u8BBE\u8BA1\u6216\u6279\u51C6\u4F9D\u636E");
  const operationId = randomUUID10();
  const record3 = prior && !prior.completed && prior.before === before ? prior : {
    taskId: w.taskId,
    operationId,
    baseSeq: w.seq,
    logPrefixDigest: hash(w.log),
    workspace: hash(realpathSync6(cwd)),
    before,
    after,
    backup: original === void 0 ? void 0 : taskRoot(slug) + "/repairs/" + operationId + "/status.md"
  };
  if (prior && prior.operationId !== record3.operationId) {
    const archive2 = repairFile(w).slice(0, -5) + "/" + prior.operationId + ".json";
    const raw = read(cwd, archive2);
    requireFlow(raw === void 0 || raw === json(prior), "INVALID_STATE \u5386\u53F2\u4FEE\u590D\u51ED\u636E\u51B2\u7A81");
    if (raw === void 0) put(cwd, archive2, json(prior));
  }
  attempt.operationId = record3.operationId;
  if (prior !== record3) put(cwd, repairFile(w), seal(record3));
  if (record3.backup && original !== void 0) {
    if (read(cwd, record3.backup) === void 0) {
      requireFlow(!record3.backupVerified, "INVALID_STATE \u5DF2\u6838\u5B9E\u7684\u5907\u4EFD\u4E22\u5931");
      put(cwd, record3.backup, original);
    }
    requireFlow(read(cwd, record3.backup) === original, "INVALID_STATE \u4FEE\u590D\u5907\u4EFD\u4E0D\u5339\u914D");
    if (record3.baseSeq !== void 0 && !record3.backupVerified) {
      requireFlow(hash(priorRepair(cwd, w)) === hash(record3), "STALE_REQUEST \u4FEE\u590D\u51ED\u636E\u5DF2\u53D8\u5316");
      record3.backupVerified = true;
      put(cwd, repairFile(w), seal(record3));
    }
    requireFlow(read(cwd, record3.backup) === original, "INVALID_STATE \u5907\u4EFD\u5DF2\u53D8\u5316");
  }
  requireFlow(hash(priorRepair(cwd, w)) === hash(record3), "STALE_REQUEST \u4FEE\u590D\u51ED\u636E\u5DF2\u53D8\u5316");
  requireFlow(hash(load(cwd, slug)) === hash(w) && read(cwd, path2) === original, "STALE_REQUEST \u4E3B\u72B6\u6001\u6216\u6458\u8981\u5DF2\u53D8\u5316");
  put(cwd, path2, expected);
  requireFlow(read(cwd, path2) === expected, "RECOVERY_REQUIRED \u6458\u8981\u5199\u5165\u7ED3\u679C\u672A\u660E");
  const completed = { ...record3, completed: true };
  requireFlow(hash(priorRepair(cwd, w)) === hash(record3), "STALE_REQUEST \u4FEE\u590D\u51ED\u636E\u5DF2\u53D8\u5316");
  put(cwd, repairFile(w), seal(completed));
  return repairResult(cwd, w, completed);
}

// src/lib/installer.ts
import { readFileSync as readFileSync3 } from "node:fs";
import { join as join10 } from "node:path";
var MARK_BEGIN = "<!-- FLOWNEO:BEGIN -->";
var MARK_END = "<!-- FLOWNEO:END -->";
var RUNTIME = ".flow-neo/runtime/flowneo.mjs";
var RUNTIME_RECEIPT = ".flow-neo/install/runtime.json";
var CONFIG = ".flow-neo/config/plugin.config.json";
var HOOKS = {
  SessionStart: { script: "session-start.js", matcher: "startup|resume|clear|compact" },
  UserPromptSubmit: { script: "user-prompt-submit.js", matcher: "" },
  PreToolUse: { script: "pre-tool-use.js", matcher: "" },
  PostToolUse: { script: "post-tool-use.js", matcher: "" }
};
var isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var json2 = (v) => JSON.stringify(v, null, 2) + "\n";
function parseObject(file, content) {
  let value;
  try {
    value = JSON.parse(content.toString());
  } catch {
    throw new Error(`${file} JSON \u89E3\u6790\u5931\u8D25\uFF0C\u5DF2\u4FDD\u7559\u539F\u6587\u4EF6`);
  }
  if (!isObject(value)) throw new Error(`${file} \u5E94\u4E3A JSON \u5BF9\u8C61`);
  return value;
}
function planSettings(plan, install, target = "claude") {
  const SETTINGS = target === "claude" ? ".claude/settings.json" : ".codex/hooks.json";
  const bytes = plan.read(SETTINGS);
  if (!bytes && !install) return false;
  const settings = bytes ? parseObject(SETTINGS, bytes) : {};
  const hooks = settings.hooks === void 0 ? {} : settings.hooks;
  if (!isObject(hooks)) throw new Error(`${SETTINGS} hooks \u5E94\u4E3A\u5BF9\u8C61`);
  let found = 0;
  for (const [event, { script, matcher }] of Object.entries(HOOKS)) {
    const command3 = `node .${target}/flowneo/hooks/${script}`;
    const entries = hooks[event] === void 0 ? [] : hooks[event];
    if (!Array.isArray(entries)) throw new Error(`${SETTINGS} hooks.${event} \u5E94\u4E3A\u6570\u7EC4`);
    const kept = [];
    let matched = false;
    for (const entry of entries) {
      if (!isObject(entry) || !Array.isArray(entry.hooks)) throw new Error(`${SETTINGS} hooks.${event} \u914D\u7F6E\u65E0\u6548`);
      const remaining = entry.hooks.filter((hook) => !(isObject(hook) && hook.type === "command" && hook.command === command3));
      if (remaining.length === entry.hooks.length) kept.push(entry);
      else {
        matched = true;
        if (remaining.length) kept.push({ ...entry, hooks: remaining });
      }
    }
    if (matched && event !== "PreToolUse") found++;
    if (install) kept.push({ ...matcher ? { matcher } : {}, hooks: [{ type: "command", command: command3, ...target === "claude" ? { async: false } : {} }] });
    if (kept.length) hooks[event] = kept;
    else if (matched) delete hooks[event];
  }
  if (install || found) plan.set(SETTINGS, json2({ ...settings, hooks }));
  return found === 3;
}
function agentsSection(current) {
  const begin = current.indexOf(MARK_BEGIN);
  const end = current.indexOf(MARK_END);
  if (begin < 0 && end < 0) return void 0;
  if (begin < 0 || end < begin || current.lastIndexOf(MARK_BEGIN) !== begin || current.lastIndexOf(MARK_END) !== end) {
    throw new Error("AGENTS.md \u7684 FlowNeo \u6807\u8BB0\u7F3A\u5931\u3001\u91CD\u590D\u6216\u987A\u5E8F\u9519\u8BEF\uFF0C\u5DF2\u4FDD\u7559\u539F\u6587\u4EF6");
  }
  return current.slice(begin, end + MARK_END.length);
}
function planAgents(plan, pluginRoot2, receipt2, protectUnknown = true) {
  const original = plan.read("AGENTS.md");
  const current = original?.toString() ?? "";
  const previous = agentsSection(current);
  const section = readFileSync3(join10(pluginRoot2, "AGENTS-flowneo.md"), "utf8").trimEnd();
  if (agentsSection(section) !== section) throw new Error("AGENTS-flowneo.md \u6807\u8BB0\u65E0\u6548");
  if (previous && previous !== section && (receipt2.preserveSection || (receipt2.section ? digest(previous) !== receipt2.section : protectUnknown))) {
    throw new Error("AGENTS.md \u7684 FlowNeo \u6BB5\u5DF2\u4FEE\u6539\uFF0C\u5DF2\u4FDD\u7559\u539F\u6587\u4EF6");
  }
  receipt2.section = digest(section);
  if (previous) plan.set("AGENTS.md", current.replace(previous, () => section));
  else {
    const prefix = current;
    delete receipt2.preserveSection;
    receipt2.emptyAgents = original?.length === 0;
    const eol = prefix.includes("\r\n") ? "\r\n" : "\n";
    receipt2.separator = prefix ? prefix.endsWith("\n") ? eol : eol + eol : "";
    plan.set("AGENTS.md", prefix + receipt2.separator + section + eol);
  }
  return previous === section;
}
function planRemoveAgents(plan, receipt2) {
  const current = plan.read("AGENTS.md")?.toString() ?? "";
  const section = agentsSection(current);
  if (!section || receipt2?.preserveSection || receipt2?.section && digest(section) !== receipt2.section) return false;
  const start2 = current.indexOf(section);
  const left = current.slice(0, start2);
  const right = current.slice(start2 + section.length);
  if (receipt2?.separator !== void 0 && (receipt2.separator || !left) && left.endsWith(receipt2.separator)) {
    const prefix = left.slice(0, left.length - receipt2.separator.length);
    const suffix = right.replace(/^\r?\n/, "");
    const joiner = prefix && suffix && !prefix.endsWith("\n") && !/^\r?\n/.test(suffix) ? right.startsWith("\r\n") ? "\r\n" : "\n" : "";
    plan.set("AGENTS.md", prefix + joiner + suffix || (receipt2.emptyAgents ? "" : "\n"));
  } else {
    const before = left.replace(/(\r?\n)+$/, "");
    const after = right.replace(/^(\r?\n)+/, "");
    plan.set("AGENTS.md", before + (before ? left.endsWith("\r\n") ? "\r\n" : "\n" : "") + after || "\n");
  }
  return true;
}
function planConfig(plan, pluginRoot2) {
  if (!plan.read(CONFIG)) plan.set(CONFIG, readFileSync3(join10(pluginRoot2, "config/plugin.config.json")));
}
var LEGACY_SKILLS = [
  "_router/router.md",
  "01-need-explore/SKILL.md",
  "02-design-plan/SKILL.md",
  "03-task-execute/SKILL.md",
  "04-code-review/SKILL.md",
  "05-git-archive/SKILL.md"
];
var SKILL_PATHS = [...LEGACY_SKILLS, "flowneo-multi-agent-discussion/SKILL.md"];
var LEGACY_DIGESTS = {
  claude: /* @__PURE__ */ new Set([
    "d67d08e548302709d6a549afcaa7f3edc2c907dcb704d181ce604cf9a4fe1650",
    "5a41b9ded0523e676bde9115527596fe1067ceaf7c36e7fc815f55c8bab71caa",
    "50270fddd852c5a3bf267b3181589d00cf15942f79ec52e3521e8f92eb3fbee0",
    "4b3b6eac3d7afa2b0a3e9a751393ca9b9f28a56b65ede72d15407b3bd0380cf4",
    "4d0b4dc954d0f9dc796953713ccddd6619bdb008f32d875192739629f19700e1"
  ]),
  codex: /* @__PURE__ */ new Set([
    "44fdaf53f44d095c702616d8bc676aecc1ea2f9fbbdaf071cd99f5abad2420b4",
    "0c7f07d4c6ed837b068a654f7c2d8ad7e37a755d338c5def078f3244a17e4b36",
    "33bf09c0f0496431513b4f13a11e077806966949865f67109dab4f68dc4f66a7",
    "557f9a35f8b97b3cde84361da844df4faf921b91e3c48be171b20c86e41c660d",
    "4f2c4107f4c6c3293fcabb09f9b44148a5e0e1406c4bf24161e73bc12b38daca"
  ])
};
var LEGACY_080 = {
  claude: "66409a57cebae785b01f9ef34051a761fb4ce35f0388ffcdc92c184e33cf4e45",
  codex: "d1de75ee460c91d0e866de04ab13097f2d4c6f66720c73da6c79f45de48c0df8"
};
function legacyReceipt(plan, target) {
  const paths = LEGACY_SKILLS.map((file) => `.${target}/skills/${file}`);
  if (target === "claude") {
    for (const { script } of Object.values(HOOKS)) if (script !== "pre-tool-use.js") paths.push(`.claude/flowneo/hooks/${script}`);
  }
  const files2 = {};
  for (const path2 of paths) {
    const bytes = plan.read(path2);
    if (!bytes) return void 0;
    files2[path2] = digest(bytes);
  }
  const hashes = { ...files2 };
  if (target === "codex") {
    const section = agentsSection(plan.read("AGENTS.md")?.toString() ?? "");
    if (!section) return void 0;
    hashes["AGENTS.md"] = digest(section);
  }
  const manifest2 = Object.keys(hashes).sort().map((key) => key + "	" + hashes[key]).join("\n");
  if (!LEGACY_DIGESTS[target].has(digest(manifest2))) {
    const extra = `.${target}/skills/flowneo-multi-agent-discussion/SKILL.md`;
    const data = plan.read(extra);
    if (!data) return void 0;
    hashes[extra] = digest(data);
    if (digest(Object.keys(hashes).sort().map((k) => k + "	" + hashes[k]).join("\n")) !== LEGACY_080[target]) return void 0;
    files2[extra] = hashes[extra];
  }
  return { files: files2, section: hashes["AGENTS.md"] };
}
function skillFiles(pluginRoot2, target) {
  const files2 = /* @__PURE__ */ new Map();
  for (const name of SKILL_PATHS) {
    const path2 = `skills/${name}`;
    files2.set(`.${target}/${path2}`, readFileSync3(join10(pluginRoot2, path2)));
  }
  return files2;
}
var MODULE_FILE = ".claude/flowneo/hooks/package.json";
function hookFiles(pluginRoot2, target = "claude") {
  const files2 = /* @__PURE__ */ new Map();
  for (const { script } of Object.values(HOOKS)) {
    files2.set(`.${target}/flowneo/hooks/${script}`, readFileSync3(join10(pluginRoot2, "dist/hooks", script)));
  }
  files2.set(`.${target}/flowneo/hooks/package.json`, Buffer.from(json2({ type: "module" })));
  return files2;
}
function receiptPath(target) {
  return `.flow-neo/install/${target}.json`;
}
function loadReceipt(plan, target) {
  const path2 = receiptPath(target);
  const bytes = plan.read(path2);
  if (!bytes) return void 0;
  const data = parseObject(path2, bytes);
  const validHash = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  if (data.format !== 1 || !isObject(data.files) || target === "codex" && !validHash(data.section) || data.separator !== void 0 && (typeof data.separator !== "string" || !/^(\r?\n){0,2}$/.test(data.separator))) {
    throw new Error(`\u5B89\u88C5\u6E05\u5355\u683C\u5F0F\u65E0\u6548 ${path2}`);
  }
  const files2 = {};
  for (const [key, hash2] of Object.entries(data.files)) {
    const skill = SKILL_PATHS.some((path3) => key === `.${target}/skills/${path3}`);
    const hook = key === `.${target}/flowneo/hooks/package.json` || Object.values(HOOKS).some(({ script }) => key === `.${target}/flowneo/hooks/${script}`);
    if (!skill && !hook || !validHash(hash2)) throw new Error(`\u5B89\u88C5\u6E05\u5355\u4E2D\u5B58\u5728\u65E0\u6548\u8BB0\u5F55 ${key}`);
    files2[key] = hash2;
  }
  return {
    files: files2,
    section: data.section,
    separator: data.separator,
    emptyAgents: typeof data.emptyAgents === "boolean" ? data.emptyAgents : void 0,
    preserveSection: data.preserveSection === true ? true : void 0
  };
}
function planFiles(plan, assets, receipt2, legacy = false) {
  for (const [path2, source] of assets) {
    const current = plan.read(path2);
    const owned = receipt2.files[path2];
    if (current && !current.equals(source) && (!owned || digest(current) !== owned)) {
      throw new Error(`\u6587\u4EF6\u51B2\u7A81\uFF0C\u5DF2\u4FDD\u7559\u672C\u5730\u5185\u5BB9 ${path2}`);
    }
    if (!current || owned || legacy && path2 !== MODULE_FILE) receipt2.files[path2] = digest(source);
    plan.set(path2, source);
  }
}
function targets(opts) {
  if (opts.scope !== "project") throw new Error("\u6682\u4E0D\u652F\u6301 --user\uFF0C\u8BF7\u660E\u786E\u9009\u62E9 --project");
  return opts.target === "all" ? ["claude", "codex"] : [opts.target];
}
function init(opts, cwd, pluginRoot2) {
  const plan = new InstallPlan(cwd);
  const done2 = [];
  for (const t of targets(opts)) {
    const hasHooks = planSettings(plan, true, t);
    const previous = loadReceipt(plan, t) ?? (hasHooks || t === "codex" ? legacyReceipt(plan, t) : void 0);
    const receipt2 = previous ?? { files: {} };
    const assets = skillFiles(pluginRoot2, t);
    for (const [key, data] of hookFiles(pluginRoot2, t)) assets.set(key, data);
    const registered = t === "claude" ? hasHooks : planAgents(plan, pluginRoot2, receipt2);
    const legacy = !previous && registered && [...assets].every(([path2, bytes]) => path2 === MODULE_FILE || path2.startsWith(".codex/flowneo/hooks/") || plan.read(path2)?.equals(bytes));
    if (t === "codex" && !previous && registered && !legacy) receipt2.preserveSection = true;
    planFiles(plan, assets, receipt2, legacy);
    plan.set(receiptPath(t), json2({ format: 1, version, ...receipt2 }));
    done2.push(`${t} skills`, t === "claude" ? "claude hooks + settings" : "codex AGENTS.md \u6807\u8BB0\u6BB5");
  }
  const runtime = readFileSync3(join10(pluginRoot2, "dist/cli.js"));
  const current = plan.read(RUNTIME);
  const owned = plan.read(RUNTIME_RECEIPT)?.toString();
  if (current && !current.equals(runtime) && digest(current) !== owned) throw Error("\u6587\u4EF6\u51B2\u7A81 " + RUNTIME);
  if (!current || owned) plan.set(RUNTIME_RECEIPT, digest(runtime));
  plan.set(RUNTIME, runtime);
  planConfig(plan, pluginRoot2);
  plan.apply();
  done2.push(".flow-neo/config");
  return done2;
}
function remove(opts, cwd) {
  const plan = new InstallPlan(cwd);
  const done2 = [];
  const dirs = /* @__PURE__ */ new Set();
  const removed = /* @__PURE__ */ new Set();
  for (const t of targets(opts)) {
    const receipt2 = loadReceipt(plan, t);
    if (!receipt2) {
      done2.push(`${t} \u65E0\u5B89\u88C5\u6E05\u5355\uFF0C\u4FDD\u7559\u73B0\u6709\u6587\u4EF6\u3002\u65E7\u7248\u53EF\u5148\u6267\u884C init \u8FC1\u79FB`);
      continue;
    }
    for (const [path2, hash2] of Object.entries(receipt2.files)) {
      const current = plan.read(path2);
      if (!current) continue;
      if (digest(current) !== hash2) {
        done2.push(`\u4FDD\u7559\u672C\u5730\u4FEE\u6539 ${path2}`);
        continue;
      }
      plan.set(path2, void 0);
      dirs.add(path2.slice(0, path2.lastIndexOf("/")));
    }
    done2.push(`${t} skills`);
    removed.add(t);
    planSettings(plan, false, t);
    if (t === "claude") {
      done2.push("claude hooks \u6CE8\u9500");
    } else if (planRemoveAgents(plan, receipt2)) {
      done2.push("codex AGENTS.md \u6807\u8BB0\u6BB5\u79FB\u9664");
    } else if (plan.read("AGENTS.md")?.includes(MARK_BEGIN)) {
      done2.push("\u4FDD\u7559\u672C\u5730\u4FEE\u6539 AGENTS.md \u6807\u8BB0\u6BB5");
    }
    plan.set(receiptPath(t), void 0);
  }
  if (removed.size && ["claude", "codex"].every((t) => removed.has(t) || !plan.read(receiptPath(t)))) {
    const owned = plan.read(RUNTIME_RECEIPT)?.toString();
    const local = plan.read(RUNTIME);
    if (owned && local && digest(local) === owned) plan.set(RUNTIME, void 0);
    else if (local) done2.push("\u4FDD\u7559\u672C\u5730\u4FEE\u6539 " + RUNTIME);
    if (owned) plan.set(RUNTIME_RECEIPT, void 0);
  }
  plan.apply();
  for (const t of removed) if (dirs.has("." + t + "/flowneo/hooks")) dirs.add("." + t + "/flowneo");
  for (const dir of dirs) removeEmptyDir(join10(cwd, dir));
  return done2;
}

// src/lib/guard.ts
import { join as join11 } from "node:path";
import { existsSync as existsSync5 } from "node:fs";
import { randomUUID as randomUUID11 } from "node:crypto";
var writeTools = /* @__PURE__ */ new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
function guardPath(sid) {
  return ".flow-neo/runtime/guard-" + hash(sid) + ".json";
}
function guardInfo(cwd, sid) {
  const raw = read(cwd, guardPath(sid));
  return raw === void 0 ? void 0 : JSON.parse(raw);
}
function resetProbe(cwd, sid) {
  return projectLock(cwd, () => {
    const current = guardInfo(cwd, sid);
    requireFlow(current?.conflict, "GUARD_UNAVAILABLE \u65E0\u5F85\u5904\u7406\u5165\u53E3\u51B2\u7A81");
    const reset = { id: randomUUID11(), expires: Date.now() + 12e4, entries: [], version };
    put(
      cwd,
      guardPath(sid),
      json({
        ...current,
        reset,
        probe: void 0,
        expires: void 0,
        probeTime: void 0,
        lastDeniedProbe: void 0
      })
    );
    return reset.id;
  });
}
function verifyGuard(cwd, sid, tool, confirmedReset) {
  projectLock(cwd, () => {
    const detail = guardInfo(cwd, sid);
    const reset = detail?.reset;
    requireFlow(
      detail && detail.protocol === 1 && detail.version === version && (!detail.conflict || reset && confirmedReset === reset.id && reset.expires > Date.now() && reset.entries.length === 1 && reset.entries[0] === detail.entry) && !existsSync5(join11(cwd, ".flow-neo/runtime/probe-" + hash(sid))) && (writeTools.has(tool) || tool === "apply_patch") && detail.lastDeniedProbe === tool && detail.probeTime && detail.probeTime <= Date.now() && Date.now() - detail.probeTime < 12e4,
      "GUARD_UNAVAILABLE \u7F3A\u5C11\u5355\u4E00\u5165\u53E3\u7684\u6709\u6548\u62D2\u7EDD\u63A2\u6D4B"
    );
    put(
      cwd,
      guardPath(sid),
      json({
        ...detail,
        conflict: false,
        reset: void 0,
        probe: tool,
        expires: Date.now() + 36e5,
        lastDeniedProbe: void 0,
        probeTime: void 0
      })
    );
  });
}

// src/lib/diagnostics.ts
function installation(cwd, target, issues) {
  const receiptPath2 = ".flow-neo/install/" + target + ".json";
  const settings = target === "claude" ? ".claude/settings.json" : ".codex/hooks.json";
  const prefix = "." + target + "/flowneo/hooks/";
  const receipt2 = read(cwd, receiptPath2);
  const original = read(cwd, settings);
  if (receipt2 === void 0 && !original?.includes(prefix)) return;
  const manifest2 = receipt2 === void 0 ? null : JSON.parse(receipt2);
  const configured = original === void 0 ? void 0 : JSON.parse(original);
  const start2 = issues.length;
  if (!manifest2) issues.push("\u7F3A\u5C11\u5B89\u88C5\u6E05\u5355 " + receiptPath2);
  if (!original) issues.push("\u7F3A\u5C11\u6CE8\u518C\u6587\u4EF6 " + settings);
  if (manifest2 && manifest2.version !== version)
    issues.push(target + " \u5B89\u88C5\u7248\u672C " + manifest2.version + " \u4E0E CLI " + version + " \u4E0D\u4E00\u81F4");
  const registrations = {};
  for (const [name, def] of Object.entries(HOOKS)) {
    const path2 = prefix + def.script;
    const bytes = read(cwd, path2);
    const entries = configured?.hooks?.[name] ?? [];
    const hooks = Array.isArray(entries) ? entries.flatMap((e) => Array.isArray(e?.hooks) && (e.matcher ?? "") === def.matcher ? e.hooks : []) : [];
    const count = hooks.filter((h) => h?.type === "command" && h.command === "node " + path2 && h.async !== true).length;
    registrations[name] = count;
    if (count !== 1) issues.push(settings + " " + name + " \u6709\u6548\u6CE8\u518C\u6570\u91CF " + count);
    if (manifest2 && !manifest2.files?.[path2]) issues.push("\u6E05\u5355\u7F3A\u5C11\u811A\u672C\u8BB0\u5F55 " + path2);
    if (bytes === void 0) issues.push("\u7F3A\u5C11\u811A\u672C " + path2);
    else if (manifest2?.files?.[path2] && digest(bytes) !== manifest2.files[path2]) issues.push("\u811A\u672C\u4E0E\u6E05\u5355\u4E0D\u540C " + path2);
  }
  return {
    target,
    registered: !!manifest2,
    version: manifest2?.version,
    registrations,
    complete: issues.length === start2
  };
}
function taskDetails(cwd, slug, session, issues, reader) {
  const root3 = taskRoot(slug);
  const w = load(cwd, slug);
  const expected = summary(w);
  const original = read(cwd, root3 + "/status.md");
  const valid = original === expected || original === summary(w, true);
  if (!valid) issues.push("SUMMARY_OUTDATED \u53EF\u6267\u884C doctor --task " + slug + " --repair-summary");
  if (!done(w) && w.ownerSession && !matches(cwd, w, w.ownerSession))
    issues.push("BINDING_CONFLICT \u8BF7\u6838\u5BF9\u7ED1\u5B9A\u5E76\u663E\u5F0F\u4EA4\u63A5");
  const current = inspect(cwd, w, session, reader);
  requireFlow(
    hash(w) === hash(load(cwd, slug)) && original === read(cwd, root3 + "/status.md"),
    "STALE_REQUEST \u8BCA\u65AD\u671F\u95F4\u4EFB\u52A1\u5DF2\u53D8\u5316"
  );
  if (current.pendingEvidence.length)
    issues.push("RECONCILE_REQUIRED " + current.pendingEvidence.length + " \u9879\u5F85\u6838\u5BF9\uFF0C\u8BF7\u6267\u884C task reconcile " + slug);
  for (const b of current.blockers)
    if (/WORKTREE_UNAVAILABLE|STALE_REQUEST|INVALID_STATE|REJECTED_REQUEST|STOP_PENDING|DESIGN_REVIEW_REQUIRED/.test(b))
      issues.push(b);
  if (read(cwd, ".flow-neo/runtime/archive-" + slug + ".json") !== void 0)
    issues.push("RECOVERY_REQUIRED \u5F52\u6863\u4E8B\u52A1\u5C1A\u672A\u5B8C\u6210");
  return {
    current,
    summary: valid ? "current" : "outdated",
    preview: !valid ? expected : void 0,
    backup: void 0,
    originalDigest: hash(original ?? null),
    policy: w.policy
  };
}
function scan(cwd, session, slug, revisionNumber) {
  const failed = [];
  const reader = creationReader(cwd);
  const requested = slug;
  const issues = [];
  const config = inspectConfig(cwd);
  const installations = [];
  for (const target2 of ["claude", "codex"]) {
    try {
      const entry = installation(cwd, target2, issues);
      if (entry) installations.push(entry);
    } catch (e) {
      issues.push(target2 + " \u5B89\u88C5\u4FE1\u606F\u5F02\u5E38 " + String(e));
    }
  }
  if (installations.length) {
    try {
      const runtime = read(cwd, ".flow-neo/runtime/flowneo.mjs");
      const expected = read(cwd, ".flow-neo/install/runtime.json");
      if (!expected) issues.push("\u9879\u76EE CLI \u7F3A\u5C11\u5B89\u88C5\u6458\u8981");
      if (!runtime) issues.push("\u9879\u76EE CLI \u7F3A\u5931\uFF0C\u8BF7\u6838\u5BF9\u5B89\u88C5");
      else if (expected && digest(runtime) !== expected) issues.push("\u9879\u76EE CLI \u4E0E\u5B89\u88C5\u6E05\u5355\u4E0D\u540C");
    } catch (e) {
      issues.push(String(e));
    }
  }
  let guard;
  let guardCoverage = "conflict";
  try {
    guardCoverage = coverage(cwd, session);
    const raw = session && read(cwd, guardPath(session));
    guard = raw ? JSON.parse(raw) : void 0;
    if (guard?.conflict || guard && guard.protocol !== 1) issues.push("GUARD_CONFLICT \u8BF7\u6E05\u7406\u91CD\u590D\u5165\u53E3\u5E76\u91CD\u65B0\u63A2\u6D4B");
    if (guard?.probe && guard.expires <= Date.now()) issues.push("GUARD_EXPIRED \u63A2\u6D4B\u5DF2\u8FC7\u671F");
    if (guard && !guard.version) issues.push("GUARD_VERSION \u65E7\u5165\u53E3\u7248\u672C\u672A\u77E5\uFF0C\u8BF7\u4F7F\u7528\u5F53\u524D\u7248\u672C\u91CD\u65B0\u63A2\u6D4B");
    if (guard?.version && guard.version !== version) issues.push("GUARD_VERSION \u5B9E\u9645\u5165\u53E3\u7248\u672C\u4E0E CLI \u4E0D\u4E00\u81F4");
  } catch (e) {
    issues.push("GUARD_UNAVAILABLE " + String(e));
  }
  let task;
  if (!slug && session) {
    try {
      slug = readBinding(cwd, session) ?? void 0;
    } catch (e) {
      issues.push("BINDING_CONFLICT " + String(e));
    }
  }
  if (slug) {
    try {
      if (read(cwd, ".flow-neo/runtime/archive-" + slug + ".json") !== void 0)
        issues.push("RECOVERY_REQUIRED \u8BF7\u6838\u5BF9 archive recover " + slug);
    } catch (e) {
      issues.push(String(e));
    }
    try {
      task = taskDetails(cwd, slug, session, issues, reader);
    } catch (e) {
      issues.push(String(e).startsWith("SyntaxError") ? "INVALID_STATE \u4F9D\u8D56\u8BB0\u5F55\u4E0D\u53EF\u8BFB" : String(e));
    }
  }
  let history;
  if (slug && revisionNumber !== void 0) {
    try {
      const { integrity, decisions, carriedFrom } = revision(cwd, load(cwd, slug), revisionNumber);
      history = { revision: revisionNumber, integrity, decisions, carriedFrom };
    } catch (e) {
      issues.push(String(e));
      history = { revision: revisionNumber, integrity: "invalid" };
    }
  }
  const tasks = section("TASK_LIST_INVALID", () => listTasks(cwd)) ?? [];
  const target = tasks.find((t) => t.slug === slug);
  if (target?.group === "invalid" || requested && !target) failed.push("WORKFLOW_INVALID");
  if (requested && !target) issues.push("INVALID_STATE \u6307\u5B9A\u4EFB\u52A1\u4E3B\u72B6\u6001\u4E0D\u53EF\u8BFB");
  for (const item2 of tasks) for (const error of item2.unavailable ?? []) if (!failed.includes(error)) failed.push(error);
  if (!session && !tasks.length) section("SESSION_STOP_INVALID", () => sessionStopIndex(cwd));
  for (const t of tasks) if (t.stage === "?") issues.push("INVALID_STATE " + t.slug);
  const candidates2 = [];
  let bindingStatus2 = "unbound";
  if (session) {
    let indexed = null;
    try {
      indexed = readBinding(cwd, session);
      if (!indexed && read(cwd, bindingFile(session)) !== void 0) bindingStatus2 = "invalid";
    } catch {
      bindingStatus2 = "invalid";
    }
    for (const item2 of tasks) {
      if (["legacy", "invalid", "closed"].includes(item2.group)) continue;
      try {
        const current = load(cwd, item2.slug);
        if (current.ownerSession !== session) continue;
        candidates2.push(item2.slug);
        if (item2.slug === indexed) bindingStatus2 = matches(cwd, current, session) ? "matched" : "stale";
      } catch {
        issues.push("INVALID_STATE " + item2.slug);
      }
    }
    if (indexed && bindingStatus2 === "unbound") {
      const group = tasks.find((t) => t.slug === indexed)?.group;
      bindingStatus2 = group === "legacy" || group === "invalid" ? group : "switched";
    }
    if (!indexed && bindingStatus2 !== "invalid" && candidates2.length)
      bindingStatus2 = candidates2.length > 1 ? "ambiguous" : "missing";
    if (!["unbound", "matched"].includes(bindingStatus2))
      issues.push("BINDING_CONFLICT " + bindingStatus2 + " \u8BF7\u6309\u4EFB\u52A1\u6838\u5BF9\u5E76\u5728\u72EC\u7ACB\u7EC8\u7AEF\u786E\u8BA4\u4EA4\u63A5");
  }
  const { creationHealth } = checkCreation(cwd, session, reader);
  for (const item2 of creationHealth.issues) issues.push(item2.code + " " + item2.path + " \u5F71\u54CD" + item2.impact);
  let verifiedTask;
  if (slug && !task && target && !["legacy", "invalid"].includes(target.group)) {
    verifiedTask = section("WORKFLOW_INVALID", () => {
      const w = load(cwd, slug);
      return {
        slug,
        taskId: w.taskId,
        state: w.state,
        stage: stageOf(w),
        ownerSession: w.ownerSession,
        bindingStatus: bindingStatus(cwd, w),
        viewer: !w.ownerSession ? "unbound" : !session ? "observer" : w.ownerSession === session ? "owner" : "other-session"
      };
    });
    if (verifiedTask && !failed.length) failed.push("TASK_DEPENDENCY_INVALID");
  }
  const historyAlerts = [];
  for (const archived of section("HISTORY_INVALID", () => [...pastTasks(cwd)]) ?? []) {
    const dir = ".flow-neo/runtime/exceptions/" + hash(archived.taskId);
    const count = names(cwd, dir).filter((file) => !archived.reconciled?.[file]).length;
    if (count) historyAlerts.push({ taskId: archived.taskId, target: archived.archive?.target, count, records: dir });
  }
  if (historyAlerts.length) issues.push("LATE_RESULT \u5386\u53F2\u4EFB\u52A1\u6536\u5230\u65B0\u8BC1\u636E\uFF0C\u8BF7\u67E5\u9605 historyAlerts \u5E76\u53E6\u884C\u6838\u5BF9\uFF0C\u4E0D\u6539\u52A8\u5386\u53F2");
  const unresolved = section("RESULT_INVALID", () => resultHolds(cwd)) ?? [];
  const exceptions2 = unresolved.length;
  function section(code2, fn) {
    try {
      return fn();
    } catch {
      if (!failed.includes(code2)) failed.push(code2);
      issues.push(code2 + " \u8BB0\u5F55\u4E0D\u53EF\u6838\u5B9E\uFF0C\u8BF7\u4FDD\u7559\u539F\u4EF6\u5E76\u6838\u5BF9\u539F\u5DE5\u4F5C\u533A\u4E0E\u4F1A\u8BDD");
    }
  }
  const sessionConstraints = section("SESSION_CONSTRAINT_INVALID", () => constraints(cwd, session));
  const creationRecovery = session && !failed.includes("SESSION_CONSTRAINT_INVALID") ? section("CREATION_INVALID", () => creationPreview(cwd, session, sessionConstraints, reader)) : void 0;
  const sessionStop = session ? section("SESSION_STOP_INVALID", () => stopPreview(cwd, session)) : void 0;
  const creations = section("CREATION_INVALID", () => creationInventory(cwd, reader));
  for (const item2 of creations ?? []) {
    if (item2.orphan) {
      failed.push("CREATION_INVALID");
      issues.push("RECOVERY_REQUIRED \u5B64\u7ACB\u6682\u5B58 " + item2.slug + " \u8BF7\u6838\u5BF9\u539F\u5DE5\u4F5C\u533A\u4E0E\u5907\u4EFD\uFF0C\u7981\u6B62\u8986\u76D6");
    } else if (item2.unbound) issues.push("RECOVERY_REQUIRED \u672A\u7ED1\u5B9A\u521B\u5EFA " + item2.slug + " \u8BF7\u7528\u539F\u52A8\u4F5C\u7F16\u53F7\u548C\u53C2\u6570\u91CD\u8BD5");
  }
  if (creationRecovery) issues.push("RECOVERY_REQUIRED " + creationRecovery.nextAction);
  if (!failed.length && sessionConstraints && !creationRecovery && !sessionStop)
    issues.push(
      "SESSION_CONSTRAINT \u6709\u672A\u5173\u8054\u7684\u4F1A\u8BDD\u9650\u5236\uFF0C\u5F85\u5F52\u6863\u4EFB\u52A1\u5148\u5355\u72EC\u5904\u7406\uFF0C\u6838\u5BF9\u540E\u65B0\u5EFA\u6216\u6267\u884C task reconcile-stop --session " + session
    );
  const legacyStop = session ? section("STOP_REVIEW_INVALID", () => legacyReview(cwd, session)) : void 0;
  if (legacyStop) issues.push("STOP_REVIEW_REQUIRED \u6838\u5B9E\u65E7\u8BB0\u5F55\uFF0C\u6267\u884C task reconcile-stop --session " + session);
  if (sessionStop) issues.push("STOP_PENDING \u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile-stop --session " + session);
  if (exceptions2)
    issues.push(
      "UNASSIGNED_RESULT " + exceptions2 + " \u4E2A\u56DE\u8C03\u76EE\u6807\u5F85\u6838\u5BF9\uFF0C\u8BF7\u6267\u884C task reconcile-result --record " + unresolved[0].record
    );
  const evidence = inputEvidence(cwd, session);
  const input = inputCoverage(evidence);
  if (evidence.status === "invalid") issues.push("INPUT_INVALID \u8F93\u5165\u89C2\u6D4B\u8BB0\u5F55\u635F\u574F\uFF0C\u8BF7\u6838\u5BF9\u5165\u53E3");
  return {
    protocol: 1,
    version,
    ...config,
    issues: [...new Set(issues)],
    creationRecovery,
    creations,
    creationHealth,
    verifiedTask,
    taskHealth: {
      targetBinding: task?.current.bindingStatus ?? verifiedTask?.bindingStatus ?? "unknown",
      viewerRole: task?.current.viewer ?? verifiedTask?.viewer ?? "unknown",
      sessionBinding: session ? bindingStatus2 : "unspecified",
      workflow: !target ? "missing" : target.group === "invalid" ? "invalid" : target.group === "legacy" ? "legacy" : "valid",
      binding: bindingStatus2,
      dependencies: failed.length ? "incomplete" : "available",
      writeBlocked: !!failed.length || !task?.current.canImplement
    },
    ...failed.length ? {
      partial: true,
      recovery: { writeBlocked: true, failed, nextAction: "\u8BF7\u6838\u5BF9\u539F\u5DE5\u4F5C\u533A\u548C\u4F1A\u8BDD\u9650\u5236\uFF0C\u7981\u6B62\u5220\u9664\u8BB0\u5F55" }
    } : {},
    task,
    tasks,
    installations,
    historyAlerts,
    sessionStop,
    legacyStop,
    sessionConstraints,
    unassigned: unresolved,
    inputCoverage: input,
    inputEvidence: evidence,
    inputGuidance: evidence.status !== "observed" ? "\u8F93\u5165\u89C2\u6D4B " + evidence.status + "\uFF0C\u6838\u5BF9\u7ED1\u5B9A\u540E\u8BF7\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u786E\u8BA4\u3002" : void 0,
    history,
    bindingStatus: bindingStatus2,
    candidates: candidates2,
    coverage: guardCoverage,
    guidance: !guard ? "\u672C\u4F1A\u8BDD\u5C1A\u672A\u89C2\u5BDF\u5230\u6709\u6548\u5199\u524D\u68C0\u67E5\uFF0C\u8BF7\u68C0\u67E5 Hook \u5165\u53E3\uFF0C\u9700\u8981\u65F6\u7531\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u786E\u8BA4\u3002" : void 0,
    installed: installations.filter((i) => i.complete).map((i) => i.target),
    probeTarget: session ? ".flow-neo/runtime/probe-" + hash(session) : void 0,
    guard: guard ?? "\u672A\u89C2\u5BDF\u5230\u5199\u524D\u68C0\u67E5\uFF0C\u53EA\u6709\u6D41\u7A0B\u6821\u9A8C",
    verifiedTool: guard && !guard.conflict && guard.version === version && guard.protocol === 1 && guard.expires > Date.now() ? guard.probe : void 0,
    uncovered: ["\u5916\u90E8\u7F16\u8F91\u5668", "\u672A\u4E0A\u62A5\u5DE5\u5177", "\u4EFB\u610F shell \u5185\u90E8\u6587\u4EF6\u64CD\u4F5C", "Hook \u9519\u8BEF\u548C\u8D85\u65F6"]
  };
}
function diagnose(cwd, session, slug, repair = false, revisionNumber) {
  const view = scan(cwd, session, slug, revisionNumber);
  const target = slug ?? view.task?.current.slug;
  const attempt = {};
  const prior = (currentOnly = false) => {
    if (!target || !view.task) return;
    const w = load(cwd, target);
    const record3 = priorRepair(cwd, w);
    if (record3 && (!currentOnly || !record3.completed || attempt.operationId === record3.operationId))
      return repairResult(cwd, w, record3);
  };
  const failure = (e, snapshot2 = view) => {
    let result;
    try {
      result = prior(repair);
    } catch {
      result = { status: "unknown" };
    }
    return {
      ...snapshot2,
      partial: true,
      repair: repair ? result ?? { status: "not_applied" } : void 0,
      lastRepair: repair ? void 0 : result,
      issues: [...snapshot2.issues, String(e)],
      taskHealth: { ...snapshot2.taskHealth, dependencies: "incomplete", writeBlocked: true },
      recovery: {
        failed: [...snapshot2.recovery?.failed ?? [], "SUMMARY_REPAIR_FAILED"],
        writeBlocked: true,
        nextAction: "\u8BF7\u6838\u5BF9\u4E3B\u72B6\u6001\u3001\u6458\u8981\u548C\u4FEE\u590D\u51ED\u636E\uFF0C\u7981\u6B62\u91CD\u590D\u8986\u76D6"
      }
    };
  };
  try {
    const lastRepair = prior();
    if (target && view.task) {
      const latest = load(cwd, target);
      requireFlow(
        latest.taskId === view.task.current.taskId && latest.seq === view.task.current.seq && hash(read(cwd, taskRoot(target) + "/status.md") ?? null) === view.task.originalDigest,
        "STALE_REQUEST \u6458\u8981\u6838\u9A8C\u671F\u95F4\u4EFB\u52A1\u6216\u5185\u5BB9\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u67E5\u8BE2"
      );
    }
    if (!repair) {
      if (lastRepair?.blocked) return failure("RECOVERY_REQUIRED \u6458\u8981\u4FEE\u590D\u7ED3\u679C\u672A\u660E\uFF0C\u8BF7\u6BD4\u5BF9\u5907\u4EFD");
      return { ...view, lastRepair };
    }
    requireFlow(slug && view.task && !view.partial, "INVALID_STATE \u6458\u8981\u4FEE\u590D\u9884\u68C0\u5931\u8D25");
    if (lastRepair?.blocked) return failure("RECOVERY_REQUIRED \u6458\u8981\u6216\u5907\u4EFD\u5DF2\u53D8\u5316\uFF0C\u8BF7\u6838\u5BF9\u539F\u4EF6");
    if (view.task.summary === "current") {
      if (lastRepair?.resolution === "superseded") return { ...view, repair: lastRepair };
      if (!lastRepair || lastRepair.completionRecorded)
        return { ...view, repair: { ...lastRepair, status: "unchanged", currentSummary: "current" } };
    }
    const owner = load(cwd, slug).ownerSession;
    const result = projectLock(cwd, () => {
      const fresh = scan(cwd, owner ?? session, slug);
      requireFlow(
        fresh.task?.originalDigest === view.task?.originalDigest && fresh.task?.current.taskId === view.task?.current.taskId && fresh.task?.current.seq === view.task?.current.seq,
        "STALE_REQUEST \u4FEE\u590D\u524D\u72B6\u6001\u5DF2\u53D8\u5316"
      );
      return taskLock(cwd, slug, () => repairSummary(cwd, slug, fresh, attempt));
    });
    const after = scan(cwd, session, slug);
    if ("blocked" in result && result.blocked) return failure("RECOVERY_REQUIRED \u6458\u8981\u56DE\u8BFB\u5931\u8D25\uFF0C\u8BF7\u6838\u5BF9\u4FEE\u590D\u7ED3\u679C", after);
    if (after.task?.summary !== "current" && result.status !== "committed")
      return failure("STALE_REQUEST \u6458\u8981\u56DE\u8BFB\u65F6\u73B0\u573A\u5DF2\u53D8\u5316", after);
    if (result.status === "committed") {
      if (after.task?.summary !== "current")
        return failure("STALE_REQUEST \u4FEE\u590D\u5DF2\u63D0\u4EA4\uFF0C\u4F46\u5F53\u524D\u6458\u8981\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u6838\u5BF9", after);
      after.task.backup = result.backup;
      after.task.summary = "repaired";
    }
    return { ...after, repair: result };
  } catch (e) {
    return failure(e);
  }
}

// src/lib/migrate.ts
import { randomUUID as randomUUID12 } from "node:crypto";
function migrate(cwd, slug, expected) {
  const root3 = taskRoot(slug);
  function preview() {
    requireFlow(read(cwd, root3 + "/workflow.json") === void 0, "ALREADY_MANAGED");
    const status = read(cwd, root3 + "/status.md");
    requireFlow(!managedTraces(cwd, root3), "INVALID_STATE \u4E3B\u72B6\u6001\u4E22\u5931");
    const stage = Number(status?.match(/^stage:\s*([1-5])\s*$/m)?.[1]);
    const name = status?.match(/^task:\s*(.+)$/m)?.[1]?.trim();
    requireFlow(status && name && stage, "INVALID_LEGACY");
    const snapshots = ["status.md", ...files].map((f) => [f, read(cwd, root3 + "/" + f)]);
    return { name, stage, snapshots, token: hash([slug, snapshots]) };
  }
  if (!expected) {
    const { name, stage, token } = preview();
    return { name, stage, token, next: "\u5907\u4EFD\u65E7\u5DE5\u4EF6\u5E76\u91CD\u65B0\u786E\u8BA4\u540E\u7EED\u6267\u884C\u8303\u56F4\uFF0C\u4E0D\u8FFD\u8BA4\u65E2\u6709\u6539\u52A8" };
  }
  return projectLock(
    cwd,
    () => taskLock(cwd, slug, () => {
      const { name, stage, token, snapshots } = preview();
      requireFlow(token === expected, "STALE_REQUEST \u8BF7\u91CD\u65B0\u9884\u89C8\u8FC1\u79FB");
      const w = initial(name, slug, projectId(cwd, true), null, checkedConfig(cwd), true, isSimulation(cwd));
      w.legacy = { stage, backup: "legacy/" + randomUUID12() };
      for (const [file, content] of snapshots)
        if (content !== void 0) put(cwd, root3 + "/" + w.legacy.backup + "/" + file, content);
      w.policy.policySource = "legacy";
      const draft = stage > 1 && !!snapshots[1][1];
      if (draft) w.artifacts = [files[0]];
      record(w, { actionId: randomUUID12(), fingerprint: token }, "migrate", draft ? "draft" : "exploring", "legacy");
      save(cwd, w);
      return w;
    })
  );
}

// src/cli/workflow.ts
var commands = {
  "task bind": "bind",
  "task reconcile": "reconcile",
  "task pause": "pause",
  "task resume": "resume",
  "task cancel": "cancel",
  "task start": "start",
  "task finish": "finish",
  "design submit": "submit",
  "design answer": "answer",
  "design approve": "approve",
  "design revoke": "revoke",
  "design revise": "revise",
  "review pass": "pass",
  "review return": "return",
  "archive keep": "keep",
  "archive move": "move"
};
function difference(before, after) {
  const a = before.split("\n"), b = after.split("\n");
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) out.push({ line: i + 1, before: a[i], after: b[i] });
  }
  return out;
}
async function ask(cwd, w, action, session) {
  requireFlow(process.stdin.isTTY && process.stderr.isTTY, "INTERACTIVE_REQUIRED \u8BF7\u7531\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u786E\u8BA4");
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const id = code(w);
    if (w.holds.includes("unverified-write"))
      process.stderr.write("\u8BF7\u5148\u6838\u5BF9\u5DF2\u6709\u5DEE\u5F02\u3002\u6062\u590D\u5373\u63A5\u53D7\u5F53\u524D\u57FA\u7EBF\uFF0C\u4E0D\u8FFD\u8BA4\u539F\u6709\u5199\u5165\u3002\n");
    const view = inspect(cwd, w, action === "bind" ? session : w.ownerSession);
    if (action === "bind") {
      const ready = view.bindingReadiness;
      requireFlow(
        session && ready.canBind && ready.requiresConfirmation,
        "BINDING_CONFLICT " + ready.reason + " \u5F53\u524D\u4EFB\u52A1 " + (ready.current ?? "\u65E0") + "\uFF0C\u76EE\u6807 " + w.slug + "\u3002" + view.nextAction + " \u8BF7\u91CD\u65B0\u67E5\u8BE2 task status " + w.slug + " --session SID --read-only"
      );
    }
    const configError = view.blockers.find((b) => b.startsWith("INVALID_CONFIG"));
    if (configError && requiresConfig(action)) throw Error(configError);
    if (["approve", "answer", "start"].includes(action))
      requireFlow(view.executableActions.includes(action), "APPROVAL_REQUIRED " + view.nextAction);
    process.stderr.write(json({ cwd, ...view, digest: w.design?.digest, scope: w.design?.scope }));
    if (action === "reconcile") {
      const preview = reconciliation(cwd, w);
      process.stderr.write("\u8BF7\u5148\u786E\u8BA4\u539F\u64CD\u4F5C\u5DF2\u7ECF\u505C\u6B62\uFF0C\u4E0D\u4F1A\u518D\u6B21\u5199\u5165\u3002\u82E5\u65E0\u6CD5\u786E\u8BA4\uFF0C\u8BF7\u9000\u51FA\u5E76\u4FDD\u7559\u8DEF\u5F84\u4FDD\u62A4\u3002\n");
      process.stderr.write(json(preview));
      requireFlow(
        await rl.question("\u6838\u5BF9\u73B0\u573A\u540E\u4ECD\u4FDD\u7559\u672A\u77E5\u8BB0\u5F55\uFF0C\u4E0D\u6279\u51C6\u3001\u4E0D\u542F\u52A8\u3001\u4E0D\u5F52\u6863\u3002\u8BF7\u8F93\u5165 \u6838\u5BF9 " + id + "\n") === "\u6838\u5BF9 " + id,
        "CANCELLED"
      );
      return { action, request: id, reviewDigest: preview.digest };
    }
    if (w.design && !["cancel", "revoke"].includes(action)) process.stderr.write(json(revision(cwd, w, w.revision)));
    if (action === "bind") {
      process.stderr.write(
        "\u76EE\u6807 " + w.slug + " \u539F\u5F52\u5C5E " + w.ownerSession + "\uFF0C\u4EA4\u63A5\u81F3 " + session + "\uFF08\u5F53\u524D\u4EFB\u52A1 " + (view.bindingReadiness.current ?? "\u65E0") + "\uFF09\u3002\u4EA4\u63A5\u4F1A\u5207\u6362\u7ED1\u5B9A\u5E76\u66F4\u65B0\u7F16\u53F7\uFF0C\u4E0D\u4F1A\u6279\u51C6\u6216\u5F00\u5DE5\u3002\n"
      );
      requireFlow(await rl.question("\u786E\u8BA4\u63A5\u7BA1\uFF0C\u8BF7\u8F93\u5165 \u4EA4\u63A5 " + id + "\n") === "\u4EA4\u63A5 " + id, "CANCELLED");
      return { action };
    }
    const label = {
      start: "\u5F00\u5DE5",
      answer: view.answerableQuestions.map((id2) => id2 + " \u9009 \u9009\u9879\u7F16\u53F7").join(" / ") || "\u95EE\u9898\u7F16\u53F7 \u9009 \u9009\u9879\u7F16\u53F7",
      keep: "\u4FDD\u7559",
      move: "\u5F52\u6863",
      revoke: "\u64A4\u56DE",
      cancel: "\u53D6\u6D88",
      resume: "\u6062\u590D"
    };
    const designOnly = action === "resume" && view.resumeOptions.some((o) => o.action === "design-only");
    if (action === "resume") {
      requireFlow(view.resumeOptions.length, "RECONCILE_REQUIRED " + view.nextAction);
      label.resume = view.resumeOptions.map((o) => o.action === "resume" ? "\u6062\u590D" : "\u4EC5\u6539\u65B9\u6848").join(" / ");
    }
    if (action === "approve") {
      const choices = view.openQuestions.length ? ["\u6309\u63A8\u8350\u6279\u51C6"] : ["\u6279\u51C6", "\u6309\u63A8\u8350\u6279\u51C6"];
      if (view.executableActions.includes("approve-start")) choices.push(...choices.map((c) => c + "\u5E76\u5F00\u5DE5"));
      label.approve = choices.join(" / ");
    }
    const reply = await rl.question("\u8F93\u5165\u52A8\u4F5C\uFF08" + label[action] + "\uFF09\u548C\u7A7A\u683C\u53CA\u7F16\u53F7 " + id + "\n");
    if (designOnly && reply === "\u4EC5\u6539\u65B9\u6848 " + id) return { action, request: id, designOnly: true };
    const choice = parseIntent(reply);
    requireFlow(
      choice && choice.request === id && (action !== "resume" || view.resumeOptions.some((o) => o.action === "resume")) && (action !== "approve" || !view.openQuestions.length || choice.recommend) && (choice.action === action || action === "approve" && view.executableActions.includes("approve-start") && choice.action === "approve-start"),
      "CANCELLED"
    );
    return choice;
  } finally {
    rl.close();
  }
}
async function runWorkflow(cwd, group, args2) {
  const flags = /* @__PURE__ */ new Map();
  const rest = [];
  for (let i = 0; i < args2.length; i++) {
    const arg = args2[i];
    if (!arg.startsWith("--")) {
      rest.push(arg);
      continue;
    }
    requireFlow(
      !flags.has(arg) && [
        "--record",
        "--read-only",
        "--group",
        "--limit",
        "--cursor",
        "--run-id",
        "--session",
        "--seq",
        "--id",
        "--action-id",
        "--reason",
        "--design",
        "--to",
        "--apply",
        "--revision",
        "--verify-tool",
        "--task",
        "--check-create",
        "--repair-summary"
      ].includes(arg),
      "INVALID_ARGUMENT " + arg
    );
    const value = arg === "--read-only" || arg === "--check-create" || arg === "--design" || arg === "--repair-summary" ? "true" : args2[++i];
    requireFlow(value && !value.startsWith("--"), "INVALID_ARGUMENT " + arg);
    flags.set(arg, value);
  }
  const [verb, slug] = rest;
  const session = flags.get("--session") ?? null;
  const key = group + " " + verb;
  if (flags.has("--check-create")) {
    requireFlow(
      group === "doctor" && !rest.length && [...flags.keys()].every((f) => ["--session", "--check-create"].includes(f)),
      "INVALID_ARGUMENT doctor --check-create [--session SID]"
    );
    if (session) assertSessionId(session);
    return { protocol: 1, ...checkCreation(cwd, session) };
  }
  if (key === "task recover-create") {
    requireFlow(
      rest.length === 2 && session && flags.size === 1,
      "INVALID_ARGUMENT task recover-create SLUG --session SID"
    );
    assertSessionId(session);
    requireFlow(process.stdin.isTTY && process.stderr.isTTY, "INTERACTIVE_REQUIRED \u8BF7\u7531\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6838\u5BF9");
    const preview = creationPreview(cwd, session);
    requireFlow(preview && preview.slug === slug, "RECOVERY_REQUIRED \u6CA1\u6709\u5339\u914D\u7684\u672A\u5B8C\u6210\u521B\u5EFA\uFF0C\u8BF7\u6838\u5BF9\u539F\u4EFB\u52A1\u72B6\u6001");
    process.stderr.write(json({ cwd, ...preview }));
    requireFlow(preview.recoverable, "RECOVERY_REQUIRED \u8BF7\u6838\u5BF9\u539F\u521B\u5EFA\u548C\u7ED1\u5B9A");
    const token = preview.digest.slice(0, 10).toUpperCase();
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    try {
      const reply = await rl.question("\u4EC5\u8865\u9F50\u539F\u521B\u5EFA\uFF0C\u672A\u6279\u51C6\u3001\u6062\u590D\u6216\u5F00\u5DE5\u3002\u8BF7\u8F93\u5165 \u5B8C\u6210\u521B\u5EFA " + token + "\n");
      requireFlow(reply === "\u5B8C\u6210\u521B\u5EFA " + token, "CANCELLED");
      return recoverCreation(cwd, session, slug, preview.digest);
    } finally {
      rl.close();
    }
  }
  if (key === "task reconcile-stop" || key === "task reconcile-result") {
    const stop = key === "task reconcile-stop";
    const id = flags.get(stop ? "--session" : "--record");
    requireFlow(rest.length === 1 && flags.size === 1 && id, "INVALID_ARGUMENT " + key);
    if (stop) assertSessionId(id);
    requireFlow(process.stdin.isTTY && process.stderr.isTTY, "INTERACTIVE_REQUIRED \u8BF7\u7531\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6838\u5BF9");
    const waiting = stop ? constraints(cwd, id) : void 0;
    const view = stop ? stopPreview(cwd, id) ?? waiting : resultPreview(cwd, id);
    if (stop && !view) {
      const old = legacyReview(cwd, id);
      requireFlow(old, "INVALID_ARGUMENT \u6CA1\u6709\u5F85\u6838\u5BF9\u7684\u505C\u5199");
      const token2 = old.digest.slice(0, 10).toUpperCase();
      const rl2 = createInterface({ input: process.stdin, output: process.stderr });
      try {
        process.stderr.write(json({ cwd, ...old }));
        const reply = await rl2.question(
          "\u65E7\u6838\u5BF9\u672A\u8BC1\u5B9E\u76EE\u6807\u3002\u4FDD\u7559\u5230\u672C\u4F1A\u8BDD\u8BF7\u8F93\u5165 \u4FDD\u7559\u9650\u5236 " + token2 + "\uFF0C\u786E\u8BA4\u4E0D\u518D\u9700\u8981\u8BE5\u9879\u8BF7\u8F93\u5165 \u786E\u8BA4\u672A\u547D\u4E2D " + token2 + "\u3002\u9000\u51FA\u4E0D\u53D8\u66F4\u3002\n"
        );
        requireFlow(reply === "\u4FDD\u7559\u9650\u5236 " + token2 || reply === "\u786E\u8BA4\u672A\u547D\u4E2D " + token2, "CANCELLED");
        return reviewLegacyStop(cwd, id, old.digest, reply === "\u4FDD\u7559\u9650\u5236 " + token2);
      } finally {
        rl2.close();
      }
    }
    requireFlow(view, "INVALID_ARGUMENT \u6CA1\u6709\u5F85\u6838\u5BF9\u7684\u505C\u5199");
    const token = view.digest.slice(0, 10).toUpperCase();
    const rl = createInterface({ input: process.stdin, output: process.stderr });
    try {
      process.stderr.write(json({ cwd, ...view }));
      if (waiting && view === waiting) {
        const recovery = creationPreview(cwd, id, waiting);
        if (recovery) throw Error("RECOVERY_REQUIRED " + recovery.nextAction);
        const reply2 = await rl.question(
          "\u5C1A\u672A\u5173\u8054\u4EFB\u52A1\u7684\u9650\u5236\u3002\u4FDD\u7559\u8BF7\u9000\u51FA\u3002\u4EC5\u89E3\u9664\u4E00\u9879\u8BF7\u8F93\u5165 \u89E3\u9664 " + token + " \u4E8B\u4EF6\u5E8F\u53F7\uFF08\u4ECE 1 \u5F00\u59CB\uFF09\u3002\u4E0D\u4F1A\u6062\u590D\u6216\u542F\u52A8\u4EFB\u52A1\u3002\n"
        );
        const prefix = "\u89E3\u9664 " + token + " ";
        const choice = reply2.slice(prefix.length);
        const event = waiting.events[Number(choice) - 1];
        requireFlow(reply2.startsWith(prefix) && /^[1-9]\d*$/.test(choice) && event, "CANCELLED");
        return releaseConstraint(cwd, id, waiting.digest, event.ref);
      }
      if (stop) {
        if ("dispositions" in view) {
          if (view.dispositions.some((d) => d.disposition === "unresolved"))
            throw Error("RECOVERY_REQUIRED \u8BF7\u5148\u6838\u5B9E\u5F02\u5E38\u5019\u9009\uFF0C\u6240\u6709\u9650\u5236\u5DF2\u4FDD\u7559");
          const cleanup = view.dispositions.filter((d) => d.disposition === "cleanupOnly");
          if (cleanup.length) {
            process.stderr.write("\u5DF2\u6709 " + cleanup.length + " \u9879\u5DF2\u63D0\u4EA4\u51B3\u5B9A\uFF0C\u4EC5\u6E05\u7406\u539F\u961F\u5217\uFF0C\u4E0D\u4F1A\u91CD\u65B0\u6682\u505C\u6216\u6062\u590D\u3002\n");
            if (cleanup.length === view.dispositions.length) {
              const reply3 = await rl.question("\u8BF7\u8F93\u5165 \u5B8C\u6210\u6838\u5BF9 " + token + "\uFF0C\u9000\u51FA\u4E0D\u53D8\u66F4\u3002\n");
              requireFlow(reply3 === "\u5B8C\u6210\u6838\u5BF9 " + token, "CANCELLED");
              return reconcileStop(cwd, id, view.digest, "*");
            }
          }
          if (view.dispositions.some((d) => d.disposition === "retain"))
            process.stderr.write("\u65E0\u76EE\u6807\u7684\u65E0\u53F7\u505C\u5199\u5C06\u4FDD\u7559\u4E3A\u4F1A\u8BDD\u9650\u5236\uFF0C\u4E0D\u4F1A\u89E3\u9664\u3002\n");
          if (view.dispositions.some((d) => d.disposition === "unmatched"))
            process.stderr.write("\u672A\u547D\u4E2D\u539F\u7F16\u53F7\u7684\u64CD\u4F5C\u4E0D\u4F1A\u8F6C\u6295\u3002\n");
        }
        if (waiting) process.stderr.write("\u53E6\u6709\u672A\u5173\u8054\u9650\u5236\u3002\u5B8C\u6210\u5F52\u5C5E\u6838\u5BF9\u540E\u8BF7\u518D\u6B21\u67E5\u8BE2\u3002\n");
        const reply2 = await rl.question(
          "\u6838\u5B9E\u505C\u5199\u76EE\u6807\u3002\u8F93\u5165 \u6682\u505C " + token + " \u4EFB\u52A1\u540D\uFF0C\u5168\u90E8\u6682\u505C\u8BF7\u8F93\u5165 \u6682\u505C " + token + " *\u3002\u4E0D\u4F1A\u81EA\u52A8\u6062\u590D\u3001\u6279\u51C6\u6216\u7ED1\u5B9A\u3002\n"
        );
        const prefix = "\u6682\u505C " + token + " ";
        requireFlow(reply2.startsWith(prefix), "CANCELLED");
        return reconcileStop(cwd, id, view.digest, reply2.slice(prefix.length));
      }
      const reply = await rl.question(
        "\u786E\u8BA4\u539F\u64CD\u4F5C\u5DF2\u505C\u6B62\uFF0C\u6838\u5BF9\u4EE5\u4E0A\u8DEF\u5F84\u540E\u8BF7\u8F93\u5165 \u6838\u5BF9 " + token + "\u3002\u4EC5\u89E3\u9664\u8FD9\u4EFD\u8BC1\u636E\u7684\u9650\u5236\uFF0C\u4FDD\u7559\u539F\u59CB\u5F52\u5C5E\u8BB0\u5F55\u3002\n"
      );
      requireFlow(reply === "\u6838\u5BF9 " + token, "CANCELLED");
      return reconcileResult(cwd, id, view.digest);
    } finally {
      rl.close();
    }
  }
  requireFlow(!flags.has("--record"), "INVALID_ARGUMENT --record");
  const pure = flags.has("--read-only");
  if (pure)
    requireFlow(
      key === "task status" && [...flags.keys()].every((f) => ["--session", "--read-only"].includes(f)) || (key === "design show" || key === "design diff") && [...flags.keys()].every((f) => ["--session", "--revision", "--read-only"].includes(f)),
      "INVALID_ARGUMENT --read-only"
    );
  if (key === "review inspect") {
    requireFlow(
      slug && rest.length === 2 && [...flags.keys()].every((f) => ["--limit", "--cursor", "--run-id", "--session"].includes(f)),
      "INVALID_ARGUMENT review inspect"
    );
    return reviewView(cwd, slug, session, flags);
  }
  requireFlow(
    !flags.has("--limit") && !flags.has("--cursor") && !flags.has("--run-id") && (!flags.has("--group") || key === "task list"),
    "INVALID_ARGUMENT"
  );
  if (group === "doctor") {
    requireFlow(
      !rest.length && (!flags.has("--repair-summary") || flags.has("--task") && !flags.has("--verify-tool")),
      "INVALID_ARGUMENT doctor"
    );
    if (flags.has("--revision"))
      requireFlow(
        flags.has("--task") && !flags.has("--repair-summary") && !flags.has("--verify-tool"),
        "INVALID_ARGUMENT --revision"
      );
    if (flags.has("--verify-tool")) {
      requireFlow(session && process.stdin.isTTY && process.stderr.isTTY, "INTERACTIVE_REQUIRED");
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      try {
        const tool = flags.get("--verify-tool");
        const detail = JSON.parse(read(cwd, guardPath(session)) ?? "{}");
        if (detail.conflict && (!detail.reset || detail.reset.expires <= Date.now() || detail.reset.entries.length > 1)) {
          requireFlow(await rl.question("\u8BF7\u5148\u505C\u7528\u91CD\u590D\u5165\u53E3\u3002\u5F00\u59CB\u65B0\u63A2\u6D4B\u8BF7\u8F93 \u91CD\u65B0\u63A2\u6D4B\n") === "\u91CD\u65B0\u63A2\u6D4B", "CANCELLED");
          resetProbe(cwd, session);
          process.stderr.write("\u65E7\u63A2\u6D4B\u5DF2\u5931\u6548\u3002\u8BF7\u5728\u4E24\u5206\u949F\u5185\u91CD\u65B0\u63A2\u6D4B\u5355\u4E00\u5165\u53E3\u540E\u518D\u6B21\u8FD0\u884C\u672C\u547D\u4EE4\u3002\n");
        } else {
          const answer = detail.conflict ? "\u5207\u6362\u5165\u53E3 " + tool : tool;
          requireFlow(
            await rl.question(
              "\u8BF7\u6838\u5BF9\u5165\u53E3 " + (detail.entry ?? "\u672A\u77E5") + "\u3002\u5DF2\u4EB2\u773C\u770B\u5230\u62D2\u7EDD\u63A2\u6D4B\u540E\u8F93\u5165 " + answer + "\n"
            ) === answer,
            "CANCELLED"
          );
          verifyGuard(cwd, session, tool, detail.reset?.id);
        }
      } finally {
        rl.close();
      }
    }
    return diagnose(
      cwd,
      session,
      flags.get("--task"),
      flags.has("--repair-summary"),
      flags.has("--revision") ? Number(flags.get("--revision")) : void 0
    );
  }
  requireFlow(
    !flags.has("--task") && !flags.has("--repair-summary") && !flags.has("--verify-tool"),
    "INVALID_ARGUMENT \u4EC5 doctor \u652F\u6301"
  );
  if (key === "task list") {
    const group2 = flags.get("--group");
    requireFlow(
      rest.length === 1 && (!group2 || ["active", "paused", "closed", "legacy", "invalid", "awaiting"].includes(group2)),
      "INVALID_ARGUMENT --group"
    );
    return listTasks(cwd).filter((t) => !group2 || t.group === group2);
  }
  requireFlow(slug && rest.length === 2, "\u7528\u6CD5 flowneo " + group + " <\u52A8\u4F5C> <\u4EFB\u52A1\u540D\u6216 slug> [--session ID]");
  if (key === "task new") {
    const options = [...flags].filter(([k]) => !["--design", "--session", "--action-id"].includes(k)).sort(([a], [b]) => a.localeCompare(b));
    const explicit = flags.has("--design");
    const created = create(cwd, slug, session, explicit, flags.get("--action-id"), explicit, options);
    return inspect(cwd, created, session);
  }
  if (key === "task migrate") return migrate(cwd, slug, flags.get("--apply"));
  if (key === "archive recover") return inspect(cwd, archive(cwd, slug));
  const actionId = flags.get("--action-id");
  const cliFingerprint = actionId ? hash([key, slug, [...flags].sort(([a], [b]) => a.localeCompare(b))]) : void 0;
  const w = pure ? load(cwd, slug) : taskLock(cwd, slug, () => {
    if (actionId && commands[key]) {
      for (const archived of pastTasks(cwd, slug)) {
        if (archived.log.some((e) => e.actionId === actionId)) return archived;
      }
    }
    const current = load(cwd, slug);
    if (!["task pause", "task cancel", "design revoke"].includes(key)) refresh(cwd, current);
    return current;
  });
  if (key === "task status") {
    const binding = () => session ? read(cwd, bindingFile(session)) : void 0;
    const original = pure ? binding() : void 0;
    const state = inspect(cwd, w, session);
    if (pure) {
      const after = load(cwd, slug);
      requireFlow(
        hash(w) === hash(after) && hash(state) === hash(inspect(cwd, after, session)) && original === binding(),
        "STALE_REQUEST \u8BFB\u53D6\u671F\u95F4\u4EFB\u52A1\u6216\u8BC1\u636E\u53D8\u5316"
      );
    }
    return { ...state, readOnly: pure, observedAt: (/* @__PURE__ */ new Date()).toISOString() };
  }
  const n = Number(flags.get("--revision") ?? w.revision);
  if (key === "design show" || key === "design diff") {
    const first = key === "design show" ? n : Number(flags.get("--revision") ?? w.revision - 1);
    const old = revision(cwd, w, first);
    const current = key === "design show" ? old : revision(cwd, w, w.revision);
    const state = inspect(cwd, w, session);
    if (pure) {
      const after = load(cwd, slug);
      requireFlow(
        hash(w) === hash(after) && hash(old) === hash(revision(cwd, after, first)) && (current === old || hash(current) === hash(revision(cwd, after, w.revision))) && hash(state) === hash(inspect(cwd, after, session)),
        "STALE_REQUEST \u8BFB\u53D6\u671F\u95F4\u4EFB\u52A1\u6216\u8BC1\u636E\u53D8\u5316"
      );
    }
    if (key === "design show") return { ...old, current: state };
    return {
      from: old.revision,
      to: current.revision,
      need: difference(old.need, current.need),
      plan: difference(old.plan ?? "", current.plan ?? ""),
      decisions: { old: old.decisions, current: current.decisions },
      integrity: { old: old.integrity, current: current.integrity },
      carriedFrom: { old: old.carriedFrom, current: current.carriedFrom },
      old: old.manifest,
      current: current.manifest,
      ...pure ? { status: state } : {}
    };
  }
  let action = commands[key];
  requireFlow(action, "INVALID_ACTION " + key);
  if (action === "return" || action === "revise") {
    const target = flags.get("--to") ?? (action === "return" ? "3" : "2");
    requireFlow(target === "1" || target === "2" || target === "3" && action === "return", "INVALID_TARGET");
    action = target === "1" ? "rescope" : target === "2" ? "revise" : "return";
  }
  if (!flags.has("--action-id") && action !== "reconcile")
    requireFlow(actions(w).includes(action), "INVALID_TRANSITION " + w.state);
  if (actionId && (action !== "bind" || w.ownerSession !== session || matches(cwd, w, session))) {
    if (w.state === "cancelled" && action === "reconcile") {
      requireFlow(!w.log.some((e) => e.actionId === actionId), "ACTION_CONFLICT");
      const saved = read(cwd, receiptDir(w) + "/" + hash(actionId) + ".json");
      if (saved) {
        const receipt2 = JSON.parse(saved);
        requireFlow(
          receipt2.taskId === w.taskId && receipt2.actionId === actionId && receipt2.command === cliFingerprint,
          "ACTION_CONFLICT"
        );
        return inspect(cwd, w, session);
      }
    }
    const events = w.log.filter((e) => e.actionId === actionId);
    if (events.length && events[0].cliFingerprint) {
      requireFlow(events[0].cliFingerprint === cliFingerprint, "ACTION_CONFLICT");
      return inspect(cwd, { ...w, replay: { firstSeq: events[0].seq, lastSeq: events.at(-1).seq } }, session);
    }
  }
  const interactive = ["start", "answer", "approve", "revoke", "cancel", "resume", "keep", "move", "reconcile"].includes(action) || action === "bind" && !!w.ownerSession && !matches(cwd, w, session);
  const expectedHandoff = interactive && action === "bind" && session ? handoffDigest(cwd, w, session) : void 0;
  const intent = interactive ? await ask(cwd, w, action, session) : { action, reason: flags.get("--reason") };
  const c = command(w, intent, interactive ? { source: "local_interactive", ref: randomUUID13() } : void 0);
  c.session = session;
  if (flags.has("--action-id") && !flags.has("--seq")) c.implicitSeq = true;
  if (flags.has("--seq")) c.expected = Number(flags.get("--seq"));
  if (flags.has("--id")) c.taskId = flags.get("--id");
  if (actionId) {
    c.actionId = actionId;
    c.cliFingerprint = cliFingerprint;
  }
  if (interactive && c.request && c.taskId === w.taskId && c.expected === w.seq && !w.log.some((e) => e.actionId === c.actionId) && w.state !== "cancelled")
    c.reservation = reserve(cwd, w, c, c.actionId);
  return inspect(cwd, execute(cwd, slug, c, expectedHandoff), session);
}

// src/cli/main.ts
import { fileURLToPath } from "node:url";

// src/lib/lint.ts
import { existsSync as existsSync6, readdirSync as readdirSync5, readFileSync as readFileSync4 } from "node:fs";
import { join as join12 } from "node:path";

// src/lib/tokens.ts
var CJK_RE = /[一-鿿　-〿＀-￯]/g;
function estimateTokens(text) {
  const cjk = (text.match(CJK_RE) ?? []).length;
  return Math.ceil(cjk + (text.length - cjk) / 4);
}

// src/lib/lint.ts
var ROUTER_TOKEN_LIMIT = 1500;
var NAME_RE = /^flowneo-[a-z0-9-]+$/;
var DESC_MIN = 20;
function lintAgentsSync(agentsFile, routerFile) {
  if (!existsSync6(agentsFile)) return [`\u7F3A\u5931 ${agentsFile}`];
  if (!existsSync6(routerFile)) return [];
  const stripped = readFileSync4(agentsFile, "utf8").trim().replace(/^<!-- FLOWNEO:BEGIN -->/, "").replace(/<!-- FLOWNEO:END -->$/, "").trim();
  if (stripped !== readFileSync4(routerFile, "utf8").trim()) {
    return ["AGENTS-flowneo.md \u4E0E router.md \u4E0D\u540C\u6B65\uFF08Codex \u7AEF\u8BDD\u672F\u6F02\u79FB\uFF09"];
  }
  return [];
}
var MANIFEST_URI_FILES = ["package.json", ".claude-plugin/plugin.json", ".codex-plugin/plugin.json"];
var URI_FIELDS = [
  ["homepage", (m) => m.homepage],
  ["repository", (m) => typeof m.repository === "string" ? m.repository : m.repository?.url]
];
function normalizeRepoUri(uri) {
  return uri.replace(/^git\+/, "").replace(/\.git$/, "").replace(/\/+$/, "");
}
function lintManifestUris(root3) {
  const errors = [];
  const baseline = /* @__PURE__ */ new Map();
  for (const rel of MANIFEST_URI_FILES) {
    const file = join12(root3, rel);
    if (!existsSync6(file)) {
      errors.push(`manifest ${rel} \u7F3A\u5931`);
      continue;
    }
    let manifest2;
    try {
      manifest2 = JSON.parse(readFileSync4(file, "utf8"));
    } catch {
      errors.push(`manifest ${rel} JSON \u89E3\u6790\u5931\u8D25`);
      continue;
    }
    let hit = false;
    for (const [field, pick] of URI_FIELDS) {
      const raw = pick(manifest2);
      if (!raw) continue;
      hit = true;
      const value = normalizeRepoUri(raw);
      const base = baseline.get(field);
      if (base === void 0) baseline.set(field, value);
      else if (base !== value) {
        errors.push(`manifest URI \u6F02\u79FB\uFF1A${rel} ${field} \u671F\u671B ${base} \u5B9E\u5F97 ${value}`);
      }
    }
    if (!hit) errors.push(`manifest ${rel} \u65E0\u4EFB\u4F55 URI \u5B57\u6BB5\uFF08homepage/repository \u5747\u7F3A\uFF09`);
  }
  return errors;
}
function lintAll(skillsDir, agentsFile, routerLimit = ROUTER_TOKEN_LIMIT) {
  const errors = [];
  const routerFile = join12(skillsDir, "_router/router.md");
  if (!existsSync6(routerFile)) {
    errors.push(`\u7F3A\u5931 ${routerFile}`);
  } else {
    const tokens = estimateTokens(readFileSync4(routerFile, "utf8"));
    if (tokens > routerLimit) {
      errors.push(`router.md \u4F30\u7B97 ${tokens} tokens\uFF0C\u8D85\u9650 ${routerLimit}`);
    }
  }
  if (agentsFile) errors.push(...lintAgentsSync(agentsFile, routerFile));
  if (!existsSync6(skillsDir)) return errors;
  for (const entry of readdirSync5(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const file = join12(skillsDir, entry.name, "SKILL.md");
    if (!existsSync6(file)) {
      errors.push(`${entry.name}/ \u7F3A\u5C11 SKILL.md`);
      continue;
    }
    const text = readFileSync4(file, "utf8");
    const name = text.match(/^name:\s*(\S+)\s*$/m)?.[1];
    const desc = text.match(/^description:\s*(.+)$/m)?.[1]?.trim();
    if (entry.name === "02-design-plan" && /^## 确认记录\s*$/m.test(text)) {
      errors.push("\u8BBE\u8BA1\u6A21\u677F\u4E0D\u80FD\u5305\u542B\u9884\u586B\u786E\u8BA4\u8BB0\u5F55");
    }
    if (/(?:先更新 status\.md|status\.md 已更新至 stage|直接修改 workflow\.json)/.test(text)) {
      errors.push(entry.name + " \u8BF7\u4F7F\u7528\u5DE5\u4F5C\u6D41\u547D\u4EE4\u63A8\u8FDB\u9636\u6BB5");
    }
    if (!name || !NAME_RE.test(name)) {
      errors.push(`${entry.name}: name \u65E0\u6548\uFF08\u9700 flowneo- \u524D\u7F00\uFF0C\u5C0F\u5199\u8FDE\u5B57\u7B26\uFF09`);
    }
    if (!desc || desc.length < DESC_MIN) {
      errors.push(`${entry.name}: description \u7F3A\u5931\u6216\u5C11\u4E8E ${DESC_MIN} \u5B57\u7B26`);
    }
  }
  return errors;
}

// src/cli/main.ts
var command2 = process.argv[2];
var args = process.argv.slice(3);
var pluginRoot = fileURLToPath(new URL("../", import.meta.url));
function parseOpts() {
  const targets2 = new Set(args.filter((arg) => ["--claude", "--codex", "--all"].includes(arg)));
  const unknown = args.find((arg) => !targets2.has(arg) && arg !== "--project");
  if (unknown !== void 0) throw new Error(`\u4E0D\u652F\u6301\u53C2\u6570 ${JSON.stringify(unknown)}\uFF0C\u4EC5\u652F\u6301\u9879\u76EE\u7EA7 --project \u5B89\u88C5\u4E0E\u5378\u8F7D`);
  if (targets2.size > 1) throw new Error("\u8BF7\u53EA\u9009\u62E9 --claude\u3001--codex\u3001--all \u4E4B\u4E00");
  const target = targets2.has("--claude") ? "claude" : targets2.has("--codex") ? "codex" : "all";
  return { target, scope: "project" };
}
if (["task", "design", "review", "archive", "doctor"].includes(command2)) {
  try {
    const result = await runWorkflow(process.cwd(), command2, args);
    console.log(JSON.stringify(result, null, 2));
    if (command2 === "doctor" && ("partial" in result && result.partial || args.includes("--check-create") && "creationHealth" in result && result.creationHealth.blocked)) {
      process.exitCode = 1;
      if (args.includes("--repair-summary")) console.error("INVALID_STATE \u8BF7\u6838\u5BF9\u8BCA\u65AD\u4E2D\u7684 repair \u548C issues");
    }
  } catch (e) {
    console.error(
      JSON.stringify({
        error: e instanceof SyntaxError ? "INVALID_STATE \u4F9D\u8D56\u8BB0\u5F55\u4E0D\u53EF\u8BFB\uFF0C\u8BF7\u6267\u884C doctor --check-create" : e instanceof Error ? e.message : String(e)
      })
    );
    process.exitCode = 1;
  }
} else if (command2 === "lint") {
  const errors = [
    ...lintAll(
      fileURLToPath(new URL("../skills/", import.meta.url)),
      fileURLToPath(new URL("../AGENTS-flowneo.md", import.meta.url)),
      readConfig(process.cwd()).lint.routerLimit
    ),
    ...lintManifestUris(pluginRoot)
  ];
  if (errors.length > 0) {
    console.error("flowneo lint \u5931\u8D25\uFF1A\n" + errors.map((e) => ` - ${e}`).join("\n"));
    process.exit(1);
  }
  console.log("flowneo lint \u901A\u8FC7");
} else if (command2 === "init" || command2 === "remove") {
  try {
    const opts = parseOpts();
    const done2 = command2 === "init" ? init(opts, process.cwd(), pluginRoot) : remove(opts, process.cwd());
    console.log(`flowneo ${command2} \u5B8C\u6210\uFF08target=${opts.target}\uFF0Cscope=${opts.scope}\uFF09`);
    for (const d of done2) console.log(` - ${d}`);
  } catch (error) {
    console.error(`flowneo ${command2} \u5931\u8D25\uFF0C${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
} else {
  console.error(
    "\u7528\u6CD5\uFF1Aflowneo <lint | init | remove | task | design | review | archive | doctor> [--claude|--codex|--all] [--project]"
  );
  console.error("  review inspect SLUG --session SID [--run-id ID] [--limit 1..500] [--cursor TOKEN] \u53EA\u8BFB\u6838\u9A8C\u9001\u5BA1\u53D8\u66F4");
  console.error("  task list          [--group active|paused|awaiting|closed|legacy|invalid]");
  console.error(
    "  doctor             --session ID \u6216 --task SLUG [--revision N] \u68C0\u67E5\u5165\u53E3\u3001\u4EFB\u52A1\u4E0E\u5386\u53F2\uFF0C--repair-summary \u4FEE\u590D\u6458\u8981"
  );
  console.error("  task reconcile     \u5728\u72EC\u7ACB\u7EC8\u7AEF\u6838\u5BF9\u672A\u95ED\u5408\u7684\u6587\u4EF6\u8C03\u7528\u548C\u4EA4\u4ED8\u5F02\u5E38");
  console.error("  task reconcile-stop --session SID  \u6216  task reconcile-result --record ID  \u72EC\u7ACB\u7EC8\u7AEF\u6838\u5BF9");
  console.error("  design show|diff SLUG --read-only [--revision N]  \u4E0D\u5237\u65B0\u5DE5\u4F5C\u6D41");
  console.error("  lint               \u6821\u9A8C\u6280\u80FD\u3001Router \u4E0E AGENTS \u540C\u6B65");
  console.error("  init               \u5B89\u88C5 FlowNeo \u5230\u5F53\u524D\u9879\u76EE\uFF08\u9ED8\u8BA4 --all --project\uFF09");
  console.error("  remove             \u4ECE\u5F53\u524D\u9879\u76EE\u5B89\u5168\u5378\u8F7D\uFF08\u4FDD\u7559\u7528\u6237\u81EA\u6709\u6280\u80FD/hooks/AGENTS \u5185\u5BB9\uFF09");
  process.exit(1);
}
