// src/hooks/pre-tool-use.ts
import { readFileSync as readFileSync3 } from "node:fs";
import { fileURLToPath } from "node:url";

// package.json
var version = "0.9.10";

// src/lib/guard.ts
import { join as join6 } from "node:path";
import { existsSync as existsSync4 } from "node:fs";

// src/lib/design.ts
import { existsSync as existsSync3, realpathSync as realpathSync4, renameSync as renameSync3, readdirSync as readdirSync3, lstatSync as lstatSync3, readFileSync as readFileSync2, rmSync as rmSync7 } from "node:fs";
import { join as join5, relative, resolve as resolve2, sep, isAbsolute } from "node:path";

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
import { randomUUID as randomUUID4 } from "node:crypto";
import { existsSync as existsSync2, mkdirSync as mkdirSync4, readdirSync as readdirSync2, rmSync as rmSync6, writeFileSync as writeFileSync3, renameSync as renameSync2 } from "node:fs";
import { join as join4, resolve } from "node:path";

// src/lib/tasks.ts
import { existsSync, mkdirSync as mkdirSync2, readdirSync, rmSync as rmSync4, lstatSync as lstatSync2, utimesSync, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join3 } from "node:path";

// src/lib/session-constraints.ts
import { realpathSync, rmSync as rmSync2 } from "node:fs";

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
  delete w.attempt;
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
function invalidate(w, op, stage, reason2, evidence) {
  const revokedDecisionId = w.decision?.decisionId;
  w.requestId = requestCode();
  if (w.design) w.prior = w.design;
  delete w.design;
  delete w.decision;
  delete w.execution;
  w.checks = {};
  w.artifacts = w.artifacts.slice(0, stage - 1);
  if (stage === 2 || w.designReview) w.policy.designMode = "required";
  record(w, op, "invalidate", stage === 1 ? "exploring" : "draft", reason2, evidence);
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

// src/lib/session-constraints.ts
var root = (sid) => ".flow-neo/runtime/constraints/" + hash(sid);
var workspace = (cwd) => hash(realpathSync(cwd));
var receipt = (sid, ref) => root(sid) + "/receipts/" + ref + ".json";
function identity(cwd) {
  return read(cwd, ".flow-neo/runtime/project-id") === void 0 ? void 0 : projectId(cwd);
}
function constraintOutcome(cwd, sid, ref) {
  const raw = read(cwd, receipt(sid, ref));
  if (raw === void 0) return false;
  const item2 = JSON.parse(raw);
  requireFlow(
    item2?.event?.ref === ref && item2.event.session === hash(sid) && item2.event.workspace === workspace(cwd) && (item2.event.project === void 0 || item2.event.project === identity(cwd)) && (item2.source === "local_interactive" ? /^[a-f0-9]{64}$/.test(item2.digest) : item2.taskId && item2.project === identity(cwd) && item2.creation && Number.isSafeInteger(item2.epoch)),
    "INVALID_STATE \u9650\u5236\u5904\u7406\u51ED\u636E\u5F02\u5E38"
  );
  return item2.source === "local_interactive" ? "SESSION_CONSTRAINT_RELEASED" : "SESSION_CONSTRAINT_INHERITED";
}
function constraints(cwd, sid) {
  if (!sid) return;
  const files2 = names(cwd, root(sid) + "/pending").filter((n) => n.endsWith(".json"));
  if (!files2.length) return;
  const project = identity(cwd), base = workspace(cwd);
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

// src/lib/claims.ts
import { realpathSync as realpathSync2, rmSync as rmSync3 } from "node:fs";
import { join as join2 } from "node:path";
var stopDir = (w) => ".flow-neo/runtime/stops/" + w.taskId;
var pendingDir = ".flow-neo/runtime/session-stops";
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
  const index2 = /* @__PURE__ */ new Map();
  for (const event of sessionEntries(cwd)) {
    const keys = [
      "sid:" + event.session,
      ...event.candidates.map((c) => "task:" + c.taskId),
      ...event.invalid.map((s) => "invalid:" + s)
    ];
    if (!event.targetDigest) keys.push("owner:" + event.session);
    for (const k of keys) {
      const items = index2.get(k) ?? [];
      items.push(event);
      index2.set(k, items);
    }
  }
  return index2;
}
function relevant(index2, sid, w) {
  if (!w) return sid ? index2.get("sid:" + hash(sid)) ?? [] : [];
  return [
    ...sid ? index2.get("owner:" + hash(sid)) ?? [] : [],
    ...index2.get("task:" + w.taskId) ?? [],
    ...index2.get("invalid:" + w.slug) ?? []
  ];
}
function sessionPending(cwd, sid, w) {
  return relevant(sessionStopIndex(cwd), sid, w).length > 0;
}
function stops(cwd, w) {
  return names(cwd, stopDir(w)).filter((f) => f.endsWith(".json"));
}
function stopping(cwd, w, index2) {
  return stops(cwd, w).length > 0 || relevant(index2 ?? sessionStopIndex(cwd), w.ownerSession, w).length > 0;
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
    for (const { path: path2 } of entries) rmSync3(join2(cwd, path2), { force: true });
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
  const pending = pendingEvidence(cwd, w);
  const paths = pending.flatMap((p) => p.paths);
  let unknown = false;
  let released = false;
  if (protectedStage(w) && w.holds.length === 1 && w.holds[0] === "paused" && !pending.length) {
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
  if (pending.some((p) => !p.paths.length)) {
    const scope = (w.design ?? w.prior)?.scope;
    if (scope?.length) paths.push(...scope);
    else unknown = true;
  }
  return { paths: [...new Set(paths)], pending: pending.length, unknown };
}
function occupation(cwd, w, ranges = w.design?.scope ?? [], acquiring = true) {
  if (!ranges.length) return;
  let unknown;
  for (const slug of workflowDirectories(cwd, ".flow-neo/tasks")) {
    if (slug === w.slug) continue;
    try {
      const other = load(cwd, slug);
      const { paths, pending, unknown: incomplete } = claims(cwd, other);
      const overlap = paths.filter((p) => overlaps(ranges, [p]));
      if (overlap.length)
        return {
          slug,
          paths: overlap,
          reason: pending ? "\u5F85\u6838\u5BF9\u5199\u5165" : "\u4EFB\u52A1\u5C1A\u672A\u8BA9\u51FA\u8303\u56F4",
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
function managedTraces(cwd, root2) {
  return ["revisions", "runs", "observations", "legacy"].some((name) => existsSync(join3(cwd, root2, name))) || !!readProjectFile(cwd, root2.replace(/\/$/, "") + "/status.md")?.toString().includes(" \xB7 seq ");
}
function touchBinding(cwd, w, sid) {
  if (!sid || !matches(cwd, w, sid)) return;
  const path2 = join3(cwd, bindingFile(sid));
  const stat = lstatSync2(path2, { throwIfNoEntry: false });
  if (stat?.isFile() && Date.now() - stat.mtimeMs >= 6e4) utimesSync(path2, /* @__PURE__ */ new Date(), /* @__PURE__ */ new Date());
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

// src/lib/creation-recovery.ts
import { mkdirSync as mkdirSync3, realpathSync as realpathSync3, rmSync as rmSync5 } from "node:fs";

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

// src/lib/creation-recovery.ts
var path = (sid) => ".flow-neo/runtime/creating/" + hash(sid) + ".json";
var location = (cwd) => hash(realpathSync3(cwd));
var reservations = ".flow-neo/runtime/creation-actions";
var actionPath = (id) => reservations + "/" + hash(id) + ".json";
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
function pendingUnbound(cwd, w) {
  return !w.ownerSession && w.state === "exploring" && read(cwd, actionPath(w.log[0].actionId)) !== void 0;
}
function bySession(cwd, sid, reader) {
  const matches2 = reservedCreations(cwd, reader).filter((e) => e.w.ownerSession === sid);
  requireFlow(matches2.length <= 1, "ACTION_CONFLICT \u540C\u4F1A\u8BDD\u6709\u591A\u6B21\u672A\u5B8C\u6210\u521B\u5EFA");
  return matches2[0];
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

// src/lib/recovery-options.ts
import { randomUUID as randomUUID3 } from "node:crypto";
function nextReason(w) {
  return w.holds.includes("unverified-write") ? "unverified-write" : w.holds.find((h) => h !== "paused" && h !== "handoff") ?? (w.holds.includes("handoff") ? "handoff" : w.holds[0]);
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
    record(w, { actionId: randomUUID3(), fingerprint: signature() }, "checkpoint", w.state, "\u73B0\u573A\u6216\u6838\u5BF9\u5BF9\u8C61\u5DF2\u53D8\u5316");
  w.pause = {
    id: requestCode(),
    at: (/* @__PURE__ */ new Date()).toISOString(),
    reason: nextReason(w),
    signature: signature(),
    ...context
  };
}

// src/lib/workflow-store.ts
var taskRoot = (slug) => ".flow-neo/tasks/" + safeName(slug);
var json = (x) => JSON.stringify(x, null, 2) + "\n";
var hash = (x) => digest(JSON.stringify(x));
function put(cwd, path2, data) {
  readProjectFile(cwd, path2);
  replaceFile(join4(cwd, path2), Buffer.from(data), 384);
}
function read(cwd, path2) {
  return readProjectFile(cwd, path2)?.toString("utf8");
}
function names(cwd, relative2) {
  read(cwd, relative2 + "/.flowneo-check");
  const path2 = join4(cwd, relative2);
  return existsSync2(path2) ? readdirSync2(path2).sort() : [];
}
function workflowDirectories(cwd, relative2) {
  read(cwd, relative2 + "/.flowneo-check");
  const path2 = join4(cwd, relative2);
  return existsSync2(path2) ? readdirSync2(path2, { withFileTypes: true }).filter((e) => !e.isFile()).map((e) => e.name).sort() : [];
}
function lock(cwd, name, run) {
  const rel = ".flow-neo/runtime/" + name + ".lock";
  const path2 = join4(cwd, rel);
  const body = json({ pid: process.pid, id: randomUUID4() });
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
            renameSync2(path2, path2 + "." + randomUUID4() + ".stale");
          } catch (e) {
            if (e.code !== "ENOENT") throw e;
          }
          continue;
        }
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      continue;
    }
    mkdirSync4(join4(cwd, ".flow-neo/runtime"), { recursive: true });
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
    if (read(cwd, rel) === body) rmSync6(path2);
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
function projectId(cwd, create = false) {
  const rel = ".flow-neo/runtime/project-id";
  const id = read(cwd, rel);
  if (!id && create && id === void 0) {
    const value = randomUUID4();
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
function load(cwd, slug, root2 = taskRoot(slug)) {
  const raw = read(cwd, root2 + "/workflow.json");
  if (raw === void 0)
    throw Error((managedTraces(cwd, root2) ? "INVALID_STATE \u4E3B\u72B6\u6001\u4E22\u5931 " : "MIGRATION_REQUIRED ") + slug);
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
function save(cwd, w, root2 = taskRoot(w.slug)) {
  put(cwd, root2 + "/workflow.json", json({ ...w, attempt: void 0 }));
  put(cwd, root2 + "/status.md", summary(w));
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
    const canonical = (s) => s.replace(/^\/(tmp|var)(?=\/)/, (prefix) => realpathSync4(prefix));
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
    path2 = join5(path2, item2);
    const st = lstatSync3(path2, { throwIfNoEntry: false });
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
  const st = lstatSync3(join5(cwd, s), { throwIfNoEntry: false });
  requireFlow(!st || st.isDirectory() === s.endsWith("/"), "OUT_OF_SCOPE \u6587\u4EF6\u6216\u76EE\u5F55\u4E0D\u5339\u914D");
}
function tree(cwd, scope) {
  const out = /* @__PURE__ */ Object.create(null);
  function collect(s) {
    validateScope(cwd, s);
    if (!existsSync3(join5(cwd, s))) return;
    if (s.endsWith("/")) {
      for (const f of readdirSync3(join5(cwd, s), { withFileTypes: true }).sort(
        (a, b) => a.name.localeCompare(b.name)
      )) {
        collect(s + f.name + (f.isDirectory() ? "/" : ""));
      }
    } else out[s] = digest(readFileSync2(join5(cwd, s)));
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
function identity2(w, d, revision, inputDigest, designDigest) {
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
    requireFlow(original && digest(original) === expected, "INVALID_STATE \u7F3A\u5C11\u6216\u635F\u574F\u7684\u8BBE\u8BA1\u5FEB\u7167 " + files[n]);
    if (current !== original) return n ? 2 : 1;
  }
  let frozen;
  try {
    frozen = JSON.parse(read(cwd, dir + "/manifest.json") ?? "null");
  } catch {
    throw Error("INVALID_STATE \u8BBE\u8BA1\u6E05\u5355\u65E0\u6CD5\u89E3\u6790");
  }
  if (!frozen || frozen.digest !== d.digest || !!w.log[d.submittedSeq - 1]?.snapshotDigest && hash(frozen) !== w.log[d.submittedSeq - 1].snapshotDigest || d.revision !== w.revision || [d, frozen].some((m) => identity2(w, m, m.revision, m.inputDigest, m.designDigest) !== d.digest) || w.decision && w.decision.approvedDigest !== approvalHash(d))
    throw Error("INVALID_STATE \u8BBE\u8BA1\u6E05\u5355\u6216\u6279\u51C6\u4F9D\u636E\u4E0D\u7B26");
  return null;
}

// src/lib/observations.ts
import { randomUUID as randomUUID5 } from "node:crypto";
var index = (sid, id) => ".flow-neo/runtime/calls/" + hash([sid, id]) + ".json";
var unmatchedPath = (sid, id) => ".flow-neo/runtime/unassigned/" + hash([sid, id]) + ".json";
var alreadyUnassigned = (cwd, sid, id) => read(cwd, unmatchedPath(sid, id)) !== void 0;
var directory = (w) => taskRoot(w.slug) + "/observations/";
var exceptions = (taskId) => ".flow-neo/runtime/exceptions/" + hash(taskId);
var item = (cwd, path2) => {
  const raw = read(cwd, path2);
  return raw === void 0 ? void 0 : JSON.parse(raw);
};
function observation(w, sid, input, op, id, event) {
  return {
    id,
    taskId: w.taskId,
    revision: w.revision,
    requestId: w.design?.requestId,
    runId: w.execution?.runId,
    seq: w.seq,
    bindingEpoch: w.bindingEpoch,
    session: hash(sid),
    tool: input.tool_name ?? "?",
    event,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    kind: op.kind,
    paths: op.paths
  };
}
function register(cwd, w, sid, input, op, reason2) {
  const id = hash(input.tool_use_id || randomUUID5());
  const path2 = directory(w) + id + ".pre.json";
  const pointer = index(sid, id);
  if (read(cwd, pointer) !== void 0 || read(cwd, path2) !== void 0 || read(cwd, directory(w) + id + ".post.json") !== void 0 || input.tool_use_id && (alreadyUnassigned(cwd, sid, id) || locate(cwd, sid, id))) {
    return reason2 ?? "DUPLICATE_TOOL_CALL \u5DF2\u767B\u8BB0\u7684\u5DE5\u5177\u8C03\u7528\u4E0D\u80FD\u91CD\u7528";
  }
  const owner = {
    taskId: w.taskId,
    slug: w.slug,
    id,
    runId: w.execution?.runId,
    bindingEpoch: w.bindingEpoch
  };
  put(
    cwd,
    path2,
    json({
      ...observation(w, sid, input, op, id, reason2 ? "denied" : "allowed"),
      reason: reason2?.split(" ")[1]
    })
  );
  put(cwd, pointer, json(owner));
  return reason2;
}
function locate(cwd, sid, id) {
  const raw = read(cwd, index(sid, id));
  const owner = raw ? JSON.parse(raw) : void 0;
  if (owner) {
    requireFlow(owner.id === id, "INVALID_STATE \u8C03\u7528\u7D22\u5F15");
    const root2 = taskRoot(owner.slug);
    const state = read(cwd, root2 + "/workflow.json");
    if (state && JSON.parse(state).taskId === owner.taskId) return { root: root2, owner };
  }
  const matches2 = [];
  for (const area of ["tasks", "history"]) {
    for (const slug of workflowDirectories(cwd, ".flow-neo/" + area)) {
      const root2 = ".flow-neo/" + area + "/" + slug;
      try {
        const pre = item(cwd, root2 + "/observations/" + id + ".pre.json");
        if (!pre || pre.id !== id || pre.session && pre.session !== hash(sid)) continue;
        const w = JSON.parse(read(cwd, root2 + "/workflow.json") ?? "null");
        if (!w || w.taskId !== pre.taskId || owner && owner.taskId !== w.taskId) continue;
        if (!pre.session && w.ownerSession !== sid) continue;
        matches2.push({
          root: root2,
          owner: { slug: w.slug, taskId: w.taskId, id, runId: pre.runId, bindingEpoch: pre.bindingEpoch }
        });
      } catch {
        continue;
      }
    }
  }
  if (matches2.length === 1) return matches2[0];
  if (matches2.length || owner) throw Error("RECOVERY_REQUIRED \u8C03\u7528\u5F52\u5C5E\u65E0\u6CD5\u786E\u8BA4");
}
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
  function add(id, reason2, paths, data, source) {
    const fingerprint = hash(data);
    if (!resolved.has(fingerprint) && w.reconciled?.[id] !== fingerprint)
      list.push({ id, reason: reason2, paths, fingerprint, runId: source?.runId, revision: source?.revision });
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

// src/lib/input-receipts.ts
import { randomUUID as randomUUID6 } from "node:crypto";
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

// src/lib/engine.ts
import { randomUUID as randomUUID7 } from "node:crypto";

// src/lib/approval.ts
var code = operationCode;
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

// src/lib/engine.ts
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
function rememberRun(cwd, w) {
  try {
    closeBatch(cwd, w);
  } catch {
    w.legacyGap = "INCOMPLETE_BASELINE \u6279\u6B21\u7ED3\u675F\u65F6\u65E0\u6CD5\u6838\u5BF9\u73B0\u573A";
  }
}
function refresh(cwd, w) {
  if (awaitingCreation(cwd, w)) return;
  if (rejected(cwd, w, code(w)) && !sessionStopIndex(cwd).has("invalid:" + w.slug)) refreshRejected(cwd, w);
  if (done(w)) return;
  const seq = w.seq;
  if (w.stopLevel === "design" && !w.designReview) {
    const ref = randomUUID7();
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
    invalidate(w, { actionId: randomUUID7(), fingerprint: "drift" }, stage, "\u9700\u6C42\u3001\u65B9\u6848\u6216\u5FEB\u7167\u5DF2\u53D8\u66F4");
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
        { actionId: randomUUID7(), fingerprint: "external-drift" },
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
  const root2 = process.env.CLAUDE_PLUGIN_ROOT ?? process.env.PLUGIN_ROOT;
  const prefix = root2 && !/[$\x60"\\]/.test(root2) ? 'node "' + join6(root2, "dist/cli.js") + '" ' : "";
  const cli = ["node .flow-neo/runtime/flowneo.mjs ", "flowneo ", ...prefix ? [prefix] : []].find(
    (p) => command.startsWith(p)
  );
  if (cli) {
    const rest = command.slice(cli.length).replace(/^task new (?:"[\p{L}\p{N} _./:-]+"|'[\p{L}\p{N} _./:-]+')(?= |$)/u, "task new NAME");
    return /^(?:task|design|review|archive|doctor)(?: [\p{L}\p{N}_.:/-]+)*$/u.test(rest) && !rest.includes(" --verify-tool ") && !rest.includes(" --repair-summary") && !/^(?:task (?:start|cancel|resume|reconcile|recover-create)|design (?:approve|answer|revoke)|archive (?:move|keep))\b/.test(
      rest
    );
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
  if (writeTools.has(name)) {
    const paths2 = ["file_path", "filePath", "notebook_path"].filter((k) => Object.hasOwn(args, k)).map((k) => projectPath(cwd, args[k], true));
    requireFlow(paths2.length && new Set(paths2).size === 1, "INPUT_PATH_CONFLICT \u6587\u4EF6\u76EE\u6807\u4E0D\u4E00\u81F4\u6216\u7F3A\u5931");
    return { kind: "write", paths: [paths2[0]] };
  }
  if (name !== "apply_patch") return { kind: "unknown", paths: [] };
  const bodies = ["command", "patch"].filter((k) => Object.hasOwn(args, k)).map((k) => {
    const value = args[k];
    requireFlow(typeof value === "string", "INVALID_PATCH");
    return value.replace(/\r\n/g, "\n").replace(/\n$/, "");
  });
  requireFlow(bodies.length && new Set(bodies).size === 1, "INVALID_PATCH \u8865\u4E01\u6B63\u6587\u4E0D\u4E00\u81F4\u6216\u7F3A\u5931");
  const lines = bodies[0].split("\n");
  requireFlow(lines.shift() === "*** Begin Patch" && lines.pop() === "*** End Patch", "INVALID_PATCH");
  const paths = [];
  for (const line of lines) {
    if (!line.startsWith("***") || line === "*** End of File") continue;
    const m = line.match(/^\*\*\* (?:Add File|Update File|Delete File|Move to): (.+)$/);
    requireFlow(m && m[1] === m[1].trim(), "INVALID_PATCH");
    paths.push(projectPath(cwd, m[1], true));
  }
  requireFlow(paths.length, "INVALID_PATCH \u7F3A\u5C11\u76EE\u6807");
  return { kind: "write", paths };
}
function guardPath(sid) {
  return ".flow-neo/runtime/guard-" + hash(sid) + ".json";
}
function guardInfo(cwd, sid) {
  const raw = read(cwd, guardPath(sid));
  return raw === void 0 ? void 0 : JSON.parse(raw);
}
function observeHost(cwd, sid, entry) {
  const old = guardInfo(cwd, sid);
  const conflict = !!old && (old.entry !== entry || old.protocol !== 1 || old.conflict || !!old.version && old.version !== version);
  if (old?.reset && !old.reset.entries.includes(entry)) old.reset.entries.push(entry);
  put(
    cwd,
    guardPath(sid),
    json({
      ...old,
      protocol: 1,
      entry,
      version,
      conflict,
      lastPreToolUse: (/* @__PURE__ */ new Date()).toISOString(),
      ...conflict || old?.version !== version ? { probe: void 0, expires: void 0 } : {},
      ...old?.version !== version ? {
        lastDeniedProbe: void 0,
        probeTime: void 0,
        reset: old?.reset?.version === version ? old.reset : void 0
      } : {}
    })
  );
}
function check(cwd, w, sid, op, tool) {
  requireFlow(matches(cwd, w, sid), "BINDING_CONFLICT");
  const active = JSON.parse(read(cwd, guardPath(sid)) ?? "{}");
  requireFlow(!active.conflict, "GUARD_UNAVAILABLE \u68C0\u6D4B\u5230\u591A\u4E2A\u5199\u524D\u5165\u53E3");
  requireFlow(!stopping(cwd, w) && !w.holds.length && !done(w), "PAUSED " + w.state);
  checkedConfig(cwd);
  const n = stageOf(w);
  const artifact2 = taskRoot(w.slug) + "/" + files[n - 1];
  const draft = !["pending", "approved"].includes(w.state);
  if (op.kind === "write" && op.paths.every((p) => p === artifact2) && draft) return;
  writable(cwd, w);
  requireResultFree(cwd, op.kind === "write" ? op.paths : w.design.scope);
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
    op.paths.every((p) => !/^\.flow-neo\//i.test(p) && contains(w.design.scope, p)),
    "OUT_OF_SCOPE \u8865\u4E01\u542B\u8303\u56F4\u5916\u6587\u4EF6"
  );
}
function unbound(cwd, sid, op) {
  requireFlow(!sessionPending(cwd, sid), "STOP_PENDING \u6838\u5BF9\u4F1A\u8BDD\u505C\u5199");
  requireResultFree(cwd, op.paths, op.kind !== "write");
  for (const slug of workflowDirectories(cwd, ".flow-neo/tasks")) {
    let w;
    try {
      w = load(cwd, slug);
    } catch (e) {
      if (String(e).includes("MIGRATION_REQUIRED")) continue;
      throw e;
    }
    const held = claims(cwd, w);
    requireFlow(!held.unknown, "CLAIM_UNKNOWN " + slug);
    if (overlaps(held.paths, op.paths)) throw Error("BINDING_CONFLICT " + slug);
    if (done(w)) continue;
    if (!sid && !w.ownerSession && !pendingUnbound(cwd, w) && !w.holds.length && !stopping(cwd, w) && (w.state === "exploring" || w.state === "draft") && op.paths.length && op.paths.every((p) => p === taskRoot(slug) + "/" + files[stageOf(w) - 1]))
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
    if (!existsSync4(join6(cwd, ".flow-neo"))) return;
    const slug = sid && readBinding(cwd, sid);
    if (sid && (slug || existsSync4(join6(cwd, ".flow-neo/runtime"))))
      projectLock(cwd, () => observeHost(cwd, sid, entry));
    let op;
    try {
      op = classify(cwd, input);
    } catch (err) {
      if (slug || sid && creating(cwd, sid) || constraints(cwd, sid) || sessionPending(cwd, sid) || workflowDirectories(cwd, ".flow-neo/tasks").length)
        throw err;
      return;
    }
    if (op.kind === "read") return;
    if (sid && creating(cwd, sid)) return "RECOVERY_REQUIRED \u8BF7\u5148\u6838\u5BF9\u672A\u5B8C\u6210\u521B\u5EFA\uFF0C\u6267\u884C doctor --session " + sid;
    const constraint = constraints(cwd, sid);
    if (constraint)
      return constraint.level === "design" ? "STOP_PENDING \u672C\u4F1A\u8BDD\u8981\u6C42\u5148\u5BA1\uFF0C\u8BF7\u5148\u663E\u5F0F\u65B0\u5EFA\u4EFB\u52A1\u51C6\u5907\u6587\u7A3F" : "STOP_PENDING \u672C\u4F1A\u8BDD\u6709\u5C1A\u672A\u5173\u8054\u7684\u505C\u5199\uFF0C\u8BF7\u5148\u6838\u5BF9";
    if (sid && op.paths.length === 1 && op.paths[0] === ".flow-neo/runtime/probe-" + hash(sid)) {
      const path2 = guardPath(sid);
      projectLock(
        cwd,
        () => put(
          cwd,
          path2,
          json({
            ...JSON.parse(read(cwd, path2) ?? "{}"),
            lastDeniedProbe: input.tool_name,
            probeTime: Date.now()
          })
        )
      );
      return "FLOWNEO_PROBE \u5DF2\u62D2\u7EDD\u63A2\u6D4B\u5199\u5165";
    }
    if (!slug || !sid) {
      projectLock(cwd, () => {
        requireFlow((!sid || !creating(cwd, sid)) && !constraints(cwd, sid), "STOP_PENDING \u8BF7\u6838\u5BF9\u4F1A\u8BDD\u9650\u5236");
        unbound(cwd, sid, op);
      });
      return;
    }
    return projectLock(
      cwd,
      () => taskLock(cwd, slug, () => {
        requireFlow(!creating(cwd, sid) && !constraints(cwd, sid), "STOP_PENDING \u8BF7\u6838\u5BF9\u4F1A\u8BDD\u9650\u5236");
        const w = load(cwd, slug);
        touchBinding(cwd, w, sid);
        if (done(w)) return "PAUSED " + w.state;
        refresh(cwd, w);
        let reason2;
        try {
          check(cwd, w, sid, op, input.tool_name ?? "");
          if (w.state === "implementing") requireFree(cwd, w, false);
          requireFlow(!stopping(cwd, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
          if (w.policy.guard === "required" && op.kind === "write" && !input.tool_use_id && !op.paths.every((p) => p.startsWith(taskRoot(slug) + "/")))
            throw Error("GUARD_UNAVAILABLE \u7F3A\u5C11\u8C03\u7528\u7F16\u53F7");
        } catch (e) {
          reason2 = String(e);
        }
        if (!op.paths.length || !op.paths.every((p) => p.startsWith(taskRoot(slug) + "/")))
          return register(cwd, w, sid, input, op, reason2);
        return reason2;
      })
    );
  } catch (error) {
    return "FlowNeo " + String(error);
  }
}

// src/hooks/pre-tool-use.ts
var reason;
try {
  const raw = readFileSync3(0, "utf8");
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
