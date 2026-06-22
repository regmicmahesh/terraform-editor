"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useEditorStore } from "@/store/editor";
import { getReferencedNodeIds } from "@/lib/references";
import { moduleSourcePath } from "@/lib/modules";
import { X, Box, ArrowLeft, Layers } from "lucide-react";

const NODE_W = 180;
const NODE_H = 52;

const PROVIDER_COLORS: Record<string, string> = {
  aws: "#FF9900",
  local: "#6B7280",
  random: "#8B5CF6",
  azurerm: "#0078D4",
  google: "#4285F4",
  kubernetes: "#326CE5",
  helm: "#0F1689",
  docker: "#2496ED",
  null: "#71717A",
  tls: "#10B981",
  vault: "#FFEC6E",
  github: "#24292F",
  cloudflare: "#F38020",
  datadog: "#632CA6",
  time: "#14B8A6",
  archive: "#A855F7",
  http: "#F59E0B",
  external: "#64748B",
};

export function Canvas() {
  const allNodes = useEditorStore((s) => s.nodes);
  const modules = useEditorStore((s) => s.modules);
  const moduleInstances = useEditorStore((s) => s.moduleInstances);
  const providers = useEditorStore((s) => s.providers);
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const selectedIds = useEditorStore((s) => s.selectedIds);
  const selectedInstanceId = useEditorStore((s) => s.selectedInstanceId);
  const editingModuleId = useEditorStore((s) => s.editingModuleId);
  const addNode = useEditorStore((s) => s.addNode);
  const moveNode = useEditorStore((s) => s.moveNode);
  const moveInstance = useEditorStore((s) => s.moveInstance);
  const selectNode = useEditorStore((s) => s.selectNode);
  const selectInstance = useEditorStore((s) => s.selectInstance);
  const deleteNode = useEditorStore((s) => s.deleteNode);
  const deleteInstance = useEditorStore((s) => s.deleteInstance);
  const enterModule = useEditorStore((s) => s.enterModule);
  const ungroupModule = useEditorStore((s) => s.ungroupModule);
  const zoom = useEditorStore((s) => s.zoom);

  const nodes = useMemo(() => {
    if (editingModuleId) return allNodes.filter((n) => n.moduleDefId === editingModuleId);
    return allNodes.filter((n) => !n.moduleDefId);
  }, [allNodes, editingModuleId]);

  const editingMod = modules.find((m) => m.id === editingModuleId);

  const canvasRef = useRef<HTMLDivElement>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dragInstId, setDragInstId] = useState<string | null>(null);
  const dragOffset = useRef({ x: 0, y: 0 });

  const getProviderName = (providerId: string) =>
    providers.find((p) => p.id === providerId)?.name ?? "unknown";

  const onDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      const raw = e.dataTransfer.getData("application/terraform-resource");
      if (!raw || !canvasRef.current) return;
      try {
        const { resourceType, providerId } = JSON.parse(raw);
        const rect = canvasRef.current.getBoundingClientRect();
        const x = (e.clientX - rect.left) / zoom - 90;
        const y = (e.clientY - rect.top) / zoom - 28;
        addNode(resourceType, providerId, Math.max(8, x), Math.max(8, y));
      } catch {
        /* ignore */
      }
    },
    [addNode, zoom]
  );

  const onNodeMouseDown = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    selectNode(id, { multi: e.shiftKey });
    const node = allNodes.find((n) => n.id === id);
    if (!node || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    dragOffset.current = {
      x: e.clientX - rect.left - node.x * zoom,
      y: e.clientY - rect.top - node.y * zoom,
    };
    setDragId(id);
    setDragInstId(null);
  };

  const onInstMouseDown = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    selectInstance(id);
    const inst = moduleInstances.find((i) => i.id === id);
    if (!inst || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    dragOffset.current = {
      x: e.clientX - rect.left - inst.x * zoom,
      y: e.clientY - rect.top - inst.y * zoom,
    };
    setDragInstId(id);
    setDragId(null);
  };

  const onMouseMove = (e: React.MouseEvent) => {
    if (!canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (dragId) {
      const x = (e.clientX - rect.left - dragOffset.current.x) / zoom;
      const y = (e.clientY - rect.top - dragOffset.current.y) / zoom;
      moveNode(dragId, Math.max(0, x), Math.max(0, y));
    } else if (dragInstId) {
      const x = (e.clientX - rect.left - dragOffset.current.x) / zoom;
      const y = (e.clientY - rect.top - dragOffset.current.y) / zoom;
      moveInstance(dragInstId, Math.max(0, x), Math.max(0, y));
    }
  };

  const onMouseUp = () => {
    setDragId(null);
    setDragInstId(null);
  };

  const onCanvasClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget || (e.target as HTMLElement).dataset?.canvasBg === "true") {
      selectNode(null);
      selectInstance(null);
    }
  };

  const edges = useMemo(() => {
    const lines: { key: string; x1: number; y1: number; x2: number; y2: number }[] = [];
    const byId = new Map(nodes.map((n) => [n.id, n]));
    for (const node of nodes) {
      const refs = getReferencedNodeIds(node, nodes);
      for (const fromId of refs) {
        const from = byId.get(fromId);
        if (!from) continue;
        lines.push({
          key: `${fromId}->${node.id}`,
          x1: from.x + NODE_W / 2,
          y1: from.y + NODE_H / 2,
          x2: node.x + NODE_W / 2,
          y2: node.y + NODE_H / 2,
        });
      }
    }
    return lines;
  }, [nodes]);

  const showInstances = !editingModuleId;

  return (
    <div
      ref={canvasRef}
      className="relative flex-1 overflow-hidden bg-zinc-900"
      style={{
        backgroundImage: `radial-gradient(circle, #3f3f46 0.6px, transparent 0.6px)`,
        backgroundSize: `${20 * zoom}px ${20 * zoom}px`,
      }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      onMouseMove={onMouseMove}
      onMouseUp={onMouseUp}
      onMouseLeave={onMouseUp}
      onClick={onCanvasClick}
    >
      {/* Module breadcrumb */}
      {editingModuleId && editingMod && (
        <div className="absolute left-2 top-2 z-10 flex items-center gap-2 rounded border border-cyan-900/50 bg-zinc-950/95 px-2 py-1 shadow-lg">
          <button
            type="button"
            onClick={() => enterModule(null)}
            className="flex items-center gap-1 text-[10px] text-cyan-400 hover:text-cyan-300"
          >
            <ArrowLeft className="h-3 w-3" />
            Root
          </button>
          <span className="text-zinc-700">/</span>
          <span className="flex items-center gap-1 text-[10px] text-zinc-300">
            <Box className="h-3 w-3 text-cyan-500" />
            modules/{editingMod.name}
          </span>
          <span className="text-[9px] text-zinc-600">{nodes.length} resources inside</span>
        </div>
      )}

      {!editingModuleId && selectedIds.length >= 2 && (
        <div className="pointer-events-none absolute bottom-2 left-1/2 z-10 -translate-x-1/2 rounded bg-zinc-950/90 px-2 py-1 text-[9px] text-zinc-500">
          {selectedIds.length} selected — use toolbar <strong className="text-cyan-500">Group module</strong>
        </div>
      )}

      {nodes.length === 0 && moduleInstances.length === 0 && !editingModuleId && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="text-center">
            <p className="text-sm text-zinc-600">Drag resources here</p>
            <p className="mt-1 text-[11px] text-zinc-700">
              Shift+click select · Group into module from toolbar
            </p>
          </div>
        </div>
      )}

      {editingModuleId && nodes.length === 0 && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <p className="text-[11px] text-zinc-600">Drop resources into this module</p>
        </div>
      )}

      <div
        data-canvas-bg="true"
        className="absolute inset-0 origin-top-left"
        style={{ transform: `scale(${zoom})` }}
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            selectNode(null);
            selectInstance(null);
          }
        }}
      >
        {edges.length > 0 && (
          <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible">
            {edges.map((e) => (
              <line
                key={e.key}
                x1={e.x1}
                y1={e.y1}
                x2={e.x2}
                y2={e.y2}
                stroke="#6d28d9"
                strokeWidth={1.2}
                strokeOpacity={0.45}
                strokeDasharray="4 3"
              />
            ))}
          </svg>
        )}

        {/* Module instances (root only) */}
        {showInstances &&
          moduleInstances.map((inst) => {
            const mod = modules.find((m) => m.id === inst.moduleDefId);
            const selected = selectedInstanceId === inst.id;
            const resCount = mod
              ? allNodes.filter((n) => n.moduleDefId === mod.id).length
              : 0;
            return (
              <div
                key={inst.id}
                className={`absolute w-[200px] select-none rounded-md border bg-zinc-950 shadow-lg ${
                  selected
                    ? "border-cyan-500/70 ring-1 ring-cyan-500/30"
                    : "border-cyan-900/50 hover:border-cyan-700/60"
                }`}
                style={{
                  left: inst.x,
                  top: inst.y,
                  cursor: dragInstId === inst.id ? "grabbing" : "grab",
                }}
                onMouseDown={(e) => onInstMouseDown(e, inst.id)}
                onClick={(e) => e.stopPropagation()}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (mod) enterModule(mod.id);
                }}
              >
                <div className="flex items-center gap-1.5 rounded-t-md border-b border-cyan-900/40 bg-cyan-950/30 px-2 py-1">
                  <Box className="h-3 w-3 text-cyan-400" />
                  <span className="truncate text-[10px] font-medium text-cyan-200/90">module</span>
                  <button
                    type="button"
                    className="ml-auto rounded p-0.5 text-zinc-600 hover:bg-zinc-800 hover:text-zinc-300"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteInstance(inst.id);
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    title="Remove module instance (definition kept)"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </div>
                <div className="px-2 py-1.5">
                  <div className="truncate text-[11px] font-medium text-zinc-100">{inst.instanceName}</div>
                  <div className="truncate font-mono text-[9px] text-cyan-700/90">
                    {mod ? moduleSourcePath(mod) : "?"}
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-[8px] text-zinc-600">
                    <Layers className="h-2.5 w-2.5" />
                    {resCount} resources · double-click to edit inside
                  </div>
                </div>
                {selected && mod && (
                  <div className="flex gap-1 border-t border-zinc-800/80 px-2 py-1">
                    <button
                      type="button"
                      className="flex-1 rounded py-0.5 text-[9px] text-cyan-400 hover:bg-cyan-950/40"
                      onClick={(e) => {
                        e.stopPropagation();
                        enterModule(mod.id);
                      }}
                    >
                      Open
                    </button>
                    <button
                      type="button"
                      className="flex-1 rounded py-0.5 text-[9px] text-amber-500/80 hover:bg-amber-950/30"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (confirm(`Explode module "${mod.name}"? Resources return to root.`)) {
                          ungroupModule(mod.id);
                        }
                      }}
                    >
                      Explode
                    </button>
                  </div>
                )}
              </div>
            );
          })}

        {nodes.map((node) => {
          const pname = getProviderName(node.providerId);
          const color = PROVIDER_COLORS[pname] ?? "#71717A";
          const selected = selectedNodeId === node.id || selectedIds.includes(node.id);
          const countMeta =
            node.meta?.count !== undefined && node.meta.count !== "" && node.meta.count !== null
              ? String(node.meta.count)
              : null;
          const forEachMeta = node.meta?.forEach?.trim() ? "for_each" : null;
          return (
            <div
              key={node.id}
              className={`absolute w-[180px] select-none rounded-md border bg-zinc-950 shadow-lg transition-shadow ${
                selected
                  ? "border-zinc-400 shadow-zinc-800/80 ring-1 ring-zinc-500/40"
                  : "border-zinc-800 hover:border-zinc-700"
              }`}
              style={{ left: node.x, top: node.y, cursor: dragId === node.id ? "grabbing" : "grab" }}
              onMouseDown={(e) => onNodeMouseDown(e, node.id)}
              onClick={(e) => e.stopPropagation()}
            >
              <div
                className="flex items-center gap-1.5 rounded-t-md px-2 py-1"
                style={{ backgroundColor: `${color}18`, borderBottom: `1px solid ${color}33` }}
              >
                <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: color }} />
                <span className="truncate text-[10px] font-medium text-zinc-300">{pname}</span>
                {editingModuleId && (
                  <span className="rounded bg-cyan-950/60 px-1 py-px text-[8px] text-cyan-500">in mod</span>
                )}
                {countMeta && (
                  <span
                    className="rounded bg-violet-950/80 px-1 py-px font-mono text-[8px] text-violet-300"
                    title={`count = ${countMeta}`}
                  >
                    ×{countMeta.length > 8 ? "n" : countMeta}
                  </span>
                )}
                {forEachMeta && !countMeta && (
                  <span className="rounded bg-sky-950/80 px-1 py-px font-mono text-[8px] text-sky-400">
                    each
                  </span>
                )}
                <button
                  type="button"
                  className="ml-auto rounded p-0.5 text-zinc-600 hover:bg-zinc-800 hover:text-zinc-300"
                  onClick={(e) => {
                    e.stopPropagation();
                    deleteNode(node.id);
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </div>
              <div className="px-2 py-1.5">
                <div className="truncate text-[11px] font-medium text-zinc-100">{node.name}</div>
                <div className="truncate font-mono text-[9px] text-zinc-500">{node.resourceType}</div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
