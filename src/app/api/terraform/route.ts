import { NextRequest, NextResponse } from "next/server";
import {
  TERRAFORM_ACTIONS,
  runTerraformAction,
  getRunWorkspaceStatus,
  type TerraformAction,
} from "@/lib/terraform/run";

export const dynamic = "force-dynamic";
export const maxDuration = 600;

export async function GET() {
  try {
    const status = await getRunWorkspaceStatus();
    return NextResponse.json({
      actions: TERRAFORM_ACTIONS,
      status,
    });
  } catch (e) {
    return NextResponse.json({ error: String(e) }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const action = body.action as TerraformAction;
    const hcl = typeof body.hcl === "string" ? body.hcl : undefined;
    const files =
      body.files && typeof body.files === "object" && !Array.isArray(body.files)
        ? (body.files as Record<string, string>)
        : undefined;

    if (!action || !TERRAFORM_ACTIONS.some((a) => a.id === action)) {
      return NextResponse.json(
        {
          error: `Unknown action. Valid: ${TERRAFORM_ACTIONS.map((a) => a.id).join(", ")}`,
        },
        { status: 400 }
      );
    }

    const meta = TERRAFORM_ACTIONS.find((a) => a.id === action)!;
    const hasFiles = files && Object.values(files).some((f) => f?.trim());
    if (meta.needsCode && !hasFiles && (!hcl || !hcl.trim() || hcl.includes("# Drag resources"))) {
      if (!hcl?.trim()) {
        return NextResponse.json(
          { error: "No Terraform code to run. Add resources on the canvas first." },
          { status: 400 }
        );
      }
    }

    const result = await runTerraformAction(action, hcl, files);
    const status = await getRunWorkspaceStatus();

    return NextResponse.json({ result, status });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
