import { v4 as uuid } from "uuid";
import type {
  CanvasNode,
  ModuleDefinition,
  ModuleInstance,
  NestedHclBlock,
  ProviderDef,
  ResourceMeta,
} from "./types";
import { parseHclScalar } from "./hcl-values";
import { parseResourceBody } from "./hcl-blocks";

export interface ParsedResource {
  kind?: "resource" | "data";
  resourceType: string;
  name: string;
  args: Record<string, string | number | boolean>;
  meta?: ResourceMeta;
  nestedBlocks?: NestedHclBlock[];
  extraBodyHcl?: string;
  /** Raw body inside braces (for debugging / future nested support) */
  body: string;
}

export interface ParsedModuleCall {
  instanceName: string;
  source: string;
  inputs: Record<string, string | number | boolean>;
  body: string;
}

export interface HclParseResult {
  ok: boolean;
  resources: ParsedResource[];
  /** Everything that isn't a resource block (terraform {}, provider {}, comments, etc.) */
  preamble: string;
  errors: string[];
}

/** Find matching closing `}` for a block starting after `{` at openIdx */
function findBlockEnd(text: string, openBraceIdx: number): number {
  let depth = 0;
  let inStr = false;
  let strCh = "";
  let escape = false;

  for (let i = openBraceIdx; i < text.length; i++) {
    const c = text[i];
    if (inStr) {
      if (escape) {
        escape = false;
        continue;
      }
      if (c === "\\") {
        escape = true;
        continue;
      }
      if (c === strCh) inStr = false;
      continue;
    }
    if (c === '"' || c === "'") {
      inStr = true;
      strCh = c;
      continue;
    }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function parseScalarValue(raw: string): string | number | boolean {
  return parseHclScalar(raw);
}

/**
 * Parse simple top-level assignments inside a resource block.
 * Supports: key = value where value may be string, number, bool, ref, [list], { map }
 * Skips nested blocks (dynamic, lifecycle, etc.) for diagram args — they stay only in full HCL text.
 */
function parseBlockArgs(body: string): Record<string, string | number | boolean> {
  const args: Record<string, string | number | boolean> = {};
  let i = 0;
  const s = body;

  while (i < s.length) {
    // skip whitespace and comments
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    if (s[i] === "#" || (s[i] === "/" && s[i + 1] === "/")) {
      while (i < s.length && s[i] !== "\n") i++;
      continue;
    }

    // identifier
    const keyMatch = s.slice(i).match(/^([a-zA-Z_][\w]*)\s*=\s*/);
    if (!keyMatch) {
      // might be a nested block: name { ... }
      const blockHead = s.slice(i).match(/^([a-zA-Z_][\w]*)\s*\{/);
      if (blockHead) {
        const braceAt = i + blockHead[0].length - 1;
        const end = findBlockEnd(s, braceAt);
        if (end === -1) break;
        i = end + 1;
        continue;
      }
      i++;
      continue;
    }

    const key = keyMatch[1];
    i += keyMatch[0].length;

    // value until end of line at depth 0 (respecting brackets/braces/strings)
    let depthBrace = 0;
    let depthBracket = 0;
    let inStr = false;
    let strCh = "";
    let escape = false;
    const start = i;

    while (i < s.length) {
      const c = s[i];
      if (inStr) {
        if (escape) {
          escape = false;
          i++;
          continue;
        }
        if (c === "\\") {
          escape = true;
          i++;
          continue;
        }
        if (c === strCh) inStr = false;
        i++;
        continue;
      }
      if (c === '"' || c === "'") {
        inStr = true;
        strCh = c;
        i++;
        continue;
      }
      if (c === "{") depthBrace++;
      else if (c === "}") {
        if (depthBrace === 0 && depthBracket === 0) break;
        depthBrace--;
      } else if (c === "[") depthBracket++;
      else if (c === "]") depthBracket--;
      else if (c === "\n" && depthBrace === 0 && depthBracket === 0) {
        break;
      }
      i++;
    }

    const valRaw = s.slice(start, i).trim();
    if (valRaw) args[key] = parseScalarValue(valRaw);
  }

  return args;
}

/**
 * Extract resource / data "type" "name" { ... } blocks and preamble (non-resource content).
 */
export function parseHcl(hcl: string): HclParseResult {
  const errors: string[] = [];
  const resources: ParsedResource[] = [];
  const preambleParts: string[] = [];
  let cursor = 0;
  const text = hcl;

  const blockRe = /\b(resource|data)\s+"([^"]+)"\s+"([^"]+)"\s*\{/g;
  let m: RegExpExecArray | null;

  while ((m = blockRe.exec(text)) !== null) {
    const start = m.index;
    if (start > cursor) {
      preambleParts.push(text.slice(cursor, start));
    }

    const kind = m[1] as "resource" | "data";
    const resourceType = m[2];
    const name = m[3];
    const openBrace = m.index + m[0].length - 1;
    const closeBrace = findBlockEnd(text, openBrace);

    if (closeBrace === -1) {
      errors.push(`Unclosed ${kind} block: ${resourceType}.${name}`);
      cursor = text.length;
      break;
    }

    const body = text.slice(openBrace + 1, closeBrace);
    const parsed = parseResourceBody(body);
    const hasMeta =
      parsed.meta &&
      (parsed.meta.count !== undefined ||
        parsed.meta.forEach ||
        parsed.meta.dependsOn ||
        parsed.meta.provider ||
        parsed.meta.lifecycle ||
        parsed.meta.timeouts);

    resources.push({
      kind,
      resourceType,
      name,
      args: parsed.args,
      meta: hasMeta ? parsed.meta : undefined,
      nestedBlocks: parsed.nestedBlocks.length ? parsed.nestedBlocks : undefined,
      extraBodyHcl: parsed.extraBodyHcl,
      body,
    });

    cursor = closeBrace + 1;
    blockRe.lastIndex = cursor;
  }

  if (cursor < text.length) {
    preambleParts.push(text.slice(cursor));
  }

  return {
    ok: errors.length === 0,
    resources,
    preamble: preambleParts.join("").trimEnd(),
    errors,
  };
}

function inferProviderId(resourceType: string, providers: ProviderDef[]): string {
  const found = providers.find((p) => p.resources.some((r) => r.type === resourceType));
  if (found) return found.id;

  const prefix = resourceType.split("_")[0];
  const byName = providers.find((p) => p.name === prefix);
  if (byName) return byName.id;

  return `unknown/${prefix}`;
}

const COLS = 3;
const NODE_W = 200;
const NODE_H = 90;
const ORIGIN_X = 40;
const ORIGIN_Y = 40;

/**
 * Merge parsed HCL resources into canvas nodes, preserving ids/positions when
 * resourceType+name still exists.
 */
export function mergeParsedToNodes(
  parsed: ParsedResource[],
  existing: CanvasNode[],
  providers: ProviderDef[]
): CanvasNode[] {
  const byKey = new Map(existing.map((n) => [`${n.resourceType}.${n.name}`, n]));
  const usedExisting = new Set<string>();
  const result: CanvasNode[] = [];

  parsed.forEach((pr, index) => {
    const key = `${pr.resourceType}.${pr.name}`;
    const prev = byKey.get(key);
    if (prev) usedExisting.add(prev.id);

    const col = index % COLS;
    const row = Math.floor(index / COLS);

    result.push({
      id: prev?.id ?? uuid(),
      kind: pr.kind ?? prev?.kind ?? "resource",
      resourceType: pr.resourceType,
      providerId: prev?.providerId ?? inferProviderId(pr.resourceType, providers),
      name: pr.name,
      x: prev?.x ?? ORIGIN_X + col * NODE_W,
      y: prev?.y ?? ORIGIN_Y + row * NODE_H,
      args: pr.args,
      meta: pr.meta ?? prev?.meta,
      nestedBlocks: pr.nestedBlocks ?? prev?.nestedBlocks,
      extraBodyHcl: pr.extraBodyHcl ?? prev?.extraBodyHcl,
    });
  });

  return result;
}

/** True if HCL looks like it only has our empty-canvas placeholder comment */
export function isPlaceholderHcl(hcl: string): boolean {
  return /#\s*Drag resources from the palette/i.test(hcl) && !/\bresource\s+"/.test(hcl);
}

/**
 * Parse module "name" { source = "..." ... } blocks (root or anywhere in HCL text).
 * Terraform loads these from any .tf in the module root.
 */
export function parseModuleCalls(hcl: string): ParsedModuleCall[] {
  const out: ParsedModuleCall[] = [];
  const re = /\bmodule\s+"([^"]+)"\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(hcl)) !== null) {
    const instanceName = m[1];
    const openBrace = m.index + m[0].length - 1;
    const closeBrace = findBlockEnd(hcl, openBrace);
    if (closeBrace === -1) break;
    const body = hcl.slice(openBrace + 1, closeBrace);
    const args = parseBlockArgs(body);
    const source = args.source !== undefined ? String(args.source) : "";
    const inputs: Record<string, string | number | boolean> = { ...args };
    delete inputs.source;
    delete inputs.providers;
    delete inputs.count;
    delete inputs.for_each;
    delete inputs.depends_on;
    out.push({ instanceName, source, inputs, body });
    re.lastIndex = closeBrace + 1;
  }
  return out;
}

/** Resolve ./modules/foo or modules/foo → module def name */
export function moduleNameFromSource(source: string): string | null {
  const s = source.trim().replace(/^["']|["']$/g, "");
  const m = s.match(/^\.?\/?modules\/([^/]+)\/?$/);
  return m ? m[1] : null;
}

/**
 * Merge parsed module calls into canvas instances; preserve ids/positions when instanceName survives.
 */
export function mergeParsedToModuleInstances(
  calls: ParsedModuleCall[],
  existing: ModuleInstance[],
  modules: ModuleDefinition[]
): ModuleInstance[] {
  const byName = new Map(existing.map((i) => [i.instanceName, i]));
  const result: ModuleInstance[] = [];
  const COLS = 3;
  const NODE_W = 220;
  const ORIGIN_X = 80;
  const ORIGIN_Y = 200;

  calls.forEach((call, index) => {
    const prev = byName.get(call.instanceName);
    const modName = moduleNameFromSource(call.source);
    let moduleDefId =
      prev?.moduleDefId ??
      (modName ? modules.find((m) => m.name === modName)?.id : undefined);

    if (!moduleDefId && modName) {
      const found = modules.find((m) => m.name === modName);
      moduleDefId = found?.id;
    }
    if (!moduleDefId) {
      if (prev) moduleDefId = prev.moduleDefId;
      else return;
    }

    const col = index % COLS;
    const row = Math.floor(index / COLS);
    const inputs = { ...call.inputs };
    const count = inputs.count;
    const forEach = inputs.for_each;
    const dependsOn = inputs.depends_on;
    delete inputs.count;
    delete inputs.for_each;
    delete inputs.depends_on;
    delete inputs.providers;

    result.push({
      id: prev?.id ?? uuid(),
      instanceName: call.instanceName,
      moduleDefId,
      x: prev?.x ?? ORIGIN_X + col * NODE_W,
      y: prev?.y ?? ORIGIN_Y + row * 100,
      inputs,
      count: count !== undefined ? (count as string | number) : prev?.count,
      forEach: forEach !== undefined ? String(forEach) : prev?.forEach,
      dependsOn: dependsOn !== undefined ? String(dependsOn) : prev?.dependsOn,
      providersHcl: prev?.providersHcl,
    });
  });

  return result;
}
