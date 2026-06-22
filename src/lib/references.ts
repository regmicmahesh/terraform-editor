import type {
  CanvasNode,
  LocalsMap,
  ModuleDefinition,
  ModuleInstance,
  OutputDef,
  ProviderDef,
  ResourceOutput,
  VariableDef,
} from "./types";

export type { ResourceOutput };

/** Fallback when schema outputs aren't loaded yet */
const DEFAULT_OUTPUTS: ResourceOutput[] = [{ name: "id", label: "ID" }];

/** Heuristic targets for common arg names (supplements schema) */
function withTargets(outputs: ResourceOutput[]): ResourceOutput[] {
  return outputs.map((o) => {
    if (o.targets?.length) return o;
    const targets: string[] = [];
    if (o.name === "id") targets.push("vpc_id", "subnet_id", "security_group_id", "role");
    if (o.name === "arn") targets.push("role", "arn");
    if (o.name === "name" || o.name === "bucket") targets.push("name", "bucket", "repository");
    if (o.name === "result") targets.push("password", "name", "identifier");
    if (o.name === "filename" || o.name === "output_path") targets.push("filename", "source_file");
    if (o.name === "private_key_pem") targets.push("private_key_pem");
    return targets.length ? { ...o, targets } : o;
  });
}

/** Live outputs from provider schemas on the store */
let schemaOutputs: Record<string, ResourceOutput[]> = {};

export function setSchemaOutputsFromProviders(providers: ProviderDef[]) {
  const map: Record<string, ResourceOutput[]> = {};
  for (const p of providers) {
    for (const r of p.resources) {
      if (r.outputs?.length) map[r.type] = withTargets(r.outputs);
      else map[r.type] = DEFAULT_OUTPUTS;
    }
  }
  schemaOutputs = map;
}

export function getOutputsForType(resourceType: string): ResourceOutput[] {
  return schemaOutputs[resourceType] ?? DEFAULT_OUTPUTS;
}

export interface RefOption {
  address: string;
  nodeId: string;
  resourceType: string;
  resourceName: string;
  output: string;
  outputLabel: string;
  score: number;
}

export function buildRefAddress(
  node: CanvasNode,
  outputName: string,
  opts?: { index?: number | string; splat?: boolean }
): string {
  const base = `${node.resourceType}.${node.name}`;
  const hasCount =
    node.meta?.count !== undefined && node.meta.count !== "" && node.meta.count !== null;
  const hasForEach = !!(node.meta?.forEach && String(node.meta.forEach).trim());

  if (opts?.splat && (hasCount || hasForEach)) {
    return `${base}[*].${outputName}`;
  }
  if (opts?.index !== undefined && (hasCount || hasForEach)) {
    const idx =
      typeof opts.index === "number" ? opts.index : /^".*"$/.test(String(opts.index)) ? opts.index : opts.index;
    return `${base}[${idx}].${outputName}`;
  }
  if (hasCount) {
    // Default single-instance ref when count is set — index 0 is the usual starter
    return `${base}[0].${outputName}`;
  }
  if (hasForEach) {
    return `${base}[each.key].${outputName}`;
  }
  return `${base}.${outputName}`;
}

export function nodeHasCount(node: CanvasNode): boolean {
  const c = node.meta?.count;
  return c !== undefined && c !== null && c !== "";
}

export function isTerraformRef(value: string): boolean {
  const s = value.trim();
  if (/^var\.[a-zA-Z_][\w]*$/.test(s)) return true;
  if (/^local\.[a-zA-Z_][\w]*$/.test(s)) return true;
  if (/^module\.[a-zA-Z_][\w]*\.[a-zA-Z_][\w]*$/.test(s)) return true;
  return /^[a-zA-Z_][\w]*\.[a-zA-Z_][\w]*(\.[a-zA-Z_][\w[\].]*)+$/.test(s);
}

export interface IoRefContext {
  variables?: VariableDef[];
  locals?: LocalsMap;
  /** Root module instances + defs for module.x.output refs */
  moduleInstances?: ModuleInstance[];
  modules?: ModuleDefinition[];
}

