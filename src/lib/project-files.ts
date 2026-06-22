/**
 * Virtual Terraform project: path → file contents.
 * Mirrors a real layout: main.tf, variables.tf, outputs.tf, locals.tf, modules/<name>/…
 */

import type {
  CanvasNode,
  LocalsMap,
  ModuleDefinition,
  ModuleInstance,
  OutputDef,
  ProviderDef,
  VariableDef,
} from "./types";
import { generateHcl } from "./hcl";
import { generateIoSection } from "./hcl-io";
import { generateModuleFileHcl, getRootNodes, moduleInstanceBlock, moduleSourcePath } from "./modules";

export type ProjectFiles = Record<string, string>;

export const ROOT_MAIN = "main.tf";
export const ROOT_VARS = "variables.tf";
export const ROOT_OUTS = "outputs.tf";
export const ROOT_LOCALS = "locals.tf";

export function moduleMainPath(moduleName: string): string {
  return `modules/${moduleName}/main.tf`;
}

export function moduleVarsPath(moduleName: string): string {
  return `modules/${moduleName}/variables.tf`;
}

export function moduleOutsPath(moduleName: string): string {
  return `modules/${moduleName}/outputs.tf`;
}

export function moduleLocalsPath(moduleName: string): string {
  return `modules/${moduleName}/locals.tf`;
}

export function isModulePath(path: string): boolean {
  return path.startsWith("modules/") && path.endsWith(".tf");
}

