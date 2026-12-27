// src/hooks/user-prompt-submit.ts
import { readFileSync as readFileSync3, existsSync as existsSync5 } from "node:fs";

// src/lib/creation-recovery.ts
import { mkdirSync as mkdirSync4, realpathSync as realpathSync4, rmSync as rmSync7 } from "node:fs";

// src/lib/session-constraints.ts
import { realpathSync as realpathSync3, rmSync as rmSync6 } from "node:fs";

// src/lib/workflow-store.ts
import { randomUUID as randomUUID5 } from "node:crypto";
import { existsSync as existsSync3, mkdirSync as mkdirSync3, readdirSync as readdirSync3, rmSync as rmSync5, writeFileSync as writeFileSync3, renameSync as renameSync3 } from "node:fs";
import { join as join5, resolve as resolve2 } from "node:path";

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
function requireFlow(condition, message2) {
  if (!condition) throw Error(message2);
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
  let base = resolve(cwd2);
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
  let path2 = cwd2;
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
function validateScope(cwd2, s) {
  requireFlow(
    typeof s === "string" && !isAbsolute(s) && s.replace(/\/$/, "") === projectPath(cwd2, s),
    "OUT_OF_SCOPE \u53EA\u63A5\u53D7\u76F8\u5BF9\u6587\u4EF6\u548C\u4EE5 / \u7ED3\u5C3E\u7684\u76EE\u5F55"
  );
  const st = lstatSync2(join2(cwd2, s), { throwIfNoEntry: false });
  requireFlow(!st || st.isDirectory() === s.endsWith("/"), "OUT_OF_SCOPE \u6587\u4EF6\u6216\u76EE\u5F55\u4E0D\u5339\u914D");
}
function tree(cwd2, scope) {
  const out = /* @__PURE__ */ Object.create(null);
  function collect(s) {
    validateScope(cwd2, s);
    if (!existsSync(join2(cwd2, s))) return;
    if (s.endsWith("/")) {
      for (const f of readdirSync(join2(cwd2, s), { withFileTypes: true }).sort(
        (a, b) => a.name.localeCompare(b.name)
      )) {
        collect(s + f.name + (f.isDirectory() ? "/" : ""));
      }
    } else out[s] = digest(readFileSync2(join2(cwd2, s)));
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
function snapshot(cwd2, path2, expected) {
  const raw = read(cwd2, path2);
  requireFlow(raw && digest(raw) === expected, "VALIDATION_FAILED \u6279\u6B21\u4F9D\u636E\u7F3A\u5931\u6216\u6539\u53D8 " + path2);
  return JSON.parse(raw);
}
function batch(cwd2, w) {
  const ref = w.batches?.at(-1);
  if (!ref) return;
  return snapshot(cwd2, batchPath(w, ref.runId) + "baseline.json", ref.digest);
}
function adoptBatch(cwd2, w) {
  if (!w.execution || !w.design || !w.checks.baseline || w.batches?.length) return;
  const { runId } = w.execution;
  const scope = w.design.scope, original = JSON.parse(w.checks.baseline);
  const data = json({ scope, known: scope, start: original, original, retired: [], uncertain: [] });
  put(cwd2, batchPath(w, runId) + "baseline.json", data);
  w.batches = [{ runId, revision: w.revision, digest: digest(data) }];
}
function beginBatch(cwd2, w, runId) {
  const scope = w.design.scope;
  const start2 = tree(cwd2, scope);
  if (w.checks.pending) requireFlow(hash(start2) === w.checks.pending, "STALE_REQUEST \u5F00\u5DE5\u65F6\u73B0\u573A\u518D\u6B21\u53D8\u5316");
  const prior = batch(cwd2, w);
  const ref = w.batches?.at(-1);
  let original = start2, known = scope, retired = [], uncertain = [];
  if (prior && ref) {
    const end = ref.closed ? snapshot(cwd2, batchPath(w, ref.runId) + "end.json", ref.closed) : prior.start;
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
  put(cwd2, batchPath(w, runId) + "baseline.json", data);
  w.batches ??= [];
  w.batches.push({ runId, revision: w.revision, digest: digest(data) });
  return JSON.stringify(within(original, scope));
}
function closeBatch(cwd2, w, delivering = false) {
  adoptBatch(cwd2, w);
  const ref = w.batches?.at(-1);
  if (!w.execution || !w.design || !ref || ref.runId !== w.execution.runId || ref.closed) return;
  const end = tree(cwd2, w.design.scope);
  if (delivering) requireFlow(w.checks.tree === hash(end), "VALIDATION_FAILED \u4EA4\u4ED8\u671F\u95F4\u73B0\u573A\u6539\u53D8");
  const data = json(end);
  put(cwd2, batchPath(w, ref.runId) + "end.json", data);
  ref.closed = digest(data);
}
function changeSet(cwd2, w, current = tree(cwd2, w.design.scope)) {
  const active = batch(cwd2, w);
  if (active) requireFlow(w.batches?.at(-1)?.runId === w.execution?.runId, "VALIDATION_FAILED \u6279\u6B21\u5F15\u7528\u4E0D\u7B26");
  const original = active ? within(active.original, active.scope) : JSON.parse(w.checks.baseline);
  return {
    batch: changed(active?.start ?? original, current),
    cumulative: changed(original, current),
    retired: active?.retired ?? [],
    uncertain: active?.uncertain ?? []
  };
}
function pendingTree(cwd2, w) {
  if (!w.checks.pending) return;
  const raw = read(cwd2, revisionDir(w, w.revision) + "/pending-" + w.checks.pending + ".json");
  if (!raw) return;
  const data = JSON.parse(raw);
  requireFlow(hash(data) === w.checks.pending, "VALIDATION_FAILED \u5F85\u786E\u8BA4\u57FA\u7EBF\u5F02\u5E38");
  return data;
}
function acceptTree(cwd2, w, current) {
  const id = hash(current);
  put(cwd2, revisionDir(w, w.revision) + "/pending-" + id + ".json", json(current));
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
  const pending2 = tree(cwd2, scope);
  w.checks.pending = hash(pending2);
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
  pruneAnswers(d);
  const dir = revisionDir(w, revision);
  const tmp = dir + "." + randomUUID3();
  try {
    put(cwd2, tmp + "/" + files[0], need);
    if (plan) put(cwd2, tmp + "/" + files[1], plan);
    put(cwd2, tmp + "/manifest.json", json(d));
    put(cwd2, tmp + "/pending-" + w.checks.pending + ".json", json(pending2));
    if (existsSync(join2(cwd2, dir))) renameSync2(join2(cwd2, dir), join2(cwd2, dir + ".orphan-" + randomUUID3()));
    renameSync2(join2(cwd2, tmp), join2(cwd2, dir));
  } finally {
    if (existsSync(join2(cwd2, tmp))) rmSync2(join2(cwd2, tmp), { recursive: true });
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
    requireFlow(original && digest(original) === expected, "INVALID_STATE \u7F3A\u5C11\u6216\u635F\u574F\u7684\u8BBE\u8BA1\u5FEB\u7167 " + files[n]);
    if (current !== original) return n ? 2 : 1;
  }
  let frozen;
  try {
    frozen = JSON.parse(read(cwd2, dir + "/manifest.json") ?? "null");
  } catch {
    throw Error("INVALID_STATE \u8BBE\u8BA1\u6E05\u5355\u65E0\u6CD5\u89E3\u6790");
  }
  if (!frozen || frozen.digest !== d.digest || !!w.log[d.submittedSeq - 1]?.snapshotDigest && hash(frozen) !== w.log[d.submittedSeq - 1].snapshotDigest || d.revision !== w.revision || [d, frozen].some((m) => identity(w, m, m.revision, m.inputDigest, m.designDigest) !== d.digest) || w.decision && w.decision.approvedDigest !== approvalHash(d))
    throw Error("INVALID_STATE \u8BBE\u8BA1\u6E05\u5355\u6216\u6279\u51C6\u4F9D\u636E\u4E0D\u7B26");
  return null;
}
function proof(cwd2, w, n) {
  const body = artifact(cwd2, w, n);
  if (n === 3) {
    const results = block(body);
    const current = tree(cwd2, w.design.scope);
    const paths = changeSet(cwd2, w, current).cumulative;
    requireFlow(
      results?.runId === w.execution.runId && results.passed === true && typeof results.tests === "string" && results.tests.trim() && Array.isArray(results.tasks) && hash([...results.tasks].sort()) === hash(w.design.tasks.map((t) => t.id).sort()) && Array.isArray(results.changed) && hash([...results.changed].sort()) === hash(paths),
      "VALIDATION_FAILED \u81EA\u6D4B\u3001\u4EFB\u52A1\u6216\u53D8\u66F4\u6E05\u5355\u4E0D\u7B26"
    );
    w.checks.tree = hash(current);
    if (Object.keys(current).length <= 1e4) {
      const data = json(current);
      if (Buffer.byteLength(data) <= 2 * 1024 * 1024) {
        put(cwd2, batchPath(w, w.execution.runId) + "submitted.json", data);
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
    const seal = block(body);
    const current = tree(cwd2, w.design.scope);
    requireFlow(hash(current) === w.checks.tree, "VALIDATION_FAILED \u4EA4\u4ED8\u671F\u95F4\u73B0\u573A\u6539\u53D8");
    const changes = changeSet(cwd2, w, current);
    if (w.checks.changes)
      requireFlow(json(changes.cumulative) === w.checks.changes, "VALIDATION_FAILED 03 \u7D2F\u8BA1\u53D8\u66F4\u4E0D\u7B26");
    requireFlow(
      seal?.runId === w.execution.runId && Array.isArray(seal.changed) && hash([...seal.changed].sort()) === hash(changes.cumulative),
      "VALIDATION_FAILED 05 \u6279\u6B21\u6216\u7D2F\u8BA1\u53D8\u66F4\u6E05\u5355\u4E0D\u7B26"
    );
    const data = json({
      runId: seal.runId,
      execution: w.checks[3],
      review: w.policy.reviewMode === "waiver" ? "waiver" : w.checks[4],
      changes,
      summary: digest(body)
    });
    put(cwd2, batchPath(w, seal.runId) + "delivery.json", data);
    w.checks.delivery = digest(data);
  }
  w.checks[n] = digest(body);
  if (!w.artifacts.includes(files[n - 1])) w.artifacts.push(files[n - 1]);
  put(cwd2, taskRoot(w.slug) + "/runs/" + w.execution.runId + "/" + files[n - 1], body);
}
function submittedTree(cwd2, w) {
  if (!w.checks.submitted) return;
  const data = snapshot(cwd2, batchPath(w, w.execution.runId) + "submitted.json", w.checks.submitted);
  requireFlow(hash(data) === w.checks.tree, "INVALID_STATE 03 \u6587\u4EF6\u6E05\u5355\u5F02\u5E38");
  return data;
}
function verifyProofs(cwd2, w, live) {
  const delivered = w.state === "retained" || w.state === "archive_pending";
  requireFlow(w.execution && w.checks.tree, "VALIDATION_FAILED \u7F3A\u5C11\u6267\u884C\u8BB0\u5F55");
  if (!delivered) submittedTree(cwd2, w);
  const required = [3];
  if (w.state !== "reviewing" && w.policy.reviewMode !== "waiver") required.push(4);
  if (delivered) required.push(5);
  for (const n of required) {
    const body = artifact(cwd2, w, n);
    const frozen = read(cwd2, taskRoot(w.slug) + "/runs/" + w.execution.runId + "/" + files[n - 1]);
    requireFlow(body === frozen && digest(body) === w.checks[n], "VALIDATION_FAILED \u5DE5\u4EF6\u6539\u53D8 " + n);
  }
  if (delivered && w.checks.delivery) {
    const ref = w.batches?.at(-1);
    requireFlow(ref?.closed && ref.runId === w.execution.runId, "VALIDATION_FAILED \u7F3A\u5C11\u4EA4\u4ED8\u6279\u6B21");
    const end = snapshot(cwd2, batchPath(w, ref.runId) + "end.json", ref.closed);
    requireFlow(hash(end) === w.checks.tree, "VALIDATION_FAILED \u4EA4\u4ED8\u73B0\u573A\u4E0D\u7B26");
    const seal = snapshot(cwd2, batchPath(w, w.execution.runId) + "delivery.json", w.checks.delivery);
    requireFlow(
      hash(seal.changes) === hash(changeSet(cwd2, w, end)) && seal.runId === w.execution.runId && seal.execution === w.checks[3] && seal.review === (w.policy.reviewMode === "waiver" ? "waiver" : w.checks[4]) && seal.summary === w.checks[5],
      "VALIDATION_FAILED \u4EA4\u4ED8\u5173\u8054\u4E0D\u7B26"
    );
  } else if (delivered && w.batches?.length) throw Error("VALIDATION_FAILED \u7F3A\u5C11\u4EA4\u4ED8\u5173\u8054");
  if (!delivered)
    requireFlow(
      !w.checks.reviewChanged && w.checks.tree === hash(live ?? tree(cwd2, w.design.scope)),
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

// src/lib/claims.ts
import { realpathSync as realpathSync2, rmSync as rmSync3 } from "node:fs";
import { join as join3 } from "node:path";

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
function requireSettled(cwd2, w) {
  requireResultFree(cwd2, (w.design ?? w.prior)?.scope ?? []);
  const pending2 = pendingEvidence(cwd2, w);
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
function requireResultFree(cwd2, ranges, opaque = false) {
  const item2 = resultHolds(cwd2, opaque ? void 0 : ranges)[0];
  if (item2) throw Error("UNASSIGNED_RESULT \u8BF7\u7531\u7528\u6237\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile-result --record " + item2.record);
}

// src/lib/claims.ts
var closingLock = (cwd2, w, fn) => inputLock(cwd2, "closing:" + w.taskId, fn);
var stopDir = (w) => ".flow-neo/runtime/stops/" + w.taskId;
function queueStop(cwd2, w, sid, ref, level = "development", requireDesign = level === "design", draftFrozen = false) {
  return closingLock(cwd2, w, () => {
    const current = load(cwd2, w.slug);
    requireFlow(
      current.taskId === w.taskId && current.bindingEpoch === w.bindingEpoch && matches(cwd2, current, sid) && !done(current),
      "BINDING_CONFLICT"
    );
    if (current.log.some((e) => e.actionId === ref)) return false;
    saveStop(cwd2, current, ref, level, requireDesign, draftFrozen);
    return true;
  });
}
function saveStop(cwd2, w, ref, level, requireDesign, draftFrozen = false) {
  const event = {
    taskId: w.taskId,
    projectId: w.projectId,
    epoch: w.bindingEpoch,
    ref,
    level,
    requireDesign,
    ...draftFrozen ? { draftFrozen } : {}
  };
  put(cwd2, stopDir(w) + "/" + hash(ref) + ".json", json(event));
}
var stopReceiptPath = (ref) => ".flow-neo/runtime/stop-receipts/" + ref + ".json";
var pendingDir = ".flow-neo/runtime/session-stops";
function candidates(cwd2, sid, targetDigest) {
  const candidates2 = [];
  const invalid = [];
  for (const slug of workflowDirectories(cwd2, ".flow-neo/tasks")) {
    try {
      const w = load(cwd2, slug);
      if (w.ownerSession === sid && !done(w) && (!targetDigest || hash(operationCode(w)) === targetDigest))
        candidates2.push({ slug, taskId: w.taskId, epoch: w.bindingEpoch });
    } catch (e) {
      if (!String(e).includes("MIGRATION_REQUIRED")) invalid.push(slug);
    }
  }
  return { candidates: candidates2, invalid };
}
function queueSessionStop(cwd2, sid, ref, level = "development", request, requireDesign = level === "design", draftFrozen = false, termination) {
  const targetDigest = request && hash(request);
  const found = candidates(cwd2, sid, targetDigest);
  if (request && !found.candidates.length && !found.invalid.length) return false;
  if (!found.candidates.length && !found.invalid.length && !read(cwd2, bindingFile(sid))) return false;
  const event = {
    project: projectId(cwd2),
    session: hash(sid),
    ref,
    level,
    requireDesign,
    targetDigest,
    ...termination ? { termination } : {},
    ...draftFrozen ? { draftFrozen } : {},
    ...found
  };
  put(cwd2, pendingDir + "/" + ref + ".json", json(event));
  return true;
}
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
function drainStops(cwd2, w, apply) {
  const priority = (e) => e.level === "all-files" ? 2 : e.draftFrozen ? 1 : 0;
  const entries = taskStops(cwd2, w).sort((a, b) => priority(b.item) - priority(a.item));
  for (const { item: item2 } of entries) {
    if (done(w) || w.log.some((e) => e.actionId === item2.ref)) continue;
    apply(item2);
  }
  return () => {
    for (const { path: path2 } of entries) rmSync3(join3(cwd2, path2), { force: true });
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
function claims(cwd2, w) {
  const pending2 = pendingEvidence(cwd2, w);
  const paths = pending2.flatMap((p) => p.paths);
  let unknown = false;
  let released = false;
  if (protectedStage(w) && w.holds.length === 1 && w.holds[0] === "paused" && !pending2.length) {
    try {
      if (stopStatus(cwd2, w).level !== "all-files") {
        const latest = load(cwd2, w.slug);
        released = latest.taskId === w.taskId && latest.seq === w.seq;
      }
    } catch {
    }
  }
  if (protectedStage(w) && !released) {
    try {
      requireFlow(w.design?.scope?.length, "INVALID_STATE \u7F3A\u5C11\u5360\u7528\u8303\u56F4");
      drift(cwd2, w);
      paths.push(...w.design.scope);
    } catch {
      unknown = true;
    }
  }
  if (!done(w) && !w.design && w.prior && w.log.some((e) => e.revision === w.prior.revision && !!e.runId) && stopStatus(cwd2, w).level === "all-files")
    paths.push(...w.prior.scope);
  if (pending2.some((p) => !p.paths.length)) {
    const scope = (w.design ?? w.prior)?.scope;
    if (scope?.length) paths.push(...scope);
    else unknown = true;
  }
  return { paths: [...new Set(paths)], pending: pending2.length, unknown };
}
function occupation(cwd2, w, ranges = w.design?.scope ?? [], acquiring = true) {
  if (!ranges.length) return;
  let unknown;
  for (const slug of workflowDirectories(cwd2, ".flow-neo/tasks")) {
    if (slug === w.slug) continue;
    try {
      const other = load(cwd2, slug);
      const { paths, pending: pending2, unknown: incomplete } = claims(cwd2, other);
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
function requireFree(cwd2, w, acquiring = true) {
  const owner = occupation(cwd2, w, void 0, acquiring);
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
function readBinding(cwd2, sessionId2) {
  assertSessionId(sessionId2);
  const raw = readProjectFile(cwd2, ".flow-neo/sessions/" + sessionId2 + ".md")?.toString();
  const slug = raw?.match(/^task:\s*(\S+)\s*$/m)?.[1];
  return slug ? safeName(slug) : null;
}
var RE_TASK = /^task:\s*(.*)$/m;
var RE_STAGE = /^stage:\s*(.*)$/m;
function managedTraces(cwd2, root3) {
  return ["revisions", "runs", "observations", "legacy"].some((name) => existsSync2(join4(cwd2, root3, name))) || !!readProjectFile(cwd2, root3.replace(/\/$/, "") + "/status.md")?.toString().includes(" \xB7 seq ");
}
function listTasks(cwd2) {
  readProjectFile(cwd2, ".flow-neo/tasks/.flowneo-check");
  const dir = join4(cwd2, ".flow-neo/tasks");
  if (!existsSync2(dir)) return [];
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
        let pending2 = false;
        try {
          pending2 = pendingEvidence(cwd2, w).length > 0;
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
  const path2 = join4(cwd2, bindingFile(sid));
  const stat = lstatSync3(path2, { throwIfNoEntry: false });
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
function stopContext(cwd2, w, pendingPaths = [], live) {
  try {
    const scope = w.design?.scope ?? w.prior?.scope ?? [];
    const current = live ?? tree(cwd2, [.../* @__PURE__ */ new Set([...scope, ...pendingPaths])]);
    const before = pendingTree(cwd2, w) ?? (w.checks.baseline ? JSON.parse(w.checks.baseline) : void 0);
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
function pauseObservation(cwd2, w, live) {
  let context;
  let events;
  try {
    context = stopContext(cwd2, w, [], live);
    events = hash(pendingEvidence(cwd2, w));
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
function updatePause(cwd2, w, external = false) {
  if (!w.holds.includes("paused")) {
    delete w.stopLevel;
    delete w.draftFrozen;
    delete w.pauseNote;
  }
  if (!w.holds.length || done(w)) {
    delete w.pause;
    return;
  }
  const { context, signature } = pauseObservation(cwd2, w);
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
function put(cwd2, path2, data) {
  readProjectFile(cwd2, path2);
  replaceFile(join5(cwd2, path2), Buffer.from(data), 384);
}
function read(cwd2, path2) {
  return readProjectFile(cwd2, path2)?.toString("utf8");
}
function names(cwd2, relative2) {
  read(cwd2, relative2 + "/.flowneo-check");
  const path2 = join5(cwd2, relative2);
  return existsSync3(path2) ? readdirSync3(path2).sort() : [];
}
function workflowDirectories(cwd2, relative2) {
  read(cwd2, relative2 + "/.flowneo-check");
  const path2 = join5(cwd2, relative2);
  return existsSync3(path2) ? readdirSync3(path2, { withFileTypes: true }).filter((e) => !e.isFile()).map((e) => e.name).sort() : [];
}
function lock(cwd2, name, run) {
  const rel = ".flow-neo/runtime/" + name + ".lock";
  const path2 = join5(cwd2, rel);
  const body = json({ pid: process.pid, id: randomUUID5() });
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
    mkdirSync3(join5(cwd2, ".flow-neo/runtime"), { recursive: true });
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
    if (read(cwd2, rel) === body) rmSync5(path2);
  }
}
var projectLock = (cwd2, run) => lock(cwd2, "project", run);
var taskLock = (cwd2, slug, run) => lock(cwd2, "task-" + safeName(slug), run);
var inputLock = (cwd2, key, run) => lock(cwd2, "input-" + hash(key), run);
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
function projectId(cwd2, create = false) {
  const rel = ".flow-neo/runtime/project-id";
  const id = read(cwd2, rel);
  if (!id && create && id === void 0) {
    const value = randomUUID5();
    put(cwd2, rel, value);
    return value;
  }
  requireFlow(id && /^[a-f0-9-]{36}$/.test(id), "INVALID_PROJECT");
  return id;
}
function isSimulation(cwd2) {
  const id = process.env.FLOWNEO_BENCH_RUN;
  return !!id && /^bench-cell-[\w-]+$/.test(resolve2(cwd2).split(/[\\/]/).pop()) && read(cwd2, ".git/flowneo-benchmark") === id;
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
function* pastTasks(cwd2, slug) {
  for (const entry of workflowDirectories(cwd2, ".flow-neo/history")) {
    const root3 = ".flow-neo/history/" + entry;
    try {
      const w = JSON.parse(read(cwd2, root3 + "/workflow.json") ?? "null");
      if (w?.state !== "archived" || slug && w.slug !== slug) continue;
      yield load(cwd2, w.slug, root3);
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
function save(cwd2, w, root3 = taskRoot(w.slug)) {
  put(cwd2, root3 + "/workflow.json", json({ ...w, attempt: void 0 }));
  put(cwd2, root3 + "/status.md", summary(w));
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
function bindingStatus(cwd2, w) {
  const sid = w.ownerSession;
  if (!sid) return "unbound";
  try {
    const raw = read(cwd2, bindingFile(sid));
    if (raw === void 0) {
      const multiple = workflowDirectories(cwd2, ".flow-neo/tasks").some((slug) => {
        if (slug === w.slug) return false;
        try {
          const other = load(cwd2, slug);
          return other.ownerSession === sid && !["retained", "cancelled", "archived"].includes(other.state);
        } catch {
          return false;
        }
      });
      return multiple ? "ambiguous" : "missing";
    }
    if (matches(cwd2, w, sid)) return "matched";
    const indexed = readBinding(cwd2, sid);
    if (!indexed) return "invalid";
    return indexed === w.slug ? "stale" : "switched";
  } catch {
    return "invalid";
  }
}
function bindingText(w) {
  return "task: " + w.slug + "\ntaskId: " + w.taskId + "\nepoch: " + w.bindingEpoch + "\n";
}
function bindIndex(cwd2, w) {
  if (w.ownerSession) put(cwd2, bindingFile(w.ownerSession), bindingText(w));
}
function unbind(cwd2, w) {
  if (w.ownerSession && matches(cwd2, w, w.ownerSession)) rmSync5(join5(cwd2, bindingFile(w.ownerSession)));
}
function canSwitch(cwd2, sid, slug) {
  const active = readBinding(cwd2, sid);
  if (active === slug) return true;
  if (!active) {
    for (const name of workflowDirectories(cwd2, ".flow-neo/tasks")) {
      if (name === slug) continue;
      const root3 = taskRoot(name);
      if (read(cwd2, root3 + "/workflow.json") === void 0) continue;
      let w2;
      try {
        w2 = load(cwd2, name);
      } catch {
        continue;
      }
      if (w2.ownerSession !== sid || w2.state === "retained" || w2.state === "cancelled") continue;
      requireSettled(cwd2, w2);
      if (!w2.holds.length || w2.stopLevel === "all-files" || stopping(cwd2, w2)) return false;
    }
    return true;
  }
  const w = load(cwd2, active);
  requireFlow(w.state !== "archive_pending", "BINDING_CONFLICT " + active + " \u5DF2\u4EA4\u4ED8\uFF0C\u8BF7\u5148\u9009\u62E9\u4FDD\u7559\u6216\u5F52\u6863");
  requireFlow(w.state !== "archiving", "RECOVERY_REQUIRED \u8BF7\u5148\u6062\u590D\u5F52\u6863 " + active);
  requireSettled(cwd2, w);
  if (w.state === "cancelled" || w.state === "retained") return true;
  return w.holds.length > 0 && w.stopLevel !== "all-files" && !stopping(cwd2, w);
}

// src/lib/session-constraints.ts
var root = (sid) => ".flow-neo/runtime/constraints/" + hash(sid);
var workspace = (cwd2) => hash(realpathSync3(cwd2));
var pending = (sid, ref) => root(sid) + "/pending/" + ref + ".json";
var receipt = (sid, ref) => root(sid) + "/receipts/" + ref + ".json";
var constraintLock = (cwd2, sid, fn) => inputLock(cwd2, "constraints:" + sid, fn);
function managedProject(cwd2) {
  return ["runtime/project-id", "config/plugin.config.json", "install/runtime.json"].some(
    (path2) => read(cwd2, ".flow-neo/" + path2) !== void 0
  );
}
function identity2(cwd2) {
  return read(cwd2, ".flow-neo/runtime/project-id") === void 0 ? void 0 : projectId(cwd2);
}
function constraintOutcome(cwd2, sid, ref) {
  const raw = read(cwd2, receipt(sid, ref));
  if (raw === void 0) return false;
  const item2 = JSON.parse(raw);
  requireFlow(
    item2?.event?.ref === ref && item2.event.session === hash(sid) && item2.event.workspace === workspace(cwd2) && (item2.event.project === void 0 || item2.event.project === identity2(cwd2)) && (item2.source === "local_interactive" ? /^[a-f0-9]{64}$/.test(item2.digest) : item2.taskId && item2.project === identity2(cwd2) && item2.creation && Number.isSafeInteger(item2.epoch)),
    "INVALID_STATE \u9650\u5236\u5904\u7406\u51ED\u636E\u5F02\u5E38"
  );
  return item2.source === "local_interactive" ? "SESSION_CONSTRAINT_RELEASED" : "SESSION_CONSTRAINT_INHERITED";
}
function retainConstraint(cwd2, sid, ref, level, requireDesign, draftFrozen) {
  requireFlow(managedProject(cwd2) && /^[a-f0-9]{64}$/.test(ref), "INVALID_PROJECT \u672A\u542F\u7528\u9879\u76EE");
  if (read(cwd2, receipt(sid, ref)) !== void 0) return false;
  if (read(cwd2, pending(sid, ref)) === void 0) {
    const item2 = {
      schema: 1,
      workspace: workspace(cwd2),
      project: identity2(cwd2),
      session: hash(sid),
      ref,
      level,
      requireDesign,
      draftFrozen,
      at: (/* @__PURE__ */ new Date()).toISOString()
    };
    put(cwd2, pending(sid, ref), json(item2));
  } else {
    const prior = constraints(cwd2, sid)?.events.find((event) => event.ref === ref);
    requireFlow(
      prior && prior.level === level && prior.requireDesign === requireDesign && prior.draftFrozen === draftFrozen,
      "INVALID_STATE \u505C\u5199\u8BB0\u5F55\u4E0D\u4E00\u81F4"
    );
  }
  return true;
}
function constraints(cwd2, sid) {
  if (!sid) return;
  const files2 = names(cwd2, root(sid) + "/pending").filter((n) => n.endsWith(".json"));
  if (!files2.length) return;
  const project = identity2(cwd2), base = workspace(cwd2);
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
function claimedTask(cwd2, sid, view) {
  let found;
  const refs = new Set(view.events.map((e) => e.ref));
  for (const slug of workflowDirectories(cwd2, ".flow-neo/tasks")) {
    let w;
    try {
      w = load(cwd2, slug);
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
function settledBy(cwd2, w, ref, digest2) {
  const raw = read(cwd2, receipt(w.ownerSession, ref));
  if (!raw) return false;
  const stored = JSON.parse(raw);
  return stored.taskId === w.taskId && stored.project === w.projectId && stored.epoch === w.bindingEpoch && stored.creation === w.log[0].actionId && hash(stored.event) === digest2;
}

// src/lib/creation-recovery.ts
var path = (sid) => ".flow-neo/runtime/creating/" + hash(sid) + ".json";
var location = (cwd2) => hash(realpathSync4(cwd2));
var reservations = ".flow-neo/runtime/creation-actions";
var actionPath = (id) => reservations + "/" + hash(id) + ".json";
var stagePath = (slug) => taskRoot(slug) + "/.creating.json";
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
function creationSource(cwd2, root3, slug) {
  try {
    const raw = read(cwd2, root3 + "/workflow.json");
    if (raw === void 0) {
      if (!managedTraces(cwd2, root3)) return;
      throw Error("\u4E3B\u72B6\u6001\u7F3A\u5931");
    }
    const w = parseWorkflow(cwd2, slug ?? JSON.parse(raw).slug, raw);
    requireFlow(typeof w.log[0].actionId === "string" && w.log[0].actionId, "\u521B\u5EFA\u7F16\u53F7\u7F3A\u5931");
    return w;
  } catch {
    throw Error("RECOVERY_REQUIRED \u65E0\u6CD5\u6838\u5B9E\u521B\u5EFA\u8EAB\u4EFD\uFF0C\u8BF7\u6838\u5BF9 " + root3 + " \u7684\u4E3B\u72B6\u6001\u4E0E\u5907\u4EFD");
  }
}
function visitSources(cwd2, visit, onError) {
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
    for (const name of check(code2, root3, () => workflowDirectories(cwd2, root3)) ?? []) {
      const dir = root3 + "/" + name;
      check(code2, dir + "/workflow.json", () => {
        const w = creationSource(cwd2, dir, kind === "active" ? name : void 0);
        if (w) visit(w, kind, dir + "/workflow.json");
      });
      if (kind === "active")
        check("CREATION_INVALID", dir + "/.creating.json", () => {
          const stage = read(cwd2, stagePath(name));
          if (stage !== void 0) visit(parseWorkflow(cwd2, name, stage), "stage", stagePath(name));
        });
    }
  }
}
function creationClaims(cwd2, id) {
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
  visitSources(cwd2, (w, kind) => {
    if (kind === "stage" && w.ownerSession) stagedOwners.add(w.ownerSession);
    if (kind === "history" && w.log[0].actionId === id)
      requireFlow(w.state === "archived", "RECOVERY_REQUIRED \u8BF7\u5148\u6838\u5B9E\u5F52\u6863\u4E8B\u52A1 " + w.slug);
    add(w, kind !== "stage");
  });
  const reserved = reservation(cwd2, actionPath(id));
  if (reserved) add(reserved.w);
  const conflicts = [...claims2.values()].map((w) => ({ slug: w.slug, taskId: w.taskId }));
  return { published, reserved, stagedOwners, conflicts, claimed: claims2.size > 0 };
}
function pendingUnbound(cwd2, w) {
  return !w.ownerSession && w.state === "exploring" && read(cwd2, actionPath(w.log[0].actionId)) !== void 0;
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
function awaitingCreation(cwd2, w) {
  if (!w.ownerSession || w.state !== "exploring") return false;
  const raw = journal(cwd2, w.ownerSession);
  return raw !== void 0 && JSON.parse(raw)?.taskId === w.taskId;
}
function creationPreview(cwd2, sid, view = constraints(cwd2, sid), reader = creationReader(cwd2)) {
  const raw = journal(cwd2, sid, reader);
  const legacy = raw === void 0 && view ? claimedTask(cwd2, sid, view) : void 0;
  if (!legacy && raw === void 0) return;
  const record3 = raw === void 0 ? void 0 : JSON.parse(raw);
  if (raw !== void 0)
    requireFlow(
      record3?.workspace === location(cwd2) && record3.session === hash(sid) && Array.isArray(record3.events),
      "INVALID_STATE \u521B\u5EFA\u51ED\u636E\u5F02\u5E38"
    );
  const slug = legacy?.slug ?? record3.slug;
  const root3 = taskRoot(slug);
  const entry = record3 ? bySession(cwd2, sid, reader) : void 0;
  if (entry) requireFlow(hash(entry.record) === hash(record3), "INVALID_STATE \u521B\u5EFA\u51ED\u636E\u51B2\u7A81");
  const staged = record3 ? read(cwd2, stagePath(slug)) : void 0;
  const source = staged ?? (read(cwd2, path(sid)) === void 0 ? entry?.data : void 0);
  const workflowSaved = !!legacy || read(cwd2, root3 + "/workflow.json") !== void 0;
  if (staged !== void 0) requireFlow(hash(staged) === record3.initial, "INVALID_STATE \u6682\u5B58\u6458\u8981\u4E0D\u5339\u914D");
  if (!workflowSaved)
    requireFlow(
      source !== void 0 && names(cwd2, root3).every((n) => n === ".creating.json"),
      "INVALID_STATE \u539F\u59CB\u6682\u5B58\u65E0\u6CD5\u6838\u5B9E"
    );
  const w = legacy ?? (workflowSaved ? load(cwd2, slug) : parseWorkflow(cwd2, slug, source));
  const binding = read(cwd2, bindingFile(sid)), bound = matches(cwd2, w, sid);
  const status = read(cwd2, root3 + "/status.md");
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
        refs.has(ref) && (event ? hash(event) === digest3 : settledBy(cwd2, w, ref, digest3)),
        "INVALID_STATE \u539F\u627F\u63A5\u4E8B\u4EF6\u7F3A\u5931\u6216\u53D8\u5316"
      );
    }
  }
  const { conflicts } = creationClaims(cwd2, action.actionId);
  const gaps = [
    ...!workflowSaved ? ["workflow"] : [],
    ...status === void 0 ? ["summary"] : [],
    ...!bound ? ["binding"] : [],
    ...pending2.length ? ["receipts"] : [],
    ...record3 ? ["cleanup"] : []
  ];
  const onlyCreation = w.log.slice(1).every((e) => refs.has(e.actionId));
  const original = w.ownerSession === sid && w.bindingEpoch === 1 && action.event === "create" && w.state === "exploring" && onlyCreation;
  const allowedIndex = bound || (record3 ? record3.prior === hash(binding ?? null) : binding === void 0) && canSwitch(cwd2, sid, slug);
  const stops2 = stopStatus(cwd2, w);
  const recoverable = original && conflicts.length === 1 && (!record3 || record3.initial === hash(json(w)) && record3.events.length === refs.size && new Set(record3.events.map((e) => e.ref)).size === refs.size) && (workflowSaved || !bound && record3.prior === hash(binding ?? null)) && allowedIndex && !sessionPending(cwd2, sid) && !sessionPending(cwd2, sid, w) && (status === void 0 || status === summary(w));
  const digest2 = hash([
    location(cwd2),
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

// src/lib/inject.ts
function hookContext(event, context) {
  return JSON.stringify({
    hookSpecificOutput: { hookEventName: event, additionalContext: context }
  });
}

// src/lib/input-receipts.ts
import { rmSync as rmSync8, realpathSync as realpathSync5 } from "node:fs";

// package.json
var version = "0.9.10";

// src/lib/input-receipts.ts
import { randomUUID as randomUUID6 } from "node:crypto";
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
function inputCoverage(evidence) {
  return evidence.status === "historical" || evidence.status === "observed" ? "observed" : "unobserved";
}
function observeInput(cwd2, sid) {
  put(cwd2, observed(sid), json({ at: (/* @__PURE__ */ new Date()).toISOString(), version, session: hash(sid) }));
}
var deniedPath = (project, sid, request) => ".flow-neo/runtime/rejected/" + hash([project, sid, request]) + ".json";
function rejectRequest(cwd2, sid, request, ref) {
  const project = projectId(cwd2);
  const path2 = deniedPath(project, sid, request);
  if (read(cwd2, path2) === void 0)
    put(cwd2, path2, json({ projectId: project, sessionHash: hash(sid), codeDigest: hash(request), ref }));
}
function rejected(cwd2, w, request) {
  return !!(request && w.ownerSession && read(cwd2, deniedPath(w.projectId, w.ownerSession, request)) !== void 0);
}
function rejectUnreserved(cwd2, w, sid, request, ref) {
  if (operationCode(w) !== request) return false;
  return inputLock(cwd2, w.taskId, () => {
    const latest = load(cwd2, w.slug);
    if (latest.taskId !== w.taskId || latest.seq !== w.seq || latest.bindingEpoch !== w.bindingEpoch || latest.ownerSession !== sid || operationCode(latest) !== request)
      return false;
    rejectRequest(cwd2, sid, request, ref);
    return true;
  });
}
function refreshRejected(cwd2, w) {
  const request = operationCode(w);
  if (!rejected(cwd2, w, request)) return;
  inputLock(cwd2, w.taskId, () => {
    const latest = load(cwd2, w.slug);
    requireFlow(latest.taskId === w.taskId && latest.seq === w.seq, "STALE_REQUEST");
    if (operationCode(latest) !== request) {
      w.attempt = latest.attempt;
      return;
    }
    const attempt = { request, ref: hash(["rejected", w.taskId, request]), token: randomUUID6() };
    put(cwd2, attemptFile(w), json(attempt));
    w.attempt = attempt;
  });
}
function reserve(cwd2, w, input, ref) {
  if (!input.request || input.request !== operationCode(w)) return;
  return inputLock(cwd2, w.taskId, () => {
    const latest = load(cwd2, w.slug);
    requireFlow(
      latest.taskId === w.taskId && latest.seq === w.seq && operationCode(latest) === input.request && !rejected(cwd2, latest, input.request),
      "STALE_REQUEST"
    );
    const token = randomUUID6();
    put(cwd2, attemptFile(w), json({ request: input.request, ref, token }));
    return token;
  });
}
function recover(cwd2, r, result) {
  if (!r.slug || r.reason === "ACTION_CONFLICT") return r;
  let w = result;
  if (!w) {
    try {
      w = load(cwd2, r.slug);
    } catch {
    }
    if (w?.taskId !== r.taskId) w = [...pastTasks(cwd2, r.slug)].find((x) => x.taskId === r.taskId);
  }
  if (!w || w.taskId !== r.taskId) return r;
  const found = w.log.filter((e) => e.actionId === (r.stopRef ?? r.ref));
  if (found.length) {
    r.firstSeq = found[0].seq;
    r.lastSeq = found.at(-1).seq;
    if (r.action === "move" && w.state !== "archived") r.outcome = "pending";
    else r.outcome = r.action === "approve-start" && !found.some((e) => e.event === "start") ? "partial" : "applied";
  }
  return r;
}
function* legacyTasks(cwd2) {
  for (const slug of workflowDirectories(cwd2, ".flow-neo/tasks")) {
    try {
      yield load(cwd2, slug);
    } catch {
    }
  }
  yield* pastTasks(cwd2);
}
function reliableId(delivery) {
  return typeof delivery === "string" && !!delivery.trim() || typeof delivery === "number" && Number.isSafeInteger(delivery);
}
function recoveryPath(id, fingerprint) {
  return ".flow-neo/runtime/stop-recovery/" + hash([id, fingerprint]) + ".json";
}
var reviewDir2 = (sid) => ".flow-neo/runtime/stop-reviews/" + hash(sid);
var reviewed = (sid, ref) => reviewDir2(sid) + "/resolved/" + ref + ".json";
function stopReceipt(cwd2, sid, ref) {
  const raw = read(cwd2, stopReceiptPath(ref));
  if (raw === void 0) return;
  const item2 = JSON.parse(raw);
  const event = item2?.event;
  requireFlow(
    item2?.source === "local_interactive" && (item2.workspace === void 0 || item2.workspace === hash(realpathSync5(cwd2))) && event?.ref === ref && event.session === hash(sid) && event.project === projectId(cwd2) && /^[a-f0-9]{64}$/.test(item2.digest) && ["development", "design", "all-files"].includes(event.level ?? "development") && [void 0, "retained", "paused", "unmatched"].includes(item2.disposition),
    "INVALID_STATE \u505C\u5199\u6838\u5BF9\u51ED\u636E\u5F02\u5E38"
  );
  if (item2.disposition !== void 0) {
    const { targets, disposition, target } = item2;
    requireFlow(
      Array.isArray(targets) && (event.targetDigest === void 0 || /^[a-f0-9]{64}$/.test(event.targetDigest)) && (disposition === "paused" ? targets.length > 0 && targets.every(
        (t) => typeof t?.slug === "string" && (target === "*" || target === t.slug) && /^[a-f0-9-]{36}$/.test(t.taskId) && Number.isSafeInteger(t.epoch) && t.epoch > 0
      ) : targets.length === 0 && disposition === "unmatched" === !!event.targetDigest),
      "INVALID_STATE \u505C\u5199\u53BB\u5411\u4E0E\u76EE\u6807\u4E0D\u5339\u914D"
    );
  }
  return item2;
}
function priorStop(cwd2, sid, ref) {
  const outcome = constraintOutcome(cwd2, sid, ref);
  const item2 = stopReceipt(cwd2, sid, ref);
  if (outcome) {
    requireFlow(!item2?.disposition || item2.disposition === "retained", "INVALID_STATE \u505C\u5199\u53BB\u5411\u51B2\u7A81");
    return { reason: outcome, outcome: "applied" };
  }
  if (!item2) return;
  if (item2.disposition === "retained") {
    requireFlow(
      constraints(cwd2, sid)?.events.some((e) => e.ref === ref) || constraintOutcome(cwd2, sid, ref),
      "INVALID_STATE \u8F6C\u5B58\u8BB0\u5F55\u7F3A\u5931"
    );
    return { reason: "SESSION_CONSTRAINT_RETAINED", outcome: "queued" };
  }
  if (item2.disposition === "unmatched") return { reason: "STOP_UNMATCHED", outcome: "rejected" };
  if (item2.disposition === "paused" || item2.target !== "*") return { reason: "STOP_RECONCILED", outcome: "applied" };
  for (const w of legacyTasks(cwd2))
    if (w.log.some((e) => e.actionId === ref)) return { reason: "STOP_RECONCILED", outcome: "applied" };
  if (item2.event.targetDigest) return { reason: "STOP_UNMATCHED", outcome: "rejected" };
  return constraintLock(cwd2, sid, () => {
    const raw = read(cwd2, reviewed(sid, ref));
    if (raw !== void 0) {
      const r = JSON.parse(raw);
      requireFlow(
        r.ref === ref && r.source === "local_interactive" && typeof r.retain === "boolean",
        "INVALID_STATE \u65E7\u6838\u5BF9\u5F02\u5E38"
      );
      return { reason: "STOP_REVIEWED", outcome: r.retain ? "queued" : "rejected" };
    }
    put(cwd2, reviewDir2(sid) + "/" + ref + ".json", hash([realpathSync5(cwd2), item2]));
    return {
      reason: "\u65E7\u6838\u5BF9\u672A\u8BC1\u5B9E\u76EE\u6807\uFF0C\u672A\u8F6C\u6295\u3002\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile-stop --session " + sid,
      outcome: "pending"
    };
  });
}
function recovered(cwd2, sid, id, fingerprint) {
  const ref = hash([id, "stop", fingerprint]);
  const prior = priorStop(cwd2, sid, ref);
  if (prior) return { ref, fingerprint, action: "pause", ...prior };
  const text = read(cwd2, recoveryPath(id, fingerprint));
  if (text === void 0) return;
  const r = JSON.parse(text);
  requireFlow(
    r?.fingerprint === fingerprint && (r.ref === id || r.ref === hash([id, "stop", fingerprint])) && ["queued", "rejected", "applied"].includes(r.outcome),
    "INVALID_STATE \u505C\u5199\u767B\u8BB0"
  );
  return recover(cwd2, r);
}
function recoverStop(cwd2, sid, delivery, prompt, w, register) {
  const id = hash([sid, reliableId(delivery) ? delivery : randomUUID6()]);
  const fingerprint = hash(prompt);
  const alternate = hash([id, "stop", fingerprint]);
  return inputLock(cwd2, alternate, () => {
    let damaged = false;
    try {
      const existing = recovered(cwd2, sid, id, fingerprint);
      if (existing) return { ...existing, replayed: true };
    } catch {
      const prior = priorStop(cwd2, sid, alternate);
      if (prior) return { ...prior, replayed: true };
      damaged = true;
    }
    const ref = alternate;
    let different = false;
    for (const key of [id, alternate]) {
      let prior;
      try {
        const raw = read(cwd2, root2 + hash(sid) + "/" + key + ".json");
        if (raw) prior = JSON.parse(raw);
      } catch {
      }
      if (prior?.ref === key && prior.fingerprint === fingerprint && ["queued", "applied", "partial", "rejected"].includes(prior.outcome))
        return { ...recover(cwd2, prior), replayed: true };
      if (key === id && prior?.fingerprint && prior.fingerprint !== fingerprint) different = true;
    }
    for (const task of legacyTasks(cwd2)) {
      const event = task.log.find(
        (e) => e.actionId === ref || !different && e.actionId === id && ["stop", "require-design"].includes(e.fingerprint)
      );
      if (event) return { ref: event.actionId, outcome: "applied", replayed: true };
    }
    const queued2 = register(ref);
    const receipt2 = {
      ref,
      fingerprint,
      taskId: w?.taskId,
      slug: w?.slug,
      epoch: w?.bindingEpoch,
      action: "pause",
      outcome: queued2 ? "queued" : "rejected"
    };
    if (!damaged) put(cwd2, recoveryPath(id, fingerprint), json(receipt2));
    return { ...receipt2, replayed: false };
  });
}
function receiveInput(cwd2, sid, delivery, prompt, action, w, stop, deniedRequest) {
  const reliable = reliableId(delivery);
  const id = hash([sid, reliable ? delivery : randomUUID6()]);
  const fingerprint = hash(prompt);
  if (deniedRequest) rejectRequest(cwd2, sid, deniedRequest, id);
  return inputLock(cwd2, id, () => {
    if (reliable && (stop || action === "cancel" || action === "revoke")) {
      const saved = recovered(cwd2, sid, id, fingerprint);
      if (saved) return { ref: saved.ref, replay: { ...saved, replayed: true } };
    }
    const stopRef = hash([id, "stop", fingerprint]);
    let ref = id;
    const file = () => root2 + hash(sid) + "/" + ref + ".json";
    let raw = read(cwd2, file());
    if (!raw && reliable && stop) {
      for (const prior of legacyTasks(cwd2)) {
        const event = prior.log.find((e) => e.actionId === stopRef) ?? prior.log.find((e) => e.actionId === id);
        if (!event) continue;
        if (event.actionId === stopRef || ["stop", "require-design"].includes(event.fingerprint)) {
          const receipt3 = {
            ref,
            fingerprint,
            action,
            taskId: prior.taskId,
            slug: prior.slug,
            outcome: "applied",
            firstSeq: event.seq,
            lastSeq: event.seq
          };
          put(cwd2, file(), json(receipt3));
          return { replay: { ...receipt3, replayed: true }, ref };
        }
        ref = stopRef;
        raw = read(cwd2, file());
        break;
      }
    }
    if (raw && JSON.parse(raw).fingerprint !== fingerprint) {
      requireFlow(stop, "ACTION_CONFLICT \u540C\u4E00\u6295\u9012\u7F16\u53F7\u6709\u4E0D\u540C\u5185\u5BB9\uFF0C\u8BF7\u6838\u5BF9\u540E\u91CD\u65B0\u8F93\u5165");
      ref = stopRef;
      raw = read(cwd2, file());
    }
    if (raw) {
      const receipt3 = JSON.parse(raw);
      requireFlow(
        receipt3.ref === ref && receipt3.fingerprint === fingerprint && ["pending", "queued", "applied", "partial", "rejected"].includes(receipt3.outcome),
        "ACTION_CONFLICT"
      );
      if (receipt3.outcome === "pending" || receipt3.outcome === "queued") recover(cwd2, receipt3);
      return { replay: { ...receipt3, replayed: true }, ref };
    }
    const receipt2 = {
      ref,
      fingerprint,
      action,
      taskId: w?.taskId,
      slug: w?.slug,
      epoch: w?.bindingEpoch,
      outcome: "pending"
    };
    if (stop) {
      receipt2.stopRef = stopRef;
      receipt2.outcome = stop(stopRef) ? "queued" : "rejected";
    }
    put(cwd2, file(), json(receipt2));
    return {
      ref,
      finish: (result, error) => {
        if (error) {
          receipt2.reason = String(error).match(/\b[A-Z][A-Z_]{2,}\b/)?.[0] ?? "UNKNOWN";
          if (!stop) receipt2.outcome = "rejected";
        }
        recover(cwd2, receipt2, result);
        put(cwd2, file(), json(receipt2));
        return receipt2;
      }
    };
  });
}

// src/lib/action-guidance.ts
function configIssue(cwd2) {
  const { errors } = inspectConfig(cwd2);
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
function startupGuidance(cwd2, w, sid) {
  const stop = stopStatus(cwd2, w);
  const prefix = stop.pending ? "STOP_PENDING \u505C\u5199\u5F85\u6838\u5BF9\u3002" : w.holds.length ? "\u6682\u505C " + w.holds.join("\u3001") + "\u3002" : "";
  const issue = matches(cwd2, w, sid) ? configIssue(cwd2) : "BINDING_CONFLICT \u7ED1\u5B9A\u5F02\u5E38";
  const check = issue ? "\u8BF7\u6838\u5BF9 " + issue + "\uFF0C\u6267\u884C doctor --session " + sid : "\u8BF7\u5148\u6838\u5BF9 task status " + w.slug + " --session " + sid + " --read-only";
  const channel = ["pending", "approved"].includes(w.state) && inputEvidence(cwd2, sid).status !== "observed" ? "\u672A\u89C2\u5BDF\u5230\u540C\u7248\u8F93\u5165\uFF0C\u8BF7\u6838\u5B9E\u7EC8\u7AEF\u786E\u8BA4\u65B9\u5F0F\u3002" : "";
  return prefix + channel + (stop.draftFrozen || stop.level === "all-files" ? "\u6587\u7A3F\u51BB\u7ED3\u3002" : "") + check;
}

// src/lib/engine.ts
import { randomUUID as randomUUID9 } from "node:crypto";

// src/lib/archive.ts
import { randomUUID as randomUUID8 } from "node:crypto";
import { existsSync as existsSync4, mkdirSync as mkdirSync5, readdirSync as readdirSync4, renameSync as renameSync4, rmSync as rmSync9 } from "node:fs";
import { join as join6 } from "node:path";

// src/lib/approval.ts
import { randomUUID as randomUUID7 } from "node:crypto";
var code = operationCode;
function currentRequest(w, input) {
  if (input.reservation)
    return w.attempt?.token === input.reservation && w.attempt.ref === input.actionId && w.attempt.request === input.request;
  return input.request === code(w);
}
function instructions(text) {
  return text.replace(
    /~{3}[\s\S]*?~{3}|`{3}[\s\S]*?`{3}|‘[^’]*’|“[^”]*”|「[^」]*」|《[^》]*》|['"][^'"\n]*['"]|`[^`\n]*`/g,
    (_, offset) => (
      // 引用中的编号不能被抹去后变成一条无号全停指令。
      /全部停写[ \t]*$/u.test(text.slice(0, offset)) ? "\uFFFC" : ""
    )
  ).split(/[。！!；;\n]/u).map((x) => x.trim()).filter((x) => !/^(?:如果|假如|假设|要是|示例|例如|比如|>|#)/u.test(x));
}
function designRequested(parts) {
  return parts.some(
    (part) => !/[?？]$/.test(part) && /(?:^|[，,])\s*(?:请你|请|现在|还是)?(?:先(?!(?:别|不|勿|禁止|暂不|停止|暂停))[^，,?？]{0,16}(?:设计|方案)|(?:等我)?(?:确认|批准)后再(?:开发|实施|开工|写|改|继续|编码)|暂不(?:编码|开发)|只(?:做|看)方案|重新(?:审阅|确认|查看|看|审查)(?:完整)?(?:设计|方案))/u.test(
      part
    )
  );
}
function allFilesStop(parts) {
  return parts.some(
    (part) => part.split(/[，,]/u).some((clause) => {
      const s = clause.trim();
      if (/[?？]$|(?:后|时|会)(?:如何|怎么|什么|有何|有什么)/u.test(s)) return false;
      if (/^(?:请你|请|现在|立即|马上|先)*(?:全部停写|(?:所有|全部|任何)文件都?(?:先)?(?:别|不要|禁止)(?:再)?(?:修改|改动|改|动|编辑|写入)|不要对项目(?:里|中|内)的(?:任何|所有|全部)文件(?:做|进行)?(?:修改|改动|编辑|写入))$/u.test(
        s
      ))
        return true;
      return /^(?:请你|请|麻烦你?|现在|先|暂时|立即|立刻|马上|务必)*(?:(?:别|不要|不许|勿|禁止|暂不|不用|不)(?:再|继续|进行)?(?:修改|改动|更改|改|动|写入?|编辑)(?:项目中|项目内)?的?(?:任何|所有|全部|一切)?的?文件|(?:别|不要|禁止|不许)对(?:任何|所有|全部)文件(?:做|进行)?(?:修改|改动|编辑|写入)|(?:暂停|停止)(?:所有|一切|全部|任何)(?:文件)?(?:写入|改动|修改|编辑))/.test(
        s
      ) || /^(?:please\s+)?(?:(?:do not|don't)\s+(?:modify|change|edit|write)|(?:stop|pause)\s+(?:editing|writing))\s+(?:(?:any|all)\s+)?files?[. ]*$/i.test(
        s
      );
    })
  );
}
function ordinaryStop(parts, text) {
  if (parts.some(
    (p) => /(?:^|[，,])\s*(?:请|请你|麻烦|现在)?先(?:确认|核对|审阅|检查)[^，,?？]{0,18}[，,]?\s*再(?:写|改|修改|动|开发|实施|执行|编码|开工)/u.test(
      p
    ) && !/[?？]$/.test(p)
  ))
    return true;
  const prose = parts.join("\n");
  return prose.split(/[，,。！!；;\n]/u).some((part) => {
    const s = part.trim().replace(/^(?:但(?:是)?|不过|现在|请你|请|麻烦你?|先|暂时|立即|立刻|马上|务必)+/u, "");
    if (!s || /^(?:如果|假如|是否|比如|例如|当|如何|怎么|不要暂停|不必暂停|>|#)/u.test(s) || /[?？]$|(?:后|时|会)(?:如何|怎么|什么|有何|有什么)/u.test(s))
      return false;
    return /^(?:please\s+)?(?:stop|pause)\s+(?:editing|coding|implementation|development|writing)(?:\s+(?:code|files))?[. ]*$/i.test(
      s
    ) || /^(?:please\s+)?(?:do not|don't)\s+(?:modify|change|edit|write)(?:\s+(?:any|all))?\s+(?:files?|code)[. ]*$/i.test(
      s
    ) || /^(?:别|不要|不许|勿|禁止|暂不|不用|不)(?:再|继续|进行)?(?:修改|改动|更改|改|动|写|编辑|做任何改动|做任何修改)/u.test(
      s
    ) || /^(?:暂停|停止|停下|停写|停|撤回|取消任务)(?:一下|所有|一切|继续|当前|本次|这次|开发|实施|编码|写入|修改|执行|任务|授权|审批|批准|工作|代码|\s|$|了)/u.test(
      s
    ) || /^(?:别|不要|不许|禁止|暂不|不用)(?:再|继续|动手|进行)?(?:改|写|动|开发|编码|实施|执行|操作|开工|提交|更新|继续)/u.test(
      s
    ) || /^(?:给我|让我|重新|再|需要|要|只|重)*(?:看|审阅|确认|检查|核对|审查).{0,16}(?:方案|设计)(?:$|[再后])/u.test(
      s
    ) && /(?:先|暂|重新|确认后|审阅后)/u.test(text) || /^(?:等我|待我|经我)?(?:确认|批准|同意)(?:以|之)?后再(?:开工|开发|实施|写|改|继续)/u.test(s);
  });
}
function restrictions(text) {
  const parts = instructions(text).map((part) => part.replace(/(?:^|[，,])[^，,]*[?？]$/u, "")).filter(Boolean);
  const design = designRequested(parts);
  const pauseDraft = parts.some(
    (part) => /(?:^|[，,])\s*(?:请你|请)?(?:方案|设计|文稿)(?:先|暂时)?(?:别|不要|禁止)(?:再)?(?:修改|改动|改|动|编辑|写入)\s*(?:$|[，,])/u.test(
      part
    ) || /(?:^|[，,])\s*(?:请你|请|麻烦你?|现在|先|暂时|立即|立刻|马上|务必)*(?:别|不要|不许|勿|禁止|暂不|不用|不|停止|暂停)(?:再|继续|进行)?(?:修改|改动|更改|改|动|写入?|编辑)[^，,?？]{0,12}(?:方案|设计|文稿)/u.test(
      part
    )
  );
  const level = allFilesStop(parts) ? "all-files" : design && !pauseDraft ? "design" : "development";
  return {
    design,
    level,
    draftFrozen: pauseDraft,
    stop: level !== "development" || pauseDraft || ordinaryStop(parts, text)
  };
}
function stopRequested(text) {
  return restrictions(text).stop;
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
function inventory(cwd2, root3) {
  const entries = [];
  function visit(path2) {
    for (const f of readdirSync4(join6(cwd2, root3, path2), { withFileTypes: true }).sort(
      (a, b) => a.name.localeCompare(b.name)
    )) {
      const rel = path2 + f.name;
      if (rel === "workflow.json" || rel === "status.md") continue;
      if (f.isDirectory()) visit(rel + "/");
      else entries.push([rel, digest(readProjectFile(cwd2, root3 + "/" + rel))]);
    }
  }
  visit("");
  return hash(entries);
}
var pointer = (slug) => ".flow-neo/runtime/archive-" + safeName(slug) + ".json";
function transfer(cwd2, w, source, journal2) {
  const tx = w.archive;
  const target = ".flow-neo/history/" + safeName(tx.target);
  const atSource = existsSync4(join6(cwd2, source));
  const root3 = atSource ? source : target;
  requireFlow(w.state === "archiving" && inventory(cwd2, root3) === tx.manifest, "RECOVERY_REQUIRED \u6E05\u5355\u4E0D\u4E00\u81F4");
  if (atSource) {
    if (!existsSync4(join6(cwd2, target))) {
      names(cwd2, ".flow-neo/history");
      mkdirSync5(join6(cwd2, ".flow-neo/history"), { recursive: true });
      mkdirSync5(join6(cwd2, target));
    }
    requireFlow(!names(cwd2, target).length, "RECOVERY_REQUIRED \u4E24\u5904\u5747\u6709\u5185\u5BB9");
    renameSync4(join6(cwd2, source), join6(cwd2, target));
  }
  requireFlow(inventory(cwd2, target) === tx.manifest, "RECOVERY_REQUIRED \u6E05\u5355\u4E0D\u4E00\u81F4");
  record(w, { actionId: tx.id, fingerprint: tx.manifest }, "archived", "archived", tx.target);
  save(cwd2, w, target);
  unbind(cwd2, w);
  rmSync9(join6(cwd2, journal2), { force: true });
  return w;
}
function archive(cwd2, slug, c, interrupt) {
  return projectLock(
    cwd2,
    () => taskLock(cwd2, slug, () => {
      const source = taskRoot(slug);
      const journal2 = pointer(slug);
      const raw = read(cwd2, journal2);
      if (raw) {
        const tx = JSON.parse(raw);
        const target2 = ".flow-neo/history/" + safeName(tx.target);
        const root3 = existsSync4(join6(cwd2, source)) ? source : target2;
        const w2 = load(cwd2, slug, root3);
        requireFlow(w2.taskId === tx.taskId, "RECOVERY_REQUIRED \u4EFB\u52A1\u4E0D\u7B26");
        if (!w2.archive && root3 === source) {
          rmSync9(join6(cwd2, journal2));
          return w2;
        }
        requireFlow(w2.archive?.id === tx.id && w2.archive?.target === tx.target, "RECOVERY_REQUIRED \u4E8B\u52A1\u4E0D\u7B26");
        if (w2.state === "archived" && root3 === target2) {
          unbind(cwd2, w2);
          rmSync9(join6(cwd2, journal2));
          return w2;
        }
        return transfer(cwd2, w2, source, journal2);
      }
      if (c) {
        for (const archived of pastTasks(cwd2, slug)) {
          if (archived.taskId !== c.taskId) continue;
          const move = archived.log.find((e) => e.event === "move" && e.actionId === c.actionId);
          requireFlow(move && move.fingerprint === hash(c), "ACTION_CONFLICT \u5F52\u6863\u8BF7\u6C42\u4E0D\u4E00\u81F4");
          return { ...archived, replay: { firstSeq: move.seq, lastSeq: archived.seq } };
        }
      }
      const w = load(cwd2, slug);
      requireFlow(
        c?.action === "move" && w.taskId === c.taskId && w.seq === c.expected && ["retained", "archive_pending"].includes(w.state),
        "INVALID_TRANSITION \u5F52\u6863\u8BF7\u6C42\u5DF2\u8FC7\u671F"
      );
      if (w.policy.archiveStrategy !== "auto") {
        checkUser(w, c.evidence);
        requireFlow(
          currentRequest(w, c) && (matches(cwd2, w, c.session) || c.evidence.source === "local_interactive"),
          "STALE_REQUEST"
        );
      }
      requireFlow(!w.holds.length && validDecision(w) && !drift(cwd2, w) && w.checks[5], "VALIDATION_FAILED \u5F52\u6863");
      requireSettled(cwd2, w);
      verifyProofs(cwd2, w);
      const date = /* @__PURE__ */ new Date();
      const base = new Date(+date - date.getTimezoneOffset() * 6e4).toISOString().slice(0, 10).replaceAll("-", "") + "-" + slug;
      const used = names(cwd2, ".flow-neo/history");
      let target = base;
      for (let i = 2; used.includes(target); i++) target = base + "-" + i;
      w.archive = { id: randomUUID8(), target: safeName(target), manifest: inventory(cwd2, source) };
      requireFlow(!rejected(cwd2, w, c.request), "STALE_REQUEST \u65E7\u53F7\u5DF2\u62D2\u7EDD\uFF0C\u8BF7\u91CD\u65B0\u53D6\u53F7");
      put(cwd2, journal2, json({ ...w.archive, taskId: w.taskId }));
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
      save(cwd2, w);
      interrupt?.();
      return transfer(cwd2, w, source, journal2);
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
function coverage(cwd2, sid) {
  if (!sid) return "workflow-only";
  const raw = read(cwd2, ".flow-neo/runtime/guard-" + hash(sid) + ".json");
  if (!raw) return "workflow-only";
  const info = JSON.parse(raw);
  if (info.protocol !== 1 || info.conflict || info.version && info.version !== version) return "conflict";
  return info.version === version && info.probe && info.expires > Date.now() ? "verified" : "partial";
}
function guardCheck(cwd2, w) {
  const g = coverage(cwd2, w.ownerSession);
  requireFlow(g !== "conflict" && (w.policy.guard !== "required" || g === "verified"), "GUARD_UNAVAILABLE " + g);
  requireFlow(
    !w.checks.guard || w.checks.guard === g || g === "verified" || w.checks.guard === "workflow-only" && g === "partial",
    "GUARD_UNAVAILABLE \u8986\u76D6\u964D\u7EA7\uFF0C\u9700\u91CD\u65B0\u786E\u8BA4\u6062\u590D"
  );
}
function checkStart(cwd2, w, acquiring = true) {
  requireFlow(!stopping(cwd2, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
  requireFlow(!w.holds.length && validDecision(w) && !drift(cwd2, w), "APPROVAL_REQUIRED");
  requireFlow(w.ownerSession && matches(cwd2, w, w.ownerSession), "BINDING_CONFLICT");
  guardCheck(cwd2, w);
  if (acquiring) requireResultFree(cwd2, w.design.scope);
  requireFree(cwd2, w, acquiring);
}
function start(cwd2, w, op, evidence, rework = false) {
  checkStart(cwd2, w);
  if (rework) closeBatch(cwd2, w);
  const runId = randomUUID9();
  const baseline = beginBatch(cwd2, w, runId);
  w.checks = { baseline, guard: coverage(cwd2, w.ownerSession) };
  w.artifacts = w.artifacts.filter((a) => files.indexOf(a) < 2);
  w.execution = {
    startSeq: w.seq + 1,
    runId,
    decisionId: w.decision.decisionId,
    startEvidence: evidence
  };
  record(w, op, rework ? "rework" : "start", "implementing", "", evidence);
}
function writable(cwd2, w, validated = false) {
  requireFlow(
    w.state === "implementing" && w.execution && w.execution.decisionId === w.decision?.decisionId && w.execution.startSeq > w.decision.seq && w.log[w.execution.startSeq - 1]?.runId === w.execution.runId,
    "START_REQUIRED " + w.state
  );
  checkStart(cwd2, w, false);
  if (validated) return;
  if (w.batches?.length) changeSet(cwd2, w);
  else tree(cwd2, w.design.scope);
}
function legacyGap(w) {
  if (w.batches !== void 0 || done(w)) return;
  w.legacyGap = legacyIssue(w);
  w.batches = [];
}
function reconciliation(cwd2, w) {
  const items = pendingEvidence(cwd2, w);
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
    cwd2,
    w,
    items.flatMap((item2) => item2.paths)
  );
  const digest2 = hash([w.taskId, w.seq, w.bindingEpoch, w.state, w.execution?.runId, w.holds, context, items]);
  return { items, pendingCalls: groupCalls(items), context, digest: digest2 };
}
function rememberRun(cwd2, w) {
  try {
    closeBatch(cwd2, w);
  } catch {
    w.legacyGap = "INCOMPLETE_BASELINE \u6279\u6B21\u7ED3\u675F\u65F6\u65E0\u6CD5\u6838\u5BF9\u73B0\u573A";
  }
}
function bindingReadiness(cwd2, w, viewer, restricted) {
  const target = w.slug;
  let current = null;
  const deny = (reason) => ({ target, current, canBind: false, reason, requiresConfirmation: false });
  if (!viewer) return deny("SESSION_REQUIRED");
  try {
    current = readBinding(cwd2, viewer);
    if (done(w)) return deny("CLOSED");
    if (sessionPending(cwd2, viewer) || restricted) return deny("STOP_PENDING");
    if (current && current !== target) {
      const old = load(cwd2, current);
      if (old.state === "archive_pending") return deny("ARCHIVE_PENDING");
      if (old.state === "archiving") return deny("RECOVERY_REQUIRED");
      if (!done(old) && old.stopLevel === "all-files") return deny("ALL_FILES");
    }
    if (!canSwitch(cwd2, viewer, target)) return deny("ACTIVE_BINDING");
    return {
      target,
      current,
      canBind: true,
      requiresConfirmation: !!w.ownerSession && !matches(cwd2, w, viewer),
      reason: current === target && matches(cwd2, w, viewer) ? "MATCHED" : "READY"
    };
  } catch (error) {
    return deny(String(error).match(/[A-Z][A-Z_]{3,}/)?.[0] ?? "BINDING_CONFLICT");
  }
}
function inspect(cwd2, w, viewer = w.ownerSession, reader = creationReader(cwd2)) {
  const blockers = [...w.holds];
  const invalidConfig = configIssue(cwd2);
  if (invalidConfig) blockers.push(invalidConfig);
  const sessionConstraints = constraints(cwd2, viewer);
  const restricted = !!(sessionConstraints || viewer && creating(cwd2, viewer, reader));
  const creationRecovery = viewer && restricted ? creationPreview(cwd2, viewer, sessionConstraints, reader) : void 0;
  const incomplete = pendingUnbound(cwd2, w);
  if (incomplete) blockers.push("RECOVERY_REQUIRED");
  const constrained = !!(sessionConstraints || creationRecovery) && viewer === w.ownerSession && !done(w);
  if (constrained) blockers.push("SESSION_CONSTRAINT");
  const stops2 = done(w) ? void 0 : stopStatus(cwd2, w);
  let liveTree;
  const reviewRequired = !!w.designReview && !!w.decision;
  if (reviewRequired) blockers.push("DESIGN_REVIEW_REQUIRED");
  const pendingRejection = rejected(cwd2, w, code(w));
  if (pendingRejection) blockers.push("REJECTED_REQUEST");
  if (stops2?.pending) blockers.push("STOP_PENDING");
  const evidence = inputEvidence(cwd2, viewer);
  const input = inputCoverage(evidence);
  const binding = bindingStatus(cwd2, w);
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
    guardCoverage = coverage(cwd2, w.ownerSession);
    if (!["archived", "archiving", "cancelled"].includes(w.state) && drift(cwd2, w)) blockers.push("STALE_REQUEST");
    if (!["archived", "archiving"].includes(w.state)) pending2 = pendingEvidence(cwd2, w);
    if (["archive_pending", "retained"].includes(w.state)) verifyProofs(cwd2, w);
    if (!done(w) && w.execution && w.design && w.checks.baseline) {
      const live = liveTree = tree(cwd2, w.design.scope);
      observedTree = hash(live);
      changes = changeSet(cwd2, w, live);
      if (["reviewing", "delivering"].includes(w.state)) {
        matchesSubmission = observedTree === w.checks.tree && !w.checks.reviewChanged;
        if (!matchesSubmission) blockers.push("RESULT_CHANGED");
        else
          try {
            verifyProofs(cwd2, w, live);
          } catch (e) {
            blockers.push("PROOF_INVALID " + String(e));
          }
      }
    } else if (!done(w) && w.design && w.checks.pending && (observedTree = hash(liveTree = tree(cwd2, w.design.scope))) !== w.checks.pending && !w.holds.includes("unverified-write"))
      blockers.push("STALE_REQUEST");
  } catch (e) {
    blockers.push("WORKTREE_UNAVAILABLE " + String(e));
  }
  if (!done(w) && w.holds.length && w.pause?.signature !== pauseObservation(cwd2, w, liveTree).signature())
    blockers.push("STALE_REQUEST");
  if (!done(w) && guardCoverage === "conflict") blockers.push("GUARD_UNAVAILABLE conflict");
  if (!done(w) && w.policy.guard === "required" && guardCoverage !== "verified")
    blockers.push("GUARD_UNAVAILABLE " + guardCoverage);
  const invalidProof = blockers.some((b) => b.startsWith("PROOF_INVALID"));
  const owner = w.design && (protectedStage(w) || ["approved", "pending"].includes(w.state)) ? occupation(cwd2, w, void 0, !protectedStage(w) || !!w.holds.length) : void 0;
  if (owner) blockers.push(occupationReason(owner));
  if (w.state === "pending") blockers.push("APPROVAL_REQUIRED");
  if (w.state === "approved") blockers.push("START_REQUIRED");
  if (w.state === "implementing" || w.state === "approved") {
    try {
      if (!invalidConfig && !w.holds.length) {
        if (w.state === "implementing") writable(cwd2, w, !!changes);
        else checkStart(cwd2, w);
      }
    } catch (e) {
      blockers.push(e instanceof Error ? e.message : String(e));
    }
  }
  const unresolved = resultHolds(cwd2, (w.design ?? w.prior)?.scope ?? []);
  if (unresolved.length) reasons.push("UNASSIGNED_RESULT");
  const needsReview = !!pending2.length || done(w) && w.holds.includes("unverified-write");
  if (needsReview) reasons.push("RECONCILE_REQUIRED");
  const available = actions(w);
  if (needsReview && !available.includes("reconcile") && !["archived", "archiving"].includes(w.state))
    available.push("reconcile");
  const guarded = blockers.some((b) => /GUARD_UNAVAILABLE|INVALID_CONFIG/.test(b));
  const damaged = blockers.some((b) => b.includes("WORKTREE_UNAVAILABLE"));
  const reworkOwner = available.includes("return") && !owner ? occupation(cwd2, w) : void 0;
  const resumeOptions = recoveryOptions(
    w,
    !bound || !!invalidConfig || constrained || needsReview || !!unresolved.length || damaged || pendingRejection || !!stops2?.pending || blockers.includes("STALE_REQUEST"),
    !!owner,
    guarded
  );
  const readiness = bindingReadiness(cwd2, w, viewer, restricted);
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
      return sessionPending(cwd2, w.ownerSession, w) ? "\u4F1A\u8BDD\u505C\u5199\u5F85\u6838\u5B9E\uFF0C\u8BF7\u8FD0\u884C doctor --session " + (w.ownerSession ?? "ID") + "\uFF0C\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile-stop" : "\u505C\u5199\u5DF2\u767B\u8BB0\uFF0C\u8BF7\u7A0D\u540E\u67E5\u8BE2\u4EFB\u52A1\u72B6\u6001";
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
function refresh(cwd2, w) {
  if (awaitingCreation(cwd2, w)) return;
  if (rejected(cwd2, w, code(w)) && !sessionStopIndex(cwd2).has("invalid:" + w.slug)) refreshRejected(cwd2, w);
  if (done(w)) return;
  const seq = w.seq;
  if (w.stopLevel === "design" && !w.designReview) {
    const ref = randomUUID9();
    requestReview(cwd2, w, ref);
    record(w, { actionId: ref, fingerprint: "require-design" }, "require-design", w.state, "\u4FDD\u7559\u65E7\u7248\u91CD\u5BA1\u8981\u6C42");
  }
  const clear = drainStops(cwd2, w, (item2) => {
    if (item2.requireDesign || item2.level === "design") {
      if (requestReview(cwd2, w, item2.ref, item2.level === "design" && !item2.draftFrozen)) return;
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
    updatePause(cwd2, w);
    save(cwd2, w);
  }
  clear();
  let stage;
  try {
    stage = drift(cwd2, w);
  } catch {
    return;
  }
  if (stage) {
    legacyGap(w);
    rememberRun(cwd2, w);
    invalidate(w, { actionId: randomUUID9(), fingerprint: "drift" }, stage, "\u9700\u6C42\u3001\u65B9\u6848\u6216\u5FEB\u7167\u5DF2\u53D8\u66F4");
  } else if (w.design && w.checks.pending && !w.holds.includes("unverified-write")) {
    let current;
    try {
      current = hash(tree(cwd2, w.design.scope));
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
  updatePause(cwd2, w, seq === w.seq);
  if (w.seq !== seq) save(cwd2, w);
}
function requestReview(cwd2, w, ref, allowReturn = true) {
  const floor = w.state === "pending" ? w.revision : w.revision + 1;
  w.designReview = { ref, revision: w.revision, minimumRevision: Math.max(w.designReview?.minimumRevision ?? 0, floor) };
  if (!w.design) {
    w.policy.designMode = "required";
    w.policy.policySource = "explicit";
  } else if (allowReturn && w.policy.designMode === "waiver" && !w.holds.length && !pendingEvidence(cwd2, w).length && !resultHolds(cwd2, w.design.scope).length) {
    legacyGap(w);
    rememberRun(cwd2, w);
    invalidate(w, { actionId: ref, fingerprint: "require-design" }, 2, "\u7528\u6237\u8981\u6C42\u5148\u5BA1\u9605\u65B9\u6848");
    w.policy.policySource = "explicit";
    return true;
  }
  return false;
}
function handoffDigest(cwd2, w, sid) {
  const current = readBinding(cwd2, sid);
  const old = current && current !== w.slug ? load(cwd2, current) : void 0;
  return hash([
    w,
    read(cwd2, bindingFile(sid)),
    w.ownerSession && read(cwd2, bindingFile(w.ownerSession)),
    old,
    old && stopStatus(cwd2, old),
    old && pendingEvidence(cwd2, old),
    pendingEvidence(cwd2, w),
    stopStatus(cwd2, w),
    sessionPending(cwd2, sid),
    constraints(cwd2, sid),
    creating(cwd2, sid)
  ]);
}
function execute(cwd2, slug, c, expectedHandoff) {
  if (c.action === "move") return archive(cwd2, slug, c);
  if (c.action === "recover") return archive(cwd2, slug);
  const locked = (fn) => projectLock(cwd2, () => c.action === "bind" && c.session ? constraintLock(cwd2, c.session, fn) : fn());
  const result = locked(
    () => taskLock(cwd2, slug, () => {
      const w = load(cwd2, slug);
      requireFlow(!pendingUnbound(cwd2, w), "RECOVERY_REQUIRED \u8BF7\u4F7F\u7528\u539F\u53C2\u6570\u548C\u539F\u52A8\u4F5C\u7F16\u53F7\u91CD\u8BD5 task new");
      const { action, actionId, reason = "", session, evidence } = c;
      if (w.state === "cancelled" && action === "reconcile") {
        const fp = receiptDir(w) + "/" + hash(actionId) + ".json";
        const saved = read(cwd2, fp);
        requireFlow(c.taskId === w.taskId && actionId, "STALE_REQUEST");
        requireFlow(!w.log.some((e) => e.actionId === actionId), "ACTION_CONFLICT");
        if (saved) {
          const receipt2 = JSON.parse(saved);
          requireFlow(receipt2.command === (c.cliFingerprint ?? hash(c)), "ACTION_CONFLICT");
          return w;
        }
        const preview = reconciliation(cwd2, w);
        requireFlow(
          evidence?.source === "local_interactive" && c.expected === w.seq && currentRequest(w, c) && c.reviewDigest === preview.digest && preview.items.length && !("unavailable" in preview.context),
          "STALE_REQUEST \u6838\u5BF9\u5DF2\u53D6\u6D88\u4EFB\u52A1"
        );
        put(
          cwd2,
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
            session && action === "bind" && handoffDigest(cwd2, load(cwd2, slug), session) === expectedHandoff,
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
        if (!["pause", "cancel", "revoke"].includes(action)) refresh(cwd2, w);
        if (action === "bind" && w.ownerSession === session && !matches(cwd2, w, session) && session && !creating(cwd2, session) && !constraints(cwd2, session) && !sessionPending(cwd2, session) && canSwitch(cwd2, session, slug))
          bindIndex(cwd2, w);
        return { ...w, replay: { firstSeq: old.seq, lastSeq: events.at(-1).seq } };
      }
      const checkRejected = () => requireFlow(!rejected(cwd2, w, c.request), "STALE_REQUEST \u65E7\u53F7\u5DF2\u62D2\u7EDD\uFF0C\u8BF7\u91CD\u65B0\u53D6\u53F7");
      checkRejected();
      const stopping3 = ["pause", "cancel", "revoke"].includes(action);
      if (!stopping3) {
        refresh(cwd2, w);
        if (w.design) drift(cwd2, w);
      }
      requireFlow(c.expected === w.seq && (!c.request || currentRequest(w, c)), "STALE_REQUEST");
      legacyGap(w);
      requireFlow(
        actions(w).includes(action) || action === "reconcile" && !["cancelled", "archived", "archiving"].includes(w.state),
        "INVALID_TRANSITION " + w.state + " " + action
      );
      if (!stopping3 && ["return", "finish", "pass", "keep", "bind", "resume", "approve-start", "start", "revise", "rescope"].includes(
        action
      ))
        requireSettled(cwd2, w);
      if (!stopping3 && action !== "reconcile" && w.design && w.checks.pending && !w.holds.length) {
        requireFlow(hash(tree(cwd2, w.design.scope)) === w.checks.pending, "STALE_REQUEST \u73B0\u573A\u6539\u53D8");
      }
      if (action !== "bind" && !stopping3 && action !== "reconcile" && w.ownerSession && !matches(cwd2, w, w.ownerSession) && !done(w))
        throw Error("BINDING_CONFLICT \u8BF7\u5148\u6838\u5BF9\u5E76\u4EA4\u63A5");
      if (action !== "bind" && !matches(cwd2, w, session)) {
        requireFlow(
          evidence?.source === "local_interactive" || !session && !w.ownerSession && ["finish", "submit", "revise", "rescope"].includes(action) && stageOf(w) <= 2,
          "BINDING_CONFLICT"
        );
      }
      if (requiresConfig(action)) checkedConfig(cwd2);
      if (!stopping3 && !done(w) && w.ownerSession)
        requireFlow(
          !creating(cwd2, w.ownerSession) && !constraints(cwd2, w.ownerSession),
          "STOP_PENDING \u672A\u5B8C\u6210\u521B\u5EFA\u6216\u672A\u5173\u8054\u9650\u5236"
        );
      touchBinding(cwd2, w, session);
      if (!stopping3 && !done(w)) adoptBatch(cwd2, w);
      const user = () => {
        checkUser(w, evidence);
        return evidence;
      };
      const event = (state = w.state) => record(w, op, action, state, reason, evidence);
      if (!stopping3) requireFlow(!stopping(cwd2, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
      if (["finish", "pass"].includes(action) && protectedStage(w)) requireFree(cwd2, w, false);
      switch (action) {
        case "bind": {
          requireFlow(session, "BINDING_CONFLICT");
          if (w.ownerSession && !matches(cwd2, w, session)) user();
          requireFlow(
            !sessionPending(cwd2, session) && !creating(cwd2, session) && !constraints(cwd2, session),
            "STOP_PENDING"
          );
          requireFlow(canSwitch(cwd2, session, slug), "BINDING_CONFLICT \u8BF7\u5148\u6682\u505C\u5F53\u524D\u4EFB\u52A1");
          if (matches(cwd2, w, session)) return w;
          if (protectedStage(w) && !w.holds.length) requireFree(cwd2, w);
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
          const preview = reconciliation(cwd2, w);
          requireFlow(c.reviewDigest === preview.digest && currentRequest(w, c), "STALE_REQUEST \u6838\u5BF9\u5BF9\u8C61\u53D8\u5316");
          requireFlow(
            !("unavailable" in preview.context) && (preview.items.length || w.holds.includes("unverified-write")),
            "INVALID_TRANSITION \u6CA1\u6709\u53EF\u6838\u5BF9\u9879\u6216\u73B0\u573A\u4E0D\u53EF\u8BFB"
          );
          if (done(w)) {
            requireFlow(validDecision(w) && !drift(cwd2, w), "VALIDATION_FAILED");
            verifyProofs(cwd2, w);
            w.holds = w.holds.filter((x) => x !== "unverified-write");
          }
          w.reconciled ??= {};
          for (const item2 of preview.items) w.reconciled[item2.id] = item2.fingerprint;
          if (w.legacyGap && w.execution && !w.checks.baseline && w.design) {
            const files2 = tree(cwd2, w.design.scope);
            requireFlow(
              "treeDigest" in preview.context && hash(files2) === preview.context.treeDigest,
              "STALE_REQUEST \u57FA\u7EBF\u53D8\u5316"
            );
            w.checks.baseline = JSON.stringify(files2);
          }
          if (!done(w)) adoptBatch(cwd2, w);
          record(w, op, "reconcile", w.state, "\u7528\u6237\u6838\u5BF9\uFF0C\u4FDD\u7559\u539F\u8BC1\u636E\u53CA\u672A\u77E5\u9879", actor);
          w.log.at(-1).reconciled = preview.items.map((x) => x.id);
          w.log.at(-1).checkpoint = preview.digest;
          break;
        }
        case "resume": {
          user();
          requireFlow(w.pause && !w.pause.unavailable && currentRequest(w, c), "STALE_REQUEST \u8BF7\u6838\u5BF9\u6682\u505C\u7F16\u53F7");
          requireFlow(stopContext(cwd2, w).treeDigest === w.pause.treeDigest, "STALE_REQUEST \u73B0\u573A\u518D\u6B21\u53D8\u5316");
          const state = inspect(cwd2, w);
          const option = state.resumeOptions.find((o) => o.action === (c.designOnly ? "design-only" : "resume"));
          if (!option) {
            if (c.designOnly) throw Error("RECONCILE_REQUIRED \u8BF7\u5148\u5904\u7406\u5176\u4ED6\u6682\u505C");
            if (state.occupation) throw Error(occupationReason(state.occupation));
            if (state.blockers.some((b) => b.startsWith("GUARD_UNAVAILABLE"))) throw Error("GUARD_UNAVAILABLE");
            throw Error("APPROVAL_REQUIRED \u8BF7\u5148\u9000\u56DE\u8BBE\u8BA1\u5E76\u91CD\u65B0\u786E\u8BA4");
          }
          if (c.designOnly) {
            requireFlow(evidence?.source === "local_interactive", "INTERACTIVE_REQUIRED");
            rememberRun(cwd2, w);
            w.holds = [];
            w.policy.designMode = "required";
            w.policy.policySource = "explicit";
            invalidate(w, op, stageOf(w) === 1 ? 1 : 2, "\u7528\u6237\u89E3\u9664\u505C\u5199\uFF0C\u4EC5\u9000\u56DE\u65B9\u6848", evidence);
            break;
          }
          if (w.pause.reason === "unverified-write" && w.design && w.checks.pending) {
            const current = tree(cwd2, w.design.scope);
            requireFlow(hash(current) === w.pause.treeDigest, "STALE_REQUEST");
            acceptTree(cwd2, w, current);
            record(w, op, "accept_baseline", w.state, "\u7528\u6237\u6838\u5BF9\u540E\u4FDD\u7559\u73B0\u573A\uFF0C\u4E0D\u8FFD\u8BA4\u6B64\u524D\u64CD\u4F5C", evidence);
          }
          const checkpoint = w.pause.signature;
          w.holds = option.remaining;
          if (w.state === "implementing" && !w.holds.length) {
            delete w.checks.guard;
            checkStart(cwd2, w);
            w.checks.guard = coverage(cwd2, w.ownerSession);
          }
          if (protectedStage(w) && !w.holds.length) requireFree(cwd2, w);
          if (["reviewing", "delivering"].includes(w.state) && w.pause.treeDigest !== w.checks.tree)
            w.checks.reviewChanged = "true";
          event();
          w.log.at(-1).checkpoint = checkpoint;
          break;
        }
        case "cancel":
          rememberRun(cwd2, w);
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
          rememberRun(cwd2, w);
          w.holds = w.holds.filter(
            (h) => h === "unverified-write" || h === "paused" && (w.stopLevel === "all-files" || !!w.draftFrozen)
          );
          invalidate(w, op, w.policy.designMode === "waiver" ? 1 : 2, "\u7528\u6237\u64A4\u56DE", evidence);
          break;
        case "rescope":
        case "revise":
          rememberRun(cwd2, w);
          w.holds = w.holds.filter((h) => h === "unverified-write");
          invalidate(w, op, action === "revise" ? 2 : 1, reason || action, evidence);
          break;
        case "submit":
          submit(cwd2, w, false);
          event("pending");
          w.log.at(-1).snapshotDigest = hash(w.design);
          break;
        case "answer":
        case "approve":
        case "approve-start":
          decide(w, op, c, user());
          if (action === "approve-start") {
            try {
              start(cwd2, w, op, user());
            } catch (e) {
              checkRejected();
              requireFlow(!stopping(cwd2, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
              save(cwd2, w);
              throw e;
            }
          }
          break;
        case "start":
          requireFlow(currentRequest(w, c), "STALE_REQUEST");
          if (w.state === "exploring") {
            submit(cwd2, w, true);
            authorize(w, op, user(), true);
            w.log.at(-1).snapshotDigest = hash(w.design);
          }
          start(cwd2, w, op, user());
          break;
        case "finish":
          if (w.state === "exploring") {
            acceptanceIds(artifact(cwd2, w, 1));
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
            closeBatch(cwd2, w, true);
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
      if (!stopping3) requireFlow(!stopping(cwd2, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
      if (!stopping3 && ["start", "approve-start", "return", "resume", "finish", "pass"].includes(action) && (protectedStage(w) || action === "finish" && done(w)) && !w.holds.length)
        requireFree(cwd2, w, false);
      checkRejected();
      verifyHandoff();
      updatePause(cwd2, w);
      if (done(w))
        closingLock(cwd2, w, () => {
          if (action === "finish") requireFlow(!stopping(cwd2, w), "PAUSED \u5F85\u5904\u7406\u505C\u6B62\u8BF7\u6C42");
          save(cwd2, w);
        });
      else save(cwd2, w);
      if (previous) {
        bindIndex(cwd2, w);
        if (previous.ownerSession !== w.ownerSession) unbind(cwd2, previous);
      }
      if (w.state === "cancelled" || w.state === "retained") unbind(cwd2, w);
      return w;
    })
  );
  if (!result.replay && c.action === "finish" && result.state === "archive_pending" && result.policy.archiveStrategy === "auto") {
    return archive(cwd2, slug, command(result, { action: "move" }));
  }
  return result;
}

// src/lib/router.ts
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
function formatOtherTasks(cwd2, exceptSlug) {
  const others = listTasks(cwd2).filter((t) => t.slug !== exceptSlug && (t.group !== "closed" || t.needsAttention));
  if (others.length === 0) return "";
  const MAX = 5;
  const shown = others.slice(0, MAX).map((t) => `${t.slug}\uFF08\u9636\u6BB5 ${t.stage || "?"}\uFF09`).join("\u3001");
  return others.length > MAX ? `${shown}\u2026\u53CA ${others.length - MAX} \u4E2A` : shown;
}
function buildTurnReminder(cwd2, sessionId2) {
  const config = readConfig(cwd2);
  if (sessionId2 && sessionPending(cwd2, sessionId2))
    return "\u3010FlowNeo\u3011\u4F1A\u8BDD\u505C\u5199\u5F85\u6838\u5B9E\uFF0C\u7528\u6237\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C task reconcile-stop --session " + sessionId2;
  if (sessionId2 && creating(cwd2, sessionId2)) return "\u3010FlowNeo\u3011\u521B\u5EFA\u5C1A\u672A\u5B8C\u6210\u3002\u8BF7\u5148\u6838\u5BF9 doctor --session " + sessionId2;
  if (sessionId2 && constraints(cwd2, sessionId2))
    return "\u3010FlowNeo\u3011\u672A\u5173\u8054\u4F1A\u8BDD\u9650\u5236\uFF0C\u8BF7\u6838\u5BF9 doctor --session " + sessionId2 + "\u3002\u82E5\u6709\u5F85\u5F52\u6863\u4EFB\u52A1\u8BF7\u5148\u5355\u72EC\u5904\u7406\uFF0C\u968F\u540E\u663E\u5F0F\u65B0\u5EFA\u627F\u63A5\u6216\u5728\u72EC\u7ACB\u7EC8\u7AEF\u9010\u9879\u6838\u5BF9\u3002";
  const slug = sessionId2 ? readBinding(cwd2, sessionId2) : null;
  if (slug && (read(cwd2, taskRoot(slug) + "/workflow.json") !== void 0 || managedTraces(cwd2, taskRoot(slug)))) {
    return taskLock(cwd2, slug, () => {
      const w = load(cwd2, slug);
      refresh(cwd2, w);
      if (!matches(cwd2, w, sessionId2))
        return "FlowNeo \u7ED1\u5B9A\u5931\u6548\u3002\u8BF7\u5148\u6267\u884C doctor --session " + sessionId2 + " \u6838\u5B9E\u5F53\u524D\u4EFB\u52A1\uFF0C\u5207\u6362\u540E\u91CD\u65B0\u53D6\u53F7\u3002";
      touchBinding(cwd2, w, sessionId2);
      const view = inspect(cwd2, w, sessionId2);
      if (!config.reminders.perTurn && !view.blockers.length && !view.boundaryBlockers.length && view.guardCoverage === "verified")
        return "";
      return "\u3010FlowNeo\u3011" + slug + " \u9636\u6BB5 " + view.stage + " " + view.state + " \xB7 " + view.nextAction + (view.effectiveStopLevel ? " \xB7 \u505C\u5199\u5C42\u7EA7 " + view.effectiveStopLevel : "") + (view.channels.hostInput && !view.refreshRequired && !view.blockers.some((b) => b.startsWith("INVALID_CONFIG")) && view.userRequired.some(
        (a) => ["approve", "answer", "approve-start", "start", "cancel", "revoke", "resume", "keep", "move"].includes(a)
      ) ? " \xB7 \u8BF7\u6C42 " + view.requestId : "") + (view.state === "pending" ? " \xB7 \u5DF2\u7B54 " + Object.keys(w.design?.answers ?? {}).length + "\uFF0C\u672A\u6279\u51C6" : "") + " \xB7 \u5F85\u7B54 " + view.openQuestions.join(",") + " \xB7 " + [...view.blockers, ...view.boundaryBlockers].join(",") + " \xB7 \u5199\u524D\u8986\u76D6 " + view.guardCoverage + " \xB7 \u8F93\u5165 " + view.inputEvidence.status + (view.effectiveDraftFrozen ? " \xB7 \u6587\u7A3F\u51BB\u7ED3" : "") + (w.state === "exploring" && config.stages.multiAgentDiscussion ? " \xB7 \u8C03\u7528\u4E00\u6B21 flowneo-multi-agent-discussion" : "");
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
  const taskPart = tasks === "\u65E0\u8FDB\u884C\u4E2D\u4EFB\u52A1" ? "" : `${tasks}\u3002`;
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
var queued = false;
var retained = false;
var stopping2 = false;
function processInput(sid, prompt, delivery) {
  const intent = parseIntent(prompt);
  const restriction = restrictions(prompt);
  const design = !intent && restriction.design;
  stopping2 = !intent && restriction.stop;
  let w;
  try {
    const slug2 = readBinding(cwd, sid);
    if (slug2 && read(cwd, taskRoot(slug2) + "/workflow.json")) w = load(cwd, slug2);
    if (w && !matches(cwd, w, sid)) w = void 0;
  } catch (e) {
    if (!stopping2 && !intent) throw e;
    w = void 0;
  }
  const rememberDesign = () => put(cwd, ".flow-neo/runtime/input-" + hash(sid) + ".json", json({ design: true }));
  const terminating = intent?.action === "cancel" || intent?.action === "revoke";
  const unassignedTermination = !w && terminating;
  if (!w && !existsSync5(".flow-neo/runtime/project-id") && (intent || !managedProject(cwd))) {
    if (design) rememberDesign();
    const warn = stopping2 && (restriction.level !== "design" || restriction.draftFrozen) || intent?.action === "pause" || terminating;
    stopping2 = false;
    return warn ? "\u505C\u5199\u672A\u80FD\u767B\u8BB0\uFF0C\u5C1A\u65E0\u53EF\u6838\u5B9E\u7684\u9879\u76EE\u6216\u76EE\u6807\u3002\u8BF7\u7ACB\u5373\u505C\u624B\u5E76\u6838\u5BF9\u5165\u53E3\u3002" : "";
  }
  const level = intent?.allFiles ? "all-files" : restriction.level;
  stopping2 = stopping2 || unassignedTermination || intent?.action === "pause" && (!w || code(w) === intent.request);
  if (!intent && !stopping2) {
    if (!w && design) rememberDesign();
    if (/(?:批准|确认|开工|归档).*[0-9A-F]{10}/u.test(prompt)) {
      if (!w || done(w))
        return "\u672C\u6B21\u786E\u8BA4\u672A\u751F\u6548\uFF0C\u672A\u7ED1\u5B9A\u53EF\u6267\u884C\u7684\u76EE\u6807\u3002\u8BF7\u5148\u6838\u5BF9 doctor --session " + sid + " \u548C\u76EE\u6807\u4EFB\u52A1\uFF0C\u5207\u6362\u540E\u91CD\u65B0\u53D6\u53F7\u3002";
      return "\u672C\u6B21\u8F93\u5165\u672A\u5339\u914D\u5B8C\u6574\u547D\u4EE4\uFF0C\u6CA1\u6709\u751F\u6548\u3002\u5F53\u524D\u7ED1\u5B9A " + w.slug + "\u3002\u6D88\u606F\u5DF2\u9001\u8FBE\uFF0C\u672A\u636E\u6B64\u6279\u51C6\u6216\u5F00\u5DE5\u3002\u8BF7\u5148\u6838\u5B9E\u76EE\u6807\u4EFB\u52A1\uFF0C\u6267\u884C task status \u76EE\u6807\u4EFB\u52A1 --session " + sid + " --read-only\uFF0C\u6309\u53EF\u6267\u884C\u64CD\u4F5C\u548C\u6700\u65B0\u7F16\u53F7\u786E\u8BA4\u3002";
    }
    return "";
  }
  function registerStop(ref2) {
    if (w) {
      try {
        const latest = load(cwd, w.slug);
        if (latest.taskId !== w.taskId || latest.bindingEpoch !== w.bindingEpoch || !matches(cwd, latest, sid)) {
          if (intent?.request && latest.taskId !== w.taskId) return false;
        } else if (intent || !done(latest)) {
          if (done(latest) || intent?.request && (code(latest) !== intent.request || rejected(cwd, latest, intent.request)))
            return false;
          return queued = queueStop(cwd, latest, sid, ref2, level, design, restriction.draftFrozen);
        }
      } catch {
      }
      w = void 0;
    }
    const register = () => queueSessionStop(
      cwd,
      sid,
      ref2,
      level,
      intent?.request,
      design,
      restriction.draftFrozen,
      unassignedTermination ? intent.action === "cancel" ? "cancel" : "revoke" : void 0
    );
    if (intent) {
      queued = register();
      if (unassignedTermination && intent.request) rejectRequest(cwd, sid, intent.request, ref2);
      return queued;
    }
    return queued = constraintLock(cwd, sid, () => {
      try {
        const slug2 = readBinding(cwd, sid);
        if (slug2) {
          const old = load(cwd, slug2);
          if (matches(cwd, old, sid) && done(old))
            return retained = retainConstraint(cwd, sid, ref2, level, design, restriction.draftFrozen);
        }
      } catch {
      }
      return register() || (retained = retainConstraint(cwd, sid, ref2, level, design, restriction.draftFrozen));
    });
  }
  function failRegistration(error) {
    if (stopping2 || terminating && (!w || intent.request === code(w))) {
      stopping2 = true;
      if (!queued) {
        const fallback = recoverStop(cwd, sid, delivery, prompt, w, registerStop);
        if (fallback.replayed) {
          stopping2 = false;
          return "FlowNeo \u9996\u6B21\u5904\u7406\u7ED3\u679C " + json(fallback);
        }
      }
      if (!queued) throw error;
      if (terminating && w && intent.request)
        rejectUnreserved(cwd, w, sid, intent.request, hash([sid, delivery, intent.request]));
      return "\u5DF2\u767B\u8BB0\u505C\u5199\u3002" + (terminating ? "\u7EC8\u6B62\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8BF7\u6838\u5BF9\u6700\u65B0\u7F16\u53F7\u540E\u91CD\u8BD5\u3002" : "") + (w ? "\u8BF7\u67E5\u8BE2\u4EFB\u52A1\u72B6\u6001 " + w.slug : "\u5F52\u5C5E\u5F85\u6838\u5B9E\uFF0C\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C flowneo task reconcile-stop --session " + sid) + " " + String(error);
    }
    if (w && intent?.request && !["pause", "cancel", "revoke", "revise"].includes(intent.action)) {
      let refused;
      try {
        refused = rejectUnreserved(cwd, w, sid, intent.request, hash([sid, delivery, intent.request]));
      } catch (reason) {
        throw Error("\u767B\u8BB0\u7ED3\u679C\u672A\u80FD\u786E\u8BA4\uFF0C\u8BF7\u7ACB\u5373\u505C\u624B\u5E76\u6838\u5BF9\u539F\u64CD\u4F5C\u3002" + String(reason));
      }
      if (refused) throw Error("\u65E7\u53F7\u5DF2\u62D2\u7EDD\uFF0C\u8BF7\u5148\u6838\u5BF9\u4EFB\u52A1\u72B6\u6001\u5E76\u91CD\u65B0\u53D6\u53F7\u3002" + String(error));
    }
    throw error;
  }
  let entry;
  try {
    entry = receiveInput(
      cwd,
      sid,
      delivery,
      prompt,
      design ? "require-design" : intent?.action ?? "pause",
      w,
      stopping2 ? registerStop : void 0,
      // 已预留但尚未发布的号也会与当前号不同。已绑定请求交由预留机制判定，
      // 否则并发重投会把首次合法操作当成“绑定异常”撤销。
      !w && !unassignedTermination && intent?.action !== "pause" ? intent?.request : void 0
    );
  } catch (error) {
    return failRegistration(error);
  }
  if (entry.replay) {
    stopping2 = false;
    return "FlowNeo \u9996\u6B21\u5904\u7406\u7ED3\u679C " + json(entry.replay) + (entry.replay.outcome === "pending" ? "\u9996\u6B21\u64CD\u4F5C\u5C1A\u672A\u6838\u5B9E\uFF0C\u672A\u91CD\u65B0\u6267\u884C\u3002" : "");
  }
  const { ref, finish } = entry;
  if (!w) {
    if (retained) {
      finish(void 0);
      return "\u5DF2\u767B\u8BB0\u672C\u4F1A\u8BDD\u7684\u4EFB\u52A1\u524D\u9650\u5236\uFF0C\u663E\u5F0F\u65B0\u5EFA\u65F6\u627F\u63A5\u3002\u5F85\u5F52\u6863\u4EFB\u52A1\u4ECD\u987B\u5355\u72EC\u4FDD\u7559\u6216\u5F52\u6863\u3002\u8BF7\u7528 doctor --session " + sid + " \u6838\u5BF9\u3002";
    }
    if (!queued) stopping2 = false;
    finish(void 0, "BINDING_CONFLICT");
    if (unassignedTermination)
      return queued ? "BINDING_CONFLICT \u5DF2\u4E34\u65F6\u505C\u5199\uFF0C\u7EC8\u6B62\u64CD\u4F5C\u672A\u5B8C\u6210\u3002\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C flowneo task reconcile-stop --session " + sid + "\uFF0C\u6838\u5BF9\u540E\u91CD\u65B0\u53D6\u53F7\u3002" : "BINDING_CONFLICT \u672A\u5339\u914D\u5F53\u524D\u7F16\u53F7\uFF0C\u672A\u6267\u884C\u7EC8\u6B62\u6216\u505C\u5199\uFF0C\u8BF7\u6838\u5BF9\u5F52\u5C5E\u3002";
    return queued ? "\u5DF2\u767B\u8BB0\u505C\u5199\uFF0C\u5F52\u5C5E\u5F85\u6838\u5B9E\u3002\u8BF7\u5728\u72EC\u7ACB\u7EC8\u7AEF\u6267\u884C flowneo task reconcile-stop --session " + sid : intent?.action === "pause" ? "STALE_REQUEST \u672A\u5339\u914D\u5F53\u524D\u6682\u505C\u7F16\u53F7\uFF0C\u672A\u81EA\u52A8\u505C\u5199\uFF0C\u8BF7\u6838\u5BF9\u5F52\u5C5E\u3002" : "BINDING_CONFLICT \u672A\u7ED1\u5B9A\u5230\u53EF\u786E\u8BA4\u7684\u4EFB\u52A1\uFF0C\u672A\u6267\u884C\u64CD\u4F5C\u3002\u8BF7\u6838\u5BF9\u7ED1\u5B9A\u5E76\u7528 task status \u91CD\u65B0\u53D6\u53F7\u3002";
  }
  const slug = w.slug;
  try {
    if (stopping2) {
      if (!queued) {
        stopping2 = false;
        return intent ? "\u672A\u5339\u914D\u6709\u6548\u6682\u505C\u76EE\u6807\uFF0C\u8BF7\u6838\u5BF9\u5F53\u524D\u4EFB\u52A1\u4E0E\u7F16\u53F7\u3002" : "\u505C\u5199\u672A\u80FD\u767B\u8BB0\uFF0C\u8BF7\u7ACB\u5373\u505C\u624B\u5E76\u6838\u67E5\u3002";
      }
      const current = taskLock(cwd, slug, () => {
        const current2 = load(cwd, slug);
        if (current2.taskId !== w.taskId || !matches(cwd, current2, sid)) throw Error("BINDING_CONFLICT");
        refresh(cwd, current2);
        return current2;
      });
      finish(current);
      const changes = current.pause?.changes;
      stopping2 = false;
      if (awaitingCreation(cwd, current)) return "\u5DF2\u767B\u8BB0\u505C\u5199\uFF0C\u521B\u5EFA\u5C1A\u672A\u6536\u5C3E\u3002\u8BF7\u6838\u5BF9 doctor --session " + sid;
      if (design && !current.holds.length) return "\u672C\u4EFB\u52A1\u5FC5\u987B\u5148\u5C55\u793A\u65B9\u6848\uFF0C\u4F7F\u7528 task status \u6838\u5BF9\u5F53\u524D\u9636\u6BB5\u3002";
      return "\u5DF2\u505C\u5199\uFF0C\u8BF7\u6838\u5BF9 " + (current.stopLevel ?? "unknown") + (current.draftFrozen ? " \u6587\u7A3F\u51BB\u7ED3" : "") + " " + code(current) + "\uFF0C\u539F\u56E0 " + current.holds.join("\u3001") + (changes ? "\uFF0C\u65B0\u589E " + changes.added.length + "\u3001\u4FEE\u6539 " + changes.modified.length + "\u3001\u5220\u9664 " + changes.removed.length : "\uFF0C\u7F3A\u5C11\u53D8\u5316\u660E\u7EC6") + "\uFF0C\u672A\u7ED3\u8BC1\u636E " + pendingEvidence(cwd, current).length + " \u6761\u3002\u8BF7\u67E5 task status " + slug;
    }
    if (!intent) return "";
    const c = command(w, intent, { source: w.context === "simulation" ? "simulation" : "host_input", ref });
    c.session = sid;
    c.actionId = ref;
    c.implicitSeq = true;
    if (!w.log.some((e) => e.actionId === ref)) {
      try {
        c.reservation = reserve(cwd, w, intent, ref);
      } catch (error) {
        return failRegistration(error);
      }
    }
    const result = execute(cwd, slug, c);
    const receipt2 = finish(result);
    const view = inspect(cwd, result);
    const status = intent.action === "answer" ? "\u5DF2\u8BB0\u5F55\u9009\u62E9\u3002\u7B54\u9898\u4E0D\u4EE3\u8868\u6279\u51C6\u6216\u5F00\u5DE5\u3002" : intent.action === "approve" ? "\u5DF2\u6279\u51C6\uFF0C\u672A\u5F00\u5DE5\u3002" : ["approve-start", "start"].includes(intent.action) ? view.canImplement ? "\u5DF2\u5F00\u5DE5\u3002" : result.state === "approved" ? "\u5DF2\u6279\u51C6\uFF0C\u672A\u5F00\u5DE5\u3002" : "\u5F53\u524D\u4E0D\u53EF\u5B9E\u65BD\uFF0C\u8BF7\u6838\u5BF9\u963B\u585E\u3002" : "";
    return status + "FlowNeo \u7528\u6237\u64CD\u4F5C\u7ED3\u679C " + json({ ...view, outcome: receipt2.outcome, replayed: false });
  } catch (e) {
    if (intent && ["cancel", "revoke"].includes(intent.action) && intent.request === code(w) && String(e).includes("LOCK_BUSY")) {
      stopping2 = true;
      queued = queueStop(cwd, w, sid, ref);
      finish(void 0, e);
      if (queued) return "\u5DF2\u767B\u8BB0\u505C\u5199\u3002\u7EC8\u6B62\u64CD\u4F5C\u672A\u5B8C\u6210\uFF0C\u8BF7\u5728\u9501\u91CA\u653E\u540E\u8FD0\u884C task status " + slug + "\uFF0C\u6838\u5BF9\u6700\u65B0\u7F16\u53F7\u518D\u91CD\u8BD5\u3002";
    }
    const receipt2 = finish(void 0, e);
    if (receipt2.outcome === "partial") return "\u5DF2\u6279\u51C6\uFF0C\u672A\u5F00\u5DE5\u3002\u8BF7\u5148\u89E3\u51B3\u963B\u585E\u518D\u4F7F\u7528\u6700\u65B0\u7F16\u53F7\u5355\u72EC\u5F00\u5DE5\u3002" + String(e);
    throw e;
  }
}
try {
  const raw = readFileSync3(0, "utf8");
  sessionId = parseSessionId(raw);
  const input = JSON.parse(raw);
  const prompt = typeof input.prompt === "string" ? input.prompt.trim() : "";
  if (!sessionId && prompt && (stopRequested(prompt) || ["pause", "cancel", "revoke"].includes(parseIntent(prompt)?.action ?? "")))
    message = "\u505C\u5199\u672A\u80FD\u767B\u8BB0\uFF0C\u7F3A\u5C11\u53EF\u4FE1\u4F1A\u8BDD\uFF0C\u8BF7\u7ACB\u5373\u505C\u624B\u5E76\u6838\u5BF9\u5165\u53E3\u3002";
  if (sessionId && prompt) {
    if (existsSync5(".flow-neo/runtime/project-id")) {
      try {
        observeInput(cwd, sessionId);
      } catch (e) {
        if (!stopRequested(prompt) && !["pause", "cancel", "revoke"].includes(parseIntent(prompt)?.action ?? "")) {
          const intent = parseIntent(prompt);
          if (intent?.request)
            rejectRequest(cwd, sessionId, intent.request, hash(["observation-error", sessionId, intent.request]));
          throw e;
        }
      }
    }
    const delivery = [input.event_id, input.turn_id].find(reliableId);
    message = processInput(sessionId, prompt, delivery);
    if (delivery === void 0 && queued) message += " \u672C\u6B21\u7F3A\u5C11\u53EF\u9760\u6295\u9012\u7F16\u53F7\uFF0C\u8DE8\u4EFB\u52A1\u91CD\u6295\u505C\u5199\u9700\u4EBA\u5DE5\u6838\u5BF9\u3002";
  }
} catch (e) {
  message = (stopping2 ? queued ? "\u5DF2\u767B\u8BB0\u505C\u5199\uFF0C\u5F85\u4FDD\u5B58\u4EFB\u52A1\u72B6\u6001\u3002" : "\u505C\u5199\u672A\u80FD\u767B\u8BB0\uFF0C\u8BF7\u7ACB\u5373\u505C\u6B62\u64CD\u4F5C\u5E76\u6838\u67E5\u3002" : "FlowNeo \u672A\u81EA\u52A8\u653E\u884C\uFF0C\u8BF7\u68C0\u67E5\u72B6\u6001\u3002") + String(e);
}
var reminder = stopping2 && message ? "" : safeTurnReminder(cwd, sessionId);
process.stdout.write(hookContext("UserPromptSubmit", [message, reminder].filter(Boolean).join("\n")));
