import type { ArgType, ProviderDef, ResourceArg, ResourceDef, ResourceOutput } from "../types";
import type { ProviderSpec } from "./runtime";

/* --- Terraform providers schema -json shapes (subset) --- */

interface TfAttribute {
  type?: unknown;
  description?: string;
  description_kind?: string;
  required?: boolean;
  optional?: boolean;
  computed?: boolean;
  sensitive?: boolean;
}

interface TfBlockType {
  nesting_mode?: string;
  block?: TfBlock;
  min_items?: number;
  max_items?: number;
}

interface TfBlock {
  attributes?: Record<string, TfAttribute>;
  block_types?: Record<string, TfBlockType>;
  description?: string;
}

interface TfResourceSchema {
  version?: number;
  block?: TfBlock;
}

interface TfProviderSchema {
  provider?: TfResourceSchema;
  resource_schemas?: Record<string, TfResourceSchema>;
  data_source_schemas?: Record<string, TfResourceSchema>;
}

export interface TfProvidersSchemaDoc {
  format_version?: string;
  provider_schemas?: Record<string, TfProviderSchema>;
}

function tfTypeToArgType(t: unknown): ArgType {
  if (t === "string") return "string";
  if (t === "number") return "number";
  if (t === "bool") return "bool";
  if (Array.isArray(t)) {
    const kind = t[0];
    if (kind === "list" || kind === "set") return "list";
    if (kind === "map" || kind === "object") return "map";
  }
  if (typeof t === "object" && t !== null) return "map";
  return "string";
}

function humanize(name: string): string {
  return name
    .replace(/^aws_|^azurerm_|^google_|^kubernetes_/, "")
    .split("_")
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

function categoryFromType(resourceType: string): string {
  const t = resourceType.toLowerCase();
  if (/vpc|subnet|route|gateway|lb|security_group|network|dns|firewall/.test(t)) return "Networking";
  if (/instance|lambda|function|ecs|eks|ec2|vm|compute|container|docker/.test(t)) return "Compute";
  if (/s3|bucket|ebs|efs|storage|disk|volume|file/.test(t)) return "Storage";
  if (/db|rds|dynamo|sql|mongo|redis|elasticache|cosmos/.test(t)) return "Database";
  if (/iam|role|policy|user|group|secret|kms|cert|tls|vault/.test(t)) return "Security";
  if (/random_|time_|null_|archive_|external_/.test(t)) return "Utility";
  if (/local_/.test(t)) return "Files";
  return "General";
}

function blockToArgs(block?: TfBlock): ResourceArg[] {
  if (!block?.attributes) return [];

  const args: ResourceArg[] = [];

  for (const [name, attr] of Object.entries(block.attributes)) {
    // Skip computed-only attributes in the inspector (they're outputs, not inputs)
    if (attr.computed && !attr.optional && !attr.required) continue;

    args.push({
      name,
      type: tfTypeToArgType(attr.type),
      required: !!attr.required,
      description: attr.description,
      sensitive: !!attr.sensitive,
    });
  }

  // Nested blocks as map/object args (simplified — user can paste HCL)
  if (block.block_types) {
    for (const [name, bt] of Object.entries(block.block_types)) {
      const mode = bt.nesting_mode ?? "single";
      args.push({
        name,
        type: mode === "list" || mode === "set" ? "list" : "map",
        required: (bt.min_items ?? 0) > 0,
        description: bt.block?.description ?? `Nested block (${mode})`,
      });
    }
  }

  // Required first, then alpha
  args.sort((a, b) => {
    if (a.required !== b.required) return a.required ? -1 : 1;
    return a.name.localeCompare(b.name);
  });

  return args;
}

function blockToOutputs(block?: TfBlock): ResourceOutput[] {
  if (!block?.attributes) return [{ name: "id", label: "ID" }];

  const outputs: ResourceOutput[] = [];
  for (const [name, attr] of Object.entries(block.attributes)) {
    // Outputs: computed attrs (including computed+optional) and always include id if present
    if (attr.computed || name === "id") {
      outputs.push({
        name,
        label: humanize(name),
        description: attr.description,
        sensitive: !!attr.sensitive,
      });
    }
  }

  if (outputs.length === 0) outputs.push({ name: "id", label: "ID" });

  // Prefer id first
  outputs.sort((a, b) => {
    if (a.name === "id") return -1;
    if (b.name === "id") return 1;
    return a.name.localeCompare(b.name);
  });

  return outputs;
}

function resourceSchemaToDef(type: string, schema: TfResourceSchema): ResourceDef {
  return {
    type,
    label: humanize(type),
    category: categoryFromType(type),
    description: schema.block?.description,
    args: blockToArgs(schema.block),
    outputs: blockToOutputs(schema.block),
  };
}

/** Map registry address key from schema doc → our ProviderSpec */
function findSchemaKey(
  providerSchemas: Record<string, TfProviderSchema>,
  source: string
): string | undefined {
  const keys = Object.keys(providerSchemas);
  // Keys look like: registry.terraform.io/hashicorp/aws
  const needle = source.toLowerCase();
  return (
    keys.find((k) => k.toLowerCase().endsWith(`/${needle}`)) ??
    keys.find((k) => k.toLowerCase().includes(needle)) ??
    keys.find((k) => k.split("/").pop()?.toLowerCase() === needle.split("/").pop()?.toLowerCase())
  );
}

export function parseProviderFromSchema(
  doc: TfProvidersSchemaDoc,
  spec: ProviderSpec,
  meta?: { description?: string; version?: string }
): ProviderDef {
  const schemas = doc.provider_schemas ?? {};
  const key = findSchemaKey(schemas, spec.source);
  const providerSchema = key ? schemas[key] : undefined;

  const resources: ResourceDef[] = [];
  if (providerSchema?.resource_schemas) {
    for (const [type, rs] of Object.entries(providerSchema.resource_schemas)) {
      resources.push(resourceSchemaToDef(type, rs));
    }
  }

  resources.sort((a, b) => a.type.localeCompare(b.type));

  return {
    id: spec.source,
    name: spec.name,
    source: spec.source,
    version: meta?.version ?? spec.version,
    description: meta?.description ?? `Terraform provider ${spec.source}`,
    installed: true,
    resources,
    schemaKey: key,
  };
}

export function parseAllProvidersFromSchema(
  doc: TfProvidersSchemaDoc,
  specs: ProviderSpec[],
  metaBySource?: Record<string, { description?: string; version?: string }>
): ProviderDef[] {
  return specs.map((spec) =>
    parseProviderFromSchema(doc, spec, metaBySource?.[spec.source])
  );
}

export function extractOutputsMap(providers: ProviderDef[]): Record<string, ResourceOutput[]> {
  const map: Record<string, ResourceOutput[]> = {};
  for (const p of providers) {
    for (const r of p.resources) {
      if (r.outputs?.length) map[r.type] = r.outputs;
    }
  }
  return map;
}
