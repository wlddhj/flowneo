// src/hooks/user-prompt-submit.ts
import { readFileSync as readFileSync5 } from "node:fs";
import { randomUUID as randomUUID8 } from "node:crypto";

// src/lib/inject.ts
function hookContext(event, context) {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: event, additionalContext: context }
  });
}

// src/lib/workflow-store.ts
import { randomUUID as randomUUID3 } from "node:crypto";
import { existsSync as existsSync2, mkdirSync as mkdirSync3, readdirSync as readdirSync2, rmSync as rmSync3, writeFileSync as writeFileSync3, renameSync as renameSync2 } from "node:fs";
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
function requireFlow(condition, message2) {
  if (!condition) throw Error(message2);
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
function record(w, op, event, to, reason = "", evidence) {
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
  record(w, op, "invalidate", stage === 1 ? "exploring" : "draft", reason);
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
function readBinding(cwd2, sessionId2) {
  assertSessionId(sessionId2);
  const raw = readProjectFile(cwd2, ".flow-neo/sessions/" + sessionId2 + ".md")?.toString();
  const slug = raw?.match(/^task:\s*(\S+)\s*$/m)?.[1];
  return slug ? safeName(slug) : null;
}
var RE_TASK = /^task:\s*(.*)$/m;
var RE_STAGE = /^stage:\s*(.*)$/m;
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
function readConfig(cwd2) {
  return inspectConfig(cwd2).config;
}
function checkedConfig(cwd2) {
  const { config, errors } = inspectConfig(cwd2);
  if (errors.length) throw Error("INVALID_CONFIG " + errors.join(", "));
  return config;
}

// src/lib/workflow-store.ts
var taskRoot = (slug) => ".flow-neo/tasks/" + safeName(slug);
var json = (x) => JSON.stringify(x, null, 2) + "\n";
var hash = (x) => digest(JSON.stringify(x));
function put(cwd2, path, data) {
  readProjectFile(cwd2, path);
  replaceFile(join3(cwd2, path), Buffer.from(data), 384);
}
function read(cwd2, path) {
  return readProjectFile(cwd2, path)?.toString("utf8");
}
function names(cwd2, relative2) {
  read(cwd2, relative2 + "/.flowneo-check");
  const path = join3(cwd2, relative2);
  return existsSync2(path) ? readdirSync2(path).sort() : [];
}
function lock(cwd2, name, run) {
  const rel = ".flow-neo/runtime/" + name + ".lock";
  const path = join3(cwd2, rel);
  const body = json({ pid: process.pid, id: randomUUID3() });
  const start2 = Date.now();
  for (; ; ) {
    requireFlow(Date.now() - start2 < 1200, "LOCK_BUSY " + name);
    const old = read(cwd2, rel);
    if (old !== void 0) {
      try {
        const { pid } = JSON.parse(old);
        if (Number.isSafeInteger(pid) && pid > 0) process.kill(pid, 0);
      } catch (error) {
        if (error.code === "ESRCH" && read(cwd2, rel) === old) {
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
    mkdirSync3(join3(cwd2, ".flow-neo/runtime"), { recursive: true });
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
    if (read(cwd2, rel) === body) rmSync3(path);
  }
}
var projectLock = (cwd2, run) => lock(cwd2, "project", run);
var taskLock = (cwd2, slug, run) => lock(cwd2, "task-" + safeName(slug), run);
function projectId(cwd2, create = false) {
  const rel = ".flow-neo/runtime/project-id";
  const id = read(cwd2, rel);
  if (!id && create && id === void 0) {
    const value = randomUUID3();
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
  requireFlow(raw, "MIGRATION_REQUIRED " + slug);
  const w = JSON.parse(raw);
  requireFlow(
    w?.schemaVersion === 1 && w.slug === slug && Object.hasOwn(stages, w.state) && w.projectId === projectId(cwd2) && w.taskId && /^[A-F0-9]{10}$/.test(w.requestId) && w.seq > 0 && w.seq === w.log?.length && w.log.every((e, i) => e.seq === i + 1 && e.from === (i ? w.log[i - 1].to : "exploring")) && w.log.at(-1)?.to === w.state && Array.isArray(w.holds) && Array.isArray(w.artifacts) && ["required", "waiver"].includes(w.policy?.designMode) && ["required", "waiver"].includes(w.policy.reviewMode) && ["prompt", "auto", "manual"].includes(w.policy.archiveStrategy) && ["auto", "required"].includes(w.policy.guard) && ["ordinary", "simulation"].includes(w.context) && w.context === "simulation" === isSimulation(cwd2),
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
function save(cwd2, w, root = taskRoot(w.slug)) {
  put(cwd2, root + "/workflow.json", json(w));
  put(cwd2, root + "/status.md", summary(w));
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
function bindIndex(cwd2, w) {
  if (w.ownerSession) put(cwd2, bindingFile(w.ownerSession), bindingText(w));
}
function unbind(cwd2, w) {
  if (w.ownerSession && matches(cwd2, w, w.ownerSession)) rmSync3(join3(cwd2, bindingFile(w.ownerSession)));
}
function canSwitch(cwd2, sid, slug) {
  const active = readBinding(cwd2, sid);
  if (!active || active === slug) return true;
  const w = load(cwd2, active);
  return w.holds.length > 0 || w.state === "cancelled" || w.state === "retained";
}

// src/lib/engine.ts
import { randomUUID as randomUUID7 } from "node:crypto";

// src/lib/archive.ts
import { randomUUID as randomUUID6 } from "node:crypto";
import { existsSync as existsSync4, mkdirSync as mkdirSync4, readdirSync as readdirSync4, renameSync as renameSync4, rmSync as rmSync5 } from "node:fs";
import { join as join5 } from "node:path";

// src/lib/approval.ts
import { randomUUID as randomUUID5 } from "node:crypto";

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

// src/lib/design.ts
var files = Object.keys(ARTIFACT_SCHEMAS);
function artifact(cwd2, w, n, check = true) {
  const name = files[n - 1];
  const body = read(cwd2, taskRoot(w.slug) + "/" + name)?.replace(/\r\n?/g, "\n");
  requireFlow(body, "VALIDATION_FAILED \u7F3A\u5C11 " + name);
  if (check) assertArtifact(name, body);
  return body;
}
function projectPath(cwd2, raw, allowTask = false) {
  requireFlow(
    typeof raw === "string" && raw.length && !/[\0\r\n]/.test(raw) && !raw.split(/[\\/]/).includes(".."),
    "OUT_OF_SCOPE \u975E\u6CD5\u8DEF\u5F84"
  );
  let base = resolve2(cwd2);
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
  let path = cwd2;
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
function validateScope(cwd2, s) {
  requireFlow(
    typeof s === "string" && !isAbsolute(s) && s.replace(/\/$/, "") === projectPath(cwd2, s),
    "OUT_OF_SCOPE \u53EA\u63A5\u53D7\u76F8\u5BF9\u6587\u4EF6\u548C\u4EE5 / \u7ED3\u5C3E\u7684\u76EE\u5F55"
  );
  const st = lstatSync3(join4(cwd2, s), { throwIfNoEntry: false });
  requireFlow(!st || st.isDirectory() === s.endsWith("/"), "OUT_OF_SCOPE \u6587\u4EF6\u6216\u76EE\u5F55\u4E0D\u5339\u914D");
}
function tree(cwd2, scope) {
  const out = /* @__PURE__ */ Object.create(null);
  function collect(s) {
    validateScope(cwd2, s);
    if (!existsSync3(join4(cwd2, s))) return;
    if (s.endsWith("/")) {
      for (const f of readdirSync3(join4(cwd2, s), { withFileTypes: true }).sort(
        (a, b) => a.name.localeCompare(b.name)
      )) {
        collect(s + f.name + (f.isDirectory() ? "/" : ""));
      }
    } else out[s] = digest(readFileSync4(join4(cwd2, s)));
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
function manifest(cwd2, body, need) {
  const m = block(body);
  requireFlow(
    Array.isArray(m?.scope) && m.scope.length && Array.isArray(m.questions) && Array.isArray(m.tasks) && m.tasks.length,
    "VALIDATION_FAILED scope/questions/tasks"
  );
  m.scope.forEach((s) => validateScope(cwd2, s));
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
function submit(cwd2, w, waiver) {
  const need = artifact(cwd2, w, 1);
  const plan = waiver ? null : artifact(cwd2, w, 2);
  if (plan) requireFlow(liteTier(plan) === liteTier(need), "VALIDATION_FAILED \u6863\u4F4D\u4E0D\u4E00\u81F4");
  const { questions, tasks, scope } = manifest(cwd2, plan ?? need, need);
  requireFlow(!waiver || !questions.length, "APPROVAL_REQUIRED \u6709\u672A\u51B3\u95EE\u9898\uFF0C\u5148\u8D70\u8BBE\u8BA1");
  const revision = w.revision + 1;
  w.checks.pending = hash(tree(cwd2, scope));
  const inputDigest = digest(need);
  const designDigest = plan ? digest(plan) : null;
  const d = {
    revision,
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
  d.digest = identity(w, d, revision, inputDigest, designDigest);
  const old = w.prior;
  if (old && old.inputDigest === inputDigest && hash(old.scope) === hash(scope) && hash(old.tasks) === hash(tasks)) {
    const same = (id) => {
      const q = questions.find((q2) => q2.id === id);
      const prev = old.questions.find((p) => p.id === id);
      return !!q && !!prev && hash(q) === hash(prev) && (q.depends ?? []).every(same);
    };
    for (const [id, answer] of Object.entries(old.answers)) if (same(id)) d.answers[id] = answer;
  }
  const dir = revisionDir(w, revision);
  const tmp = dir + "." + randomUUID4();
  try {
    put(cwd2, tmp + "/" + files[0], need);
    if (plan) put(cwd2, tmp + "/" + files[1], plan);
    put(cwd2, tmp + "/manifest.json", json(d));
    if (existsSync3(join4(cwd2, dir))) renameSync3(join4(cwd2, dir), join4(cwd2, dir + ".orphan-" + randomUUID4()));
    renameSync3(join4(cwd2, tmp), join4(cwd2, dir));
  } finally {
    if (existsSync3(join4(cwd2, tmp))) rmSync4(join4(cwd2, tmp), { recursive: true });
  }
  w.design = d;
  w.revision = revision;
  w.artifacts = files.slice(0, waiver ? 1 : 2);
}
function drift(cwd2, w) {
  const d = w.design;
  if (!d) return null;
  const dir = revisionDir(w, w.revision);
  for (const [n, expected] of [d.inputDigest, d.designDigest].entries()) {
    if (expected === null) continue;
    const current = read(cwd2, taskRoot(w.slug) + "/" + files[n])?.replace(/\r\n?/g, "\n");
    const original = read(cwd2, dir + "/" + files[n]);
    if (!current || current !== original || digest(current) !== expected) return n ? 2 : 1;
  }
  const frozen = JSON.parse(read(cwd2, dir + "/manifest.json") ?? "null");
  if (!frozen || frozen.digest !== d.digest || d.revision !== w.revision || [d, frozen].some((m) => identity(w, m, m.revision, m.inputDigest, m.designDigest) !== d.digest) || w.decision && w.decision.approvedDigest !== approvalHash(d))
    return 2;
  return null;
}
function proof(cwd2, w, n) {
  const body = artifact(cwd2, w, n);
  if (n === 3) {
    const results = block(body);
    const current = tree(cwd2, w.design.scope);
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
  put(cwd2, taskRoot(w.slug) + "/runs/" + w.execution.runId + "/" + files[n - 1], body);
}
function verifyProofs(cwd2, w) {
  const delivered = w.state === "retained" || w.state === "archive_pending";
  requireFlow(w.execution && w.checks.tree, "VALIDATION_FAILED \u7F3A\u5C11\u6267\u884C\u8BB0\u5F55");
  const required = [3];
  if (w.state !== "reviewing" && w.policy.reviewMode !== "waiver") required.push(4);
  if (delivered) required.push(5);
  for (const n of required) {
    const body = artifact(cwd2, w, n);
    const frozen = read(cwd2, taskRoot(w.slug) + "/runs/" + w.execution.runId + "/" + files[n - 1]);
    requireFlow(body === frozen && digest(body) === w.checks[n], "VALIDATION_FAILED \u5DE5\u4EF6\u6539\u53D8 " + n);
  }
  if (!delivered)
    requireFlow(w.checks.tree === hash(tree(cwd2, w.design.scope)), "VALIDATION_FAILED \u6210\u679C\u6539\u53D8\uFF0C\u8BF7\u9000\u56DE 03");
}

// src/lib/approval.ts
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
    record(w, op, "answer", "pending", "", evidence);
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
  record(w, op, waiver ? "policy_waiver" : "approve", waiver ? "exploring" : "approved", w.decision.kind, evidence);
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
function inventory(cwd2, root) {
  const entries = [];
  function visit(path) {
    for (const f of readdirSync4(join5(cwd2, root, path), { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const rel = path + f.name;
      if (rel === "workflow.json" || rel === "status.md") continue;
      if (f.isDirectory()) visit(rel + "/");
      else entries.push([rel, digest(readProjectFile(cwd2, root + "/" + rel))]);
    }
  }
  visit("");
  return hash(entries);
}
var pointer = (slug) => ".flow-neo/runtime/archive-" + safeName(slug) + ".json";
function transfer(cwd2, w, source, journal) {
  const tx = w.archive;
  const target = ".flow-neo/history/" + safeName(tx.target);
  const atSource = existsSync4(join5(cwd2, source));
  const root = atSource ? source : target;
  requireFlow(w.state === "archiving" && inventory(cwd2, root) === tx.manifest, "RECOVERY_REQUIRED \u6E05\u5355\u4E0D\u4E00\u81F4");
  if (atSource) {
    if (!existsSync4(join5(cwd2, target))) {
      names(cwd2, ".flow-neo/history");
      mkdirSync4(join5(cwd2, ".flow-neo/history"), { recursive: true });
      mkdirSync4(join5(cwd2, target));
    }
    requireFlow(!names(cwd2, target).length, "RECOVERY_REQUIRED \u4E24\u5904\u5747\u6709\u5185\u5BB9");
    renameSync4(join5(cwd2, source), join5(cwd2, target));
  }
  requireFlow(inventory(cwd2, target) === tx.manifest, "RECOVERY_REQUIRED \u6E05\u5355\u4E0D\u4E00\u81F4");
  record(w, { actionId: tx.id, fingerprint: tx.manifest }, "archived", "archived", tx.target);
  save(cwd2, w, target);
  unbind(cwd2, w);
  rmSync5(join5(cwd2, journal), { force: true });
  return w;
}
function archive(cwd2, slug, c, interrupt) {
  return projectLock(
    cwd2,
    () => taskLock(cwd2, slug, () => {
      const source = taskRoot(slug);
      const journal = pointer(slug);
      const raw = read(cwd2, journal);
      if (raw) {
        const tx = JSON.parse(raw);
        const target2 = ".flow-neo/history/" + safeName(tx.target);
        const root = existsSync4(join5(cwd2, source)) ? source : target2;
        const w2 = load(cwd2, slug, root);
        requireFlow(w2.taskId === tx.taskId, "RECOVERY_REQUIRED \u4EFB\u52A1\u4E0D\u7B26");
        if (!w2.archive && root === source) {
          rmSync5(join5(cwd2, journal));
          return w2;
        }
        requireFlow(w2.archive?.id === tx.id && w2.archive?.target === tx.target, "RECOVERY_REQUIRED \u4E8B\u52A1\u4E0D\u7B26");
        if (w2.state === "archived" && root === target2) {
          unbind(cwd2, w2);
          rmSync5(join5(cwd2, journal));
          return w2;
        }
        return transfer(cwd2, w2, source, journal);
      }
      const w = load(cwd2, slug);
      requireFlow(
        c?.action === "move" && w.taskId === c.taskId && w.seq === c.expected && ["retained", "archive_pending"].includes(w.state),
        "INVALID_TRANSITION \u5F52\u6863\u8BF7\u6C42\u5DF2\u8FC7\u671F"
      );
      if (w.policy.archiveStrategy !== "auto") {
        checkUser(w, c.evidence);
        requireFlow(
          c.request === code(w) && (matches(cwd2, w, c.session) || c.evidence.source === "local_interactive"),
          "STALE_REQUEST"
        );
      }
      requireFlow(!w.holds.length && validDecision(w) && !drift(cwd2, w) && w.checks[5], "VALIDATION_FAILED \u5F52\u6863");
      verifyProofs(cwd2, w);
      const date = /* @__PURE__ */ new Date();
      const base = new Date(+date - date.getTimezoneOffset() * 6e4).toISOString().slice(0, 10).replaceAll("-", "") + "-" + slug;
      const used = names(cwd2, ".flow-neo/history");
      let target = base;
      for (let i = 2; used.includes(target); i++) target = base + "-" + i;
      w.archive = { id: randomUUID6(), target: safeName(target), manifest: inventory(cwd2, source) };
      put(cwd2, journal, json({ ...w.archive, taskId: w.taskId }));
      record(
        w,
        { actionId: c.actionId, fingerprint: hash(c) },
        "move",
        "archiving",
        w.policy.archiveStrategy,
        c.evidence
      );
      save(cwd2, w);
      interrupt?.();
      return transfer(cwd2, w, source, journal);
    })
  );
}

// src/lib/engine.ts
function command(w, input, evidence) {
  return { ...input, taskId: w.taskId, session: w.ownerSession, expected: w.seq, actionId: randomUUID7(), evidence };
}
function coverage(cwd2, sid) {
  if (!sid) return "workflow-only";
  const raw = read(cwd2, ".flow-neo/runtime/guard-" + hash(sid) + ".json");
  if (!raw) return "workflow-only";
  const info = JSON.parse(raw);
  if (info.protocol !== 1 || info.conflict) return "conflict";
  return info.probe && info.expires > Date.now() ? "verified" : "partial";
}
function conflict(cwd2, w, ranges = w.design?.scope ?? []) {
  for (const slug of names(cwd2, ".flow-neo/tasks")) {
    if (slug === w.slug) continue;
    let other;
    try {
      other = load(cwd2, slug);
    } catch {
      continue;
    }
    if (other.state === "implementing" && !other.holds.length && overlaps(ranges, other.design?.scope ?? []))
      return slug;
  }
}
function guardCheck(cwd2, w) {
  const g = coverage(cwd2, w.ownerSession);
  requireFlow(g !== "conflict" && (w.policy.guard !== "required" || g === "verified"), "GUARD_UNAVAILABLE " + g);
  requireFlow(
    !w.checks.guard || w.checks.guard === g || g === "verified" || w.checks.guard === "workflow-only" && g === "partial",
    "GUARD_UNAVAILABLE \u8986\u76D6\u964D\u7EA7\uFF0C\u9700\u91CD\u65B0\u786E\u8BA4\u6062\u590D"
  );
}
function checkStart(cwd2, w) {
  requireFlow(!w.holds.length && validDecision(w) && !drift(cwd2, w), "APPROVAL_REQUIRED");
  requireFlow(w.ownerSession && matches(cwd2, w, w.ownerSession), "BINDING_CONFLICT");
  guardCheck(cwd2, w);
  const owner = conflict(cwd2, w);
  requireFlow(!owner, "OUT_OF_SCOPE \u8DEF\u5F84\u5DF2\u88AB\u5360\u7528 " + owner);
}
function start(cwd2, w, op, evidence, rework = false) {
  checkStart(cwd2, w);
  const scope = w.design.scope;
  const baseline = w.checks.baseline ?? JSON.stringify(tree(cwd2, scope));
  w.checks = { baseline, guard: coverage(cwd2, w.ownerSession) };
  w.artifacts = w.artifacts.filter((a) => files.indexOf(a) < 2);
  w.execution = {
    startSeq: w.seq + 1,
    runId: randomUUID7(),
    decisionId: w.decision.decisionId,
    startEvidence: evidence
  };
  record(w, op, rework ? "rework" : "start", "implementing", "", evidence);
}
function writable(cwd2, w) {
  requireFlow(
    w.state === "implementing" && w.execution && w.execution.decisionId === w.decision?.decisionId && w.execution.startSeq > w.decision.seq && w.log[w.execution.startSeq - 1]?.runId === w.execution.runId,
    "START_REQUIRED " + w.state
  );
  checkStart(cwd2, w);
}
function inspect(cwd2, w, viewer = w.ownerSession) {
  const blockers = [...w.holds];
  if (!done(w) && drift(cwd2, w)) blockers.push("STALE_REQUEST");
  if (viewer !== w.ownerSession) blockers.push("BINDING_CONFLICT");
  if (w.state === "pending") blockers.push("APPROVAL_REQUIRED");
  if (w.state === "approved") blockers.push("START_REQUIRED");
  if (w.state === "implementing" || w.state === "approved") {
    try {
      checkedConfig(cwd2);
      if (w.state === "implementing") writable(cwd2, w);
      else checkStart(cwd2, w);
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
    guardCoverage: coverage(cwd2, w.ownerSession),
    nextAction: w.holds.length ? "\u6392\u9664\u6682\u505C\u539F\u56E0\u5E76\u660E\u786E\u6062\u590D" : nextSteps[w.state]
  };
}
function refresh(cwd2, w) {
  if (done(w)) return;
  const stage = drift(cwd2, w);
  if (!stage && w.design && w.checks.pending && !w.holds.includes("unverified-write") && w.checks.pending !== hash(tree(cwd2, w.design.scope))) {
    w.holds.push("unverified-write");
    record(
      w,
      { actionId: randomUUID7(), fingerprint: "external-drift" },
      "hold",
      w.state,
      "\u6279\u51C6\u524D\u6587\u4EF6\u53D8\u5316\uFF0C\u8BF7\u6838\u5BF9\u5DEE\u5F02"
    );
    save(cwd2, w);
    return;
  }
  if (stage) {
    invalidate(w, { actionId: randomUUID7(), fingerprint: "drift" }, stage, "\u9700\u6C42\u6216\u65B9\u6848\u5DF2\u53D8\u66F4");
    save(cwd2, w);
  }
}
function requireDesign(cwd2, slug, session) {
  taskLock(cwd2, slug, () => {
    const w = load(cwd2, slug);
    requireFlow(matches(cwd2, w, session), "BINDING_CONFLICT");
    if (w.policy.designMode !== "waiver" || done(w)) return;
    const op = { actionId: randomUUID7(), fingerprint: "require-design" };
    w.policy.designMode = "required";
    w.policy.policySource = "explicit";
    if (w.state === "exploring") {
      w.requestId = requestCode();
      record(w, op, "require-design", "exploring", "\u7528\u6237\u8981\u6C42\u5148\u5BA1\u9605\u65B9\u6848");
    } else invalidate(w, op, 2, "\u7528\u6237\u8981\u6C42\u5148\u5BA1\u9605\u65B9\u6848");
    save(cwd2, w);
  });
}
function execute(cwd2, slug, c) {
  if (c.action === "move") return archive(cwd2, slug, c);
  if (c.action === "recover") return archive(cwd2, slug);
  const result = projectLock(
    cwd2,
    () => taskLock(cwd2, slug, () => {
      const w = load(cwd2, slug);
      const { action, actionId, reason = "", session, evidence } = c;
      const previous = action === "bind" ? structuredClone(w) : null;
      const op = { actionId, fingerprint: hash(c) };
      requireFlow(w.taskId === c.taskId && actionId, "STALE_REQUEST");
      const old = w.log.find((e) => e.actionId === actionId);
      if (old) {
        requireFlow(old.fingerprint === op.fingerprint, "ACTION_CONFLICT");
        return w;
      }
      refresh(cwd2, w);
      requireFlow(c.expected === w.seq && (!c.request || c.request === code(w)), "STALE_REQUEST");
      requireFlow(actions(w).includes(action), "INVALID_TRANSITION " + w.state + " " + action);
      if (w.holds.includes("unverified-write") && action === "resume") {
        requireFlow(evidence && c.request === code(w), "APPROVAL_REQUIRED \u8BF7\u6838\u5BF9\u73B0\u573A\u5DEE\u5F02");
      }
      if (action !== "bind" && !matches(cwd2, w, session)) {
        requireFlow(
          evidence?.source === "local_interactive" || !session && !w.ownerSession && ["finish", "submit", "revise", "rescope"].includes(action) && stageOf(w) <= 2,
          "BINDING_CONFLICT"
        );
      }
      if (!["pause", "cancel", "revoke"].includes(action)) checkedConfig(cwd2);
      const user = () => {
        checkUser(w, evidence);
        return evidence;
      };
      const event = (state = w.state) => record(w, op, action, state, reason, evidence);
      switch (action) {
        case "bind": {
          requireFlow(session, "BINDING_CONFLICT");
          if (w.ownerSession && w.ownerSession !== session) user();
          requireFlow(canSwitch(cwd2, session, slug), "BINDING_CONFLICT \u8BF7\u5148\u6682\u505C\u5F53\u524D\u4EFB\u52A1");
          if (matches(cwd2, w, session)) return w;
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
            w.checks.pending = hash(tree(cwd2, w.design.scope));
            record(w, op, "accept_baseline", w.state, "\u7528\u6237\u6838\u5BF9\u540E\u4FDD\u7559\u73B0\u573A\uFF0C\u4E0D\u8FFD\u8BA4\u6B64\u524D\u64CD\u4F5C", evidence);
          }
          w.holds = [];
          if (w.state === "implementing") {
            delete w.checks.guard;
            checkStart(cwd2, w);
            w.checks.guard = coverage(cwd2, w.ownerSession);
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
          submit(cwd2, w, false);
          event("pending");
          break;
        case "answer":
        case "approve":
        case "approve-start":
          decide(w, op, c, user());
          if (action === "approve-start") {
            try {
              start(cwd2, w, op, user());
            } catch (e) {
              save(cwd2, w);
              throw e;
            }
          }
          break;
        case "start":
          requireFlow(c.request === code(w), "STALE_REQUEST");
          if (w.state === "exploring") {
            submit(cwd2, w, true);
            authorize(w, op, user(), true);
          }
          start(cwd2, w, op, user());
          break;
        case "finish":
          if (w.state === "exploring") {
            artifact(cwd2, w, 1);
            w.artifacts = [files[0]];
            w.policy.designMode = "required";
            event("draft");
          } else if (w.state === "implementing") {
            writable(cwd2, w);
            proof(cwd2, w, 3);
            event(w.policy.reviewMode === "waiver" ? "delivering" : "reviewing");
            if (w.policy.reviewMode === "waiver") record(w, op, "skip_review", w.state, "stages.skipReview");
          } else {
            requireFlow(
              validDecision(w) && w.checks[3] && (w.policy.reviewMode === "waiver" || w.checks[4]),
              "VALIDATION_FAILED"
            );
            verifyProofs(cwd2, w);
            proof(cwd2, w, 5);
            event(w.policy.archiveStrategy === "manual" ? "retained" : "archive_pending");
          }
          break;
        case "pass":
          requireFlow(validDecision(w) && w.checks[3], "VALIDATION_FAILED");
          verifyProofs(cwd2, w);
          proof(cwd2, w, 4);
          event("delivering");
          break;
        case "return":
          requireFlow(reason.trim() && w.execution, "VALIDATION_FAILED \u9700\u8981\u95EE\u9898\u7F16\u53F7");
          record(w, op, "review_issue", w.state, reason);
          start(cwd2, w, op, w.execution.startEvidence, true);
          break;
        case "keep":
          user();
          event("retained");
          break;
        case "move":
        case "recover":
          throw Error("RECOVERY_REQUIRED \u8BF7\u4F7F\u7528\u5F52\u6863\u4E8B\u52A1");
      }
      save(cwd2, w);
      if (previous) {
        bindIndex(cwd2, w);
        if (previous.ownerSession !== w.ownerSession) unbind(cwd2, previous);
      }
      if (w.state === "cancelled" || w.state === "retained") unbind(cwd2, w);
      return w;
    })
  );
  if (result.state === "archive_pending" && result.policy.archiveStrategy === "auto") {
    return archive(cwd2, slug, command(result, { action: "move" }));
  }
  return result;
}

// src/lib/router.ts
var RE_TASK2 = /^task:\s*(.*)$/m;
var RE_STAGE2 = /^stage:\s*(.*)$/m;
function readStatus(cwd2, slug) {
  if (read(cwd2, taskRoot(slug) + "/workflow.json")) {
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
function formatOtherTasks(cwd2, exceptSlug) {
  const others = listTasks(cwd2).filter((t) => t.slug !== exceptSlug);
  if (others.length === 0) return "";
  const MAX = 5;
  const shown = others.slice(0, MAX).map((t) => `${t.slug}\uFF08\u9636\u6BB5 ${t.stage || "?"}\uFF09`).join("\u3001");
  return others.length > MAX ? `${shown}\u2026\u53CA ${others.length - MAX} \u4E2A` : shown;
}
function buildTurnReminder(cwd2, sessionId2) {
  const config = readConfig(cwd2);
  const slug = sessionId2 ? readBinding(cwd2, sessionId2) : null;
  if (slug && read(cwd2, taskRoot(slug) + "/workflow.json")) {
    return taskLock(cwd2, slug, () => {
      const w = load(cwd2, slug);
      refresh(cwd2, w);
      if (!matches(cwd2, w, sessionId2)) return "FlowNeo \u7ED1\u5B9A\u5931\u6548\u3002\u8BF7\u91CD\u65B0\u4EA4\u63A5\u3002";
      const view = inspect(cwd2, w);
      if (!config.reminders.perTurn && !view.blockers.length && view.guardCoverage === "verified") return "";
      return "\u3010FlowNeo\u3011" + slug + " \u9636\u6BB5 " + view.stage + " " + view.state + " \xB7 " + view.nextAction + " \xB7 \u8BF7\u6C42 " + view.requestId + " \xB7 \u5F85\u7B54 " + view.openQuestions.join(",") + " \xB7 " + view.blockers.join(",") + " \xB7 \u5199\u524D\u8986\u76D6 " + view.guardCoverage + (w.state === "exploring" && config.stages.multiAgentDiscussion ? " \xB7 \u8C03\u7528\u4E00\u6B21 flowneo-multi-agent-discussion" : "");
    });
  }
  if (config.reminders.perTurn === false) return "";
  const status = slug ? readStatus(cwd2, slug) : null;
  const discussion = config.stages.multiAgentDiscussion && (!status || status.stage === "1") ? "\u65B0\u91CD\u4EFB\u52A1\u5728 01 \u6536\u5C3E\u65F6\u8C03\u7528\u4E00\u6B21 flowneo-multi-agent-discussion\uFF0C\u7528\u6237\u53EF\u8DF3\u8FC7\u3002" : "";
  if (status) {
    const others = formatOtherTasks(cwd2, status.slug);
    const otherPart = others ? `\u5176\u4ED6\u4EFB\u52A1\uFF1A${others}\u3002` : "";
    return `\u3010FlowNeo\u3011\u5B8C\u6574\u4EFB\u52A1 ${status.slug}\uFF08${status.task || "\u672A\u547D\u540D"}\uFF09\uFF0C\u5F53\u524D\u9636\u6BB5 ${status.stage || "?"}\uFF1A\u65E7\u4EFB\u52A1\u8BF7\u5148\u9884\u89C8 task migrate\uFF0C\u7981\u6B62\u6839\u636E\u9636\u6BB5\u6570\u5B57\u63A8\u6D4B\u6388\u6743\u3002${discussion}${otherPart}`;
  }
  const tasks = formatTaskList(cwd2);
  const taskPart = tasks === "\u65E0\u8FDB\u884C\u4E2D\u4EFB\u52A1" ? "" : `\u8FDB\u884C\u4E2D\u4EFB\u52A1\uFF1A${tasks}\u3002`;
  return `\u3010FlowNeo\u3011\u672C\u4F1A\u8BDD\u672A\u7ED1\u5B9A\u4EFB\u52A1\uFF1A\u91CD\u4EFB\u52A1\u2192\u8BF4\u300C\u65B0\u4EFB\u52A1 <\u540D\u79F0>\u300D\u521B\u5EFA\u5E76\u7ED1\u5B9A\uFF1B\u7EE7\u7EED\u65E2\u6709\u2192\u8BF4\u300C\u7EE7\u7EED <\u540D\u79F0\u6216slug>\u300D\uFF1B\u8F7B\u4EFB\u52A1\u2192\u76F4\u63A5\u505A\uFF0C\u4E0D\u7559\u4EFB\u4F55\u6587\u4EF6\u3002${discussion}${taskPart}`;
}
function safeTurnReminder(cwd2, sessionId2) {
  try {
    return buildTurnReminder(cwd2, sessionId2);
  } catch {
    return "FlowNeo \u72B6\u6001\u5F02\u5E38\uFF0C\u8BF7\u8FD0\u884C doctor \u68C0\u67E5\u5F53\u524D\u4EFB\u52A1\u3002";
  }
}

// src/hooks/user-prompt-submit.ts
var cwd = process.cwd();
var sessionId = null;
var message = "";
try {
  const raw = readFileSync5(0, "utf8");
  sessionId = parseSessionId(raw);
  const input = JSON.parse(raw);
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  const slug = sessionId && readBinding(cwd, sessionId);
  const requiresDesign = /先.{0,12}(?:设计|方案)|确认后|批准后|暂不(?:编码|开发)|只(?:做|看)方案/.test(prompt);
  if (sessionId && prompt && !slug) {
    const path = ".flow-neo/runtime/input-" + hash(sessionId) + ".json";
    if (requiresDesign) {
      put(cwd, path, json({ design: true }));
    }
  }
  if (sessionId && slug && prompt && read(cwd, taskRoot(slug) + "/workflow.json")) {
    const w = load(cwd, slug);
    let intent = parseIntent(prompt);
    if (!intent && requiresDesign && w.policy.designMode === "waiver") {
      requireDesign(cwd, slug, sessionId);
      message = "\u672C\u4EFB\u52A1\u5FC5\u987B\u5148\u5C55\u793A\u65B9\u6848\uFF0C\u4F7F\u7528 task status \u6838\u5BF9\u5F53\u524D\u9636\u6BB5\u3002";
    }
    if (!intent && /^(?:暂停|撤回|停止开发|先别动手|取消任务)/.test(prompt) && !w.holds.length) {
      intent = { action: "pause", reason: "\u7B49\u5F85\u7528\u6237\u6838\u5B9E\u505C\u6B62\u6307\u4EE4" };
    }
    if (intent) {
      const ref = hash([sessionId, input.turn_id ?? input.event_id ?? randomUUID8(), intent]);
      const c = command(w, intent, { source: w.context === "simulation" ? "simulation" : "host_input", ref });
      c.session = sessionId;
      c.actionId = ref;
      const result = execute(cwd, slug, c);
      message = "FlowNeo \u7528\u6237\u64CD\u4F5C\u7ED3\u679C " + json(inspect(cwd, result));
    }
  }
} catch (e) {
  message = "FlowNeo \u672A\u81EA\u52A8\u653E\u884C\uFF0C\u8BF7\u68C0\u67E5\u72B6\u6001\u3002" + String(e);
}
var reminder = safeTurnReminder(cwd, sessionId);
process.stdout.write(hookContext("UserPromptSubmit", [message, reminder].filter(Boolean).join("\n")));
