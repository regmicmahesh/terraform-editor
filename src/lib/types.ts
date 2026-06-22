export type ArgType = "string" | "number" | "bool" | "list" | "map";

export interface ResourceArg {
  name: string;
  type: ArgType;
  required?: boolean;
  description?: string;
  default?: string | number | boolean;
  sensitive?: boolean;
}

/** Computed / output attributes from provider schema */
export interface ResourceOutput {
  name: string;
  label: string;
  description?: string;
  sensitive?: boolean;
  /** Heuristic target arg names this output often feeds */
  targets?: string[];
}

export interface ResourceDef {
  type: string; // e.g. aws_s3_bucket
  label: string;
  category: string;
  description?: string;
  args: ResourceArg[];
  /** Populated from terraform providers schema (computed attributes) */
  outputs?: ResourceOutput[];
}

export interface ProviderDef {
  id: string; // e.g. hashicorp/aws
  name: string; // e.g. aws
  source: string; // hashicorp/aws
  version?: string;
  description?: string;
  installed: boolean;
  resources: ResourceDef[];
  /** Key in terraform providers schema -json (registry.terraform.io/...) */
  schemaKey?: string;
}

/** Lightweight install manifest — no hardcoded resources */
export interface ProviderManifestEntry {
  id: string;
  name: string;
  source: string;
  version?: string;
  description?: string;
  builtin?: boolean;
}

/** Terraform `lifecycle` block inside resource/data */
export interface LifecycleMeta {
  createBeforeDestroy?: boolean;
  preventDestroy?: boolean;
  /** HCL list expression: [attr, attr2] or all */
  ignoreChanges?: string;
  /** HCL list expression: [aws_x.y.id] */
  replaceTriggeredBy?: string;
  /** Raw precondition/postcondition blocks (full HCL lines, indented inside lifecycle) */
  extraHcl?: string;
}

/** Terraform `timeouts` block (create/update/delete/read durations as strings) */
export interface TimeoutsMeta {
  create?: string;
  update?: string;
  delete?: string;
  read?: string;
  /** Any other keys / raw lines */
  extraHcl?: string;
}

/**
 * Nested block inside a resource/data that we don't fully structure —
 * stored as full HCL fragment, e.g. `dynamic "ingress" { ... }` or `provisioner "local-exec" { ... }`.
 */
export interface NestedHclBlock {
  /** e.g. lifecycle, dynamic, provisioner, connection, timeouts, or label+type */
  kind: string;
  /** Full block text including braces, without leading indentation (we indent on emit) */
  hcl: string;
}

/** Terraform resource/data meta-arguments (not provider schema attrs) */
export interface ResourceMeta {
  /**
   * `count` — number (3) or expression as string (`var.n`, `length(var.azs)`).
   * Empty / undefined = no count meta-arg.
   */
  count?: string | number;
  /**
   * `for_each` — HCL expression string (`toset(var.names)`, `{ a = 1 }`).
   * Mutually exclusive with count in real Terraform; we allow either in the UI.
   */
  forEach?: string;
  /** `depends_on = [a.b, c.d]` — store inner list expr or full `[...]` */
  dependsOn?: string;
  /** `provider = aws.us_east` or `aws` */
  provider?: string;
  lifecycle?: LifecycleMeta;
  timeouts?: TimeoutsMeta;
}

export interface CanvasNode {
  id: string;
  /** resource (default) vs data source */
  kind?: "resource" | "data";
  resourceType: string;
  providerId: string;
  name: string; // terraform resource/data name
  x: number;
  y: number;
  args: Record<string, string | number | boolean>;
  meta?: ResourceMeta;
  /**
   * Nested blocks preserved verbatim (dynamic, provisioner, connection, etc.)
   * and lifecycle/timeouts when not fully represented in meta.
   */
  nestedBlocks?: NestedHclBlock[];
  /**
   * Trailing/unparsed body HCL (comments, unknown constructs) — round-tripped inside the block.
   */
  extraBodyHcl?: string;
  /** If set, this resource lives inside a module definition (not root main.tf) */
  moduleDefId?: string;
}

/** Terraform `variable` block (root or inside a module) */
export interface VariableDef {
  name: string;
  type?: string; // any | string | number | bool | list(string) | map(string) | ...
  description?: string;
  /** Default value/expression as stored in editor (string keeps refs/complex HCL) */
  default?: string | number | boolean;
  sensitive?: boolean;
  nullable?: boolean;
  /** validation { ... } blocks as full HCL (one or more) */
  validationHcl?: string;
}

/** Terraform `output` block */
export interface OutputDef {
  name: string;
  /** HCL expression: aws_vpc.main.id, var.x, local.y, module.m.out */
  value: string;
  description?: string;
  sensitive?: boolean;
  /** depends_on = [...] */
  dependsOn?: string;
  /** precondition blocks as raw HCL */
  preconditionHcl?: string;
}

/** Extra top-level constructs preserved from root files (import, check, moved, terraform extras, etc.) */
export interface PreservedTopLevelBlock {
  /** import | check | moved | terraform | provider | other */
  kind: string;
  hcl: string;
}

/** Named locals: key → HCL expression (stored as string; numbers/bools ok) */
export type LocalsMap = Record<string, string | number | boolean>;

/** Reusable module definition (maps to ./modules/<slug>/main.tf) */
export interface ModuleDefinition {
  id: string;
  /** Folder/slug: network → ./modules/network */
  name: string;
  /** Display label */
  label?: string;
  description?: string;
  /** Resource nodes owned by this module */
  resourceIds: string[];
  /** Module inputs (`variable` blocks) */
  variables?: VariableDef[];
  /** Module outputs (`output` blocks) */
  outputs?: OutputDef[];
  /** Module-scoped `locals { }` */
  locals?: LocalsMap;
}

/** module "instance_name" { source = "..." } on the root canvas */
export interface ModuleInstance {
  id: string;
  /** module "this_name" */
  instanceName: string;
  moduleDefId: string;
  x: number;
  y: number;
  /** Inputs: var name → value/expression */
  inputs: Record<string, string | number | boolean>;
  count?: string | number;
  forEach?: string;
  dependsOn?: string;
  /** providers = { aws = aws.us_west } */
  providersHcl?: string;
}

/** Root-level terraform I/O (main.tf variables / outputs / locals) */
export interface RootIo {
  variables: VariableDef[];
  outputs: OutputDef[];
  locals: LocalsMap;
}

export interface CanvasEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface EditorState {
  nodes: CanvasNode[];
  edges: CanvasEdge[];
  selectedNodeId: string | null;
  providers: ProviderDef[];
  zoom: number;
  panX: number;
  panY: number;
}

export interface InstallableProvider {
  id: string;
  name: string;
  source: string;
  description: string;
  category: string;
  resources: ResourceDef[];
}