export function moduleNameFromPath(path: string): string | null {
  const m = path.match(/^modules\/([^/]+)\//);
  return m ? m[1] : null;
}

export function sortProjectPaths(paths: string[]): string[] {
  const rank = (p: string) => {
    if (p === ROOT_MAIN) return 0;
    if (p === ROOT_VARS) return 1;
    if (p === ROOT_LOCALS) return 2;
    if (p === ROOT_OUTS) return 3;
    if (p.startsWith("modules/")) return 10;
    return 5;
  };
  return [...paths].sort((a, b) => {
    const d = rank(a) - rank(b);
    if (d !== 0) return d;
    return a.localeCompare(b);
  });
}

export interface GenerateProjectFilesOpts {
  rootVariables?: VariableDef[];
  rootOutputs?: OutputDef[];
  rootLocals?: LocalsMap;
  /**
   * Preserve user-edited files that we don't fully own (custom .tf at root, extra module files).
   * Canvas regen overwrites known diagram-owned paths; others are kept if present in `preserve`.
   */
  preserve?: ProjectFiles;
  /** When true, merge variables/outputs/locals into main.tf instead of split files */
  singleRootFile?: boolean;
}

function nonEmpty(s: string | undefined): boolean {
  return !!(s && s.trim() && !/^#\s*\(empty/i.test(s.trim()));
}

/**
 * Build the full project file map from diagram + I/O + modules.
 */
export function generateProjectFiles(
  nodes: CanvasNode[],
  providers: ProviderDef[],
  modules: ModuleDefinition[],
  instances: ModuleInstance[],
  opts?: GenerateProjectFilesOpts
): ProjectFiles {
  const files: ProjectFiles = { ...(opts?.preserve ?? {}) };
  const rootNodes = getRootNodes(nodes);

  const varsBlock = generateIoSection(opts?.rootVariables, undefined, undefined);
  const localsBlock = generateIoSection(undefined, opts?.rootLocals, undefined);
  const outsBlock = generateIoSection(undefined, undefined, opts?.rootOutputs);

  if (opts?.singleRootFile) {
    let main = generateHcl(rootNodes, providers, {
      variables: opts?.rootVariables,
      outputs: opts?.rootOutputs,
      locals: opts?.rootLocals,
    });
    if (instances.length > 0) {
      const modBlocks = instances
        .map((inst) => {
          const mod = modules.find((m) => m.id === inst.moduleDefId);
          return moduleInstanceBlock(inst, mod);
        })
        .join("\n\n");
      if (main.includes("# Drag resources")) {
        main = main.replace(/# Drag resources[^\n]*\n?/, `${modBlocks}\n\n`);
      } else {
        main = main.trimEnd() + "\n\n" + modBlocks + "\n";
      }
    }
    files[ROOT_MAIN] = main.endsWith("\n") ? main : main + "\n";
    delete files[ROOT_VARS];
    delete files[ROOT_LOCALS];
    delete files[ROOT_OUTS];
  } else {
    // Split root into conventional terraform files
    let main = generateHcl(rootNodes, providers, {});
    if (instances.length > 0) {
      const modBlocks = instances
        .map((inst) => {
          const mod = modules.find((m) => m.id === inst.moduleDefId);
          return moduleInstanceBlock(inst, mod);
        })
        .join("\n\n");
      if (main.includes("# Drag resources")) {
        main = main.replace(/# Drag resources[^\n]*\n?/, `${modBlocks}\n\n`);
      } else {
        main = main.trimEnd() + "\n\n" + modBlocks + "\n";
      }
    }
    files[ROOT_MAIN] = main.endsWith("\n") ? main : main + "\n";

    if (nonEmpty(varsBlock)) files[ROOT_VARS] = varsBlock.trimEnd() + "\n";
    else delete files[ROOT_VARS];

    if (nonEmpty(localsBlock)) files[ROOT_LOCALS] = localsBlock.trimEnd() + "\n";
    else delete files[ROOT_LOCALS];

    if (nonEmpty(outsBlock)) files[ROOT_OUTS] = outsBlock.trimEnd() + "\n";
    else delete files[ROOT_OUTS];
  }

  // Remove module paths for modules that no longer exist; keep orphan user files under other modules
  const liveModuleNames = new Set(modules.map((m) => m.name));
  for (const p of Object.keys(files)) {
    const mn = moduleNameFromPath(p);
    if (mn && !liveModuleNames.has(mn)) {
      delete files[p];
    }
  }

  for (const mod of modules) {
    const resources = generateModuleFileHcl(mod, nodes, providers);
    // Split module file into main + optional variables/outputs/locals when possible
    const vars = generateIoSection(mod.variables, undefined, undefined);
    const locs = generateIoSection(undefined, mod.locals, undefined);
    const outs = generateIoSection(undefined, undefined, mod.outputs);

    // Resource-only body (strip header comments and io we emit separately)
    const bodyLines = resources.split("\n");
    const resStart = bodyLines.findIndex(
      (l) => l.trimStart().startsWith("resource ") || l.trimStart().startsWith("variable ") || l.trimStart().startsWith("locals ") || l.trimStart().startsWith("output ")
    );
    // Simpler: always write full module main.tf from generateModuleFileHcl (includes io),
    // plus also write split files when they have content so tree looks realistic.
    files[moduleMainPath(mod.name)] = resources.endsWith("\n") ? resources : resources + "\n";

    if (nonEmpty(vars)) files[moduleVarsPath(mod.name)] = vars.trimEnd() + "\n";
    if (nonEmpty(locs)) files[moduleLocalsPath(mod.name)] = locs.trimEnd() + "\n";
    if (nonEmpty(outs)) files[moduleOutsPath(mod.name)] = outs.trimEnd() + "\n";
  }

  // Ensure at least main.tf
  if (!files[ROOT_MAIN]) {
    files[ROOT_MAIN] = generateHcl([], providers, {}) + "\n";
  }

  return files;
}

/** Paths we fully regenerate from the diagram (user edits are overwritten on sync-from-diagram) */
export function diagramOwnedPaths(
  modules: ModuleDefinition[],
  opts?: { hasRootVars?: boolean; hasRootLocals?: boolean; hasRootOuts?: boolean }
): Set<string> {
  const s = new Set<string>([ROOT_MAIN]);
  if (opts?.hasRootVars !== false) s.add(ROOT_VARS);
  if (opts?.hasRootLocals !== false) s.add(ROOT_LOCALS);
  if (opts?.hasRootOuts !== false) s.add(ROOT_OUTS);
  for (const m of modules) {
    s.add(moduleMainPath(m.name));
    s.add(moduleVarsPath(m.name));
    s.add(moduleLocalsPath(m.name));
    s.add(moduleOutsPath(m.name));
  }
  return s;
}

/**
 * When regenerating, keep user-added files (e.g. data.tf, modules/foo/versions.tf).
 */
export function mergePreservingCustom(
  generated: ProjectFiles,
  previous: ProjectFiles,
  modules: ModuleDefinition[],
  io?: { rootVariables?: VariableDef[]; rootOutputs?: OutputDef[]; rootLocals?: LocalsMap }
): ProjectFiles {
  const owned = diagramOwnedPaths(modules, {
    hasRootVars: (io?.rootVariables?.length ?? 0) > 0,
    hasRootLocals: Object.keys(io?.rootLocals ?? {}).length > 0,
    hasRootOuts: (io?.rootOutputs?.length ?? 0) > 0,
  });
  const out: ProjectFiles = { ...generated };
  for (const [p, content] of Object.entries(previous)) {
    if (!owned.has(p) && content !== undefined) {
      out[p] = content;
    }
  }
  // Drop owned paths that generated omitted (empty io files)
  for (const p of owned) {
    if (!(p in generated) && p !== ROOT_MAIN) {
      delete out[p];
    }
  }
  return out;
}

/** Concatenate for legacy single-buffer consumers / Grok prompts */
export function filesToLegacyHcl(files: ProjectFiles): string {
  const paths = sortProjectPaths(Object.keys(files));
  if (paths.length === 1 && paths[0] === ROOT_MAIN) return files[ROOT_MAIN] ?? "";
  return paths
    .map((p) => `# === FILE: ${p} ===\n\n${(files[p] ?? "").trimEnd()}\n`)
    .join("\n");
}

/** Parse legacy multi-section HCL or single main.tf into files map */
export function legacyHclToFiles(hcl: string): ProjectFiles {
  if (!hcl.includes("# === FILE:")) {
    return { [ROOT_MAIN]: hcl };
  }
  const files: ProjectFiles = {};
  const parts = hcl.split(/# === FILE:\s*/);
  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const nl = trimmed.indexOf("\n");
    const header = (nl === -1 ? trimmed : trimmed.slice(0, nl)).replace(/\s*===?\s*$/, "").trim();
    const body = nl === -1 ? "" : trimmed.slice(nl + 1).replace(/^\s*===\s*\n?/, "");
    if (header && header.endsWith(".tf")) {
      files[header] = body.trimEnd() + (body ? "\n" : "");
    }
  }
  if (!files[ROOT_MAIN] && Object.keys(files).length === 0) {
    files[ROOT_MAIN] = hcl;
  }
  return files;
}

export function getFileContent(files: ProjectFiles, path: string): string {
  return files[path] ?? "";
}

export function setFileInMap(files: ProjectFiles, path: string, content: string): ProjectFiles {
  return { ...files, [path]: content };
}

export function deleteFileFromMap(files: ProjectFiles, path: string): ProjectFiles {
  const next = { ...files };
  delete next[path];
  return next;
}

export function addFileToMap(files: ProjectFiles, path: string, content = ""): ProjectFiles {
  const p = path.replace(/^\/+/, "").replace(/\\/g, "/");
  if (!p || !/\.tf$/.test(p)) return files;
  if (files[p] !== undefined) return files;
  return { ...files, [p]: content || `# ${p}\n` };
}

/** Tree nodes for the file explorer UI */
export interface FileTreeNode {
  name: string;
  path: string;
  kind: "file" | "dir";
  children?: FileTreeNode[];
}

export function buildFileTree(files: ProjectFiles): FileTreeNode[] {
  const paths = sortProjectPaths(Object.keys(files));
  const root: FileTreeNode[] = [];

  function ensureDir(segments: string[], list: FileTreeNode[]): FileTreeNode {
    const name = segments[0];
    let node = list.find((n) => n.kind === "dir" && n.name === name);
    if (!node) {
      node = {
        name,
        path: segments.join("/"), // will fix below incrementally
        kind: "dir",
        children: [],
      };
      // fix path: parent path
      list.push(node);
    }
    return node;
  }

  for (const p of paths) {
    const parts = p.split("/");
    if (parts.length === 1) {
      root.push({ name: parts[0], path: p, kind: "file" });
      continue;
    }
    let list = root;
    let acc: string[] = [];
    for (let i = 0; i < parts.length - 1; i++) {
      acc.push(parts[i]);
      const dirName = parts[i];
      let dir = list.find((n) => n.kind === "dir" && n.name === dirName);
      if (!dir) {
        dir = { name: dirName, path: acc.join("/"), kind: "dir", children: [] };
        list.push(dir);
      }
      list = dir.children!;
    }
    list.push({ name: parts[parts.length - 1], path: p, kind: "file" });
  }

  // Sort dirs first then files within each level
  function sortLevel(nodes: FileTreeNode[]) {
    nodes.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "dir" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    for (const n of nodes) if (n.children) sortLevel(n.children);
  }
  sortLevel(root);
  return root;
}

/** All .tf files at project root (not under modules/) — Terraform loads the whole folder */
export function rootTfPaths(files: ProjectFiles): string[] {
  return Object.keys(files)
    .filter((p) => p.endsWith(".tf") && !p.includes("/"))
    .sort((a, b) => {
      // Prefer conventional order then alpha (matches terraform's load-all behavior for our merge)
      const rank = (p: string) =>
        p === ROOT_VARS ? 0 : p === ROOT_LOCALS ? 1 : p === ROOT_MAIN ? 2 : p === ROOT_OUTS ? 3 : 4;
      const d = rank(a) - rank(b);
      return d !== 0 ? d : a.localeCompare(b);
    });
}

/** Is this path a root-level .tf (extra.tf, data.tf, main.tf, …)? */
export function isRootTfPath(path: string): boolean {
  return path.endsWith(".tf") && !path.includes("/");
}

/** Concatenate every root .tf (same as terraform reading the directory) */
export function rootHclBundle(files: ProjectFiles): string {
  const parts: string[] = [];
  for (const p of rootTfPaths(files)) {
    if (files[p]?.trim()) parts.push(files[p].trimEnd());
  }
  if (parts.length === 0 && files[ROOT_MAIN]) return files[ROOT_MAIN];
  return parts.join("\n\n") + "\n";
}

/** All .tf under modules/<name>/ */
export function moduleHclBundle(files: ProjectFiles, moduleName: string): string {
  const base = `modules/${moduleName}`;
  const preferred = [
    `${base}/variables.tf`,
    `${base}/locals.tf`,
    `${base}/main.tf`,
    `${base}/outputs.tf`,
  ];
  const all = Object.keys(files)
    .filter((p) => p.startsWith(`${base}/`) && p.endsWith(".tf"))
    .sort((a, b) => {
      const ia = preferred.indexOf(a);
      const ib = preferred.indexOf(b);
      if (ia !== -1 || ib !== -1) {
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
      }
      return a.localeCompare(b);
    });
  const parts: string[] = [];
  for (const p of all) {
    if (files[p]?.trim()) parts.push(files[p].trimEnd());
  }
  return parts.join("\n\n") + "\n";
}

export function emptyProjectFiles(providers: ProviderDef[]): ProjectFiles {
  return {
    [ROOT_MAIN]: generateHcl([], providers, {}),
  };
}
