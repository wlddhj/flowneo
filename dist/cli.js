#!/usr/bin/env node

// src/cli/main.ts
import { fileURLToPath } from "node:url";

// src/lib/lint.ts
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
  if (!existsSync(agentsFile)) return [`\u7F3A\u5931 ${agentsFile}`];
  if (!existsSync(routerFile)) return [];
  const stripped = readFileSync(agentsFile, "utf8").trim().replace(/^<!-- FLOWNEO:BEGIN -->/, "").replace(/<!-- FLOWNEO:END -->$/, "").trim();
  if (stripped !== readFileSync(routerFile, "utf8").trim()) {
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
    const file = join(root, rel);
    if (!existsSync(file)) {
      errors.push(`manifest ${rel} \u7F3A\u5931`);
      continue;
    }
    let manifest;
    try {
      manifest = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      errors.push(`manifest ${rel} JSON \u89E3\u6790\u5931\u8D25`);
      continue;
    }
    let hit = false;
    for (const [field, pick] of URI_FIELDS) {
      const raw = pick(manifest);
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
  const routerFile = join(skillsDir, "_router/router.md");
  if (!existsSync(routerFile)) {
    errors.push(`\u7F3A\u5931 ${routerFile}`);
  } else {
    const tokens = estimateTokens(readFileSync(routerFile, "utf8"));
    if (tokens > routerLimit) {
      errors.push(`router.md \u4F30\u7B97 ${tokens} tokens\uFF0C\u8D85\u9650 ${routerLimit}`);
    }
  }
  if (agentsFile) errors.push(...lintAgentsSync(agentsFile, routerFile));
  if (!existsSync(skillsDir)) return errors;
  for (const entry of readdirSync(skillsDir, { withFileTypes: true })) {
    if (!entry.isDirectory() || entry.name.startsWith("_")) continue;
    const file = join(skillsDir, entry.name, "SKILL.md");
    if (!existsSync(file)) {
      errors.push(`${entry.name}/ \u7F3A\u5C11 SKILL.md`);
      continue;
    }
    const text = readFileSync(file, "utf8");
    const name = text.match(/^name:\s*(\S+)\s*$/m)?.[1];
    const desc = text.match(/^description:\s*(.+)$/m)?.[1]?.trim();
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
import { readFileSync as readFileSync3 } from "node:fs";
import { join as join3 } from "node:path";

// package.json
var version = "0.8.1";

// src/lib/install-files.ts
import { randomUUID, createHash } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync as readFileSync2, renameSync, rmSync, rmdirSync, writeFileSync } from "node:fs";
import { dirname, join as join2 } from "node:path";
var digest = (data) => createHash("sha256").update(data).digest("hex");
function readProjectFile(cwd, rel) {
  const parts = rel.split("/");
  if (parts.some((part) => !part || part === "." || part === ".." || /[\\:]/.test(part))) {
    throw new Error(`\u65E0\u6548\u5B89\u88C5\u8DEF\u5F84 ${rel}`);
  }
  let path = cwd;
  for (const [i, part] of parts.entries()) {
    path = join2(path, part);
    const stat = lstatSync(path, { throwIfNoEntry: false });
    if (!stat) return void 0;
    if (i === parts.length - 1 ? !stat.isFile() : !stat.isDirectory()) {
      throw new Error(`\u5B89\u88C5\u8DEF\u5F84\u5B58\u5728\u94FE\u63A5\u6216\u7C7B\u578B\u51B2\u7A81 ${path}`);
    }
  }
  return readFileSync2(path);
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
    const mode = before ? lstatSync(join2(this.cwd, rel)).mode & 511 : void 0;
    this.changes.push({ path: rel, before, after, mode });
  }
  apply() {
    const done = [];
    try {
      for (const change of this.changes) {
        const current = readProjectFile(this.cwd, change.path);
        if (current ? !change.before?.equals(current) : change.before) {
          throw new Error(`\u5B89\u88C5\u671F\u95F4\u6587\u4EF6\u5DF2\u53D8\u5316 ${change.path}`);
        }
        replaceFile(join2(this.cwd, change.path), change.after, change.mode);
        done.push(change);
      }
    } catch (error) {
      const failures = [];
      for (const { path, before, after, mode } of done.reverse()) {
        try {
          const current = readProjectFile(this.cwd, path);
          if (current ? !after?.equals(current) : after) throw new Error(`\u56DE\u6EDA\u671F\u95F4\u6587\u4EF6\u5DF2\u53D8\u5316 ${path}`);
          replaceFile(join2(this.cwd, path), before, mode);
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

// src/lib/installer.ts
var MARK_BEGIN = "<!-- FLOWNEO:BEGIN -->";
var MARK_END = "<!-- FLOWNEO:END -->";
var SETTINGS = ".claude/settings.json";
var CONFIG = ".flow-neo/config/plugin.config.json";
var HOOKS = {
  SessionStart: { script: "session-start.js", matcher: "startup|resume|clear|compact" },
  UserPromptSubmit: { script: "user-prompt-submit.js", matcher: "" },
  PostToolUse: { script: "post-tool-use.js", matcher: "Write|Edit|MultiEdit" }
};
var isObject = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var json = (v) => JSON.stringify(v, null, 2) + "\n";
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
function planSettings(plan, install) {
  const bytes = plan.read(SETTINGS);
  if (!bytes && !install) return false;
  const settings = bytes ? parseObject(SETTINGS, bytes) : {};
  const hooks = settings.hooks === void 0 ? {} : settings.hooks;
  if (!isObject(hooks)) throw new Error(`${SETTINGS} hooks \u5E94\u4E3A\u5BF9\u8C61`);
  let found = 0;
  for (const [event, { script, matcher }] of Object.entries(HOOKS)) {
    const command2 = `node .claude/flowneo/hooks/${script}`;
    const entries = hooks[event] === void 0 ? [] : hooks[event];
    if (!Array.isArray(entries)) throw new Error(`${SETTINGS} hooks.${event} \u5E94\u4E3A\u6570\u7EC4`);
    const kept = [];
    let matched = false;
    for (const entry of entries) {
      if (!isObject(entry) || !Array.isArray(entry.hooks)) throw new Error(`${SETTINGS} hooks.${event} \u914D\u7F6E\u65E0\u6548`);
      const remaining = entry.hooks.filter((hook) => !(isObject(hook) && hook.type === "command" && hook.command === command2));
      if (remaining.length === entry.hooks.length) kept.push(entry);
      else {
        matched = true;
        if (remaining.length) kept.push({ ...entry, hooks: remaining });
      }
    }
    if (matched) found++;
    if (install) kept.push({ ...matcher ? { matcher } : {}, hooks: [{ type: "command", command: command2, async: false }] });
    if (kept.length) hooks[event] = kept;
    else if (matched) delete hooks[event];
  }
  if (install || found) plan.set(SETTINGS, json({ ...settings, hooks }));
  return found === Object.keys(HOOKS).length;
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
  const section = readFileSync3(join3(pluginRoot2, "AGENTS-flowneo.md"), "utf8").trimEnd();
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
  const start = current.indexOf(section);
  const left = current.slice(0, start);
  const right = current.slice(start + section.length);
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
  if (!plan.read(CONFIG)) plan.set(CONFIG, readFileSync3(join3(pluginRoot2, "config/plugin.config.json")));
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
function legacyReceipt(plan, target) {
  const paths = LEGACY_SKILLS.map((file) => `.${target}/skills/${file}`);
  if (target === "claude") {
    for (const { script } of Object.values(HOOKS)) paths.push(`.claude/flowneo/hooks/${script}`);
  }
  const files = {};
  for (const path of paths) {
    const bytes = plan.read(path);
    if (!bytes) return void 0;
    files[path] = digest(bytes);
  }
  const hashes = { ...files };
  if (target === "codex") {
    const section = agentsSection(plan.read("AGENTS.md")?.toString() ?? "");
    if (!section) return void 0;
    hashes["AGENTS.md"] = digest(section);
  }
  const manifest = Object.keys(hashes).sort().map((key) => key + "	" + hashes[key]).join("\n");
  if (!LEGACY_DIGESTS[target].has(digest(manifest))) return void 0;
  return { files, section: hashes["AGENTS.md"] };
}
function skillFiles(pluginRoot2, target) {
  const files = /* @__PURE__ */ new Map();
  for (const name of SKILL_PATHS) {
    const path = `skills/${name}`;
    files.set(`.${target}/${path}`, readFileSync3(join3(pluginRoot2, path)));
  }
  return files;
}
var MODULE_FILE = ".claude/flowneo/hooks/package.json";
function hookFiles(pluginRoot2) {
  const files = /* @__PURE__ */ new Map();
  for (const { script } of Object.values(HOOKS)) {
    files.set(`.claude/flowneo/hooks/${script}`, readFileSync3(join3(pluginRoot2, "dist/hooks", script)));
  }
  files.set(MODULE_FILE, Buffer.from(json({ type: "module" })));
  return files;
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
  const files = {};
  for (const [key, hash] of Object.entries(data.files)) {
    const skill = SKILL_PATHS.some((path2) => key === `.${target}/skills/${path2}`);
    const hook = target === "claude" && (key === MODULE_FILE || Object.values(HOOKS).some(({ script }) => key === `.claude/flowneo/hooks/${script}`));
    if (!skill && !hook || !validHash(hash)) throw new Error(`\u5B89\u88C5\u6E05\u5355\u4E2D\u5B58\u5728\u65E0\u6548\u8BB0\u5F55 ${key}`);
    files[key] = hash;
  }
  return {
    files,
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
  const done = [];
  for (const t of targets(opts)) {
    const hasHooks = t === "claude" && planSettings(plan, true);
    const previous = loadReceipt(plan, t) ?? (hasHooks || t === "codex" ? legacyReceipt(plan, t) : void 0);
    const receipt = previous ?? { files: {} };
    const assets = skillFiles(pluginRoot2, t);
    if (t === "claude") for (const [key, data] of hookFiles(pluginRoot2)) assets.set(key, data);
    const registered = t === "claude" ? hasHooks : planAgents(plan, pluginRoot2, receipt);
    const legacy = !previous && registered && [...assets].every(([path, bytes]) => path === MODULE_FILE || plan.read(path)?.equals(bytes));
    if (t === "codex" && !previous && registered && !legacy) receipt.preserveSection = true;
    planFiles(plan, assets, receipt, legacy);
    plan.set(receiptPath(t), json({ format: 1, version, ...receipt }));
    done.push(`${t} skills`, t === "claude" ? "claude hooks + settings" : "codex AGENTS.md \u6807\u8BB0\u6BB5");
  }
  planConfig(plan, pluginRoot2);
  plan.apply();
  done.push(".flow-neo/config");
  return done;
}
function remove(opts, cwd) {
  const plan = new InstallPlan(cwd);
  const done = [];
  const dirs = /* @__PURE__ */ new Set();
  for (const t of targets(opts)) {
    const receipt = loadReceipt(plan, t);
    if (!receipt) {
      done.push(`${t} \u65E0\u5B89\u88C5\u6E05\u5355\uFF0C\u4FDD\u7559\u73B0\u6709\u6587\u4EF6\u3002\u65E7\u7248\u53EF\u5148\u6267\u884C init \u8FC1\u79FB`);
      continue;
    }
    for (const [path, hash] of Object.entries(receipt.files)) {
      const current = plan.read(path);
      if (!current) continue;
      if (digest(current) !== hash) {
        done.push(`\u4FDD\u7559\u672C\u5730\u4FEE\u6539 ${path}`);
        continue;
      }
      plan.set(path, void 0);
      dirs.add(path.slice(0, path.lastIndexOf("/")));
    }
    done.push(`${t} skills`);
    if (t === "claude") {
      planSettings(plan, false);
      done.push("claude hooks \u6CE8\u9500");
    } else if (planRemoveAgents(plan, receipt)) {
      done.push("codex AGENTS.md \u6807\u8BB0\u6BB5\u79FB\u9664");
    } else if (plan.read("AGENTS.md")?.includes(MARK_BEGIN)) {
      done.push("\u4FDD\u7559\u672C\u5730\u4FEE\u6539 AGENTS.md \u6807\u8BB0\u6BB5");
    }
    plan.set(receiptPath(t), void 0);
  }
  plan.apply();
  if (dirs.has(".claude/flowneo/hooks")) dirs.add(".claude/flowneo");
  for (const dir of dirs) removeEmptyDir(join3(cwd, dir));
  return done;
}

// src/lib/config.ts
import { existsSync as existsSync2, readFileSync as readFileSync4 } from "node:fs";
import { join as join4 } from "node:path";
var DEFAULT_CONFIG = {
  reminders: { perTurn: true },
  archive: { strategy: "prompt" },
  lint: { routerLimit: 1500 },
  schema: { strictness: "loose" },
  stages: { skipDesign: false, skipReview: false, multiAgentDiscussion: false }
};
function readConfig(cwd) {
  const file = join4(cwd, ".flow-neo/config/plugin.config.json");
  if (!existsSync2(file)) return structuredClone(DEFAULT_CONFIG);
  try {
    const raw = JSON.parse(readFileSync4(file, "utf8"));
    return {
      reminders: { ...DEFAULT_CONFIG.reminders, ...raw.reminders },
      archive: { ...DEFAULT_CONFIG.archive, ...raw.archive },
      lint: { ...DEFAULT_CONFIG.lint, ...raw.lint },
      schema: { ...DEFAULT_CONFIG.schema, ...raw.schema },
      stages: {
        ...DEFAULT_CONFIG.stages,
        ...raw.stages,
        // 多代理会产生额外开销，旧配置和非布尔值均不开启。
        multiAgentDiscussion: raw.stages?.multiAgentDiscussion === true
      }
    };
  } catch {
    return structuredClone(DEFAULT_CONFIG);
  }
}

// src/cli/main.ts
var command = process.argv[2];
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
if (command === "lint") {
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
} else if (command === "init" || command === "remove") {
  try {
    const opts = parseOpts();
    const done = command === "init" ? init(opts, process.cwd(), pluginRoot) : remove(opts, process.cwd());
    console.log(`flowneo ${command} \u5B8C\u6210\uFF08target=${opts.target}\uFF0Cscope=${opts.scope}\uFF09`);
    for (const d of done) console.log(` - ${d}`);
  } catch (error) {
    console.error(`flowneo ${command} \u5931\u8D25\uFF0C${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
} else {
  console.error("\u7528\u6CD5\uFF1Aflowneo <lint | init | remove> [--claude|--codex|--all] [--project]");
  console.error("  lint               \u6821\u9A8C\u6280\u80FD\u3001Router \u4E0E AGENTS \u540C\u6B65");
  console.error("  init               \u5B89\u88C5 FlowNeo \u5230\u5F53\u524D\u9879\u76EE\uFF08\u9ED8\u8BA4 --all --project\uFF09");
  console.error("  remove             \u4ECE\u5F53\u524D\u9879\u76EE\u5B89\u5168\u5378\u8F7D\uFF08\u4FDD\u7559\u7528\u6237\u81EA\u6709\u6280\u80FD/hooks/AGENTS \u5185\u5BB9\uFF09");
  process.exit(1);
}
