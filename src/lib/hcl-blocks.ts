/**
 * Parse / emit Terraform nested blocks (lifecycle, timeouts, dynamic, provisioner, …)
 * and split resource/data bodies into args vs blocks.
 */
import type {
  LifecycleMeta,
  NestedHclBlock,
  ResourceMeta,
  TimeoutsMeta,
} from "./types";
import { formatHclScalar, parseHclScalar } from "./hcl-values";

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

function parseSimpleArgs(body: string): Record<string, string | number | boolean> {
  const args: Record<string, string | number | boolean> = {};
  let i = 0;
  const s = body;

  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    if (s[i] === "#" || (s[i] === "/" && s[i + 1] === "/")) {
      while (i < s.length && s[i] !== "\n") i++;
      continue;
    }

    // Nested block — skip (handled separately)
    const labeledBlock = s.slice(i).match(/^([a-zA-Z_][\w]*)\s+"([^"]*)"\s*\{/);
    const plainBlock = s.slice(i).match(/^([a-zA-Z_][\w]*)\s*\{/);
    if (labeledBlock || (plainBlock && !s.slice(i).match(/^[a-zA-Z_][\w]*\s*=/))) {
      const head = labeledBlock ?? plainBlock!;
      const braceAt = i + head[0].length - 1;
      const end = findBlockEnd(s, braceAt);
      if (end === -1) break;
      i = end + 1;
      continue;
    }

    const keyMatch = s.slice(i).match(/^([a-zA-Z_][\w]*)\s*=\s*/);
    if (!keyMatch) {
      i++;
      continue;
    }

    const key = keyMatch[1];
    i += keyMatch[0].length;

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
      else if (c === "\n" && depthBrace === 0 && depthBracket === 0) break;
      i++;
    }

    const valRaw = s.slice(start, i).trim();
    if (valRaw) args[key] = parseHclScalar(valRaw);
  }

  return args;
}

export interface ExtractedNestedBlock {
  kind: string;
  /** Full block including type/labels and braces */
  hcl: string;
  start: number;
  end: number;
}

/** Find all top-level nested blocks in a resource/data body */
export function extractNestedBlocks(body: string): ExtractedNestedBlock[] {
  const blocks: ExtractedNestedBlock[] = [];
  let i = 0;
  const s = body;

  while (i < s.length) {
    while (i < s.length && /\s/.test(s[i])) i++;
    if (i >= s.length) break;
    if (s[i] === "#" || (s[i] === "/" && s[i + 1] === "/")) {
      while (i < s.length && s[i] !== "\n") i++;
      continue;
    }

    // assignment line — skip value then continue
    const keyMatch = s.slice(i).match(/^([a-zA-Z_][\w]*)\s*=\s*/);
    if (keyMatch) {
      i += keyMatch[0].length;
      let depthBrace = 0;
      let depthBracket = 0;
      let inStr = false;
      let strCh = "";
      let escape = false;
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
        else if (c === "\n" && depthBrace === 0 && depthBracket === 0) break;
        i++;
      }
      continue;
    }

    // block: name { }  or  name "label" { }  or  name "a" "b" { }
    const blockRe = /^([a-zA-Z_][\w]*)((?:\s+"[^"]*")*)\s*\{/;
    const bm = s.slice(i).match(blockRe);
    if (bm) {
      const kind = bm[1];
      const braceAt = i + bm[0].length - 1;
      const end = findBlockEnd(s, braceAt);
      if (end === -1) break;
      const hcl = s.slice(i, end + 1).trim();
      blocks.push({ kind, hcl, start: i, end: end + 1 });
      i = end + 1;
      continue;
    }

    i++;
  }

  return blocks;
}

function parseLifecycleFromHcl(blockHcl: string): LifecycleMeta {
  const inner = blockHcl.replace(/^lifecycle\s*\{/, "").replace(/\}\s*$/, "");
  const args = parseSimpleArgs(inner);
  const life: LifecycleMeta = {};
  if (args.create_before_destroy === true) life.createBeforeDestroy = true;
  if (args.prevent_destroy === true) life.preventDestroy = true;
  if (args.ignore_changes !== undefined) life.ignoreChanges = String(args.ignore_changes);
  if (args.replace_triggered_by !== undefined) life.replaceTriggeredBy = String(args.replace_triggered_by);

  // precondition / postcondition blocks inside lifecycle
  const nested = extractNestedBlocks(inner);
  const extras = nested
    .filter((b) => b.kind === "precondition" || b.kind === "postcondition")
    .map((b) => b.hcl);
  if (extras.length) life.extraHcl = extras.join("\n\n");

  return life;
}

