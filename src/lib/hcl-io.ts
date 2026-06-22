/**
 * HCL helpers for variable / output / locals blocks (root + modules).
 */
import type { LocalsMap, OutputDef, VariableDef } from "./types";
import { escapeHclString, formatHclScalar, parseHclScalar } from "./hcl-values";

/** Format a value/expression for assignment (variable default, local, output value) */
export function formatIoExpr(val: string | number | boolean): string {
  return formatHclScalar(val);
}

export function generateVariableBlocks(variables: VariableDef[]): string {
  if (!variables?.length) return "";
  return variables
    .map((v) => {
      const lines = [`variable "${v.name}" {`];
      if (v.type) lines.push(`  type = ${v.type}`);
      if (v.description) lines.push(`  description = "${escapeHclString(v.description)}"`);
      if (v.default !== undefined && v.default !== "") {
        lines.push(`  default = ${formatIoExpr(v.default)}`);
      }
      if (v.sensitive) lines.push(`  sensitive = true`);
      if (v.nullable === false) lines.push(`  nullable = false`);
      lines.push("}");
      return lines.join("\n");
    })
    .join("\n\n");
}

export function generateOutputBlocks(outputs: OutputDef[]): string {
  if (!outputs?.length) return "";
  return outputs
    .map((o) => {
      const lines = [`output "${o.name}" {`];
      if (o.description) lines.push(`  description = "${escapeHclString(o.description)}"`);
      lines.push(`  value = ${formatIoExpr(o.value || '""')}`);
      if (o.sensitive) lines.push(`  sensitive = true`);
      lines.push("}");
      return lines.join("\n");
    })
    .join("\n\n");
}

export function generateLocalsBlock(locals: LocalsMap | undefined): string {
  if (!locals || Object.keys(locals).length === 0) return "";
  const lines = ["locals {"];
  for (const [key, val] of Object.entries(locals)) {
    if (val === "" || val === undefined || val === null) continue;
    lines.push(`  ${key} = ${formatIoExpr(val)}`);
  }
  lines.push("}");
  return lines.join("\n");
}

/** Combined I/O section (variables, then locals, then outputs — terraform convention varies; we group logically) */
export function generateIoSection(
  variables?: VariableDef[],
  locals?: LocalsMap,
  outputs?: OutputDef[]
): string {
  const parts: string[] = [];
  const v = generateVariableBlocks(variables ?? []);
  if (v) parts.push(v);
  const l = generateLocalsBlock(locals);
  if (l) parts.push(l);
  const o = generateOutputBlocks(outputs ?? []);
  if (o) parts.push(o);
  return parts.join("\n\n");
}

// ─── Parsing ───────────────────────────────────────────────────────────────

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

function parseBlockArgs(body: string): Record<string, string | number | boolean> {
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

    const keyMatch = s.slice(i).match(/^([a-zA-Z_][\w]*)\s*=\s*/);
    if (!keyMatch) {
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

export function parseVariables(hcl: string): VariableDef[] {
  const out: VariableDef[] = [];
  const re = /\bvariable\s+"([^"]+)"\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(hcl)) !== null) {
    const name = m[1];
    const openBrace = m.index + m[0].length - 1;
    const closeBrace = findBlockEnd(hcl, openBrace);
    if (closeBrace === -1) break;
    const body = hcl.slice(openBrace + 1, closeBrace);
    const args = parseBlockArgs(body);
    const v: VariableDef = { name };
    if (args.type !== undefined) v.type = String(args.type);
    if (args.description !== undefined) v.description = String(args.description);
    if (args.default !== undefined) v.default = args.default;
    if (args.sensitive === true) v.sensitive = true;
    if (args.nullable === false) v.nullable = false;
    out.push(v);
    re.lastIndex = closeBrace + 1;
  }
  return out;
}

export function parseOutputs(hcl: string): OutputDef[] {
  const out: OutputDef[] = [];
  const re = /\boutput\s+"([^"]+)"\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(hcl)) !== null) {
    const name = m[1];
    const openBrace = m.index + m[0].length - 1;
    const closeBrace = findBlockEnd(hcl, openBrace);
    if (closeBrace === -1) break;
    const body = hcl.slice(openBrace + 1, closeBrace);
    const args = parseBlockArgs(body);
    const o: OutputDef = {
      name,
      value: args.value !== undefined ? String(args.value) : "",
    };
    if (args.description !== undefined) o.description = String(args.description);
    if (args.sensitive === true) o.sensitive = true;
    out.push(o);
    re.lastIndex = closeBrace + 1;
  }
  return out;
}

/** Parse first/only top-level `locals { }` block assignments */
export function parseLocals(hcl: string): LocalsMap {
  const locals: LocalsMap = {};
  const re = /\blocals\s*\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(hcl)) !== null) {
    const openBrace = m.index + m[0].length - 1;
    const closeBrace = findBlockEnd(hcl, openBrace);
    if (closeBrace === -1) break;
    const body = hcl.slice(openBrace + 1, closeBrace);
    Object.assign(locals, parseBlockArgs(body));
    re.lastIndex = closeBrace + 1;
  }
  return locals;
}

export function parseIoFromHcl(hcl: string): {
  variables: VariableDef[];
  outputs: OutputDef[];
  locals: LocalsMap;
} {
  return {
    variables: parseVariables(hcl),
    outputs: parseOutputs(hcl),
    locals: parseLocals(hcl),
  };
}

export function emptyRootIo(): { variables: VariableDef[]; outputs: OutputDef[]; locals: LocalsMap } {
  return { variables: [], outputs: [], locals: {} };
}

export function uniqueIoName(base: string, existing: string[]): string {
  const clean = base.replace(/[^a-zA-Z0-9_]/g, "_") || "item";
  if (!existing.includes(clean)) return clean;
  let i = 2;
  while (existing.includes(`${clean}_${i}`)) i++;
  return `${clean}_${i}`;
}
