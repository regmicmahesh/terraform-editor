import { promises as fs } from "fs";
import path from "path";
import { execFile } from "child_process";
import { promisify } from "util";
import { DATA_DIR, resolveTerraformBin } from "./runtime";

const execFileAsync = promisify(execFile);

/** Workspace where editor HCL is written and terraform plan/apply/destroy run */
export const RUN_WORKSPACE = path.join(DATA_DIR, "run-workspace");

export type TerraformAction =
  | "init"
  | "validate"
  | "fmt"
  | "plan"
  | "apply"
  | "destroy"
  | "output"
  | "refresh"
  | "show"
  | "state-list"
  | "providers"
  | "graph"
  | "version";

export const TERRAFORM_ACTIONS: {
  id: TerraformAction;
  label: string;
  description: string;
  needsCode?: boolean;
  destructive?: boolean;
  group: "lifecycle" | "inspect" | "setup";
}[] = [
  { id: "init", label: "Init", description: "terraform init", needsCode: true, group: "setup" },
  { id: "fmt", label: "Fmt", description: "terraform fmt", needsCode: true, group: "setup" },
  { id: "validate", label: "Validate", description: "terraform validate", needsCode: true, group: "setup" },
  { id: "plan", label: "Plan", description: "terraform plan", needsCode: true, group: "lifecycle" },
  { id: "apply", label: "Apply", description: "terraform apply -auto-approve", needsCode: true, group: "lifecycle" },
  { id: "destroy", label: "Destroy", description: "terraform destroy -auto-approve", needsCode: true, destructive: true, group: "lifecycle" },
  { id: "refresh", label: "Refresh", description: "terraform refresh", needsCode: true, group: "lifecycle" },
  { id: "output", label: "Output", description: "terraform output", group: "inspect" },
  { id: "show", label: "Show", description: "terraform show", group: "inspect" },
  { id: "state-list", label: "State", description: "terraform state list", group: "inspect" },
  { id: "providers", label: "Providers", description: "terraform providers", group: "inspect" },
  { id: "graph", label: "Graph", description: "terraform graph", needsCode: true, group: "inspect" },
  { id: "version", label: "Version", description: "terraform version", group: "inspect" },
];

export interface RunResult {
  action: TerraformAction;
  command: string;
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  workspace: string;
}

function tfEnv(): NodeJS.ProcessEnv {
  return {
    ...process.env,
    TF_IN_AUTOMATION: "1",
    TF_INPUT: "0",
    CHECKPOINT_DISABLE: "1",
  };
}

async function execTf(
  args: string[],
  cwd: string,
  timeoutMs = 600_000
): Promise<{ stdout: string; stderr: string; exitCode: number }> {
  const bin = resolveTerraformBin();
  try {
    const { stdout, stderr } = await execFileAsync(bin, args, {
      cwd,
      timeout: timeoutMs,
      maxBuffer: 32 * 1024 * 1024,
      env: tfEnv(),
    });
    return { stdout: stdout ?? "", stderr: stderr ?? "", exitCode: 0 };
  } catch (err: unknown) {
    const e = err as {
      stdout?: string;
      stderr?: string;
      message?: string;
      code?: string | number;
      killed?: boolean;
    };
    if (e.code === "ENOENT") {
      throw new Error(
        `Terraform CLI not found at "${bin}". Set TERRAFORM_BIN or place terraform in ./bin/terraform`
      );
    }
    return {
      stdout: e.stdout ?? "",
      stderr: e.stderr ?? e.message ?? String(err),
      exitCode: typeof e.code === "number" ? e.code : 1,
    };
  }
}

export async function ensureRunWorkspace(): Promise<string> {
  await fs.mkdir(RUN_WORKSPACE, { recursive: true });
  return RUN_WORKSPACE;
}

/**
 * Write a multi-file project into the run workspace (main.tf, modules/…, etc.).
 * Removes stale .tf files we previously wrote except under .terraform / state.
 */
export async function writeRunProject(files: Record<string, string>): Promise<void> {
  await ensureRunWorkspace();

  // Remove prior .tf at root and modules/ (keep state / .terraform)
  try {
    const entries = await fs.readdir(RUN_WORKSPACE, { withFileTypes: true });
    for (const ent of entries) {
      if (ent.name === ".terraform" || ent.name === "terraform.tfstate" || ent.name === "terraform.tfstate.backup" || ent.name === "tfplan" || ent.name === ".terraform.lock.hcl") {
        continue;
      }
      const full = path.join(RUN_WORKSPACE, ent.name);
      if (ent.isDirectory() && ent.name === "modules") {
        await fs.rm(full, { recursive: true, force: true });
      } else if (ent.isFile() && ent.name.endsWith(".tf")) {
        await fs.unlink(full);
      }
    }
  } catch {
    /* ignore */
  }

  for (const [rel, content] of Object.entries(files)) {
    const safe = rel.replace(/^\/+/, "").replace(/\\/g, "/");
    if (!safe || safe.includes("..")) continue;
    const full = path.join(RUN_WORKSPACE, safe);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, content || "", "utf-8");
  }

  if (!files["main.tf"]) {
    await fs.writeFile(path.join(RUN_WORKSPACE, "main.tf"), "# empty\n", "utf-8");
  }
}

