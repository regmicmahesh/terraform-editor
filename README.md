# Terraform Editor

Lean drag-and-drop Terraform infrastructure builder built with Next.js.

Provider **resource/attribute schemas are not hardcoded** — they are loaded live from installed Terraform providers via:

```bash
terraform init
terraform providers schema -json
```

## Requirements

- **Node.js** 18+
- **Terraform CLI** on `PATH`, or at `./bin/terraform` (or set `TERRAFORM_BIN`)

A `bin/terraform` binary can live in the project root for local use.

## Features

- **Dynamic schemas** — args & outputs come from real provider plugins
- **Visual canvas** — drag resources, edit in inspector, reference other resources’ outputs
- **Live HCL** — `main.tf` preview; copy to clipboard
- **Starter providers** — aws, local, random (manifest only; schemas from Terraform)
- **Install more** — browse catalog or paste `hashicorp/azurerm` etc.; runs `terraform init` + schema pull

## Quick start

```bash
cd terraform-editor
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

First load runs `terraform init` for starter providers and caches schemas under `data/schema-cache/`. This can take a minute (downloads plugins once).

## How schemas work

1. Installed providers are listed in `data/provider-manifest.json` (source + version only).
2. Server writes a temp `providers.tf`, runs `terraform init` in `data/tf-workspace/`.
3. `terraform providers schema -json` is parsed into palette resources + inspector args + outputs.
4. Results are cached; install/uninstall refreshes the cache.

## API

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/providers` | Load installed providers (live/cached Terraform schemas) |
| `GET` | `/api/providers?mode=status` | Terraform CLI availability |
| `GET` | `/api/providers?mode=catalog&q=` | Browse installable sources (metadata only) |
| `POST` | `/api/providers` | Install (`{ "query": "azurerm" }`) — terraform init + schema |
| `DELETE` | `/api/providers?id=` | Uninstall (non-starter only) |

## Stack

- Next.js (App Router) + TypeScript
- Tailwind CSS
- Zustand (client state)
- Terraform CLI for provider schemas
