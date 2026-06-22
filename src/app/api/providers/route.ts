import { NextRequest, NextResponse } from "next/server";
import {
  getInstalledProviders,
  installProvider,
  uninstallProvider,
  getTerraformStatus,
} from "@/lib/providers-store";
import { PROVIDER_CATALOG, searchCatalog } from "@/lib/providers/catalog";

export const dynamic = "force-dynamic";
// Schema fetch via terraform init can be slow on first run
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const mode = searchParams.get("mode");

  if (mode === "status") {
    const status = await getTerraformStatus();
    return NextResponse.json(status);
  }

  if (mode === "catalog") {
    const q = searchParams.get("q") ?? "";
    // Catalog is metadata only; resources[] empty until installed
    return NextResponse.json({ catalog: searchCatalog(q) });
  }

  if (mode === "all") {
    return NextResponse.json({ catalog: PROVIDER_CATALOG });
  }

  try {
    const providers = await getInstalledProviders();
    const status = await getTerraformStatus();
    return NextResponse.json({ providers, terraform: status });
  } catch (e) {
    const status = await getTerraformStatus();
    return NextResponse.json(
      {
        error: e instanceof Error ? e.message : String(e),
        providers: [],
        terraform: status,
      },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const query = (body.query ?? body.name ?? body.source ?? "").trim();
    if (!query) {
      return NextResponse.json(
        { error: "Provide a provider name or source (e.g. azurerm or hashicorp/azurerm)" },
        { status: 400 }
      );
    }
    const result = await installProvider(query);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ provider: result.provider, providers: result.providers });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id) {
      return NextResponse.json({ error: "Missing provider id" }, { status: 400 });
    }
    const result = await uninstallProvider(id);
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    return NextResponse.json({ providers: result.providers });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}
