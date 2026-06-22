"use client";

import { useMemo, useState } from "react";
import { useEditorStore } from "@/store/editor";
import { Search, ChevronDown, ChevronRight, Plus } from "lucide-react";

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

export function ResourcePalette() {
  const providers = useEditorStore((s) => s.providers);
  const setShowInstall = useEditorStore((s) => s.setShowInstall);
  const [query, setQuery] = useState("");
  const [openProviders, setOpenProviders] = useState<Record<string, boolean>>({});

  const installed = providers.filter((p) => p.installed);

  const filtered = useMemo(() => {
    const q = query.toLowerCase();
    return installed
      .map((p) => ({
        ...p,
        resources: p.resources.filter(
          (r) =>
            !q ||
            r.type.includes(q) ||
            r.label.toLowerCase().includes(q) ||
            r.category.toLowerCase().includes(q)
        ),
      }))
      .filter((p) => p.resources.length > 0 || !q);
  }, [installed, query]);

  const toggle = (id: string) =>
    setOpenProviders((prev) => ({ ...prev, [id]: !(prev[id] ?? true) }));

  const onDragStart = (e: React.DragEvent, resourceType: string, providerId: string) => {
    e.dataTransfer.setData(
      "application/terraform-resource",
      JSON.stringify({ resourceType, providerId })
    );
    e.dataTransfer.effectAllowed = "copy";
  };

  return (
    <aside className="flex h-full w-56 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950">
      <div className="border-b border-zinc-800 px-3 py-2.5">
        <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Resources
        </div>
        <div className="relative">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-zinc-600" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter…"
            className="w-full rounded border border-zinc-800 bg-zinc-900 py-1 pl-7 pr-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
          />
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-1">
        {filtered.map((provider) => {
          const isOpen = openProviders[provider.id] ?? true;
          const color = PROVIDER_COLORS[provider.name] ?? "#71717A";
          return (
            <div key={provider.id} className="mb-0.5">
              <button
                type="button"
                onClick={() => toggle(provider.id)}
                className="flex w-full items-center gap-1.5 px-3 py-1.5 text-left hover:bg-zinc-900"
              >
                {isOpen ? (
                  <ChevronDown className="h-3 w-3 text-zinc-600" />
                ) : (
                  <ChevronRight className="h-3 w-3 text-zinc-600" />
                )}
                <span
                  className="h-1.5 w-1.5 rounded-full"
                  style={{ backgroundColor: color }}
                />
                <span className="text-[11px] font-medium text-zinc-400">{provider.name}</span>
                <span className="ml-auto text-[10px] text-zinc-700">{provider.resources.length}</span>
              </button>
              {isOpen &&
                provider.resources.map((r) => (
                  <div
                    key={r.type}
                    draggable
                    onDragStart={(e) => onDragStart(e, r.type, provider.id)}
                    className="mx-2 mb-0.5 cursor-grab rounded border border-transparent px-2 py-1.5 active:cursor-grabbing hover:border-zinc-800 hover:bg-zinc-900"
                    title={r.description ?? r.type}
                  >
                    <div className="text-[11px] text-zinc-200">{r.label}</div>
                    <div className="truncate font-mono text-[9px] text-zinc-600">{r.type}</div>
                  </div>
                ))}
            </div>
          );
        })}
      </div>

      <div className="border-t border-zinc-800 p-2">
        <button
          type="button"
          onClick={() => setShowInstall(true)}
          className="flex w-full items-center justify-center gap-1.5 rounded border border-dashed border-zinc-700 py-1.5 text-[11px] text-zinc-400 transition hover:border-zinc-500 hover:text-zinc-200"
        >
          <Plus className="h-3 w-3" />
          Install provider
        </button>
      </div>
    </aside>
  );
}
