// src/hooks/session-start.ts
import { readFileSync as readFileSync3 } from "node:fs";

// src/lib/inject.ts
function hookContext(event, context2) {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: event, additionalContext: context2 }
  });
}

// src/lib/router.ts
import { existsSync as existsSync3, readFileSync as readFileSync2 } from "node:fs";
import { join as join4 } from "node:path";

// src/lib/session-constraints.ts
import { realpathSync as realpathSync2, rmSync as rmSync5 } from "node:fs";

// src/lib/workflow-store.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { existsSync as existsSync2, mkdirSync as mkdirSync4, readdirSync as readdirSync2, rmSync as rmSync4, writeFileSync as writeFileSync3, renameSync as renameSync2 } from "node:fs";
import { join as join3, resolve } from "node:path";

// src/lib/install-files.ts
import { randomUUID, createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
var digest = (data) => createHash("sha256").update(data).digest("hex");
function readProjectFile(cwd2, rel) {
  const parts = rel.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\:]/.test(part))) {
    throw new Error(`\u65E0\u6548\u5B89\u88C5\u8DEF\u5F84 ${rel}`);
  }
  let path2 = cwd2;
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

// src/lib/tasks.ts
import { existsSync, mkdirSync as mkdirSync2, readdirSync, rmSync as rmSync2, lstatSync as lstatSync2, utimesSync, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join2 } from "node:path";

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
var done = (w) => ["cancelled", "archived", "retained", "archive_pending", "archiving"].includes(w.state);

// src/lib/design.ts
var files = Object.keys(ARTIFACT_SCHEMAS);
var contains = (scope, path2) => scope.some((s) => s.endsWith("/") ? path2.startsWith(s) : path2 === s);
var overlaps = (a, b) => {
  const fold = (s) => s.normalize().toLowerCase();
  return a.some((x) => b.some((y) => contains([fold(x)], fold(y)) || contains([fold(y)], fold(x))));
};

