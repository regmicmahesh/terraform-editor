import { v4 as uuid } from "uuid";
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
import { formatIoExpr, generateIoSection } from "./hcl-io";

export function slugifyModuleName(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48);
  return s || "module";
}

export function uniqueModuleName(base: string, existing: ModuleDefinition[]): string {
  const slug = slugifyModuleName(base);
  const names = new Set(existing.map((m) => m.name));
  if (!names.has(slug)) return slug;
  let i = 2;
  while (names.has(`${slug}_${i}`)) i++;
  return `${slug}_${i}`;
}

export function uniqueInstanceName(base: string, instances: ModuleInstance[]): string {
  const slug = slugifyModuleName(base);
  const names = new Set(instances.map((m) => m.instanceName));
  if (!names.has(slug)) return slug;
  let i = 2;
  while (names.has(`${slug}_${i}`)) i++;
  return `${slug}_${i}`;
}

export function moduleSourcePath(mod: ModuleDefinition): string {
  return `./modules/${mod.name}`;
}

/** Nodes that belong to a module definition */
export function getModuleResources(mod: ModuleDefinition, allNodes: CanvasNode[]): CanvasNode[] {
  const set = new Set(mod.resourceIds);
  return allNodes.filter((n) => set.has(n.id) || n.moduleDefId === mod.id);
}

/** Root-level resources only (not inside any module def) */
export function getRootNodes(nodes: CanvasNode[]): CanvasNode[] {
  return nodes.filter((n) => !n.moduleDefId);
}

/**
 * Extract selected root nodes into a new module definition + instance on canvas.
 */
export function extractToModule(
  selectedIds: string[],
  nodes: CanvasNode[],
  modules: ModuleDefinition[],
  instances: ModuleInstance[],
  opts?: { moduleName?: string; instanceName?: string }
): {
  nodes: CanvasNode[];
  modules: ModuleDefinition[];
  instances: ModuleInstance[];
  module: ModuleDefinition;
  instance: ModuleInstance;
} | null {
  const idSet = new Set(selectedIds);
  const selected = nodes.filter((n) => idSet.has(n.id) && !n.moduleDefId);
  if (selected.length === 0) return null;

  const modName = uniqueModuleName(opts?.moduleName ?? selected[0].name ?? "mod", modules);
  const instName = uniqueInstanceName(opts?.instanceName ?? modName, instances);

  const modId = uuid();
  const instId = uuid();

  // Centroid for instance placement
  const cx = selected.reduce((s, n) => s + n.x, 0) / selected.length;
  const cy = selected.reduce((s, n) => s + n.y, 0) / selected.length;

  const module: ModuleDefinition = {
    id: modId,
    name: modName,
    label: modName,
    resourceIds: selected.map((n) => n.id),
    variables: [],
    locals: {},
    outputs: selected.slice(0, 3).map((n) => ({
      name: `${n.name}_id`,
      value: `${n.resourceType}.${n.name}.id`,
      description: `ID of ${n.resourceType}.${n.name}`,
    })),
  };

  const instance: ModuleInstance = {
    id: instId,
    instanceName: instName,
    moduleDefId: modId,
    x: cx,
    y: cy,
    inputs: {},
  };

  const nextNodes = nodes.map((n) =>
    idSet.has(n.id) && !n.moduleDefId ? { ...n, moduleDefId: modId } : n
  );

  return {
    nodes: nextNodes,
    modules: [...modules, module],
    instances: [...instances, instance],
    module,
    instance,
  };
}

/** Move module resources back to root; remove definition & instance */
export function explodeModule(
  moduleDefId: string,
  nodes: CanvasNode[],
  modules: ModuleDefinition[],
  instances: ModuleInstance[]
): { nodes: CanvasNode[]; modules: ModuleDefinition[]; instances: ModuleInstance[] } {
  const mod = modules.find((m) => m.id === moduleDefId);
  const inst = instances.find((i) => i.moduleDefId === moduleDefId);

  const nextNodes = nodes.map((n) => {
    if (n.moduleDefId !== moduleDefId) return n;
    return {
      ...n,
      moduleDefId: undefined,
      x: inst ? inst.x + (Math.random() * 40 - 20) : n.x,
      y: inst ? inst.y + (Math.random() * 40 - 20) : n.y,
    };
  });

  return {
    nodes: nextNodes,
    modules: modules.filter((m) => m.id !== moduleDefId),
    instances: instances.filter((i) => i.moduleDefId !== moduleDefId),
  };
}

