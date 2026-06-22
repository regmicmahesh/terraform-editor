import type { InstallableProvider, ProviderManifestEntry } from "../types";

/** Default providers installed on first launch — schemas loaded live via Terraform */
export const DEFAULT_MANIFEST: ProviderManifestEntry[] = [
  {
    id: "hashicorp/aws",
    name: "aws",
    source: "hashicorp/aws",
    version: "~> 5.0",
    description: "Amazon Web Services",
    builtin: true,
  },
  {
    id: "hashicorp/local",
    name: "local",
    source: "hashicorp/local",
    version: "~> 2.0",
    description: "Local filesystem resources",
    builtin: true,
  },
  {
    id: "hashicorp/random",
    name: "random",
    source: "hashicorp/random",
    version: "~> 3.0",
    description: "Random value generators",
    builtin: true,
  },
];

/** Browse/install catalog — metadata only; schemas pulled on install */
export const PROVIDER_CATALOG: InstallableProvider[] = [
  { id: "hashicorp/aws", name: "aws", source: "hashicorp/aws", description: "Amazon Web Services", category: "Cloud", resources: [] },
  { id: "hashicorp/local", name: "local", source: "hashicorp/local", description: "Local filesystem resources", category: "Utility", resources: [] },
  { id: "hashicorp/random", name: "random", source: "hashicorp/random", description: "Random value generators", category: "Utility", resources: [] },
  { id: "hashicorp/azurerm", name: "azurerm", source: "hashicorp/azurerm", description: "Microsoft Azure Resource Manager", category: "Cloud", resources: [] },
  { id: "hashicorp/google", name: "google", source: "hashicorp/google", description: "Google Cloud Platform", category: "Cloud", resources: [] },
  { id: "hashicorp/kubernetes", name: "kubernetes", source: "hashicorp/kubernetes", description: "Kubernetes cluster resources", category: "Orchestration", resources: [] },
  { id: "hashicorp/helm", name: "helm", source: "hashicorp/helm", description: "Helm chart deployments", category: "Orchestration", resources: [] },
  { id: "kreuzwerker/docker", name: "docker", source: "kreuzwerker/docker", description: "Docker containers & images", category: "Containers", resources: [] },
  { id: "hashicorp/null", name: "null", source: "hashicorp/null", description: "Null resources for provisioners", category: "Utility", resources: [] },
  { id: "hashicorp/tls", name: "tls", source: "hashicorp/tls", description: "TLS certificates & keys", category: "Security", resources: [] },
  { id: "hashicorp/vault", name: "vault", source: "hashicorp/vault", description: "HashiCorp Vault", category: "Security", resources: [] },
  { id: "integrations/github", name: "github", source: "integrations/github", description: "GitHub repositories & teams", category: "DevOps", resources: [] },
  { id: "cloudflare/cloudflare", name: "cloudflare", source: "cloudflare/cloudflare", description: "Cloudflare DNS & CDN", category: "Networking", resources: [] },
  { id: "datadog/datadog", name: "datadog", source: "datadog/datadog", description: "Datadog monitoring", category: "Observability", resources: [] },
  { id: "hashicorp/time", name: "time", source: "hashicorp/time", description: "Time-based resources", category: "Utility", resources: [] },
  { id: "hashicorp/archive", name: "archive", source: "hashicorp/archive", description: "Archive file generation", category: "Utility", resources: [] },
  { id: "hashicorp/http", name: "http", source: "hashicorp/http", description: "HTTP data sources", category: "Utility", resources: [] },
  { id: "hashicorp/external", name: "external", source: "hashicorp/external", description: "External program data", category: "Utility", resources: [] },
];

export function findInCatalog(query: string): InstallableProvider | undefined {
  const q = query.trim().toLowerCase();
  return PROVIDER_CATALOG.find(
    (p) =>
      p.id.toLowerCase() === q ||
      p.name.toLowerCase() === q ||
      p.source.toLowerCase() === q ||
      p.source.toLowerCase().endsWith(`/${q}`) ||
      `hashicorp/${q}` === q ||
      p.id.toLowerCase().includes(q)
  );
}

export function searchCatalog(query: string): InstallableProvider[] {
  if (!query.trim()) return PROVIDER_CATALOG;
  const q = query.trim().toLowerCase();
  return PROVIDER_CATALOG.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.source.toLowerCase().includes(q)
  );
}

export function resolveProviderSpec(query: string): { name: string; source: string; description?: string } | null {
  const entry = findInCatalog(query);
  if (entry) {
    return { name: entry.name, source: entry.source, description: entry.description };
  }
  const q = query.trim();
  if (!q) return null;
  const name = q.includes("/") ? q.split("/").pop()! : q.replace(/^hashicorp\//, "");
  if (!name || name.length < 2) return null;
  return {
    name,
    source: q.includes("/") ? q : `hashicorp/${name}`,
    description: `Terraform provider ${q}`,
  };
}
