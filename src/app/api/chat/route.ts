import { NextRequest, NextResponse } from "next/server";
import {
  runGrokChat,
  grokCliAvailable,
  extractHclFromText,
  resolveGrokHcl,
  summarizeHclChanges,
} from "@/lib/grok/cli";

export const dynamic = "force-dynamic";
export const maxDuration = 180;

export async function GET() {
  const status = await grokCliAvailable();
  return NextResponse.json({ grok: status });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const message = String(body.message ?? "").trim();
    if (!message) {
      return NextResponse.json({ error: "message is required" }, { status: 400 });
    }

    const currentHcl = String(body.hcl ?? "");
    const providers = Array.isArray(body.providers) ? body.providers : [];
    const nodesSummary = String(body.nodesSummary ?? "");
    const history = Array.isArray(body.history) ? body.history : [];

    const result = await runGrokChat({
      userMessage: message,
      currentHcl,
      providers,
      nodesSummary,
      history,
    });

    const rawHcl = result.hcl ?? extractHclFromText(result.text);
    const hcl = result.resolvedHcl ?? resolveGrokHcl(currentHcl, rawHcl);
    const changes = result.changes ?? (hcl ? summarizeHclChanges(currentHcl, hcl) : undefined);

    return NextResponse.json({
      ok: result.ok,
      reply: result.text,
      hcl,
      changes,
      error: result.error,
      durationMs: result.durationMs,
      appliedHint: hcl
        ? "HCL applied to main.tf + diagram (add/update/delete/rename as reflected in the file)"
        : "No HCL block detected; reply is informational only",
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 }
    );
  }
}