export function getRefOptions(
  nodes: CanvasNode[],
  excludeNodeId: string,
  targetArgName?: string,
  io?: IoRefContext
): RefOption[] {
  const options: RefOption[] = [];

  // Variables
  for (const v of io?.variables ?? []) {
    options.push({
      address: `var.${v.name}`,
      nodeId: `__var_${v.name}`,
      resourceType: "var",
      resourceName: v.name,
      output: v.name,
      outputLabel: v.type ? `variable (${v.type})` : "variable",
      score: targetArgName && (targetArgName === v.name || targetArgName.includes(v.name)) ? 6 : 2,
    });
  }

  // Locals
  for (const key of Object.keys(io?.locals ?? {})) {
    options.push({
      address: `local.${key}`,
      nodeId: `__local_${key}`,
      resourceType: "local",
      resourceName: key,
      output: key,
      outputLabel: "local",
      score: targetArgName && targetArgName.includes(key) ? 5 : 2,
    });
  }

  // Module instance outputs
  for (const inst of io?.moduleInstances ?? []) {
    const mod = io?.modules?.find((m) => m.id === inst.moduleDefId);
    for (const o of mod?.outputs ?? []) {
      options.push({
        address: `module.${inst.instanceName}.${o.name}`,
        nodeId: inst.id,
        resourceType: "module",
        resourceName: inst.instanceName,
        output: o.name,
        outputLabel: o.description ?? "module output",
        score: targetArgName && (targetArgName === o.name || targetArgName.endsWith("_id")) ? 4 : 1,
      });
    }
  }

  for (const node of nodes) {
    if (node.id === excludeNodeId) continue;
    const outputs = getOutputsForType(node.resourceType);
    const hasCount = nodeHasCount(node);
    const hasForEach = !!(node.meta?.forEach && String(node.meta.forEach).trim());

    for (const out of outputs) {
      let score = 0;
      if (targetArgName && out.targets?.includes(targetArgName)) score += 10;
      if (targetArgName?.endsWith("_id") && out.name === "id") score += 5;
      if (targetArgName === "role" && out.name === "arn") score += 8;
      if (targetArgName === "bucket" && (out.name === "id" || out.name === "bucket")) score += 8;
      if (targetArgName === "password" && out.name === "result") score += 8;
      if (targetArgName === "image" && (out.name === "image_id" || out.name === "name")) score += 8;
      if (targetArgName && out.name === targetArgName) score += 6;

      if (hasCount || hasForEach) {
        options.push({
          address: buildRefAddress(node, out.name, { index: hasCount ? 0 : '"key"' }),
          nodeId: node.id,
          resourceType: node.resourceType,
          resourceName: node.name,
          output: out.name,
          outputLabel: `${out.label} [0]`,
          score: score + 1,
        });
        options.push({
          address: buildRefAddress(node, out.name, { splat: true }),
          nodeId: node.id,
          resourceType: node.resourceType,
          resourceName: node.name,
          output: out.name,
          outputLabel: `${out.label} [*]`,
          score: score + (targetArgName && /ids?$|list|subnets|security_groups/.test(targetArgName) ? 4 : 0),
        });
      } else {
        options.push({
          address: buildRefAddress(node, out.name),
          nodeId: node.id,
          resourceType: node.resourceType,
          resourceName: node.name,
          output: out.name,
          outputLabel: out.label,
          score,
        });
      }
    }
  }

  return options.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return a.address.localeCompare(b.address);
  });
}

export function getSuggestedRefs(
  nodes: CanvasNode[],
  excludeNodeId: string,
  targetArgName: string,
  io?: IoRefContext
): RefOption[] {
  return getRefOptions(nodes, excludeNodeId, targetArgName, io).filter((o) => o.score > 0).slice(0, 4);
}

export function getReferencedNodeIds(node: CanvasNode, allNodes: CanvasNode[]): string[] {
  const ids = new Set<string>();
  for (const val of Object.values(node.args)) {
    if (typeof val !== "string") continue;
    const refs = val.match(/[a-zA-Z_][\w]*\.[a-zA-Z_][\w]*/g) ?? [];
    for (const ref of refs) {
      const [rtype, rname] = ref.split(".");
      const target = allNodes.find((n) => n.resourceType === rtype && n.name === rname);
      if (target && target.id !== node.id) ids.add(target.id);
    }
  }
  return [...ids];
}
