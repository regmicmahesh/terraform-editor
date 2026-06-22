"use client";

import { useEffect } from "react";
import { useEditorStore } from "@/store/editor";
import { Toolbar } from "./Toolbar";
import { ResourcePalette } from "./ResourcePalette";
import { Canvas } from "./Canvas";
import { Inspector } from "./Inspector";
import { IoPanel } from "./IoPanel";
import { CodePanel } from "./CodePanel";
import { RunPanel } from "./RunPanel";
import { ChatPanel } from "./ChatPanel";
import { InstallProviderModal } from "./InstallProviderModal";
import { Loader2 } from "lucide-react";

export function Editor() {
  const setProviders = useEditorStore((s) => s.setProviders);
  const setProvidersLoaded = useEditorStore((s) => s.setProvidersLoaded);
  const setProvidersLoading = useEditorStore((s) => s.setProvidersLoading);
  const setProvidersError = useEditorStore((s) => s.setProvidersError);
  const setTerraformVersion = useEditorStore((s) => s.setTerraformVersion);
  const providersLoading = useEditorStore((s) => s.providersLoading);
  const providersError = useEditorStore((s) => s.providersError);
  const providers = useEditorStore((s) => s.providers);
  const deleteNode = useEditorStore((s) => s.deleteNode);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);

  useEffect(() => {
    let cancelled = false;
    setProvidersLoading(true);
    setProvidersError(null);

    fetch("/api/providers")
      .then(async (r) => {
        const data = await r.json();
        if (cancelled) return;
        if (data.terraform?.version) setTerraformVersion(data.terraform.version);
        if (data.providers?.length) setProviders(data.providers);
        if (!r.ok || data.error) {
          setProvidersError(data.error ?? "Failed to load provider schemas from Terraform");
        }
        setProvidersLoaded(true);
        setProvidersLoading(false);
      })
      .catch((e) => {
        if (cancelled) return;
        setProvidersError(String(e));
        setProvidersLoaded(true);
        setProvidersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    setProviders,
    setProvidersLoaded,
    setProvidersLoading,
    setProvidersError,
    setTerraformVersion,
  ]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "Delete" || e.key === "Backspace") && selectedNodeId) {
        const tag = (e.target as HTMLElement)?.tagName;
        if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
        e.preventDefault();
        deleteNode(selectedNodeId);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selectedNodeId, deleteNode]);

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      <Toolbar />
      {providersLoading && providers.length === 0 && (
        <div className="flex items-center gap-2 border-b border-amber-900/40 bg-amber-950/30 px-3 py-1.5 text-[11px] text-amber-200/90">
          <Loader2 className="h-3 w-3 animate-spin" />
          Loading provider schemas via Terraform (first run downloads plugins — may take a minute)…
        </div>
      )}
      {providersError && (
        <div className="border-b border-red-900/50 bg-red-950/40 px-3 py-2 text-[11px] text-red-300">
          <strong className="font-medium">Schema error:</strong> {providersError}
        </div>
      )}
      <div className="flex min-h-0 flex-1">
        <ResourcePalette />
        <IoPanel />
        <div className="flex min-w-0 flex-1 flex-col">
          <Canvas />
          <CodePanel />
          <RunPanel />
        </div>
        <Inspector />
      </div>
      <InstallProviderModal />
      <ChatPanel />
    </div>
  );
}