function parseTimeoutsFromHcl(blockHcl: string): TimeoutsMeta {
  const inner = blockHcl.replace(/^timeouts\s*\{/, "").replace(/\}\s*$/, "");
  const args = parseSimpleArgs(inner);
  const t: TimeoutsMeta = {};
  if (args.create !== undefined) t.create = String(args.create);
  if (args.update !== undefined) t.update = String(args.update);
  if (args.delete !== undefined) t.delete = String(args.delete);
  if (args.read !== undefined) t.read = String(args.read);
  return t;
}

export interface ParsedResourceBody {
  args: Record<string, string | number | boolean>;
  meta: ResourceMeta;
  nestedBlocks: NestedHclBlock[];
  extraBodyHcl?: string;
}

/** Split resource/data inner body into args, structured meta, and preserved nested blocks */
export function parseResourceBody(body: string): ParsedResourceBody {
  const allArgs = parseSimpleArgs(body);
  const meta: ResourceMeta = {};
  const META_KEYS = new Set([
    "count",
    "for_each",
    "depends_on",
    "provider",
  ]);

  if (allArgs.count !== undefined && allArgs.count !== "") {
    meta.count = allArgs.count as string | number;
    delete allArgs.count;
  }
  if (allArgs.for_each !== undefined && allArgs.for_each !== "") {
    meta.forEach = String(allArgs.for_each);
    delete allArgs.for_each;
  }
  if (allArgs.depends_on !== undefined) {
    meta.dependsOn = String(allArgs.depends_on);
    delete allArgs.depends_on;
  }
  if (allArgs.provider !== undefined) {
    meta.provider = String(allArgs.provider);
    delete allArgs.provider;
  }

  const extracted = extractNestedBlocks(body);
  const nestedBlocks: NestedHclBlock[] = [];

  for (const b of extracted) {
    if (b.kind === "lifecycle") {
      meta.lifecycle = parseLifecycleFromHcl(b.hcl);
      // If only extraHcl/precondition content, still store structured + keep block only if has extra we didn't capture fully — always structured is enough if we emit lifecycle from meta
      continue;
    }
    if (b.kind === "timeouts") {
      meta.timeouts = parseTimeoutsFromHcl(b.hcl);
      continue;
    }
    nestedBlocks.push({ kind: b.kind, hcl: b.hcl });
  }

  return {
    args: allArgs,
    meta,
    nestedBlocks,
  };
}

function indentBlock(hcl: string, spaces = 2): string {
  const pad = " ".repeat(spaces);
  return hcl
    .trim()
    .split("\n")
    .map((line) => (line.trim() ? pad + line : line))
    .join("\n");
}

export function emitLifecycleBlock(life: LifecycleMeta | undefined): string | null {
  if (!life) return null;
  const lines: string[] = ["lifecycle {"];
  if (life.createBeforeDestroy) lines.push("  create_before_destroy = true");
  if (life.preventDestroy) lines.push("  prevent_destroy = true");
  if (life.ignoreChanges?.trim()) {
    const v = life.ignoreChanges.trim();
    lines.push(`  ignore_changes = ${v.startsWith("[") ? v : `[${v}]`}`);
  }
  if (life.replaceTriggeredBy?.trim()) {
    const v = life.replaceTriggeredBy.trim();
    lines.push(`  replace_triggered_by = ${v.startsWith("[") ? v : `[${v}]`}`);
  }
  if (life.extraHcl?.trim()) {
    for (const line of life.extraHcl.trim().split("\n")) {
      lines.push(line.trim() ? `  ${line}` : "");
    }
  }
  lines.push("}");
  if (lines.length <= 2 && !life.extraHcl) return null;
  // always emit if any flag set
  if (
    !life.createBeforeDestroy &&
    !life.preventDestroy &&
    !life.ignoreChanges?.trim() &&
    !life.replaceTriggeredBy?.trim() &&
    !life.extraHcl?.trim()
  ) {
    return null;
  }
  return lines.join("\n");
}