// src/lib/observations.ts
var directory = (w) => taskRoot(w.slug) + "/observations/";
var exceptions = (taskId) => ".flow-neo/runtime/exceptions/" + hash(taskId);
var item = (cwd2, path2) => {
  const raw = read(cwd2, path2);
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
function pendingEvidence(cwd2, w) {
  const list = [];
  const resolved = /* @__PURE__ */ new Set();
  if (w.state === "cancelled")
    for (const file of names(cwd2, receiptDir(w))) {
      if (!file.endsWith(".json")) continue;
      const receipt2 = JSON.parse(read(cwd2, receiptDir(w) + "/" + file));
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
  for (const id of new Set(names(cwd2, dir.slice(0, -1)).map((f) => f.split(".")[0]))) {
    const pre = item(cwd2, dir + id + ".pre.json"), post = item(cwd2, dir + id + ".post.json");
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
  for (const file of names(cwd2, exceptions(w.taskId))) {
    const o = item(cwd2, exceptions(w.taskId) + "/" + file);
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
function unknownRecord(cwd2, id) {
  requireFlow(/^[a-f0-9]{64}$/.test(id), "INVALID_ARGUMENT --record");
  const raw = read(cwd2, unknownDir + "/" + id + ".json");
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
  const receipt2 = read(cwd2, reviewDir + "/" + id + "/" + fingerprint + ".json");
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
function resultHolds(cwd2, ranges) {
  return names(cwd2, unknownDir).filter((f) => f.endsWith(".json")).flatMap((f) => {
    const item2 = unknownRecord(cwd2, f.slice(0, -5));
    return item2 && (!ranges || overlaps(ranges, item2.paths)) ? [item2] : [];
  });
}

// src/lib/claims.ts
var stopDir = (w) => ".flow-neo/runtime/stops/" + w.taskId;
var pendingDir = ".flow-neo/runtime/session-stops";
function sessionEntries(cwd2) {
  return names(cwd2, pendingDir).filter((f) => f.endsWith(".json")).flatMap((file) => {
    const raw = read(cwd2, pendingDir + "/" + file);
    if (raw === void 0) return [];
    requireFlow(raw, "INVALID_STATE \u4F1A\u8BDD\u505C\u5199");
    const e = JSON.parse(raw);
    requireFlow(
      e.project === projectId(cwd2) && /^[0-9a-f]{64}$/.test(e.ref) && file === e.ref + ".json" && /^[0-9a-f]{64}$/.test(e.session) && (e.targetDigest === void 0 || /^[0-9a-f]{64}$/.test(e.targetDigest)) && validStop(e) && Array.isArray(e.candidates) && e.candidates.every(
        (c) => typeof c?.taskId === "string" && typeof c.slug === "string" && Number.isSafeInteger(c.epoch)
      ) && Array.isArray(e.invalid) && e.invalid.every((s) => typeof s === "string"),
      "INVALID_STATE \u4F1A\u8BDD\u505C\u5199"
    );
    return [e];
  });
}
function sessionStopIndex(cwd2) {
  const index = /* @__PURE__ */ new Map();
  for (const event of sessionEntries(cwd2)) {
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
function sessionPending(cwd2, sid, w) {
  return relevant(sessionStopIndex(cwd2), sid, w).length > 0;
}
function stops(cwd2, w) {
  return names(cwd2, stopDir(w)).filter((f) => f.endsWith(".json"));
}
function stopping(cwd2, w, index) {
  return stops(cwd2, w).length > 0 || relevant(index ?? sessionStopIndex(cwd2), w.ownerSession, w).length > 0;
}
function taskStops(cwd2, w, files2 = stops(cwd2, w)) {
  return files2.map((file) => {
    const path2 = stopDir(w) + "/" + file;
    const raw = read(cwd2, path2);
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
function stopStatus(cwd2, w) {
  const events = [
    ...taskStops(cwd2, w).map((x) => x.item),
    ...new Set(relevant(sessionStopIndex(cwd2), w.ownerSession, w))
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
function managedTraces(cwd2, root3) {
  return ["revisions", "runs", "observations", "legacy"].some((name) => existsSync(join2(cwd2, root3, name))) || !!readProjectFile(cwd2, root3.replace(/\/$/, "") + "/status.md")?.toString().includes(" \xB7 seq ");
}
function listTasks(cwd2) {
  readProjectFile(cwd2, ".flow-neo/tasks/.flowneo-check");
  const dir = join2(cwd2, ".flow-neo/tasks");
  if (!existsSync(dir)) return [];
  const out = [];
  let stops2;
  let results;
  const shared = [];
  try {
    stops2 = sessionStopIndex(cwd2);
  } catch {
    shared.push("SESSION_STOP_INVALID");
  }
  try {
    results = resultHolds(cwd2);
  } catch {
    shared.push("RESULT_INVALID");
  }
  for (const slug of workflowDirectories(cwd2, ".flow-neo/tasks")) {
    try {
      const root3 = ".flow-neo/tasks/" + safeName(slug) + "/";
      const current = readProjectFile(cwd2, root3 + "workflow.json");
      if (current) {
        const w = load(cwd2, slug);
        const unavailable = [...shared];
        let paused = !!w.holds.length;
        try {
          paused ||= stopping(cwd2, w, stops2 ?? /* @__PURE__ */ new Map());
        } catch {
          unavailable.push("TASK_STOP_INVALID");
        }
        let pending = false;
        try {
          pending = pendingEvidence(cwd2, w).length > 0;
        } catch {
          unavailable.push("EVIDENCE_INVALID");
        }
        const group = ["retained", "cancelled", "archived"].includes(w.state) ? "closed" : paused ? "paused" : ["pending", "approved", "archive_pending", "archiving"].includes(w.state) ? "awaiting" : "active";
        const needsAttention = paused || group === "awaiting" || unavailable.length > 0 || pending || (results ?? []).some((r) => overlaps((w.design ?? w.prior)?.scope ?? [], r.paths));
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
      if (managedTraces(cwd2, root3)) throw Error("INVALID_STATE");
      const raw = readProjectFile(cwd2, root3 + "status.md")?.toString();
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
function touchBinding(cwd2, w, sid) {
  if (!sid || !matches(cwd2, w, sid)) return;
  const path2 = join2(cwd2, bindingFile(sid));
  const stat = lstatSync2(path2, { throwIfNoEntry: false });
  if (stat?.isFile() && Date.now() - stat.mtimeMs >= 6e4) utimesSync(path2, /* @__PURE__ */ new Date(), /* @__PURE__ */ new Date());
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
    const sid = f.slice(0, -3);
    if (sid !== active && stat.mtimeMs >= cutoff) continue;
    try {
      projectLock(cwd2, () => {
        const current = lstatSync2(file, { throwIfNoEntry: false });
        if (!current?.isFile() || current.ino !== stat.ino || current.mtimeMs !== stat.mtimeMs) return;
        const slug = readBinding(cwd2, sid);
        if (!slug) return;
        const raw = read(cwd2, bindingFile(sid));
        const root3 = ".flow-neo/tasks/" + slug + "/";
        if (read(cwd2, root3 + "workflow.json") !== void 0) {
          const w = load(cwd2, slug);
          if (!matches(cwd2, w, sid)) return;
          if (sid === active) {
            touchBinding(cwd2, w, sid);
            return;
          }
          if (!["retained", "cancelled", "archived"].includes(w.state) || pendingEvidence(cwd2, w).length) return;
        } else if (!raw || !/^task: [^\n]+\n?$/.test(raw) || read(cwd2, root3 + "status.md") !== void 0 || managedTraces(cwd2, root3))
          return;
        if (sid !== active && current.mtimeMs < cutoff) {
          rmSync2(file);
          removed++;
        }
      });
    } catch (e) {
      if (String(e).includes("LOCK_BUSY")) break;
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

// src/lib/creation-recovery.ts
import { mkdirSync as mkdirSync3, realpathSync, rmSync as rmSync3 } from "node:fs";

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
function inspectConfig(cwd2) {
  const config = structuredClone(DEFAULT_CONFIG);
  const errors = [];
  try {
    const file = readProjectFile(cwd2, ".flow-neo/config/plugin.config.json");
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

// src/lib/creation-recovery.ts
var path = (sid) => ".flow-neo/runtime/creating/" + hash(sid) + ".json";
var location = (cwd2) => hash(realpathSync(cwd2));
var reservations = ".flow-neo/runtime/creation-actions";
var actionPath = (id) => reservations + "/" + hash(id) + ".json";
function reservation(cwd2, file) {
  const raw = read(cwd2, file);
  if (raw === void 0) return;
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw Error("INVALID_STATE \u521B\u5EFA\u52A8\u4F5C\u51ED\u636E\u4E0D\u53EF\u8BFB\uFF0C\u8BF7\u6267\u884C doctor --check-create");
  }
  const { data, record: record3 } = payload ?? {};
  requireFlow(
    record3?.workspace === location(cwd2) && typeof data === "string" && hash(data) === record3.initial,
    "INVALID_STATE \u521B\u5EFA\u52A8\u4F5C\u51ED\u636E\u635F\u574F\uFF0C\u8BF7\u6267\u884C doctor --check-create"
  );
  const w = parseWorkflow(cwd2, record3.slug, data);
  const action = w.log[0];
  requireFlow(
    action.event === "create" && w.state === "exploring" && file === actionPath(action.actionId) && record3.session === hash(w.ownerSession) && record3.project === w.projectId && record3.taskId === w.taskId && record3.creation === hash(action) && Array.isArray(record3.events),
    "INVALID_STATE \u521B\u5EFA\u52A8\u4F5C\u8EAB\u4EFD\u51B2\u7A81"
  );
  return { w, record: record3, data };
}
function creationReader(cwd2) {
  let files2;
  const entries = /* @__PURE__ */ new Map();
  return {
    names: () => files2 ??= names(cwd2, reservations),
    get(file) {
      const prior = entries.get(file);
      if (prior) return prior;
      const entry = reservation(cwd2, file);
      requireFlow(entry, "STALE_REQUEST \u521B\u5EFA\u9884\u7559\u5DF2\u53D8\u5316\uFF0C\u8BF7\u6267\u884C doctor --check-create");
      entries.set(file, entry);
      return entry;
    }
  };
}
function reservedCreations(cwd2, reader = creationReader(cwd2)) {
  return reader.names().filter((n) => n.endsWith(".json")).flatMap((n) => {
    const entry = reader.get(reservations + "/" + n);
    const { w } = entry;
    if (read(cwd2, taskRoot(w.slug) + "/workflow.json") !== void 0) {
      const current = load(cwd2, w.slug);
      if (current.state === "cancelled" && current.taskId === w.taskId && hash(current.log[0]) === entry.record.creation)
        return [];
    }
    return [entry];
  });
}
function bySession(cwd2, sid, reader) {
  const matches2 = reservedCreations(cwd2, reader).filter((e) => e.w.ownerSession === sid);
  requireFlow(matches2.length <= 1, "ACTION_CONFLICT \u540C\u4F1A\u8BDD\u6709\u591A\u6B21\u672A\u5B8C\u6210\u521B\u5EFA");
  return matches2[0];
}
function journal(cwd2, sid, reader = creationReader(cwd2)) {
  const raw = read(cwd2, path(sid));
  if (raw === void 0) {
    const entry = bySession(cwd2, sid, reader);
    return entry && json(entry.record);
  }
  try {
    const r = JSON.parse(raw);
    const w = load(cwd2, r.slug);
    if (w.state === "cancelled" && w.ownerSession === sid && w.bindingEpoch === 1 && r.workspace === location(cwd2) && r.session === hash(sid) && r.project === w.projectId && r.taskId === w.taskId && r.creation === hash(w.log[0]))
      return;
  } catch {
  }
  return raw;
}
var creating = (cwd2, sid, reader = creationReader(cwd2)) => journal(cwd2, sid, reader) !== void 0;

// src/lib/workflow-store.ts
var taskRoot = (slug) => ".flow-neo/tasks/" + safeName(slug);
var json = (x) => JSON.stringify(x, null, 2) + "\n";
var hash = (x) => digest(JSON.stringify(x));
function put(cwd2, path2, data) {
  readProjectFile(cwd2, path2);
  replaceFile(join3(cwd2, path2), Buffer.from(data), 384);
}
function read(cwd2, path2) {
  return readProjectFile(cwd2, path2)?.toString("utf8");
}
function names(cwd2, relative) {
  read(cwd2, relative + "/.flowneo-check");
  const path2 = join3(cwd2, relative);
  return existsSync2(path2) ? readdirSync2(path2).sort() : [];
}
function workflowDirectories(cwd2, relative) {
  read(cwd2, relative + "/.flowneo-check");
  const path2 = join3(cwd2, relative);
  return existsSync2(path2) ? readdirSync2(path2, { withFileTypes: true }).filter((e) => !e.isFile()).map((e) => e.name).sort() : [];
}
function lock(cwd2, name, run) {
  const rel = ".flow-neo/runtime/" + name + ".lock";
  const path2 = join3(cwd2, rel);
  const body = json({ pid: process.pid, id: randomUUID2() });
  const start = Date.now();
  for (; ; ) {
    requireFlow(Date.now() - start < 1200, "LOCK_BUSY " + name);
    const old = read(cwd2, rel);
    if (old !== void 0) {
      try {
        const { pid } = JSON.parse(old);
        if (Number.isSafeInteger(pid) && pid > 0) process.kill(pid, 0);
      } catch (error) {
        if (error.code === "ESRCH" && read(cwd2, rel) === old) {
          try {
            renameSync2(path2, path2 + "." + randomUUID2() + ".stale");
          } catch (e) {
            if (e.code !== "ENOENT") throw e;
          }
          continue;
        }
      }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 10);
      continue;
    }
    mkdirSync4(join3(cwd2, ".flow-neo/runtime"), { recursive: true });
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
    if (read(cwd2, rel) === body) rmSync4(path2);
  }
}
var projectLock = (cwd2, run) => lock(cwd2, "project", run);
var attemptFile = (w) => ".flow-neo/runtime/attempts/" + w.taskId + "/" + w.seq + ".json";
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
function load(cwd2, slug, root3 = taskRoot(slug)) {
  const raw = read(cwd2, root3 + "/workflow.json");
  if (raw === void 0)
    throw Error((managedTraces(cwd2, root3) ? "INVALID_STATE \u4E3B\u72B6\u6001\u4E22\u5931 " : "MIGRATION_REQUIRED ") + slug);
  return parseWorkflow(cwd2, slug, raw);
}
function parseWorkflow(cwd2, slug, raw) {
  let w;
  try {
    w = JSON.parse(raw);
  } catch {
    throw Error("INVALID_STATE " + slug);
  }
  requireFlow(
    w?.schemaVersion === 1 && w.slug === slug && Object.hasOwn(stages, w.state) && w.projectId === projectId(cwd2) && typeof w.task === "string" && w.task.trim() && typeof w.taskId === "string" && /^[a-f0-9-]{36}$/.test(w.taskId) && Number.isInteger(w.bindingEpoch) && w.bindingEpoch > 0 && Number.isInteger(w.revision) && w.revision >= 0 && (!w.execution || /^[a-f0-9-]{36}$/.test(w.execution.runId)) && (w.batches === void 0 || Array.isArray(w.batches) && w.batches.every((b) => /^[a-f0-9-]{36}$/.test(b?.runId) && /^[a-f0-9]{64}$/.test(b.digest))) && (!w.pause || w.holds?.includes(w.pause.reason) && /^[A-F0-9]{10}$/.test(w.pause.id) && typeof w.pause.signature === "string") && (!w.design || Array.isArray(w.design.scope) && Array.isArray(w.design.tasks) && Array.isArray(w.design.questions) && w.design.answers && typeof w.design.answers === "object") && (!["pending", "approved", "implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(
      w.state
    ) || w.design) && (!["approved", "implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(w.state) || w.decision) && (!["implementing", "reviewing", "delivering", "retained", "archive_pending"].includes(w.state) || w.execution) && /^[A-F0-9]{10}$/.test(w.requestId) && w.seq > 0 && w.seq === w.log?.length && Array.isArray(w.log) && w.checks && typeof w.checks === "object" && !Array.isArray(w.checks) && w.log.every((e, i) => e?.seq === i + 1 && e.from === (i ? w.log[i - 1].to : "exploring")) && w.log.at(-1)?.to === w.state && Array.isArray(w.holds) && (w.designReview === void 0 || typeof w.designReview?.ref === "string" && w.designReview.ref.length > 0 && Number.isSafeInteger(w.designReview.revision) && w.designReview.revision >= 0 && w.designReview.revision <= w.revision && Number.isSafeInteger(w.designReview.minimumRevision) && w.designReview.minimumRevision >= 1 && w.designReview.minimumRevision <= w.revision + 1 && w.designReview.minimumRevision >= w.designReview.revision) && (w.draftFrozen === void 0 || w.draftFrozen === true && w.holds.includes("paused")) && (w.pauseNote === void 0 || typeof w.pauseNote === "string") && (w.stopLevel === void 0 || ["all-files", "development", "design"].includes(w.stopLevel) && w.holds.includes("paused")) && w.holds.every((h) => typeof h === "string" && h.length > 0) && Array.isArray(w.artifacts) && ["required", "waiver"].includes(w.policy?.designMode) && ["required", "waiver"].includes(w.policy.reviewMode) && ["prompt", "auto", "manual"].includes(w.policy.archiveStrategy) && ["auto", "required"].includes(w.policy.guard) && ["ordinary", "simulation"].includes(w.context) && w.context === "simulation" === isSimulation(cwd2),
    "INVALID_STATE " + slug
  );
  if (w.ownerSession !== null) assertSessionId(w.ownerSession);
  delete w.attempt;
  const attempt = read(cwd2, attemptFile(w));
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
var bindingFile = (s) => {
  assertSessionId(s);
  return ".flow-neo/sessions/" + s + ".md";
};
function matches(cwd2, w, sid) {
  if (!sid || sid !== w.ownerSession) return false;
  const raw = read(cwd2, bindingFile(sid));
  return raw?.split("\n").slice(0, 3).join("\n") === bindingText(w).trim();
}
function bindingText(w) {
  return "task: " + w.slug + "\ntaskId: " + w.taskId + "\nepoch: " + w.bindingEpoch + "\n";
}

// src/lib/session-constraints.ts
var root = (sid) => ".flow-neo/runtime/constraints/" + hash(sid);
var workspace = (cwd2) => hash(realpathSync2(cwd2));
var receipt = (sid, ref) => root(sid) + "/receipts/" + ref + ".json";
function identity(cwd2) {
  return read(cwd2, ".flow-neo/runtime/project-id") === void 0 ? void 0 : projectId(cwd2);
}
function constraintOutcome(cwd2, sid, ref) {
  const raw = read(cwd2, receipt(sid, ref));
  if (raw === void 0) return false;
  const item2 = JSON.parse(raw);
  requireFlow(
    item2?.event?.ref === ref && item2.event.session === hash(sid) && item2.event.workspace === workspace(cwd2) && (item2.event.project === void 0 || item2.event.project === identity(cwd2)) && (item2.source === "local_interactive" ? /^[a-f0-9]{64}$/.test(item2.digest) : item2.taskId && item2.project === identity(cwd2) && item2.creation && Number.isSafeInteger(item2.epoch)),
    "INVALID_STATE \u9650\u5236\u5904\u7406\u51ED\u636E\u5F02\u5E38"
  );
  return item2.source === "local_interactive" ? "SESSION_CONSTRAINT_RELEASED" : "SESSION_CONSTRAINT_INHERITED";
}
function constraints(cwd2, sid) {
  if (!sid) return;
  const files2 = names(cwd2, root(sid) + "/pending").filter((n) => n.endsWith(".json"));
  if (!files2.length) return;
  const project = identity(cwd2), base = workspace(cwd2);
  const events = [];
  for (const file of files2) {
    const raw = read(cwd2, root(sid) + "/pending/" + file);
    if (raw === void 0) continue;
    const e = JSON.parse(raw);
    requireFlow(
      e?.schema === 1 && e.workspace === base && (e.project === void 0 || e.project === project) && e.session === hash(sid) && /^[a-f0-9]{64}$/.test(e.ref) && file === e.ref + ".json" && ["all-files", "development", "design"].includes(e.level) && typeof e.draftFrozen === "boolean" && typeof e.requireDesign === "boolean" && typeof e.at === "string",
      "INVALID_STATE \u672A\u5173\u8054\u9650\u5236\uFF0C\u8BF7\u6838\u5BF9\u539F\u9879\u76EE\u548C\u4F1A\u8BDD"
    );
    const settled = read(cwd2, receipt(sid, e.ref));
    if (settled !== void 0) {
      requireFlow(
        hash(JSON.parse(settled)?.event) === hash(e) && constraintOutcome(cwd2, sid, e.ref),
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

// package.json
var version = "0.9.10";

// src/lib/input-receipts.ts
var root2 = ".flow-neo/runtime/inputs/";
var observed = (sid) => root2 + hash(sid) + "/observed.json";
function inputEvidence(cwd2, sid) {
  if (!sid) return { status: "unobserved" };
  try {
    const raw = read(cwd2, observed(sid));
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

// src/lib/action-guidance.ts
function configIssue(cwd2) {
  const { errors } = inspectConfig(cwd2);
  return errors.length ? "INVALID_CONFIG " + errors.join(", ") : void 0;
}
function startupGuidance(cwd2, w, sid) {
  const stop = stopStatus(cwd2, w);
  const prefix = stop.pending ? "STOP_PENDING \u505C\u5199\u5F85\u6838\u5BF9\u3002" : w.holds.length ? "\u6682\u505C " + w.holds.join("\u3001") + "\u3002" : "";
  const issue = matches(cwd2, w, sid) ? configIssue(cwd2) : "BINDING_CONFLICT \u7ED1\u5B9A\u5F02\u5E38";
  const check = issue ? "\u8BF7\u6838\u5BF9 " + issue + "\uFF0C\u6267\u884C doctor --session " + sid : "\u8BF7\u5148\u6838\u5BF9 task status " + w.slug + " --session " + sid + " --read-only";
  const channel = ["pending", "approved"].includes(w.state) && inputEvidence(cwd2, sid).status !== "observed" ? "\u672A\u89C2\u5BDF\u5230\u540C\u7248\u8F93\u5165\uFF0C\u8BF7\u6838\u5B9E\u7EC8\u7AEF\u786E\u8BA4\u65B9\u5F0F\u3002" : "";
  return prefix + channel + (stop.draftFrozen || stop.level === "all-files" ? "\u6587\u7A3F\u51BB\u7ED3\u3002" : "") + check;
}

// src/lib/router.ts
function routerPath(cwd2, pluginRoot) {
  const candidates = pluginRoot ? [join4(pluginRoot, "skills/_router/router.md"), join4(cwd2, ".claude/skills/_router/router.md")] : [join4(cwd2, ".claude/skills/_router/router.md"), join4(cwd2, ".codex/skills/_router/router.md")];
  return candidates.find((p) => existsSync3(p)) ?? null;
}
var RE_TASK2 = /^task:\s*(.*)$/m;
var RE_STAGE2 = /^stage:\s*(.*)$/m;
function readStatus(cwd2, slug, sid) {
  if (read(cwd2, taskRoot(slug) + "/workflow.json") !== void 0 || managedTraces(cwd2, taskRoot(slug))) {
    const w = load(cwd2, slug);
    return {
      task: w.task,
      slug,
      stage: String(stageOf(w)),
      raw: [
        "task: " + w.task,
        "slug: " + w.slug,
        "stage: " + stageOf(w),
        "\u72B6\u6001 " + w.state + " \xB7 seq " + w.seq + " \xB7 R" + w.revision,
        sid ? startupGuidance(cwd2, w, sid) : "\u8BF7\u5148\u6838\u5BF9 task status " + slug + " --read-only"
      ].join("\n") + "\n"
    };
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
  const tasks = listTasks(cwd2).filter((t) => t.group !== "closed" || t.needsAttention);
  if (tasks.length === 0) return "\u65E0\u8FDB\u884C\u4E2D\u4EFB\u52A1";
  const titles = {
    active: "\u8FDB\u884C\u4E2D",
    awaiting: "\u5F85\u7528\u6237\u5904\u7406",
    closed: "\u5DF2\u7ED3\u675F\u5F85\u6838\u5BF9",
    paused: "\u6682\u505C",
    legacy: "\u65E7\u5F0F\u4EFB\u52A1",
    invalid: "\u72B6\u6001\u5F02\u5E38"
  };
  const visible = tasks.slice(0, 5);
  return Object.keys(titles).map((g) => {
    const rows = visible.filter((t) => t.group === g);
    return rows.length ? titles[g] + "\uFF1A" + rows.map((t) => t.slug + "\uFF08\u9636\u6BB5 " + t.stage + "\uFF09").join("\u3001") : "";
  }).filter(Boolean).join("\u3002") + (tasks.length > 5 ? "\u2026\u53CA " + (tasks.length - 5) + " \u4E2A" : "");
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
    if (sessionId2 && (creating(cwd2, sessionId2) || constraints(cwd2, sessionId2) || sessionPending(cwd2, sessionId2)))
      return head + "\n" + sessionBlock("pending") + "\n\u4F1A\u8BDD\u9650\u5236\u5F85\u6838\u5BF9\uFF0C\u5148\u8FD0\u884C doctor --session " + sessionId2;
    const slug = sessionId2 ? readBinding(cwd2, sessionId2) : null;
    if (slug) {
      const status = readStatus(cwd2, slug, sessionId2);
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
