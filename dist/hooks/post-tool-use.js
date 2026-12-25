// src/hooks/post-tool-use.ts
import { readFileSync as readFileSync4, existsSync as existsSync3 } from "node:fs";

// src/lib/guard.ts
import { join as join4 } from "node:path";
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
function liteTier(content) {
  return markdown(content).lines.some((line) => /^档位[：:]\s*精简\s*$/.test(line));
}
function validateArtifact(fileName2, content) {
  const required = ARTIFACT_SCHEMAS[fileName2];
  if (!required) return [];
  const list = fileName2 === "02-design-plan.md" && liteTier(content) ? required.map((h) => h === "## \u4E09\u3001\u67B6\u6784/\u6570\u636E\u8BBE\u8BA1" ? "## \u4E09\u3001\u6280\u672F\u8981\u70B9" : h) : required;
  const headers = sections(content);
  return list.filter((h) => !headers.has(h)).map((h) => `\u7F3A\u5931\u7AE0\u8282\uFF1A${h}`);
}
function markdown(content) {
  const lines = [];
  const manifests = [];
  let fence = "";
  let manifest;
  let comment = false;
  for (let line of content.split(/\r?\n/)) {
    if (fence) {
      const plain = line.trimEnd().replace(/^ {0,3}/, "");
      if (plain.startsWith(fence) && /^(`+|~+)$/.test(plain)) {
        if (manifest) manifests.push(manifest.join("\n"));
        manifest = void 0;
        fence = "";
      } else manifest?.push(line);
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
      if (/^~~~flowneo[ \t]*$/.test(line)) manifest = [];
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
function readBinding(cwd, sessionId) {
  assertSessionId(sessionId);
  const raw = readProjectFile(cwd, ".flow-neo/sessions/" + sessionId + ".md")?.toString();
  const slug = raw?.match(/^task:\s*(\S+)\s*$/m)?.[1];
  return slug ? safeName(slug) : null;
}
function parseSessionId(input2) {
  try {
    const v = JSON.parse(input2)?.session_id;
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
function readConfig(cwd) {
  return inspectConfig(cwd).config;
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
function classify(cwd, input2) {
  const name = input2.tool_name ?? "";
  const args = input2.tool_input ?? {};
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
function observation(cwd, w, input2, op, event, reason) {
  const o = {
    id: hash(input2.tool_use_id || randomUUID5()),
    taskId: w.taskId,
    revision: w.revision,
    requestId: w.design?.requestId,
    runId: w.execution?.runId,
    seq: w.seq,
    bindingEpoch: w.bindingEpoch,
    tool: input2.tool_name ?? "?",
    event,
    at: (/* @__PURE__ */ new Date()).toISOString(),
    kind: op.kind,
    paths: op.paths,
    reason
  };
  const root = taskRoot(w.slug) + "/observations/" + o.id;
  const suffix = event === "allowed" || event === "denied" ? ".pre.json" : ".post.json";
  const path = root + suffix;
  if (!read(cwd, path)) put(cwd, path, json(o));
  return o;
}
function postTool(cwd, sid, input2) {
  const slug = sid && readBinding(cwd, sid);
  if (!sid || !slug || !read(cwd, taskRoot(slug) + "/workflow.json")) return;
  const op = classify(cwd, input2);
  if (op.kind === "read") return;
  return taskLock(cwd, slug, () => {
    const w = load(cwd, slug);
    refresh(cwd, w);
    const current = taskRoot(slug) + "/" + files[stageOf(w) - 1];
    if (op.paths.length && op.paths.every((p) => p === current) && !["pending", "approved"].includes(w.state))
      return;
    const raw = input2.tool_use_id && read(cwd, taskRoot(slug) + "/observations/" + hash(input2.tool_use_id) + ".pre.json");
    const pre = raw ? JSON.parse(raw) : void 0;
    const response = input2.tool_response;
    const failed = response && typeof response === "object" && ("is_error" in response && response.is_error || "success" in response && response.success === false);
    const paired = pre && pre.taskId === w.taskId && pre.bindingEpoch === w.bindingEpoch && pre.tool === input2.tool_name && pre.kind === op.kind && hash(pre.paths) === hash(op.paths);
    const ok = paired && pre.event === "allowed" && pre.runId === w.execution?.runId;
    const event = failed ? "failure" : paired && op.kind === "write" && response !== void 0 ? "success" : "unknown";
    const o = observation(cwd, w, input2, op, event);
    if (failed) return;
    if (!ok || w.state !== "implementing" || w.holds.length) {
      if (!w.holds.includes("unverified-write")) {
        w.holds.push("unverified-write");
        record(w, { actionId: o.id, fingerprint: "unverified" }, "hold", w.state, "\u5199\u5165\u4E0E\u6388\u6743\u4E0D\u7B26\uFF0C\u8BF7\u6838\u5BF9\u5DEE\u5F02");
        save(cwd, w);
      }
      return "FlowNeo \u5199\u5165\u8BC1\u636E\u5F02\u5E38\uFF0C\u5DF2\u6682\u505C\u3002\u8BF7\u6838\u5BF9\u5DEE\u5F02\u540E\u51B3\u5B9A\u662F\u5426\u6062\u590D\u3002";
    }
    if (event === "success" && w.execution && !w.execution.firstObservedWrite) {
      w.execution.firstObservedWrite = o.id;
      save(cwd, w);
    }
    if (event === "unknown") return "FlowNeo \u65E0\u6CD5\u786E\u8BA4\u8BE5\u5DE5\u5177\u7684\u5168\u90E8\u6587\u4EF6\u5199\u5165\uFF0C\u8BF7\u6838\u5BF9\u5DEE\u5F02\u3002";
  });
}

// src/hooks/post-tool-use.ts
import { basename } from "node:path";
var input = {};
try {
  const raw = readFileSync4(0, "utf8");
  input = JSON.parse(raw);
  const message = postTool(process.cwd(), parseSessionId(raw), input);
  if (message) {
    process.stdout.write(
      JSON.stringify({ hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message } })
    );
    process.exit(0);
  }
} catch (e) {
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: "FlowNeo \u89C2\u5BDF\u5931\u8D25 " + String(e) }
    })
  );
  process.exit(0);
}
var filePath = input.tool_input?.file_path ?? input.tool_input?.filePath ?? "";
var fileName = basename(filePath);
if (!filePath.includes(".flow-neo") || !(fileName in ARTIFACT_SCHEMAS)) process.exit(0);
if (!existsSync3(filePath)) process.exit(0);
var warnings = validateArtifact(fileName, readFileSync4(filePath, "utf8"));
if (warnings.length > 0) {
  const strict = readConfig(process.cwd()).schema.strictness === "strict";
  const tail = strict ? "\uFF08strict \u6A21\u5F0F\uFF1A\u8BF7\u7ACB\u5373\u8865\u9F50\u540E\u518D\u7EE7\u7EED\uFF09" : "";
  const message = `\u3010FlowNeo Schema\u3011${fileName} \u6821\u9A8C\u8B66\u544A\uFF08\u4EC5\u63D0\u793A\u4E0D\u963B\u65AD\uFF09\uFF1A
  - ${warnings.join("\n  - ")}
  \u8BF7\u8865\u9F50\u4E0A\u8FF0\u7F3A\u5931\u7AE0\u8282\u540E\u7EE7\u7EED${tail}`;
  process.stdout.write(
    JSON.stringify({
      hookSpecificOutput: { hookEventName: "PostToolUse", additionalContext: message }
    })
  );
}
process.exit(0);
