import { promises as fs } from "fs";
import path from "path";
import type { ProviderDef, ProviderManifestEntry } from "./types";
import { DEFAULT_MANIFEST, resolveProviderSpec } from "./providers/catalog";
import {
  DATA_DIR,
  fetchProvidersSchemaJson,
  invalidateSchemaCache,
  terraformAvailable,
  type ProviderSpec,
} from "./terraform/runtime";
import { parseAllProvidersFromSchema, type TfProvidersSchemaDoc } from "./terraform/schema-parser";

const MANIFEST_FILE = path.join(DATA_DIR, "provider-manifest.json");

async function ensureDataDir() {
  await fs.mkdir(DATA_DIR, { recursive: true });
}

export async function readManifest(): Promise<ProviderManifestEntry[]> {
  await ensureDataDir();
  try {
    const raw = await fs.readFile(MANIFEST_FILE, "utf-8");
    const entries: ProviderManifestEntry[] = JSON.parse(raw);
    if (Array.isArray(entries) && entries.length > 0) return entries;
  } catch {
    /* first run */
  }
  await writeManifest(DEFAULT_MANIFEST);
  return [...DEFAULT_MANIFEST];
}

async function writeManifest(entries: ProviderManifestEntry[]) {
  await ensureDataDir();
  await fs.writeFile(MANIFEST_FILE, JSON.stringify(entries, null, 2), "utf-8");
}

function manifestToSpecs(manifest: ProviderManifestEntry[]): ProviderSpec[] {
  return manifest.map((m) => ({
    name: m.name,
    source: m.source,
    version: m.version,
  }));
}

/**
 * Load all installed providers with live schemas from Terraform.
 * First run may take a while (terraform init downloads providers).
 */
export async function getInstalledProviders(): Promise<ProviderDef[]> {
  const manifest = await readManifest();
  const specs = manifestToSpecs(manifest);

  const metaBySource: Record<string, { description?: string; version?: string }> = {};
  for (const m of manifest) {
    metaBySource[m.source] = { description: m.description, version: m.version };
  }

  try {
    const doc = (await fetchProvidersSchemaJson(specs)) as TfProvidersSchemaDoc;
    return parseAllProvidersFromSchema(doc, specs, metaBySource);
  } catch (err) {
    // Surface terraform errors as a single pseudo-provider so the UI can show the issue
    console.error("[providers-store] schema load failed:", err);
    throw err;
  }
}

export async function installProvider(
  query: string
): Promise<{ ok: true; provider: ProviderDef; providers: ProviderDef[] } | { ok: false; error: string }> {
  const resolved = resolveProviderSpec(query);
  if (!resolved) {
    return {
      ok: false,
      error: `Could not resolve provider "${query}". Try names like "azurerm", "google", or "hashicorp/azurerm".`,
    };
  }

  const manifest = await readManifest();
  if (manifest.some((m) => m.source === resolved.source || m.id === resolved.source)) {
    return { ok: false, error: `Provider "${resolved.name}" is already installed.` };
  }

  const entry: ProviderManifestEntry = {
    id: resolved.source,
    name: resolved.name,
    source: resolved.source,
    description: resolved.description,
    builtin: false,
  };

  const nextManifest = [...manifest, entry];
  const specs = manifestToSpecs(nextManifest);

  try {
    // Force re-fetch including the new provider
    await invalidateSchemaCache(specs);
    const doc = (await fetchProvidersSchemaJson(specs)) as TfProvidersSchemaDoc;
    const metaBySource: Record<string, { description?: string; version?: string }> = {};
    for (const m of nextManifest) {
      metaBySource[m.source] = { description: m.description, version: m.version };
    }
    const providers = parseAllProvidersFromSchema(doc, specs, metaBySource);
    const provider = providers.find((p) => p.source === resolved.source);

    if (!provider || provider.resources.length === 0) {
      // Provider installed but might only have data sources
      if (!provider) {
        return {
          ok: false,
          error: `Terraform initialized "${resolved.source}" but no provider schema was found. Check the source name.`,
        };
      }
    }

    await writeManifest(nextManifest);
    return { ok: true, provider: provider!, providers };
  } catch (err) {
    return {
      ok: false,
      error: `Failed to install provider via Terraform: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function uninstallProvider(
  id: string
): Promise<{ ok: true; providers: ProviderDef[] } | { ok: false; error: string }> {
  const manifest = await readManifest();
  const target = manifest.find((m) => m.id === id || m.source === id);
  if (!target) {
    return { ok: false, error: "Provider not found." };
  }
  if (target.builtin) {
    return { ok: false, error: "Cannot uninstall starter providers (aws, local, random)." };
  }

  const nextManifest = manifest.filter((m) => m.id !== target.id);
  await writeManifest(nextManifest);

  try {
    const specs = manifestToSpecs(nextManifest);
    await invalidateSchemaCache(specs);
    const doc = (await fetchProvidersSchemaJson(specs)) as TfProvidersSchemaDoc;
    const metaBySource: Record<string, { description?: string; version?: string }> = {};
    for (const m of nextManifest) {
      metaBySource[m.source] = { description: m.description, version: m.version };
    }
    const providers = parseAllProvidersFromSchema(doc, specs, metaBySource);
    return { ok: true, providers };
  } catch (err) {
    return {
      ok: false,
      error: `Removed from manifest but schema refresh failed: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export async function getTerraformStatus() {
  return terraformAvailable();
}
