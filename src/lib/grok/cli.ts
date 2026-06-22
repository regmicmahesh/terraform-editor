import { execFile } from "child_process";
import { promisify } from "util";
import { promises as fs } from "fs";
import path from "path";
import os from "os";

const execFileAsync = promisify(execFile);

export function resolveGrokBin(): string {
  if (process.env.GROK_BIN) return process.env.GROK_BIN;
  const home = process.env.HOME || os.homedir();
  return path.join(home, ".grok", "bin", "grok");
}

export interface GrokChatResult {
  ok: boolean;
  /** Assistant narrative (may include the code fence) */
  text: string;
  /** Extracted Terraform HCL if present (raw from model) */
  hcl: string | null;
  /** Final HCL after fragment/full resolution */
  resolvedHcl: string | null;
  changes?: HclChangeSummary;
  error?: string;
  durationMs: number;
  command: string;
}

/** Pull first/largest ```hcl / ```terraform / ``` block from model output */
export function extractHclFromText(text: string): string | null {
  const fences = [
    /```(?:hcl|terraform|tf)\s*\n([\s\S]*?)```/gi,
    /```\s*\n([\s\S]*?)```/g,
  ];

  let best: string | null = null;
  for (const re of fences) {
    let m: RegExpExecArray | null;
    const r = new RegExp(re.source, re.flags);
    while ((m = r.exec(text)) !== null) {
      const body = m[1].trim();
      if (!body) continue;
      if (/\bresource\s+"/.test(body) || /\bterraform\s*\{/.test(body) || /\bprovider\s+"/.test(body)) {
        if (!best || body.length > best.length) best = body;
      } else if (!best && body.length > 40) {
        best = body;
      }
    }
  }

  // Fallback: whole response looks like HCL
  if (!best && /\bresource\s+"[^"]+"\s+"[^"]+"\s*\{/.test(text)) {
    const start = text.search(/\b(?:terraform\s*\{|resource\s+")/);
    if (start >= 0) best = text.slice(start).trim();
  }

  return best;
}

function buildSystemPrompt(opts: {
  currentHcl: string;
  providers: { name: string; source: string; resourceCount: number }[];
  nodesSummary: string;
}): string {
  const providerList =
    opts.providers.length > 0
      ? opts.providers.map((p) => `- ${p.name} (${p.source}), ~${p.resourceCount} resources`).join("\n")
      : "- hashicorp/aws, hashicorp/local, hashicorp/random (typical starters)";

  return `You are Grok embedded in a Terraform visual editor (diagram + main.tf are two-way synced).
The user may ask you to CREATE, MODIFY, UPDATE ATTRIBUTES, RENAME, or DELETE resources.

Installed / available providers (schemas from live Terraform plugins):
${providerList}

Current canvas resources (type.name — these ARE the live infra model):
${opts.nodesSummary || "(empty canvas)"}

Current main.tf (source of truth — edit this conceptually, then output the full result):
\`\`\`hcl
${opts.currentHcl || "# empty"}
\`\`\`

You CAN and SHOULD perform mutations:
- ADD: insert new resource blocks
- UPDATE: change attribute values, count, for_each, tags, etc. on existing resources
- RENAME: change the resource name (second quoted string in resource "type" "name") and update all references elsewhere in the file
- DELETE: remove resource blocks entirely and remove/fix dangling references to them
- REFACTOR: move args, add dependencies (vpc_id = aws_vpc.main.id), set count, etc.

Rules (strict):
1. Start with 2-5 sentences explaining WHAT you changed (added / updated / renamed / deleted). List concrete resource addresses.
2. Then output ONE fenced block tagged exactly: \`\`\`hcl
3. That block MUST be the COMPLETE final main.tf after the change — not a diff, not a single resource unless the whole config is only that resource.
4. Always include terraform { required_providers { ... } } and needed provider {} blocks.
5. Preserve resources the user did not ask to change (same type, name, and args unless update/rename/delete was requested).
6. Valid HCL only. Prefer installed providers. Use real references, count, for_each when appropriate.
7. Do NOT use tools. Do NOT say you applied changes — the editor applies your HCL to diagram + code automatically.
8. Questions only (explain/review): answer without an hcl block.`;
}

/**
 * If model returns a fragment (resources only), merge into current main.tf.
 * If it returns a full file (has terraform/provider or multiple sections), use as-is.
 */
export function resolveGrokHcl(currentHcl: string, extracted: string | null): string | null {
  if (!extracted?.trim()) return null;
  const ext = extracted.trim();
  const cur = (currentHcl || "").trim();

  const looksFull =
    /\bterraform\s*\{/.test(ext) ||
    (/\bprovider\s+"/.test(ext) && /\bresource\s+"/.test(ext)) ||
    (!cur && /\bresource\s+"/.test(ext));

  if (looksFull) return ext + (ext.endsWith("\n") ? "" : "\n");

  // Fragment: only resource blocks — keep preamble from current, replace all resources
  if (/\bresource\s+"/.test(ext)) {
    const { parseHcl } = requireHclParse();
    const curParsed = parseHcl(cur || "\n");
    const extParsed = parseHcl(ext);
    if (extParsed.resources.length === 0) return ext;

    // Upsert resources from fragment into current set
    const byKey = new Map(
      curParsed.resources.map((r) => [`${r.resourceType}.${r.name}`, r] as const)
    );
    for (const r of extParsed.resources) {
      byKey.set(`${r.resourceType}.${r.name}`, r);
    }

    const preamble =
      curParsed.preamble?.trim() ||
      `terraform {\n  required_providers {}\n}\n`;

    const resourceBlocks = [...byKey.values()]
      .map((r) => {
        // Rebuild from original body in extracted/current if we only have args
        return `resource "${r.resourceType}" "${r.name}" {\n${r.body}\n}`;
      })
      .join("\n\n");

    // If fragment had only updates and we want delete support, fragment can't delete.
    // Deletion requires full file — prompt insists on full file. Fallback: use fragment resources only
    // when current was empty-ish
    if (!cur || curParsed.resources.length === 0) {
      return `${preamble}\n\n${resourceBlocks}\n`;
    }

    // Prefer full replace of resources section from current preamble + all keys after upsert
    // For deletes, model must return full HCL; if only fragment, still output merged upsert
    return `${preamble}\n\n${resourceBlocks}\n`;
  }

  return ext + (ext.endsWith("\n") ? "" : "\n");
}

import { parseHcl } from "../hcl-parse";

function requireHclParse(): { parseHcl: typeof parseHcl } {
  return { parseHcl };
}

export interface HclChangeSummary {
  added: string[];
  removed: string[];
  updated: string[];
  unchanged: number;
}

export function summarizeHclChanges(beforeHcl: string, afterHcl: string): HclChangeSummary {
  const { parseHcl } = requireHclParse();
  const before = parseHcl(beforeHcl || "");
  const after = parseHcl(afterHcl || "");

  const bMap = new Map(before.resources.map((r) => [`${r.resourceType}.${r.name}`, r]));
  const aMap = new Map(after.resources.map((r) => [`${r.resourceType}.${r.name}`, r]));

  const added: string[] = [];
  const removed: string[] = [];
  const updated: string[] = [];
  let unchanged = 0;

  for (const [k, ar] of aMap) {
    const br = bMap.get(k);
    if (!br) added.push(k);
    else {
      const same =
        JSON.stringify(br.args) === JSON.stringify(ar.args) &&
        JSON.stringify(br.meta ?? {}) === JSON.stringify(ar.meta ?? {});
      if (same) unchanged++;
      else updated.push(k);
    }
  }
  for (const k of bMap.keys()) {
    if (!aMap.has(k)) removed.push(k);
  }

  return { added, removed, updated, unchanged };
}

/**
 * Call Grok CLI headless (`grok -p`) to generate Terraform from natural language.
 * Tools are stripped so we only get a model response (fast, no file writes).
 */
export async function runGrokChat(opts: {
  userMessage: string;
  currentHcl: string;
  providers: { name: string; source: string; resourceCount: number }[];
  nodesSummary: string;
  history?: { role: "user" | "assistant"; content: string }[];
}): Promise<GrokChatResult> {
  const started = Date.now();
  const bin = resolveGrokBin();

  const system = buildSystemPrompt(opts);
  const hist =
    opts.history
      ?.slice(-6)
      .map((h) => `${h.role.toUpperCase()}: ${h.content}`)
      .join("\n\n") ?? "";

  const fullPrompt = `${system}

${hist ? `Recent conversation:\n${hist}\n\n` : ""}USER REQUEST (apply this mutation to the config above):
${opts.userMessage}

Respond with:
1) Short summary of adds/updates/renames/deletes
2) Complete final main.tf inside one \`\`\`hcl code fence`;

  const promptFile = path.join(os.tmpdir(), `tf-editor-grok-${Date.now()}.txt`);
  await fs.writeFile(promptFile, fullPrompt, "utf-8");

  const args = [
    "-p",
    fullPrompt.slice(0, 120_000), // CLI also accepts inline prompt
    "--output-format",
    "plain",
    "--max-turns",
    "1",
    "--effort",
    "low",
    "--disallowed-tools",
    "run_terminal_cmd,search_replace,read_file,grep,list_dir,web_search,web_fetch,Agent,spawn_subagent,image_gen,image_edit",
    "--no-auto-update",
  ];

  const command = `${bin} -p "<prompt>" --max-turns 1 --disallowed-tools ...`;

  try {
    // Prefer --prompt-file if prompt is huge; we already pass -p for compatibility
    const useFile = fullPrompt.length > 8000;
    const runArgs = useFile
      ? [
          "--prompt-file",
          promptFile,
          "--output-format",
          "plain",
          "--max-turns",
          "1",
          "--effort",
          "low",
          "--disallowed-tools",
          "run_terminal_cmd,search_replace,read_file,grep,list_dir,web_search,web_fetch,Agent,spawn_subagent",
          "--no-auto-update",
        ]
      : args;

    const { stdout, stderr } = await execFileAsync(bin, runArgs, {
      timeout: 180_000,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        ...process.env,
        // Headless / non-interactive
        CI: process.env.CI ?? "1",
      },
    });

    const text = (stdout || stderr || "").trim();
    const hcl = extractHclFromText(text);
    const resolvedHcl = resolveGrokHcl(opts.currentHcl, hcl);
    const changes =
      resolvedHcl != null ? summarizeHclChanges(opts.currentHcl, resolvedHcl) : undefined;

    try {
      await fs.unlink(promptFile);
    } catch {
      /* */
    }

    if (!text) {
      return {
        ok: false,
        text: "",
        hcl: null,
        resolvedHcl: null,
        error: "Grok CLI returned empty output. Is `grok` logged in? Try `grok login` or set XAI_API_KEY.",
        durationMs: Date.now() - started,
        command,
      };
    }

    return {
      ok: true,
      text,
      hcl,
      resolvedHcl,
      changes,
      durationMs: Date.now() - started,
      command,
    };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string; code?: string };
    try {
      await fs.unlink(promptFile);
    } catch {
      /* */
    }

    if (e.code === "ENOENT") {
      return {
        ok: false,
        text: "",
        hcl: null,
        resolvedHcl: null,
        error: `Grok CLI not found at "${bin}". Install Grok Build or set GROK_BIN.`,
        durationMs: Date.now() - started,
        command,
      };
    }

    const text = (e.stdout || "").trim();
    const hcl = text ? extractHclFromText(text) : null;
    const resolvedHcl = resolveGrokHcl(opts.currentHcl, hcl);
    const changes =
      resolvedHcl != null ? summarizeHclChanges(opts.currentHcl, resolvedHcl) : undefined;
    if (text && resolvedHcl) {
      return { ok: true, text, hcl, resolvedHcl, changes, durationMs: Date.now() - started, command };
    }

    return {
      ok: false,
      text: text || "",
      hcl,
      resolvedHcl,
      changes,
      error: e.stderr || e.message || String(err),
      durationMs: Date.now() - started,
      command,
    };
  }
}

export async function grokCliAvailable(): Promise<{ ok: boolean; path: string; error?: string }> {
  const bin = resolveGrokBin();
  try {
    await fs.access(bin);
    return { ok: true, path: bin };
  } catch {
    return { ok: false, path: bin, error: "not found" };
  }
}
