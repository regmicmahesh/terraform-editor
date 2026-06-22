# Terraform Editor

Lean interactive Terraform builder: drag-and-drop canvas, live provider schemas, multi-file HCL (`main.tf`, `modules/`, …), modules, variables/locals/outputs, and CLI plan/apply — in one Next.js app.

![Terraform Editor demo](docs/demo/demo.gif)

<p align="center">
  <img src="docs/demo/01-overview.png" alt="Main editor" width="48%" />
  <img src="docs/demo/02-files-panel.png" alt="Multi-file project" width="48%" />
</p>
<p align="center">
  <img src="docs/demo/04-providers-modal.png" alt="Providers" width="48%" />
  <img src="docs/demo/05-grok-chat.png" alt="Grok chat" width="48%" />
</p>

## Features

- **Dynamic schemas** — args & outputs from real provider plugins (`terraform providers schema -json`), not hardcoded
- **Visual canvas** — drag resources, multi-select & group into modules, wire refs via inspector
- **Multi-file project** — file tree (`main.tf`, `variables.tf`, `locals.tf`, `outputs.tf`, `modules/<name>/…`, extra `.tf`); diagram loads **all** root files like Terraform
- **Inputs / outputs / locals** — root and per-module I/O panel; instance inputs on module nodes
- **Terraform meta** — `count`, `for_each`, `depends_on`, `provider`, `lifecycle`, `timeouts`, plus preserved nested blocks (`dynamic`, `provisioner`, …)
- **CLI** — init / validate / plan / apply / destroy in an in-app run workspace (full multi-file write)
- **Grok chat** — mutate HCL / diagram via Grok CLI when configured
- **Install providers** — catalog or paste `hashicorp/azurerm`; runs init + schema pull

## Requirements

- **Node.js** 18+
- **Terraform CLI** on `PATH`, or at `./bin/terraform` (or set `TERRAFORM_BIN`)

The Terraform binary is **not** committed (large). Install Terraform separately.

## Quick start

```bash
git clone https://github.com/regmicmahesh/terraform-editor.git
cd terraform-editor
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

First load runs `terraform init` for starter providers and caches schemas under `data/schema-cache/`. This can take a minute (downloads plugins once).

## How schemas work

1. Manifest (`data/provider-manifest.json`) lists installed provider sources (e.g. `hashicorp/aws`).
2. Server ensures a temp workspace with a minimal `required_providers` block, runs `terraform init`.
3. `terraform providers schema -json` is parsed into `ProviderDef` / `ResourceDef` for the palette & inspector.
4. Results are cached under `data/schema-cache/` keyed by provider + version.

## Project layout (virtual files)

| Path | Role |
|------|------|
| `main.tf` | Root resources, module calls, providers |
| `variables.tf` / `locals.tf` / `outputs.tf` | Root I/O (when non-empty) |
| `modules/<name>/main.tf` (+ vars/locals/outputs) | Module definitions |
| `extra.tf` (or any other root `*.tf`) | Also loaded into the diagram — same as Terraform |

**Sync from diagram** regenerates diagram-owned files but keeps custom paths you add.

## Environment

| Variable | Purpose |
|----------|---------|
| `TERRAFORM_BIN` | Path to Terraform executable |
| `GROK_BIN` / Grok on `PATH` | Optional Grok CLI for chat panel |

## Scripts

```bash
npm run dev      # development
npm run build    # production build
npm run start    # serve production build
```

## Screenshots

| View | |
|------|--|
| Overview | ![overview](docs/demo/01-overview.png) |
| Files | ![files](docs/demo/02-files-panel.png) |
| CLI | ![cli](docs/demo/03-cli-panel.png) |
| Providers | ![providers](docs/demo/04-providers-modal.png) |
| Grok | ![grok](docs/demo/05-grok-chat.png) |

Regenerate demo assets (dev server on `:3000`, Playwright in `/tmp`):

```bash
# see scripts in docs/demo if added; or re-run playwright capture + ffmpeg on docs/demo/*.png
```

## License

Private / as per repository owner.