export function emitTimeoutsBlock(t: TimeoutsMeta | undefined): string | null {
  if (!t) return null;
  const lines: string[] = ["timeouts {"];
  if (t.create?.trim()) lines.push(`  create = ${formatHclScalar(t.create.trim())}`);
  if (t.update?.trim()) lines.push(`  update = ${formatHclScalar(t.update.trim())}`);
  if (t.delete?.trim()) lines.push(`  delete = ${formatHclScalar(t.delete.trim())}`);
  if (t.read?.trim()) lines.push(`  read = ${formatHclScalar(t.read.trim())}`);
  if (t.extraHcl?.trim()) {
    for (const line of t.extraHcl.trim().split("\n")) {
      lines.push(line.trim() ? `  ${line}` : "");
    }
  }
  lines.push("}");
  if (lines.length <= 2 && !t.extraHcl) return null;
  if (!t.create && !t.update && !t.delete && !t.read && !t.extraHcl) return null;
  return lines.join("\n");
}

export function emitResourceInner(
  args: Record<string, string | number | boolean>,
  meta: ResourceMeta | undefined,
  nestedBlocks: NestedHclBlock[] | undefined,
  extraBodyHcl: string | undefined,
  argTypes?: Record<string, string>
): string {
  const lines: string[] = [];

  if (meta?.count !== undefined && meta.count !== "" && meta.count !== null) {
    lines.push(`  count = ${formatHclScalar(meta.count)}`);
  }
  if (meta?.forEach?.trim()) {
    lines.push(`  for_each = ${formatHclScalar(meta.forEach.trim())}`);
  }
  if (meta?.provider?.trim()) {
    lines.push(`  provider = ${meta.provider.trim()}`);
  }
  if (meta?.dependsOn?.trim()) {
    const d = meta.dependsOn.trim();
    lines.push(`  depends_on = ${d.startsWith("[") ? d : `[${d}]`}`);
  }

  for (const [key, val] of Object.entries(args)) {
    if (val === "" || val === undefined || val === null) continue;
    if (key === "count" || key === "for_each" || key === "depends_on" || key === "provider") continue;
    const t = argTypes?.[key];
    lines.push(`  ${key} = ${formatHclScalar(val, { argType: t })}`);
  }

  const life = emitLifecycleBlock(meta?.lifecycle);
  if (life) lines.push(indentBlock(life));

  const timeouts = emitTimeoutsBlock(meta?.timeouts);
  if (timeouts) lines.push(indentBlock(timeouts));

  for (const nb of nestedBlocks ?? []) {
    if (!nb.hcl?.trim()) continue;
    lines.push(indentBlock(nb.hcl.trim()));
  }

  if (extraBodyHcl?.trim()) {
    lines.push(indentBlock(extraBodyHcl.trim()));
  }

  return lines.join("\n");
}

/** Parse top-level blocks that aren't resource/data/module/variable/output/locals */
export function parsePreservedTopLevel(hcl: string): { kind: string; hcl: string }[] {
  const kinds = ["import", "check", "moved", "removed", "ephemeral", "terraform", "provider"];
  const out: { kind: string; hcl: string }[] = [];
  for (const kind of kinds) {
    const re = new RegExp(`\\b${kind}\\b[^{]*\\{`, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(hcl)) !== null) {
      // skip required_providers inside terraform — whole terraform block is ok
      const openBrace = hcl.indexOf("{", m.index);
      if (openBrace === -1) continue;
      const end = findBlockEnd(hcl, openBrace);
      if (end === -1) continue;
      const block = hcl.slice(m.index, end + 1).trim();
      // skip if this is inside another block (heuristic: only top-level if preceded by newline/start)
      const before = hcl.slice(Math.max(0, m.index - 1), m.index);
      if (before && !/[\n\r]/.test(before) && m.index !== 0) continue;
      out.push({ kind, hcl: block });
      re.lastIndex = end + 1;
    }
  }
  return out;
}
