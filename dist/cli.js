#!/usr/bin/env node

// src/cli/workflow.ts
import { rmSync as rmSync6 } from "node:fs";
import { join as join7 } from "node:path";
import { createInterface } from "node:readline/promises";
import { randomUUID as randomUUID9 } from "node:crypto";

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
      for (const { path, before, after, mode } of done2.reverse()) {
        try {
          const current = readProjectFile(this.cwd, path);
          if (current ? !after?.equals(current) : after) throw new Error(`\u56DE\u6EDA\u671F\u95F4\u6587\u4EF6\u5DF2\u53D8\u5316 ${path}`);
          replaceFile(join(this.cwd, path), before, mode);
        } catch (restoreError) {
          failures.push(restoreError);
        }
      }
      if (failures.length) throw new AggregateError([error, ...failures], "\u5B89\u88C5\u56DE\u6EDA\u672A\u5B8C\u6210\uFF0C\u8BF7\u68C0\u67E5\u9879\u76EE\u6587\u4EF6");
      throw error;
    }
  }
};
function removeEmptyDir(path) {
  try {
    rmdirSync(path);
  } catch (e) {
    if (!["ENOTEMPTY", "EEXIST", "ENOENT"].includes(e.code ?? "")) throw e;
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
var record = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
function inspectConfig(cwd) {
  const config = structuredClone(DEFAULT_CONFIG);
  const errors = [];
  try {
    const file = readProjectFile(cwd, ".flow-neo/config/plugin.config.json");
    const raw = file ? JSON.parse(file.toString()) : {};
    if (!record(raw)) throw Error("\u914D\u7F6E\u5FC5\u987B\u4E3A\u5BF9\u8C61");
    for (const [group, fields] of Object.entries(config)) {
      const section = raw[group];
      if (section === void 0) continue;
      if (!record(section)) {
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

// src/lib/guard.ts
import { join as join6 } from "node:path";
import { existsSync as existsSync5 } from "node:fs";

// src/lib/design.ts
import { existsSync as existsSync3, realpathSync, renameSync as renameSync3, readdirSync as readdirSync3, lstatSync as lstatSync3, readFileSync as readFileSync4, rmSync as rmSync4 } from "node:fs";
import { join as join4, relative, resolve as resolve2, sep, isAbsolute } from "node:path";
import { randomUUID as randomUUID4 } from "node:crypto";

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
    const body = lines.filter((line, i) => !/^\s*\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")).map(
      (line) => line.replace(/<[^>]*>/g, "").replace(/^\s*[-*]?\s*(档位|理由|边界|Q|A)\s*[:：]/, "").trim()
    ).filter((line) => !/^(#|待补|待定|待填|未填写|TODO|TBD|N\/A|占位)/i.test(line)).join("").replace(/[^\p{L}\p{N}]/gu, "");
    if (!body || /^(?:TODO|TBD|待填|待定|占位)+$/i.test(body)) errors.push("\u7A7A\u7AE0\u8282 " + title);
  }
  if (errors.length) throw Error("VALIDATION_FAILED " + file + " " + errors.join(", "));
}

// src/lib/workflow-store.ts
import { randomUUID as randomUUID3 } from "node:crypto";
import { existsSync as existsSync2, mkdirSync as mkdirSync3, readdirSync as readdirSync2, rmSync as rmSync3, writeFileSync as writeFileSync3, renameSync as renameSync2 } from "node:fs";
import { join as join3, resolve } from "node:path";

// src/lib/tasks.ts
import {
  existsSync,
  mkdirSync as mkdirSync2,
  readdirSync,
  rmSync as rmSync2,
  lstatSync as lstatSync2,
  utimesSync,
  writeFileSync as writeFileSync2
} from "node:fs";
import { join as join2 } from "node:path";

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
  if (done(w)) return [...transitions[w.state]];
  if (w.holds.length) return ["resume", "cancel", "bind", ...w.decision ? ["revoke"] : []];
  const allowed = [...transitions[w.state], "pause", "cancel", "bind"];
  return allowed.filter((a) => !(a === "start" && w.state === "exploring" && w.policy.designMode !== "waiver"));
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
    artifacts: [],
    checks: {},
    log: []
  };
}
function record2(w, op, event, to, reason = "", evidence) {
  const { state: from, design, execution, decision } = w;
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
function invalidate(w, op, stage, reason) {
  w.requestId = requestCode();
  if (w.design) w.prior = w.design;
  delete w.design;
  delete w.decision;
  delete w.execution;
  w.checks = {};
  w.artifacts = w.artifacts.slice(0, stage - 1);
  if (stage === 2) w.policy.designMode = "required";
  record2(w, op, "invalidate", stage === 1 ? "exploring" : "draft", reason);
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
function listTasks(cwd) {
  readProjectFile(cwd, ".flow-neo/tasks/.flowneo-check");
  const dir = join2(cwd, ".flow-neo/tasks");
  if (!existsSync(dir)) return [];
  const out = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    try {
      const root = ".flow-neo/tasks/" + safeName(entry.name) + "/";
      const current = readProjectFile(cwd, root + "workflow.json");
      if (current) {
        const w = JSON.parse(current.toString());
        if (!w.taskId || !stageOf(w)) throw Error("INVALID_STATE");
        out.push({ slug: entry.name, task: w.task, stage: String(stageOf(w)) });
        continue;
      }
      const raw = readProjectFile(cwd, root + "status.md")?.toString();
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

// src/lib/workflow-store.ts
var taskRoot = (slug) => ".flow-neo/tasks/" + safeName(slug);
var json = (x) => JSON.stringify(x, null, 2) + "\n";
var hash = (x) => digest(JSON.stringify(x));
function put(cwd, path, data) {
  readProjectFile(cwd, path);
  replaceFile(join3(cwd, path), Buffer.from(data), 384);
}
function read(cwd, path) {
  return readProjectFile(cwd, path)?.toString("utf8");
}
function names(cwd, relative2) {
  read(cwd, relative2 + "/.flowneo-check");
  const path = join3(cwd, relative2);
  return existsSync2(path) ? readdirSync2(path).sort() : [];
}
function lock(cwd, name, run) {
  const rel = ".flow-neo/runtime/" + name + ".lock";
  const path = join3(cwd, rel);
  const body = json({ pid: process.pid, id: randomUUID3() });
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
    mkdirSync3(join3(cwd, ".flow-neo/runtime"), { recursive: true });
    try {
      writeFileSync3(path, body, { flag: "wx", mode: 384 });
      break;
    } catch (e) {
      if (e.code !== "EEXIST") throw e;
    }
  }
  try {
    return run();
  } finally {
    if (read(cwd, rel) === body) rmSync3(path);
  }
}
var projectLock = (cwd, run) => lock(cwd, "project", run);
var taskLock = (cwd, slug, run) => lock(cwd, "task-" + safeName(slug), run);
function projectId(cwd, create2 = false) {
  const rel = ".flow-neo/runtime/project-id";
  const id = read(cwd, rel);
  if (!id && create2 && id === void 0) {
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
function bindIndex(cwd, w) {
  if (w.ownerSession) put(cwd, bindingFile(w.ownerSession), bindingText(w));
}
function unbind(cwd, w) {
  if (w.ownerSession && matches(cwd, w, w.ownerSession)) rmSync3(join3(cwd, bindingFile(w.ownerSession)));
}
function canSwitch(cwd, sid, slug) {
  const active = readBinding(cwd, sid);
  if (!active || active === slug) return true;
  const w = load(cwd, active);
  return w.holds.length > 0 || w.state === "cancelled" || w.state === "retained";
}
function create(cwd, name, sid, requireDesign = false, actionId = randomUUID3()) {
  if (sid) assertSessionId(sid);
  return projectLock(cwd, () => {
    const config = checkedConfig(cwd);
    const existing = names(cwd, ".flow-neo/tasks");
    const op = { actionId, fingerprint: hash([name, sid, requireDesign]) };
    for (const slug2 of existing) {
      let other;
      try {
        other = load(cwd, slug2);
      } catch {
        continue;
      }
      if (other.log[0].actionId === actionId) {
        requireFlow(other.log[0].fingerprint === op.fingerprint, "ACTION_CONFLICT");
        return other;
      }
    }
    requireFlow(!sid || canSwitch(cwd, sid), "BINDING_CONFLICT \u8BF7\u5148\u6682\u505C\u6216\u4EA4\u63A5\u5F53\u524D\u4EFB\u52A1");
    const moving = names(cwd, ".flow-neo/runtime").filter((f) => /^archive-.+\.json$/.test(f)).map((f) => f.slice(8, -5));
    const slug = safeName(makeSlug(name, [...existing, ...moving]));
    const w = initial(name, slug, projectId(cwd, true), sid, config, requireDesign, isSimulation(cwd));
    record2(w, op, "create", "exploring");
    read(cwd, taskRoot(slug) + "/workflow.json");
    mkdirSync3(join3(cwd, ".flow-neo/tasks"), { recursive: true });
    mkdirSync3(join3(cwd, taskRoot(slug)));
    save(cwd, w);
    bindIndex(cwd, w);
    return w;
  });
}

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
    path = join4(path, item);
    const st = lstatSync3(path, { throwIfNoEntry: false });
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
  const st = lstatSync3(join4(cwd, s), { throwIfNoEntry: false });
  requireFlow(!st || st.isDirectory() === s.endsWith("/"), "OUT_OF_SCOPE \u6587\u4EF6\u6216\u76EE\u5F55\u4E0D\u5339\u914D");
}
function tree(cwd, scope) {
  const out = /* @__PURE__ */ Object.create(null);
  function collect(s) {
    validateScope(cwd, s);
    if (!existsSync3(join4(cwd, s))) return;
    if (s.endsWith("/")) {
      for (const f of readdirSync3(join4(cwd, s), { withFileTypes: true }).sort(
        (a, b) => a.name.localeCompare(b.name)
      )) {
        collect(s + f.name + (f.isDirectory() ? "/" : ""));
      }
    } else out[s] = digest(readFileSync4(join4(cwd, s)));
  }
  for (const s of scope) collect(s);
  return out;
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
  const ids = new Set(
    sections(need).get("## \u9A8C\u6536\u6807\u51C6")?.join("\n").match(/\bA\d+\b/g)
  );
  requireFlow(
    ids.size && m.tasks.every((t) => Array.isArray(t.checks) && t.checks.length && t.checks.every((c) => ids.has(c))) && [...ids].every((c) => m.tasks.some((t) => t.checks.includes(c))),
    "VALIDATION_FAILED \u9A8C\u6536\u9879 A \u7F16\u53F7\u672A\u8986\u76D6"
  );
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
  w.checks.pending = hash(tree(cwd, scope));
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
  const dir = revisionDir(w, revision2);
  const tmp = dir + "." + randomUUID4();
  try {
    put(cwd, tmp + "/" + files[0], need);
    if (plan) put(cwd, tmp + "/" + files[1], plan);
    put(cwd, tmp + "/manifest.json", json(d));
    if (existsSync3(join4(cwd, dir))) renameSync3(join4(cwd, dir), join4(cwd, dir + ".orphan-" + randomUUID4()));
    renameSync3(join4(cwd, tmp), join4(cwd, dir));
  } finally {
    if (existsSync3(join4(cwd, tmp))) rmSync4(join4(cwd, tmp), { recursive: true });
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
    if (!current || current !== original || digest(current) !== expected) return n ? 2 : 1;
  }
  const frozen = JSON.parse(read(cwd, dir + "/manifest.json") ?? "null");
  if (!frozen || frozen.digest !== d.digest || d.revision !== w.revision || [d, frozen].some((m) => identity(w, m, m.revision, m.inputDigest, m.designDigest) !== d.digest) || w.decision && w.decision.approvedDigest !== approvalHash(d))
    return 2;
  return null;
}
function proof(cwd, w, n) {
  const body = artifact(cwd, w, n);
  if (n === 3) {
    const results = block(body);
    const current = tree(cwd, w.design.scope);
    const before = JSON.parse(w.checks.baseline);
    const paths = [.../* @__PURE__ */ new Set([...Object.keys(before), ...Object.keys(current)])].filter((path) => before[path] !== current[path]).sort();
    requireFlow(
      results?.runId === w.execution.runId && results.passed === true && typeof results.tests === "string" && results.tests.trim() && Array.isArray(results.tasks) && w.design.tasks.every((t) => results.tasks.includes(t.id)) && Array.isArray(results.changed) && hash([...results.changed].sort()) === hash(paths),
      "VALIDATION_FAILED \u81EA\u6D4B\u3001\u4EFB\u52A1\u6216\u53D8\u66F4\u6E05\u5355\u4E0D\u7B26"
    );
    w.checks.tree = hash(current);
  } else if (n === 4) {
    const batches = markdown(body).lines.filter((line) => /^runId:/.test(line));
    requireFlow(batches.length === 1 && batches[0] === "runId: " + w.execution.runId, "VALIDATION_FAILED \u5BA1\u67E5\u6279\u6B21");
    const verdicts = sections(body).get("## \u5BA1\u67E5\u7ED3\u679C").map((line) => line.trim()).filter((line) => /^结论[：:]/.test(line));
    requireFlow(verdicts.length === 1 && /^结论[：:]\s*通过$/.test(verdicts[0]), "VALIDATION_FAILED \u5BA1\u67E5\u672A\u901A\u8FC7");
  }
  w.checks[n] = digest(body);
  if (!w.artifacts.includes(files[n - 1])) w.artifacts.push(files[n - 1]);
  put(cwd, taskRoot(w.slug) + "/runs/" + w.execution.runId + "/" + files[n - 1], body);
}
function verifyProofs(cwd, w) {
  const delivered = w.state === "retained" || w.state === "archive_pending";
  requireFlow(w.execution && w.checks.tree, "VALIDATION_FAILED \u7F3A\u5C11\u6267\u884C\u8BB0\u5F55");
  const required = [3];
  if (w.state !== "reviewing" && w.policy.reviewMode !== "waiver") required.push(4);
  if (delivered) required.push(5);
  for (const n of required) {
    const body = artifact(cwd, w, n);
    const frozen = read(cwd, taskRoot(w.slug) + "/runs/" + w.execution.runId + "/" + files[n - 1]);
    requireFlow(body === frozen && digest(body) === w.checks[n], "VALIDATION_FAILED \u5DE5\u4EF6\u6539\u53D8 " + n);
  }
  if (!delivered)
    requireFlow(w.checks.tree === hash(tree(cwd, w.design.scope)), "VALIDATION_FAILED \u6210\u679C\u6539\u53D8\uFF0C\u8BF7\u9000\u56DE 03");
}

// src/lib/engine.ts
import { randomUUID as randomUUID7 } from "node:crypto";

// src/lib/archive.ts
import { randomUUID as randomUUID6 } from "node:crypto";
import { existsSync as existsSync4, mkdirSync as mkdirSync4, readdirSync as readdirSync4, renameSync as renameSync4, rmSync as rmSync5 } from "node:fs";
import { join as join5 } from "node:path";

// src/lib/approval.ts
import { randomUUID as randomUUID5 } from "node:crypto";
function code(w) {
  return w.design?.requestId ?? w.requestId;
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
    \u6062\u590D: "resume",
    \u53D6\u6D88: "cancel",
    \u5F52\u6863: "move",
    \u4FDD\u7559: "keep"
  };
  const m = text.match(/^(按推荐)?(批准并开工|批准|开工|撤回|退回|暂停|恢复|取消|归档|保留) +([A-F0-9]{10})$/u);
  if (m && (!m[1] || m[2].startsWith("\u6279\u51C6"))) return { action: simple[m[2]], recommend: !!m[1], request: m[3] };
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
  requireFlow(d.requestId === input.request && w.bindingEpoch === d.issuedTo, "STALE_REQUEST");
  const before = hash(d.answers);
  for (const [id, choice] of Object.entries(input.answers ?? {})) {
    const q = d.questions.find((q2) => q2.id === id);
    requireFlow(q && Object.hasOwn(q.options, choice), "INVALID_ANSWER " + id);
    if (d.answers[id] && d.answers[id] !== choice) {
      const changed = /* @__PURE__ */ new Set([id]);
      for (let prev = 0; prev < changed.size; ) {
        prev = changed.size;
        for (const child of d.questions)
          if (child.depends?.some((dep) => changed.has(dep))) {
            delete d.answers[child.id];
            changed.add(child.id);
          }
      }
    }
    d.answers[id] = choice;
  }
  if (input.action === "answer") {
    requireFlow(hash(d.answers) !== before, "INVALID_ANSWER \u9009\u9879\u672A\u53D8\u5316");
    d.requestId = requestCode();
    record2(w, op, "answer", "pending", "", evidence);
    return;
  }
  if (input.recommend) {
    for (const q of d.questions) if (!d.answers[q.id] && !q.manual && q.recommended) d.answers[q.id] = q.recommended;
  }
  requireFlow(!openQuestions(d).length, "APPROVAL_REQUIRED \u5F85\u7B54 " + openQuestions(d).join(","));
  authorize(w, op, evidence, false);
}
function authorize(w, op, evidence, waiver) {
  const d = w.design;
  w.decision = {
    decisionId: randomUUID5(),
    kind: waiver ? "policy_waiver" : "approval",
    source: waiver ? "policy" : evidence.source,
    requestId: d.requestId,
    approvedDigest: approvalHash(d),
    evidenceRef: waiver ? "stages.skipDesign" : evidence.ref,
    seq: w.seq + 1,
    decidedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
  record2(w, op, waiver ? "policy_waiver" : "approve", waiver ? "exploring" : "approved", w.decision.kind, evidence);
}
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

// src/lib/archive.ts
function inventory(cwd, root) {
  const entries = [];
  function visit(path) {
    for (const f of readdirSync4(join5(cwd, root, path), { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const rel = path + f.name;
      if (rel === "workflow.json" || rel === "status.md") continue;
      if (f.isDirectory()) visit(rel + "/");
      else entries.push([rel, digest(readProjectFile(cwd, root + "/" + rel))]);
    }
  }
  visit("");
  return hash(entries);
}
var pointer = (slug) => ".flow-neo/runtime/archive-" + safeName(slug) + ".json";
function transfer(cwd, w, source, journal) {
  const tx = w.archive;
  const target = ".flow-neo/history/" + safeName(tx.target);
  const atSource = existsSync4(join5(cwd, source));
  const root = atSource ? source : target;
  requireFlow(w.state === "archiving" && inventory(cwd, root) === tx.manifest, "RECOVERY_REQUIRED \u6E05\u5355\u4E0D\u4E00\u81F4");
  if (atSource) {
    if (!existsSync4(join5(cwd, target))) {
      names(cwd, ".flow-neo/history");
      mkdirSync4(join5(cwd, ".flow-neo/history"), { recursive: true });
      mkdirSync4(join5(cwd, target));
    }
    requireFlow(!names(cwd, target).length, "RECOVERY_REQUIRED \u4E24\u5904\u5747\u6709\u5185\u5BB9");
    renameSync4(join5(cwd, source), join5(cwd, target));
  }
  requireFlow(inventory(cwd, target) === tx.manifest, "RECOVERY_REQUIRED \u6E05\u5355\u4E0D\u4E00\u81F4");
  record2(w, { actionId: tx.id, fingerprint: tx.manifest }, "archived", "archived", tx.target);
  save(cwd, w, target);
  unbind(cwd, w);
  rmSync5(join5(cwd, journal), { force: true });
  return w;
}
function archive(cwd, slug, c, interrupt) {
  return projectLock(
    cwd,
    () => taskLock(cwd, slug, () => {
      const source = taskRoot(slug);
      const journal = pointer(slug);
      const raw = read(cwd, journal);
      if (raw) {
        const tx = JSON.parse(raw);
        const target2 = ".flow-neo/history/" + safeName(tx.target);
        const root = existsSync4(join5(cwd, source)) ? source : target2;
        const w2 = load(cwd, slug, root);
        requireFlow(w2.taskId === tx.taskId, "RECOVERY_REQUIRED \u4EFB\u52A1\u4E0D\u7B26");
        if (!w2.archive && root === source) {
          rmSync5(join5(cwd, journal));
          return w2;
        }
        requireFlow(w2.archive?.id === tx.id && w2.archive?.target === tx.target, "RECOVERY_REQUIRED \u4E8B\u52A1\u4E0D\u7B26");
        if (w2.state === "archived" && root === target2) {
          unbind(cwd, w2);
          rmSync5(join5(cwd, journal));
          return w2;
        }
        return transfer(cwd, w2, source, journal);
      }
      const w = load(cwd, slug);
      requireFlow(
        c?.action === "move" && w.taskId === c.taskId && w.seq === c.expected && ["retained", "archive_pending"].includes(w.state),
        "INVALID_TRANSITION \u5F52\u6863\u8BF7\u6C42\u5DF2\u8FC7\u671F"
      );
      if (w.policy.archiveStrategy !== "auto") {
        checkUser(w, c.evidence);
        requireFlow(
          c.request === code(w) && (matches(cwd, w, c.session) || c.evidence.source === "local_interactive"),
          "STALE_REQUEST"
        );
      }
      requireFlow(!w.holds.length && validDecision(w) && !drift(cwd, w) && w.checks[5], "VALIDATION_FAILED \u5F52\u6863");
      verifyProofs(cwd, w);
      const date = /* @__PURE__ */ new Date();
      const base = new Date(+date - date.getTimezoneOffset() * 6e4).toISOString().slice(0, 10).replaceAll("-", "") + "-" + slug;
      const used = names(cwd, ".flow-neo/history");
      let target = base;
      for (let i = 2; used.includes(target); i++) target = base + "-" + i;
      w.archive = { id: randomUUID6(), target: safeName(target), manifest: inventory(cwd, source) };
      put(cwd, journal, json({ ...w.archive, taskId: w.taskId }));
      record2(
        w,
        { actionId: c.actionId, fingerprint: hash(c) },
        "move",
        "archiving",
        w.policy.archiveStrategy,
        c.evidence
      );
      save(cwd, w);
      interrupt?.();
      return transfer(cwd, w, source, journal);
    })
  );
}

// src/lib/engine.ts
function command(w, input, evidence) {
  return { ...input, taskId: w.taskId, session: w.ownerSession, expected: w.seq, actionId: randomUUID7(), evidence };
}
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
function start(cwd, w, op, evidence, rework = false) {
  checkStart(cwd, w);
  const scope = w.design.scope;
  const baseline = w.checks.baseline ?? JSON.stringify(tree(cwd, scope));
  w.checks = { baseline, guard: coverage(cwd, w.ownerSession) };
  w.artifacts = w.artifacts.filter((a) => files.indexOf(a) < 2);
  w.execution = {
    startSeq: w.seq + 1,
    runId: randomUUID7(),
    decisionId: w.decision.decisionId,
    startEvidence: evidence
  };
  record2(w, op, rework ? "rework" : "start", "implementing", "", evidence);
}
function writable(cwd, w) {
  requireFlow(
    w.state === "implementing" && w.execution && w.execution.decisionId === w.decision?.decisionId && w.execution.startSeq > w.decision.seq && w.log[w.execution.startSeq - 1]?.runId === w.execution.runId,
    "START_REQUIRED " + w.state
  );
  checkStart(cwd, w);
}
function inspect(cwd, w, viewer = w.ownerSession) {
  const blockers = [...w.holds];
  if (!done(w) && drift(cwd, w)) blockers.push("STALE_REQUEST");
  if (viewer !== w.ownerSession) blockers.push("BINDING_CONFLICT");
  if (w.state === "pending") blockers.push("APPROVAL_REQUIRED");
  if (w.state === "approved") blockers.push("START_REQUIRED");
  if (w.state === "implementing" || w.state === "approved") {
    try {
      checkedConfig(cwd);
      if (w.state === "implementing") writable(cwd, w);
      else checkStart(cwd, w);
    } catch (e) {
      blockers.push(String(e));
    }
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
    archive: w.archive?.target,
    runId: w.execution?.runId,
    scope: w.design?.scope,
    questions: w.design?.questions,
    answers: w.design?.answers,
    decision: w.decision,
    openQuestions: openQuestions(w.design),
    canImplement: w.state === "implementing" && !blockers.length,
    allowedActions: actions(w),
    blockers,
    guardCoverage: coverage(cwd, w.ownerSession),
    nextAction: w.holds.length ? "\u6392\u9664\u6682\u505C\u539F\u56E0\u5E76\u660E\u786E\u6062\u590D" : nextSteps[w.state]
  };
}
function refresh(cwd, w) {
  if (done(w)) return;
  const stage = drift(cwd, w);
  if (!stage && w.design && w.checks.pending && !w.holds.includes("unverified-write") && w.checks.pending !== hash(tree(cwd, w.design.scope))) {
    w.holds.push("unverified-write");
    record2(
      w,
      { actionId: randomUUID7(), fingerprint: "external-drift" },
      "hold",
      w.state,
      "\u6279\u51C6\u524D\u6587\u4EF6\u53D8\u5316\uFF0C\u8BF7\u6838\u5BF9\u5DEE\u5F02"
    );
    save(cwd, w);
    return;
  }
  if (stage) {
    invalidate(w, { actionId: randomUUID7(), fingerprint: "drift" }, stage, "\u9700\u6C42\u6216\u65B9\u6848\u5DF2\u53D8\u66F4");
    save(cwd, w);
  }
}
function execute(cwd, slug, c) {
  if (c.action === "move") return archive(cwd, slug, c);
  if (c.action === "recover") return archive(cwd, slug);
  const result = projectLock(
    cwd,
    () => taskLock(cwd, slug, () => {
      const w = load(cwd, slug);
      const { action, actionId, reason = "", session, evidence } = c;
      const previous = action === "bind" ? structuredClone(w) : null;
      const op = { actionId, fingerprint: hash(c) };
      requireFlow(w.taskId === c.taskId && actionId, "STALE_REQUEST");
      const old = w.log.find((e) => e.actionId === actionId);
      if (old) {
        requireFlow(old.fingerprint === op.fingerprint, "ACTION_CONFLICT");
        return w;
      }
      refresh(cwd, w);
      requireFlow(c.expected === w.seq && (!c.request || c.request === code(w)), "STALE_REQUEST");
      requireFlow(actions(w).includes(action), "INVALID_TRANSITION " + w.state + " " + action);
      if (w.holds.includes("unverified-write") && action === "resume") {
        requireFlow(evidence && c.request === code(w), "APPROVAL_REQUIRED \u8BF7\u6838\u5BF9\u73B0\u573A\u5DEE\u5F02");
      }
      if (action !== "bind" && !matches(cwd, w, session)) {
        requireFlow(
          evidence?.source === "local_interactive" || !session && !w.ownerSession && ["finish", "submit", "revise", "rescope"].includes(action) && stageOf(w) <= 2,
          "BINDING_CONFLICT"
        );
      }
      if (!["pause", "cancel", "revoke"].includes(action)) checkedConfig(cwd);
      const user = () => {
        checkUser(w, evidence);
        return evidence;
      };
      const event = (state = w.state) => record2(w, op, action, state, reason, evidence);
      switch (action) {
        case "bind": {
          requireFlow(session, "BINDING_CONFLICT");
          if (w.ownerSession && w.ownerSession !== session) user();
          requireFlow(canSwitch(cwd, session, slug), "BINDING_CONFLICT \u8BF7\u5148\u6682\u505C\u5F53\u524D\u4EFB\u52A1");
          if (matches(cwd, w, session)) return w;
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
          w.holds.push(reason || "paused");
          event();
          break;
        case "resume":
          user();
          if (w.holds.includes("unverified-write") && w.design && w.checks.pending) {
            w.checks.pending = hash(tree(cwd, w.design.scope));
            record2(w, op, "accept_baseline", w.state, "\u7528\u6237\u6838\u5BF9\u540E\u4FDD\u7559\u73B0\u573A\uFF0C\u4E0D\u8FFD\u8BA4\u6B64\u524D\u64CD\u4F5C", evidence);
          }
          w.holds = [];
          if (w.state === "implementing") {
            delete w.checks.guard;
            checkStart(cwd, w);
            w.checks.guard = coverage(cwd, w.ownerSession);
          }
          event();
          break;
        case "cancel":
          user();
          w.cancelledFrom = w.state;
          delete w.execution;
          delete w.decision;
          event("cancelled");
          break;
        case "revoke":
          user();
          invalidate(w, op, w.policy.designMode === "waiver" ? 1 : 2, "\u7528\u6237\u64A4\u56DE");
          break;
        case "rescope":
        case "revise":
          invalidate(w, op, action === "revise" ? 2 : 1, reason || action);
          break;
        case "submit":
          submit(cwd, w, false);
          event("pending");
          break;
        case "answer":
        case "approve":
        case "approve-start":
          decide(w, op, c, user());
          if (action === "approve-start") {
            try {
              start(cwd, w, op, user());
            } catch (e) {
              save(cwd, w);
              throw e;
            }
          }
          break;
        case "start":
          requireFlow(c.request === code(w), "STALE_REQUEST");
          if (w.state === "exploring") {
            submit(cwd, w, true);
            authorize(w, op, user(), true);
          }
          start(cwd, w, op, user());
          break;
        case "finish":
          if (w.state === "exploring") {
            artifact(cwd, w, 1);
            w.artifacts = [files[0]];
            w.policy.designMode = "required";
            event("draft");
          } else if (w.state === "implementing") {
            writable(cwd, w);
            proof(cwd, w, 3);
            event(w.policy.reviewMode === "waiver" ? "delivering" : "reviewing");
            if (w.policy.reviewMode === "waiver") record2(w, op, "skip_review", w.state, "stages.skipReview");
          } else {
            requireFlow(
              validDecision(w) && w.checks[3] && (w.policy.reviewMode === "waiver" || w.checks[4]),
              "VALIDATION_FAILED"
            );
            verifyProofs(cwd, w);
            proof(cwd, w, 5);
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
          record2(w, op, "review_issue", w.state, reason);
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
      save(cwd, w);
      if (previous) {
        bindIndex(cwd, w);
        if (previous.ownerSession !== w.ownerSession) unbind(cwd, previous);
      }
      if (w.state === "cancelled" || w.state === "retained") unbind(cwd, w);
      return w;
    })
  );
  if (result.state === "archive_pending" && result.policy.archiveStrategy === "auto") {
    return archive(cwd, slug, command(result, { action: "move" }));
  }
  return result;
}

// src/lib/guard.ts
var writeTools = /* @__PURE__ */ new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
function guardPath(sid) {
  return ".flow-neo/runtime/guard-" + hash(sid) + ".json";
}
function verifyGuard(cwd, sid, tool) {
  const path = guardPath(sid);
  const raw = read(cwd, path);
  requireFlow(raw, "GUARD_UNAVAILABLE");
  const detail = JSON.parse(raw);
  requireFlow(
    !existsSync5(join6(cwd, ".flow-neo/runtime/probe-" + hash(sid))) && (writeTools.has(tool) || tool === "apply_patch") && !detail.conflict && detail.lastDeniedProbe === tool && Date.now() - detail.probeTime < 12e4,
    "GUARD_UNAVAILABLE \u7F3A\u5C11\u62D2\u7EDD\u63A2\u6D4B"
  );
  put(cwd, path, json({ ...detail, probe: tool, expires: Date.now() + 36e5 }));
}

// src/lib/migrate.ts
import { randomUUID as randomUUID8 } from "node:crypto";
function migrate(cwd, slug, expected) {
  const root = taskRoot(slug);
  function preview() {
    requireFlow(read(cwd, root + "/workflow.json") === void 0, "ALREADY_MANAGED");
    const status = read(cwd, root + "/status.md");
    const stage = Number(status?.match(/^stage:\s*([1-5])\s*$/m)?.[1]);
    const name = status?.match(/^task:\s*(.+)$/m)?.[1]?.trim();
    requireFlow(status && name && stage, "INVALID_LEGACY");
    const snapshots = ["status.md", ...files].map((f) => [f, read(cwd, root + "/" + f)]);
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
      w.legacy = { stage, backup: "legacy/" + randomUUID8() };
      for (const [file, content] of snapshots)
        if (content !== void 0) put(cwd, root + "/" + w.legacy.backup + "/" + file, content);
      w.policy.policySource = "legacy";
      const draft = stage > 1 && !!snapshots[1][1];
      if (draft) w.artifacts = [files[0]];
      record2(w, { actionId: randomUUID8(), fingerprint: token }, "migrate", draft ? "draft" : "exploring", "legacy");
      save(cwd, w);
      return w;
    })
  );
}

// src/cli/workflow.ts
var commands = {
  "task bind": "bind",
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
function revision(cwd, w, n) {
  requireFlow(Number.isInteger(n) && n > 0 && n <= w.revision, "INVALID_REVISION");
  const dir = revisionDir(w, n);
  return {
    revision: n,
    need: read(cwd, dir + "/" + files[0]),
    plan: read(cwd, dir + "/" + files[1]),
    manifest: JSON.parse(read(cwd, dir + "/manifest.json"))
  };
}
function difference(before, after) {
  const a = before.split("\n"), b = after.split("\n");
  const out = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (a[i] !== b[i]) out.push({ line: i + 1, before: a[i], after: b[i] });
  }
  return out;
}
async function ask(cwd, w, action) {
  requireFlow(process.stdin.isTTY && process.stderr.isTTY, "INTERACTIVE_REQUIRED \u8BF7\u7531\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u786E\u8BA4");
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  try {
    const id = code(w);
    if (w.holds.includes("unverified-write"))
      process.stderr.write("\u8BF7\u5148\u6838\u5BF9\u5DF2\u6709\u5DEE\u5F02\u3002\u6062\u590D\u5373\u63A5\u53D7\u5F53\u524D\u57FA\u7EBF\uFF0C\u4E0D\u8FFD\u8BA4\u539F\u6709\u5199\u5165\u3002\n");
    process.stderr.write(json({ cwd, ...inspect(cwd, w), digest: w.design?.digest, scope: w.design?.scope }));
    if (w.design) process.stderr.write(json(revision(cwd, w, w.revision)));
    if (action === "bind") {
      requireFlow(await rl.question("\u786E\u8BA4\u63A5\u7BA1\uFF0C\u8BF7\u8F93\u5165 \u4EA4\u63A5 " + id + "\n") === "\u4EA4\u63A5 " + id, "CANCELLED");
      return { action };
    }
    const label = {
      start: "\u5F00\u5DE5",
      approve: "\u6279\u51C6 / \u6279\u51C6\u5E76\u5F00\u5DE5 / \u6309\u63A8\u8350\u6279\u51C6 / \u6309\u63A8\u8350\u6279\u51C6\u5E76\u5F00\u5DE5",
      answer: "Q1 \u9009 A",
      keep: "\u4FDD\u7559",
      move: "\u5F52\u6863",
      revoke: "\u64A4\u56DE",
      cancel: "\u53D6\u6D88",
      resume: "\u6062\u590D"
    };
    const choice = parseIntent(await rl.question("\u8F93\u5165\u52A8\u4F5C\uFF08" + label[action] + "\uFF09\u548C\u7A7A\u683C\u53CA\u7F16\u53F7 " + id + "\n"));
    requireFlow(
      choice && choice.request === id && (choice.action === action || action === "approve" && choice.action === "approve-start"),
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
        "--session",
        "--seq",
        "--id",
        "--action-id",
        "--reason",
        "--design",
        "--to",
        "--apply",
        "--revision",
        "--verify-tool"
      ].includes(arg),
      "INVALID_ARGUMENT " + arg
    );
    const value = arg === "--design" ? "true" : args2[++i];
    requireFlow(value && !value.startsWith("--"), "INVALID_ARGUMENT " + arg);
    flags.set(arg, value);
  }
  const [verb, slug] = rest;
  const session = flags.get("--session") ?? null;
  const key = group + " " + verb;
  if (group === "doctor") {
    if (flags.has("--verify-tool")) {
      requireFlow(session && process.stdin.isTTY && process.stderr.isTTY, "INTERACTIVE_REQUIRED");
      const rl = createInterface({ input: process.stdin, output: process.stderr });
      try {
        const tool = flags.get("--verify-tool");
        requireFlow(
          await rl.question("\u786E\u8BA4\u5DF2\u4EB2\u773C\u770B\u5230\u6307\u5B9A\u5DE5\u5177\u62D2\u7EDD\u63A2\u6D4B\u8BF7\u6C42\uFF0C\u8BF7\u8F93\u5165\u5DE5\u5177\u540D " + tool + "\n") === tool,
          "CANCELLED"
        );
        verifyGuard(cwd, session, tool);
      } finally {
        rl.close();
      }
    }
    const detail = session && read(cwd, ".flow-neo/runtime/guard-" + hash(session) + ".json");
    const issues = [];
    for (const f of [".claude/settings.json", ".codex/hooks.json"]) {
      const raw = read(cwd, f);
      if (raw) {
        const entries = JSON.parse(raw).hooks?.PreToolUse ?? [];
        const count = entries.flatMap((e) => e.hooks).filter((h) => h.command?.includes("flowneo/hooks/pre-tool-use")).length;
        if (count !== 1) issues.push(f + " PreToolUse \u6570\u91CF " + count);
      }
    }
    return {
      protocol: 1,
      ...inspectConfig(cwd),
      issues,
      probeTarget: session ? ".flow-neo/runtime/probe-" + hash(session) : void 0,
      installed: ["claude", "codex"].filter((t) => read(cwd, ".flow-neo/install/" + t + ".json")),
      guard: detail ? JSON.parse(detail) : "\u672A\u89C2\u5BDF\u5230\u5199\u524D\u68C0\u67E5\uFF0C\u53EA\u6709\u6D41\u7A0B\u6821\u9A8C",
      uncovered: ["\u5916\u90E8\u7F16\u8F91\u5668", "\u672A\u4E0A\u62A5\u5DE5\u5177", "\u4EFB\u610F shell \u5185\u90E8\u6587\u4EF6\u64CD\u4F5C", "Hook \u9519\u8BEF\u548C\u8D85\u65F6"],
      tasks: listTasks(cwd)
    };
  }
  if (key === "task list") return listTasks(cwd);
  requireFlow(slug && rest.length === 2, "\u7528\u6CD5 flowneo " + group + " <\u52A8\u4F5C> <\u4EFB\u52A1\u540D\u6216 slug> [--session ID]");
  if (key === "task new") {
    const constraint = session && read(cwd, ".flow-neo/runtime/input-" + hash(session) + ".json");
    const force = flags.has("--design") || !!(constraint && JSON.parse(constraint).design);
    const created = create(cwd, slug, session, force, flags.get("--action-id"));
    if (constraint) rmSync6(join7(cwd, ".flow-neo/runtime/input-" + hash(session) + ".json"), { force: true });
    return inspect(cwd, created);
  }
  if (key === "task migrate") return migrate(cwd, slug, flags.get("--apply"));
  if (key === "archive recover") return inspect(cwd, archive(cwd, slug));
  const w = taskLock(cwd, slug, () => {
    const current = load(cwd, slug);
    refresh(cwd, current);
    return current;
  });
  if (key === "task status") return inspect(cwd, w, session);
  const n = Number(flags.get("--revision") ?? w.revision);
  if (key === "design show") return { ...revision(cwd, w, n), current: inspect(cwd, w, session) };
  if (key === "design diff") {
    const old = revision(cwd, w, Number(flags.get("--revision") ?? w.revision - 1));
    const current = revision(cwd, w, w.revision);
    return {
      from: old.revision,
      to: current.revision,
      need: difference(old.need, current.need),
      plan: difference(old.plan ?? "", current.plan ?? ""),
      old: old.manifest,
      current: current.manifest
    };
  }
  let action = commands[key];
  requireFlow(action, "INVALID_ACTION " + key);
  if (action === "return" || action === "revise") {
    const target = flags.get("--to") ?? (action === "return" ? "3" : "2");
    requireFlow(target === "1" || target === "2" || target === "3" && action === "return", "INVALID_TARGET");
    action = target === "1" ? "rescope" : target === "2" ? "revise" : "return";
  }
  if (!flags.has("--action-id")) requireFlow(actions(w).includes(action), "INVALID_TRANSITION " + w.state);
  const interactive = ["start", "answer", "approve", "revoke", "cancel", "resume", "keep", "move"].includes(action) || action === "bind" && !!w.ownerSession && w.ownerSession !== session;
  const intent = interactive ? await ask(cwd, w, action) : { action, reason: flags.get("--reason") };
  const c = command(w, intent, interactive ? { source: "local_interactive", ref: randomUUID9() } : void 0);
  c.session = session;
  if (flags.has("--seq")) c.expected = Number(flags.get("--seq"));
  if (flags.has("--id")) c.taskId = flags.get("--id");
  if (flags.has("--action-id")) c.actionId = flags.get("--action-id");
  return inspect(cwd, execute(cwd, slug, c));
}

// src/cli/main.ts
import { fileURLToPath } from "node:url";

// src/lib/lint.ts
import { existsSync as existsSync6, readdirSync as readdirSync5, readFileSync as readFileSync5 } from "node:fs";
import { join as join8 } from "node:path";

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
  const stripped = readFileSync5(agentsFile, "utf8").trim().replace(/^<!-- FLOWNEO:BEGIN -->/, "").replace(/<!-- FLOWNEO:END -->$/, "").trim();
  if (stripped !== readFileSync5(routerFile, "utf8").trim()) {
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
function lintManifestUris(root) {
  const errors = [];
  const baseline = /* @__PURE__ */ new Map();
  for (const rel of MANIFEST_URI_FILES) {
    const file = join8(root, rel);
    if (!existsSync6(file)) {
      errors.push(`manifest ${rel} \u7F3A\u5931`);
      continue;
    }
    let manifest2;
    try {
      manifest2 = JSON.parse(readFileSync5(file, "utf8"));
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
  const routerFile = join8(skillsDir, "_router/router.md");
  if (!existsSync6(routerFile)) {
    errors.push(`\u7F3A\u5931 ${routerFile}`);
  } else {
    const tokens = estimateTokens(readFileSync5(routerFile, "utf8"));
    if (tokens > routerLimit) {
      errors.push(`router.md \u4F30\u7B97 ${tokens} tokens\uFF0C\u8D85\u9650 ${routerLimit}`);
    }
  }
  if (agentsFile) errors.push(...lintAgentsSync(agentsFile, routerFile));
  if (!existsSync6(skillsDir)) return errors;
  for (const entry of readdirSync5(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const file = join8(skillsDir, entry.name, "SKILL.md");
    if (!existsSync6(file)) {
      errors.push(`${entry.name}/ \u7F3A\u5C11 SKILL.md`);
      continue;
    }
    const text = readFileSync5(file, "utf8");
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

// src/lib/installer.ts
import { readFileSync as readFileSync6 } from "node:fs";
import { join as join9 } from "node:path";

// package.json
var version = "0.9.0";

// src/lib/installer.ts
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
function planAgents(plan, pluginRoot2, receipt, protectUnknown = true) {
  const original = plan.read("AGENTS.md");
  const current = original?.toString() ?? "";
  const previous = agentsSection(current);
  const section = readFileSync6(join9(pluginRoot2, "AGENTS-flowneo.md"), "utf8").trimEnd();
  if (agentsSection(section) !== section) throw new Error("AGENTS-flowneo.md \u6807\u8BB0\u65E0\u6548");
  if (previous && previous !== section && (receipt.preserveSection || (receipt.section ? digest(previous) !== receipt.section : protectUnknown))) {
    throw new Error("AGENTS.md \u7684 FlowNeo \u6BB5\u5DF2\u4FEE\u6539\uFF0C\u5DF2\u4FDD\u7559\u539F\u6587\u4EF6");
  }
  receipt.section = digest(section);
  if (previous) plan.set("AGENTS.md", current.replace(previous, () => section));
  else {
    const prefix = current;
    delete receipt.preserveSection;
    receipt.emptyAgents = original?.length === 0;
    const eol = prefix.includes("\r\n") ? "\r\n" : "\n";
    receipt.separator = prefix ? prefix.endsWith("\n") ? eol : eol + eol : "";
    plan.set("AGENTS.md", prefix + receipt.separator + section + eol);
  }
  return previous === section;
}
function planRemoveAgents(plan, receipt) {
  const current = plan.read("AGENTS.md")?.toString() ?? "";
  const section = agentsSection(current);
  if (!section || receipt?.preserveSection || receipt?.section && digest(section) !== receipt.section) return false;
  const start2 = current.indexOf(section);
  const left = current.slice(0, start2);
  const right = current.slice(start2 + section.length);
  if (receipt?.separator !== void 0 && (receipt.separator || !left) && left.endsWith(receipt.separator)) {
    const prefix = left.slice(0, left.length - receipt.separator.length);
    const suffix = right.replace(/^\r?\n/, "");
    const joiner = prefix && suffix && !prefix.endsWith("\n") && !/^\r?\n/.test(suffix) ? right.startsWith("\r\n") ? "\r\n" : "\n" : "";
    plan.set("AGENTS.md", prefix + joiner + suffix || (receipt.emptyAgents ? "" : "\n"));
  } else {
    const before = left.replace(/(\r?\n)+$/, "");
    const after = right.replace(/^(\r?\n)+/, "");
    plan.set("AGENTS.md", before + (before ? left.endsWith("\r\n") ? "\r\n" : "\n" : "") + after || "\n");
  }
  return true;
}
function planConfig(plan, pluginRoot2) {
  if (!plan.read(CONFIG)) plan.set(CONFIG, readFileSync6(join9(pluginRoot2, "config/plugin.config.json")));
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
  for (const path of paths) {
    const bytes = plan.read(path);
    if (!bytes) return void 0;
    files2[path] = digest(bytes);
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
    const path = `skills/${name}`;
    files2.set(`.${target}/${path}`, readFileSync6(join9(pluginRoot2, path)));
  }
  return files2;
}
var MODULE_FILE = ".claude/flowneo/hooks/package.json";
function hookFiles(pluginRoot2, target = "claude") {
  const files2 = /* @__PURE__ */ new Map();
  for (const { script } of Object.values(HOOKS)) {
    files2.set(`.${target}/flowneo/hooks/${script}`, readFileSync6(join9(pluginRoot2, "dist/hooks", script)));
  }
  files2.set(`.${target}/flowneo/hooks/package.json`, Buffer.from(json2({ type: "module" })));
  return files2;
}
function receiptPath(target) {
  return `.flow-neo/install/${target}.json`;
}
function loadReceipt(plan, target) {
  const path = receiptPath(target);
  const bytes = plan.read(path);
  if (!bytes) return void 0;
  const data = parseObject(path, bytes);
  const validHash = (v) => typeof v === "string" && /^[a-f0-9]{64}$/.test(v);
  if (data.format !== 1 || !isObject(data.files) || target === "codex" && !validHash(data.section) || data.separator !== void 0 && (typeof data.separator !== "string" || !/^(\r?\n){0,2}$/.test(data.separator))) {
    throw new Error(`\u5B89\u88C5\u6E05\u5355\u683C\u5F0F\u65E0\u6548 ${path}`);
  }
  const files2 = {};
  for (const [key, hash2] of Object.entries(data.files)) {
    const skill = SKILL_PATHS.some((path2) => key === `.${target}/skills/${path2}`);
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
function planFiles(plan, assets, receipt, legacy = false) {
  for (const [path, source] of assets) {
    const current = plan.read(path);
    const owned = receipt.files[path];
    if (current && !current.equals(source) && (!owned || digest(current) !== owned)) {
      throw new Error(`\u6587\u4EF6\u51B2\u7A81\uFF0C\u5DF2\u4FDD\u7559\u672C\u5730\u5185\u5BB9 ${path}`);
    }
    if (!current || owned || legacy && path !== MODULE_FILE) receipt.files[path] = digest(source);
    plan.set(path, source);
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
    const receipt = previous ?? { files: {} };
    const assets = skillFiles(pluginRoot2, t);
    for (const [key, data] of hookFiles(pluginRoot2, t)) assets.set(key, data);
    const registered = t === "claude" ? hasHooks : planAgents(plan, pluginRoot2, receipt);
    const legacy = !previous && registered && [...assets].every(([path, bytes]) => path === MODULE_FILE || path.startsWith(".codex/flowneo/hooks/") || plan.read(path)?.equals(bytes));
    if (t === "codex" && !previous && registered && !legacy) receipt.preserveSection = true;
    planFiles(plan, assets, receipt, legacy);
    plan.set(receiptPath(t), json2({ format: 1, version, ...receipt }));
    done2.push(`${t} skills`, t === "claude" ? "claude hooks + settings" : "codex AGENTS.md \u6807\u8BB0\u6BB5");
  }
  const runtime = readFileSync6(join9(pluginRoot2, "dist/cli.js"));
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
    const receipt = loadReceipt(plan, t);
    if (!receipt) {
      done2.push(`${t} \u65E0\u5B89\u88C5\u6E05\u5355\uFF0C\u4FDD\u7559\u73B0\u6709\u6587\u4EF6\u3002\u65E7\u7248\u53EF\u5148\u6267\u884C init \u8FC1\u79FB`);
      continue;
    }
    for (const [path, hash2] of Object.entries(receipt.files)) {
      const current = plan.read(path);
      if (!current) continue;
      if (digest(current) !== hash2) {
        done2.push(`\u4FDD\u7559\u672C\u5730\u4FEE\u6539 ${path}`);
        continue;
      }
      plan.set(path, void 0);
      dirs.add(path.slice(0, path.lastIndexOf("/")));
    }
    done2.push(`${t} skills`);
    removed.add(t);
    planSettings(plan, false, t);
    if (t === "claude") {
      done2.push("claude hooks \u6CE8\u9500");
    } else if (planRemoveAgents(plan, receipt)) {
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
  for (const dir of dirs) removeEmptyDir(join9(cwd, dir));
  return done2;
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
    console.log(JSON.stringify(await runWorkflow(process.cwd(), command2, args), null, 2));
  } catch (e) {
    console.error(JSON.stringify({ error: e instanceof Error ? e.message : String(e) }));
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
  console.error("\u7528\u6CD5\uFF1Aflowneo <lint | init | remove | task | design | review | archive | doctor> [--claude|--codex|--all] [--project]");
  console.error("  lint               \u6821\u9A8C\u6280\u80FD\u3001Router \u4E0E AGENTS \u540C\u6B65");
  console.error("  init               \u5B89\u88C5 FlowNeo \u5230\u5F53\u524D\u9879\u76EE\uFF08\u9ED8\u8BA4 --all --project\uFF09");
  console.error("  remove             \u4ECE\u5F53\u524D\u9879\u76EE\u5B89\u5168\u5378\u8F7D\uFF08\u4FDD\u7559\u7528\u6237\u81EA\u6709\u6280\u80FD/hooks/AGENTS \u5185\u5BB9\uFF09");
  process.exit(1);
}
