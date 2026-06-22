"use client";

import { useEditorStore } from "@/store/editor";
import { Code2, Trash2, ZoomIn, ZoomOut, Package, Terminal, Sparkles, Box, ArrowLeftRight } from "lucide-react";

export function Toolbar() {
  const nodes = useEditorStore((s) => s.nodes);
  const modules = useEditorStore((s) => s.modules);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const editingModuleId = useEditorStore((s) => s.editingModuleId);
  const providers = useEditorStore((s) => s.providers);
  const providersLoading = useEditorStore((s) => s.providersLoading);
  const terraformVersion = useEditorStore((s) => s.terraformVersion);
  const showCode = useEditorStore((s) => s.showCode);
  const setShowCode = useEditorStore((s) => s.setShowCode);
  const showRun = useEditorStore((s) => s.showRun);
  const setShowRun = useEditorStore((s) => s.setShowRun);
  const showChat = useEditorStore((s) => s.showChat);
  const setShowChat = useEditorStore((s) => s.setShowChat);
  const showIo = useEditorStore((s) => s.showIo);
  const setShowIo = useEditorStore((s) => s.setShowIo);
  const setShowInstall = useEditorStore((s) => s.setShowInstall);
  const clearCanvas = useEditorStore((s) => s.clearCanvas);
  const groupSelectionIntoModule = useEditorStore((s) => s.groupSelectionIntoModule);
  const zoom = useEditorStore((s) => s.zoom);
  const setZoom = useEditorStore((s) => s.setZoom);

  const resourceCount = providers.reduce((n, p) => n + p.resources.length, 0);
  const canGroup = !editingModuleId && selectedIds.length >= 1;

  const onGroup = () => {
    if (!canGroup) return;
    const name = prompt("Module name (folder under modules/)", "network");
    if (name === null) return;
    const ok = groupSelectionIntoModule(name || undefined);
    if (!ok) alert("Select at least one root-level resource (Shift+click for multi-select).");
  };

  return (
    <header className="flex h-10 shrink-0 items-center gap-3 border-b border-zinc-800 bg-zinc-950 px-3">
      <div className="flex items-center gap-2">
        <div className="flex h-5 w-5 items-center justify-center rounded bg-emerald-600/20 text-[10px] font-bold text-emerald-400">
          tf
        </div>
        <span className="text-xs font-medium text-zinc-200">Terraform Editor</span>
      </div>

      <div className="h-4 w-px bg-zinc-800" />

      <span className="text-[10px] text-zinc-600">
        {nodes.filter((n) => !n.moduleDefId).length} root · {modules.length} module
        {modules.length !== 1 ? "s" : ""} ·{" "}
        {providersLoading ? "loading schemas…" : `${providers.length} providers · ${resourceCount} types`}
        {terraformVersion ? ` · tf ${terraformVersion}` : ""}
      </span>

      <div className="ml-auto flex items-center gap-0.5">
        <button
          type="button"
          disabled={!canGroup}
          onClick={onGroup}
          title="Group selected resources into a Terraform module (Shift+click to multi-select)"
          className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] ${
            canGroup
              ? "text-cyan-400 hover:bg-cyan-950/40 hover:text-cyan-300"
              : "text-zinc-700 opacity-50"
          }`}
        >
          <Box className="h-3.5 w-3.5" />
          Group module
          {selectedIds.length > 0 && (
            <span className="rounded bg-cyan-950/60 px-1 text-[8px]">{selectedIds.length}</span>
          )}
        </button>

        <div className="mx-1 h-4 w-px bg-zinc-800" />

        <button
          type="button"
          onClick={() => setZoom(zoom - 0.1)}
          className="rounded p-1.5 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
          title="Zoom out"
        >
          <ZoomOut className="h-3.5 w-3.5" />
        </button>
        <span className="w-8 text-center font-mono text-[10px] text-zinc-600">{Math.round(zoom * 100)}%</span>
        <button
          type="button"
          onClick={() => setZoom(zoom + 0.1)}
          className="rounded p-1.5 text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
          title="Zoom in"
        >
          <ZoomIn className="h-3.5 w-3.5" />
        </button>

        <div className="mx-1 h-4 w-px bg-zinc-800" />

        <button
          type="button"
          onClick={() => setShowInstall(true)}
          className="flex items-center gap-1 rounded px-2 py-1 text-[10px] text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
        >
          <Package className="h-3.5 w-3.5" />
          Providers
        </button>
        <button
          type="button"
          onClick={() => setShowIo(!showIo)}
          title="Variables, locals, outputs (root or inside module)"
          className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] ${
            showIo ? "bg-sky-950/50 text-sky-200" : "text-zinc-500 hover:bg-zinc-900 hover:text-sky-300"
          }`}
        >
          <ArrowLeftRight className="h-3.5 w-3.5" />
          I/O
        </button>
        <button
          type="button"
          onClick={() => setShowCode(!showCode)}
          className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] ${
            showCode ? "bg-zinc-900 text-zinc-200" : "text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
          }`}
        >
          <Code2 className="h-3.5 w-3.5" />
          Files
        </button>
        <button
          type="button"
          onClick={() => setShowRun(!showRun)}
          className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] ${
            showRun ? "bg-zinc-900 text-zinc-200" : "text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
          }`}
        >
          <Terminal className="h-3.5 w-3.5" />
          CLI
        </button>
        <button
          type="button"
          onClick={() => setShowChat(!showChat)}
          className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] ${
            showChat
              ? "bg-violet-950/60 text-violet-200"
              : "text-zinc-500 hover:bg-zinc-900 hover:text-violet-300"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" />
          Grok
        </button>
        <button
          type="button"
          onClick={() => nodes.length > 0 && confirm("Clear all resources?") && clearCanvas()}
          className="rounded p-1.5 text-zinc-600 hover:bg-zinc-900 hover:text-red-400"
          title="Clear canvas"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