/**
 * Write generated main.tf only (legacy single-buffer).
 */
export async function writeRunHcl(hcl: string): Promise<void> {
  await writeRunProject({ "main.tf": hcl || "# empty\n" });
}

function buildArgs(action: TerraformAction): string[] {
  switch (action) {
    case "init":
      return ["init", "-input=false", "-no-color"];
    case "validate":
      return ["validate", "-no-color"];
    case "fmt":
      return ["fmt", "-no-color", "-diff"];
    case "plan":
      return ["plan", "-input=false", "-no-color", "-out=tfplan"];
    case "apply":
      return ["apply", "-input=false", "-no-color", "-auto-approve"];
    case "destroy":
      return ["destroy", "-input=false", "-no-color", "-auto-approve"];
    case "output":
      return ["output", "-no-color"];
    case "refresh":
      return ["apply", "-input=false", "-no-color", "-auto-approve", "-refresh-only"];
    case "show":
      return ["show", "-no-color"];
    case "state-list":
      return ["state", "list"];
    case "providers":
      return ["providers"];
    case "graph":
      return ["graph"];
    case "version":
      return ["version"];
    default:
      return [action];
  }
}

/** Ensure .terraform exists; run init if missing (for plan/apply/etc.) */
async function ensureInitialized(action: TerraformAction): Promise<string | null> {
  const needsInit = !["init", "version", "fmt"].includes(action);
  if (!needsInit) return null;

  const marker = path.join(RUN_WORKSPACE, ".terraform");
  try {
    await fs.access(marker);
    return null;
  } catch {
    /* not inited */
  }

  const r = await execTf(["init", "-input=false", "-no-color"], RUN_WORKSPACE);
  if (r.exitCode !== 0) {
    return `Auto-init failed:\n${r.stderr || r.stdout}`;
  }
  return `Auto-ran terraform init (providers not yet initialized)\n${r.stdout}`;
}

export async function runTerraformAction(
  action: TerraformAction,
  hcl?: string,
  files?: Record<string, string>
): Promise<RunResult> {
  const started = Date.now();
  const meta = TERRAFORM_ACTIONS.find((a) => a.id === action);
  const args = buildArgs(action);
  const command = `terraform ${args.join(" ")}`;

  await ensureRunWorkspace();

  // Write multi-file project when provided; fall back to single main.tf buffer
  if (meta?.needsCode !== false) {
    if (files && Object.keys(files).length > 0) {
      await writeRunProject(files);
    } else if (hcl !== undefined) {
      // Legacy: may contain # === FILE: sections — split if so
      if (hcl.includes("# === FILE:")) {
        const map: Record<string, string> = {};
        for (const part of hcl.split(/# === FILE:\s*/)) {
          const t = part.trim();
          if (!t) continue;
          const nl = t.indexOf("\n");
          const header = (nl === -1 ? t : t.slice(0, nl)).replace(/\s*===?\s*$/, "").trim();
          const body = nl === -1 ? "" : t.slice(nl + 1).replace(/^\s*===\s*\n?/, "");
          if (header.endsWith(".tf")) map[header] = body.trimEnd() + "\n";
        }
        await writeRunProject(Object.keys(map).length ? map : { "main.tf": hcl });
      } else {
        await writeRunHcl(hcl);
      }
    }
  }

  if (action === "version") {
    const r = await execTf(["version"], process.cwd(), 15_000);
    return {
      action,
      command,
      ok: r.exitCode === 0,
      exitCode: r.exitCode,
      stdout: r.stdout,
      stderr: r.stderr,
      durationMs: Date.now() - started,
      workspace: RUN_WORKSPACE,
    };
  }

  let preamble = "";
  const autoInitOut = await ensureInitialized(action);
  if (autoInitOut) preamble = autoInitOut + "\n\n";

  const r = await execTf(args, RUN_WORKSPACE);
  const stdout = preamble + r.stdout;
  const ok = r.exitCode === 0;

  // fmt may rewrite main.tf — read back not needed for API

  return {
    action,
    command,
    ok,
    exitCode: r.exitCode,
    stdout,
    stderr: r.stderr,
    durationMs: Date.now() - started,
    workspace: RUN_WORKSPACE,
  };
}

export async function getRunWorkspaceStatus(): Promise<{
  workspace: string;
  hasMainTf: boolean;
  hasState: boolean;
  hasTerraformDir: boolean;
  mainTfPreview?: string;
}> {
  await ensureRunWorkspace();
  let hasMainTf = false;
  let hasState = false;
  let hasTerraformDir = false;
  let mainTfPreview: string | undefined;

  try {
    const main = await fs.readFile(path.join(RUN_WORKSPACE, "main.tf"), "utf-8");
    hasMainTf = true;
    mainTfPreview = main.slice(0, 500);
  } catch {
    /* */
  }
  try {
    await fs.access(path.join(RUN_WORKSPACE, "terraform.tfstate"));
    hasState = true;
  } catch {
    /* */
  }
  try {
    await fs.access(path.join(RUN_WORKSPACE, ".terraform"));
    hasTerraformDir = true;
  } catch {
    /* */
  }

  return { workspace: RUN_WORKSPACE, hasMainTf, hasState, hasTerraformDir, mainTfPreview };
}
