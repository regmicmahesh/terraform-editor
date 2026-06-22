import type { CanvasNode, LocalsMap, OutputDef, ProviderDef, VariableDef } from "./types";
import { generateIoSection } from "./hcl-io";
import { emitResourceInner } from "./hcl-blocks";

function resourceBlock(node: CanvasNode, providers: ProviderDef[]): string {
  const provider = providers.find((p) => p.id === node.providerId);
  const def = provider?.resources.find((r) => r.type === node.resourceType);
  const argTypes: Record<string, string> = {};
  if (def) {
    for (const a of def.args) argTypes[a.name] = a.type;
  }
  const kw = node.kind === "data" ? "data" : "resource";
  const inner = emitResourceInner(node.args, node.meta, node.nestedBlocks, node.extraBodyHcl, argTypes);
  const lines = [`${kw} "${node.resourceType}" "${node.name}" {`];
  if (inner) lines.push(inner);
  lines.push("}");
  return lines.join("\n");
}

export function hasCount(node: CanvasNode): boolean {
  const c = node.meta?.count;
  if (c === undefined || c === null || c === "") return false;
  return true;
}

export function countLabel(node: CanvasNode): string | null {
  if (!hasCount(node)) return null;
  return String(node.meta!.count);
}

export interface GenerateHclOpts {
  variables?: VariableDef[];
  outputs?: OutputDef[];
  locals?: LocalsMap;
  /** Skip terraform/provider blocks (module files) */
  resourcesOnly?: boolean;
}

export function generateHcl(
  nodes: CanvasNode[],
  providers: ProviderDef[],
  opts?: GenerateHclOpts
): string {
  // Only root-level resources in single-file mode (module-owned filtered by caller)
  const usedProviderIds = new Set(nodes.map((n) => n.providerId));
  const usedProviders = providers.filter((p) => p.installed && usedProviderIds.has(p.id));

  // Always include all installed providers that appear; if none on canvas, include all installed
  const providersToEmit =
    usedProviders.length > 0 ? usedProviders : providers.filter((p) => p.installed);

  const sections: string[] = [];

  if (!opts?.resourcesOnly) {
    // terraform block
    const requiredProviders = providersToEmit
      .map((p) => {
        const parts = [`      ${p.name} = {`, `        source  = "${p.source}"`];
        if (p.version) parts.push(`        version = "${p.version}"`);
        parts.push("      }");
        return parts.join("\n");
      })
      .join("\n");

    sections.push(`terraform {
  required_providers {
${requiredProviders}
  }
}`);

    // provider blocks (minimal)
    for (const p of providersToEmit) {
      if (p.name === "aws") {
        sections.push(`provider "aws" {
  region = "us-east-1"
}`);
      } else if (p.name === "azurerm") {
        sections.push(`provider "azurerm" {
  features {}
}`);
      } else if (p.name === "google") {
        sections.push(`provider "google" {
  project = "my-project"
  region  = "us-central1"
}`);
      } else {
        sections.push(`provider "${p.name}" {}`);
      }
    }
  }

  // Root/module I/O: variables + locals before resources
  const ioBefore = generateIoSection(opts?.variables, opts?.locals, undefined);
  if (ioBefore) sections.push(ioBefore);

  // resources
  if (nodes.length > 0) {
    sections.push(nodes.map((n) => resourceBlock(n, providers)).join("\n\n"));
  } else if (!opts?.variables?.length && !opts?.outputs?.length && !Object.keys(opts?.locals ?? {}).length) {
    sections.push("# Drag resources from the palette onto the canvas");
  }

  // outputs after resources
  const ioAfter = generateIoSection(undefined, undefined, opts?.outputs);
  if (ioAfter) sections.push(ioAfter);

  return sections.join("\n\n") + "\n";
}

export { resourceBlock };

export function suggestResourceName(resourceType: string, existing: CanvasNode[]): string {
  const base = resourceType.replace(/^[a-z]+_/, "").replace(/-/g, "_");
  const short = base.split("_").slice(-2).join("_") || "main";
  let candidate = short === resourceType ? "main" : short;
  const names = new Set(existing.map((n) => n.name));
  if (!names.has(candidate)) return candidate;
  let i = 2;
  while (names.has(`${candidate}_${i}`)) i++;
  return `${candidate}_${i}`;
}