export function generateModuleFileHcl(
  mod: ModuleDefinition,
  allNodes: CanvasNode[],
  providers: ProviderDef[]
): string {
  const resources = getModuleResources(mod, allNodes);
  // Minimal module file: resources only (providers come from root)
  const inner = generateHcl(resources.map((r) => ({ ...r, moduleDefId: undefined })), providers);
  // Strip terraform/provider blocks for cleaner module file — keep resources
  const resourceOnly = inner
    .split(/\n(?=resource\s+")/)
    .filter((chunk) => chunk.trimStart().startsWith("resource "))
    .join("\n");

  const lines: string[] = [
    `# Module: ${mod.name}`,
    `# Source: ${moduleSourcePath(mod)}`,
    "",
  ];

  const ioTop = generateIoSection(
    mod.variables,
    // locals before resources; outputs after — generateIoSection puts outputs last which is fine
    undefined,
    undefined
  );
  if (ioTop) {
    lines.push(ioTop);
    lines.push("");
  }

  const localsOnly = generateIoSection(undefined, mod.locals, undefined);
  if (localsOnly) {
    lines.push(localsOnly);
    lines.push("");
  }

  lines.push(resourceOnly || "# (empty module)");

  const outBlocks = generateIoSection(undefined, undefined, mod.outputs);
  if (outBlocks) {
    lines.push("");
    lines.push(outBlocks);
  }

  return lines.join("\n");
}

export function moduleInstanceBlock(inst: ModuleInstance, mod: ModuleDefinition | undefined): string {
  const lines: string[] = [];
  lines.push(`module "${inst.instanceName}" {`);
  lines.push(`  source = "${mod ? moduleSourcePath(mod) : `./modules/unknown`}"`);
  if (inst.count !== undefined && inst.count !== "" && inst.count !== null) {
    lines.push(`  count = ${formatIoExpr(inst.count)}`);
  }
  if (inst.forEach?.trim()) {
    lines.push(`  for_each = ${formatIoExpr(inst.forEach.trim())}`);
  }
  if (inst.dependsOn?.trim()) {
    const d = inst.dependsOn.trim();
    lines.push(`  depends_on = ${d.startsWith("[") ? d : `[${d}]`}`);
  }
  if (inst.providersHcl?.trim()) {
    lines.push(`  providers = ${inst.providersHcl.trim()}`);
  }
  for (const [k, v] of Object.entries(inst.inputs)) {
    if (v === "" || v === undefined || v === null) continue;
    lines.push(`  ${k} = ${formatIoExpr(v)}`);
  }
  lines.push("}");
  return lines.join("\n");
}

export interface ProjectHclOpts {
  rootVariables?: VariableDef[];
  rootOutputs?: OutputDef[];
  rootLocals?: LocalsMap;
}

/** @deprecated Prefer generateProjectFiles — kept for Grok/legacy single-buffer export */
export function generateProjectHcl(
  nodes: CanvasNode[],
  providers: ProviderDef[],
  modules: ModuleDefinition[],
  instances: ModuleInstance[],
  opts?: ProjectHclOpts
): string {
  // Lazy import avoided — callers should migrate to project-files.
  // Inline minimal: main only when no modules; else multi-section for compatibility.
  const rootNodes = getRootNodes(nodes);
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

  if (modules.length === 0) return main;

  const parts = [`# === FILE: main.tf ===\n\n${main.trim()}\n`];
  for (const mod of modules) {
    const body = generateModuleFileHcl(mod, nodes, providers);
    parts.push(`\n# === FILE: modules/${mod.name}/main.tf ===\n\n${body.trim()}\n`);
  }
  return parts.join("\n");
}
