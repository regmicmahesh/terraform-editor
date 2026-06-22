/**
 * HCL scalar value parse/format with distinction between:
 *   a = "hello"   // string literal (quotes preserved in storage)
 *   a = hello     // identifier / expression (no quotes)
 */

export function escapeHclString(val: string): string {
  return val.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

/** Whole value is a double-quoted HCL string (possibly with escapes) */
export function isQuotedHclString(s: string): boolean {
  const t = s.trim();
  if (t.length < 2 || t[0] !== '"') return false;
  // scan to matching unescaped close quote at end
  let i = 1;
  while (i < t.length) {
    if (t[i] === "\\") {
      i += 2;
      continue;
    }
    if (t[i] === '"') return i === t.length - 1;
    i++;
  }
  return false;
}

export function isHclRef(s: string): boolean {
  return /^[a-zA-Z_][\w]*\.[a-zA-Z_][\w]*(\.[a-zA-Z_][\w[\].]*)*$/.test(s);
}

/**
 * Parse RHS of an assignment from HCL source.
 * - "hello" → stored as `"hello"` (quotes kept — distinguishes from identifier hello)
 * - hello   → stored as `hello`
 * - true/false/numbers → boolean/number types
 */
export function parseHclScalar(raw: string): string | number | boolean {
  const v = raw.trim();
  if (!v) return "";

  if (v === "true") return true;
  if (v === "false") return false;
  if (v === "null") return "null"; // keep as expression token

  // Integer / float only when entirely numeric (not part of larger expr)
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);

  // Double-quoted string — preserve quotes in the model for faithful emit
  if (v.startsWith('"')) {
    // If balanced quoted string, store canonical form with quotes
    if (isQuotedHclString(v)) return v;
    // Unclosed or complex — keep raw
    return v;
  }

  // Single-quoted (non-standard HCL but seen in some editors) — treat as string, normalize to "
  if (v.startsWith("'") && v.endsWith("'") && v.length >= 2) {
    const inner = v.slice(1, -1).replace(/\\'/g, "'");
    return `"${escapeHclString(inner)}"`;
  }

  // Heredoc, lists, maps, function calls, identifiers — keep verbatim
  return v;
}

/**
 * Emit a stored value back to HCL RHS.
 * Preserves string literals vs identifiers/expressions.
 */
export function formatHclScalar(
  val: string | number | boolean,
  opts?: { argType?: string; forceString?: boolean }
): string {
  if (typeof val === "boolean") return val ? "true" : "false";
  if (typeof val === "number") return String(val);

  const s = String(val).trim();
  if (!s) return '""';

  // Already an explicit HCL string in storage
  if (isQuotedHclString(s)) return s;

  // null keyword
  if (s === "null") return "null";

  // Resource / data / module / var / local refs and expressions
  if (isHclRef(s)) return s;
  if ((s.startsWith("[") && s.endsWith("]")) || (s.startsWith("{") && s.endsWith("}"))) return s;
  if (/^-?\d+(\.\d+)?$/.test(s)) return s;
  if (s === "true" || s === "false") return s;

  if (
    s.includes("(") ||
    s.includes("?") ||
    s.includes("==") ||
    s.includes("!=") ||
    s.includes("&&") ||
    s.includes("||") ||
    s.includes("${") ||
    /^var\./.test(s) ||
    /^local\./.test(s) ||
    /^module\./.test(s) ||
    /^data\./.test(s) ||
    /^path\./.test(s) ||
    /^terraform\./.test(s) ||
    // Bare identifier / attribute path (hello, oe, each.key) — NOT a string
    /^[a-zA-Z_][\w.[\]]*$/.test(s)
  ) {
    return s;
  }

  // Provider arg typed as number/bool
  if (opts?.argType === "number" && !isNaN(Number(s))) return s;
  if (opts?.argType === "bool") {
    if (s === "true" || s === "false") return s;
  }
  if (opts?.argType === "list" && !s.startsWith("[")) {
    return `["${escapeHclString(s)}"]`;
  }
  if (opts?.argType === "map" && !s.startsWith("{")) {
    return `{ Name = "${escapeHclString(s)}" }`;
  }

  // Default: quote as HCL string (spaces, punctuation, etc. from inspector text fields)
  return `"${escapeHclString(s)}"`;
}

/** For UI: show human-friendly form (strip quotes only for display if desired) */
export function displayHclValue(val: string | number | boolean): string {
  if (typeof val !== "string") return String(val);
  return val;
}
