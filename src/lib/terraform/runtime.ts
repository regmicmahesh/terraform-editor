import { promises as fs } from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";

const execFileAsync = promisify(execFile);

const DATA_DIR = path.join(process.cwd(), "data");
const TF_WORKSPACE = path.join(DATA_DIR, "tf-workspace");
const SCHEMA_CACHE_DIR = path.join(DATA_DIR, "schema-cache");

/** Resolve terraform binary: env, local bin/, or PATH */
export function resolveTerraformBin(): string {
  if (process.env.TERRAFORM_BIN) return process.env.TERRAFORM_BIN;
  const local = path.join(process.cwd(), "bin", "terraform");
  return local;
}

export interface ProviderSpec {
  /** Short name used in HCL: aws, local, random */
  name: string;
  /** Registry source: hashicorp/aws */
  source: string;
  version?: string;
}

export async function ensureDirs() {
  await fs.mkdir(TF_WORKSPACE, { recursive: true });
  await fs.mkdir(SCHEMA_CACHE_DIR, { recursive: true });
  await fs.mkdir(DATA_DIR, { recursive: true });
}

/** Single-segment filename — must not contain `/` or the cache path becomes nested dirs */
function cacheKey(specs: ProviderSpec[]): string {
  const raw = specs
    .map((s) => `${s.source}@${s.version ?? "latest"}`)
    .sort()
    .join("__");
  return raw
    .replace(/~>|>=|<=/g, "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 180) || "default";
}

function providersTfContent(specs: ProviderSpec[]): string {
  const blocks = specs
    .map((s) => {
      const lines = [`      ${s.name} = {`, `        source = "${s.source}"`];
      if (s.version) lines.push(`        version = "${s.version}"`);
      lines.push("      }");
      return lines.join("\n");
    })
    .join("\n");

  return `terraform {
  required_providers {
${blocks}
  }
}
`;
}

async function runTerraform(
  args: string[],
  cwd: string,
  timeoutMs = 300_000
): Promise<{ stdout: string; stderr: string }> {
  const bin = resolveTerraformBin();
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 64 * 1024 * 1024,
      env: {
        ...process.env,
        // Avoid interactive prompts / color noise
        TF_IN_AUTOMATION: "1",
        TF_INPUT: "0",
        CHECKPOINT_DISABLE: "1",
      },
    });
    return { stdout: stdout ?? "", stderr: stderr ?? "" };
  } catch (err: unknown) {
    const e = err as { stdout?: string; stderr?: string; message?: string; code?: string };
    if (e.code === "ENOENT") {
      throw new Error(
        `Terraform CLI not found at "${bin}". Set TERRAFORM_BIN or place terraform in ./bin/terraform`
      );
    }
    const detail = [e.stderr, e.stdout, e.message].filter(Boolean).join("\n");
    throw new Error(`terraform ${args.join(" ")} failed:\n${detail}`);
  }
}

export async function terraformAvailable(): Promise<{ ok: boolean; version?: string; error?: string }> {
  try {
    const { stdout } = await runTerraform(["version", "-json"], process.cwd(), 15_000);
    const parsed = JSON.parse(stdout);
    return { ok: true, version: parsed.terraform_version };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}

/**
 * Write a minimal providers.tf, run terraform init, then providers schema -json.
 * Results are cached under data/schema-cache/ keyed by provider set.
 */
export async function fetchProvidersSchemaJson(specs: ProviderSpec[]): Promise<unknown> {
  if (specs.length === 0) {
    return { format_version: "1.0", provider_schemas: {} };
  }

  await ensureDirs();
  const key = cacheKey(specs);
  const cacheFile = path.join(SCHEMA_CACHE_DIR, `${key}.json`);

  try {
    const cached = await fs.readFile(cacheFile, "utf-8");
    return JSON.parse(cached);
  } catch (err: unknown) {
    const code = (err as NodeJS.ErrnoException)?.code;
    // Cache miss is normal; anything else (bad JSON, permissions) still falls through to rebuild
    if (code && code !== "ENOENT") {
      console.warn("[terraform/runtime] cache read failed, rebuilding:", err);
    }
  }

  const workDir = path.join(TF_WORKSPACE, key);
  await fs.mkdir(workDir, { recursive: true });
  await fs.writeFile(path.join(workDir, "providers.tf"), providersTfContent(specs), "utf-8");

  // Clean lock/state of conflicting runs isn't critical; init -upgrade handles updates
  await runTerraform(["init", "-input=false", "-no-color"], workDir);
  const { stdout } = await runTerraform(["providers", "schema", "-json"], workDir);

  const schema = JSON.parse(stdout);
  await fs.mkdir(SCHEMA_CACHE_DIR, { recursive: true });
  await fs.writeFile(cacheFile, JSON.stringify(schema), "utf-8");
  return schema;
}

/** Invalidate cache for a provider set (call after reinstall/upgrade) */
export async function invalidateSchemaCache(specs: ProviderSpec[]): Promise<void> {
  const key = cacheKey(specs);
  const cacheFile = path.join(SCHEMA_CACHE_DIR, `${key}.json`);
  try {
    await fs.unlink(cacheFile);
  } catch {
    /* ok */
  }
}

export { DATA_DIR, SCHEMA_CACHE_DIR, TF_WORKSPACE };
