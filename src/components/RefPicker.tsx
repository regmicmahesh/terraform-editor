"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Link2, X, ChevronDown } from "lucide-react";
import type { CanvasNode } from "@/lib/types";
import {
  getRefOptions,
  getSuggestedRefs,
  isTerraformRef,
  type IoRefContext,
  type RefOption,
} from "@/lib/references";
import { useEditorStore } from "@/store/editor";

interface RefPickerProps {
  nodes: CanvasNode[];
  currentNodeId: string;
  argName: string;
  value: string;
  onChange: (value: string) => void;
  /** For list args, insert as single-element list ref */
  asList?: boolean;
  sensitive?: boolean;
  placeholder?: string;
  /** Override I/O context; defaults to active scope from store */
  io?: IoRefContext;
}

function formatListRef(address: string): string {
  return `[${address}]`;
}

function stripListBrackets(val: string): string {
  const t = val.trim();
  if (t.startsWith("[") && t.endsWith("]")) {
    const inner = t.slice(1, -1).trim();
    if (isTerraformRef(inner)) return inner;
  }
  return t;
}

export function RefPicker({
  nodes,
  currentNodeId,
  argName,
  value,
  onChange,
  asList = false,
  sensitive = false,
  placeholder = "",
  io: ioProp,
}: RefPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const panelRef = useRef<HTMLDivElement>(null);

  const editingModuleId = useEditorStore((s) => s.editingModuleId);
  const modules = useEditorStore((s) => s.modules);
  const moduleInstances = useEditorStore((s) => s.moduleInstances);
  const rootVariables = useEditorStore((s) => s.rootVariables);
  const rootLocals = useEditorStore((s) => s.rootLocals);

  const io: IoRefContext = useMemo(() => {
    if (ioProp) return ioProp;
    if (editingModuleId) {
      const m = modules.find((x) => x.id === editingModuleId);
      if (m) {
        return {
          variables: m.variables ?? [],
          locals: m.locals ?? {},
        };
      }
    }
    return {
      variables: rootVariables,
      locals: rootLocals,
      moduleInstances,
      modules,
    };
  }, [ioProp, editingModuleId, modules, moduleInstances, rootVariables, rootLocals]);

  const strVal = String(value ?? "");
  const isRef =
    isTerraformRef(strVal) ||
    (asList && isTerraformRef(stripListBrackets(strVal)));

  const suggestions = useMemo(
    () => getSuggestedRefs(nodes, currentNodeId, argName, io),
    [nodes, currentNodeId, argName, io]
  );

  const allOptions = useMemo(
    () => getRefOptions(nodes, currentNodeId, argName, io),
    [nodes, currentNodeId, argName, io]
  );

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return allOptions;
    return allOptions.filter(
      (o) =>
        o.address.toLowerCase().includes(q) ||
        o.resourceName.toLowerCase().includes(q) ||
        o.resourceType.toLowerCase().includes(q) ||
        o.outputLabel.toLowerCase().includes(q)
    );
  }, [allOptions, query]);

  // Group by resource for display
  const grouped = useMemo(() => {
    const map = new Map<string, RefOption[]>();
    for (const o of filtered) {
      const key = `${o.resourceType}.${o.resourceName}`;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(o);
    }
    return map;
  }, [filtered]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  const applyRef = (address: string) => {
    onChange(asList ? formatListRef(address) : address);
    setOpen(false);
    setQuery("");
  };

  const clearRef = () => {
    onChange("");
  };

  const otherCount = nodes.filter((n) => n.id !== currentNodeId).length;

  return (
    <div className="relative space-y-1" ref={panelRef}>
      <div className="flex gap-1">
        <input
          type={sensitive && !isRef ? "password" : "text"}
          value={strVal}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder || (otherCount ? "value or pick a ref…" : "value")}
          className={`min-w-0 flex-1 rounded border bg-zinc-900 px-2 py-1 font-mono text-[11px] focus:border-zinc-600 focus:outline-none ${
            isRef
              ? "border-violet-800/60 text-violet-300"
              : "border-zinc-800 text-zinc-200 placeholder:text-zinc-700"
          }`}
        />
        {isRef && (
          <button
            type="button"
            onClick={clearRef}
            title="Clear reference"
            className="shrink-0 rounded border border-zinc-800 p-1 text-zinc-600 hover:border-zinc-700 hover:text-zinc-300"
          >
            <X className="h-3 w-3" />
          </button>
        )}
        <button
          type="button"
          disabled={otherCount === 0}
          onClick={() => setOpen((v) => !v)}
          title={otherCount === 0 ? "Add more resources to reference" : "Reference another resource"}
          className={`shrink-0 rounded border p-1 ${
            open
              ? "border-violet-700 bg-violet-950/40 text-violet-300"
              : "border-zinc-800 text-zinc-500 hover:border-zinc-700 hover:text-zinc-300 disabled:opacity-30"
          }`}
        >
          <Link2 className="h-3 w-3" />
        </button>
      </div>

      {/* Quick suggestions */}
      {!open && suggestions.length > 0 && !isRef && (
        <div className="flex flex-wrap gap-1">
          {suggestions.map((s) => (
            <button
              key={s.address}
              type="button"
              onClick={() => applyRef(s.address)}
              className="max-w-full truncate rounded bg-violet-950/40 px-1.5 py-0.5 font-mono text-[9px] text-violet-400/90 hover:bg-violet-950/70 hover:text-violet-300"
              title={s.address}
            >
              {s.resourceName}.{s.output}
            </button>
          ))}
        </div>
      )}

      {isRef && (
        <div className="flex items-center gap-1 text-[9px] text-violet-500/80">
          <Link2 className="h-2.5 w-2.5" />
          <span className="truncate">Resource reference</span>
        </div>
      )}

      {open && (
        <div className="absolute left-0 right-0 top-full z-40 mt-1 max-h-52 overflow-hidden rounded border border-zinc-700 bg-zinc-950 shadow-xl">
          <div className="border-b border-zinc-800 px-2 py-1.5">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search resources / outputs…"
              className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[10px] text-zinc-200 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
            />
          </div>
          <div className="max-h-40 overflow-y-auto py-1">
            {filtered.length === 0 ? (
              <p className="px-2 py-3 text-center text-[10px] text-zinc-600">No matching outputs</p>
            ) : (
              [...grouped.entries()].map(([key, opts]) => (
                <div key={key} className="mb-1">
                  <div className="flex items-center gap-1 px-2 py-0.5">
                    <ChevronDown className="h-2.5 w-2.5 text-zinc-700" />
                    <span className="truncate font-mono text-[9px] text-zinc-500">{key}</span>
                  </div>
                  {opts.map((o) => (
                    <button
                      key={o.address}
                      type="button"
                      onClick={() => applyRef(o.address)}
                      className="flex w-full items-center gap-2 px-3 py-1 text-left hover:bg-zinc-900"
                    >
                      <span className="font-mono text-[10px] text-violet-400">{o.output}</span>
                      <span className="truncate text-[9px] text-zinc-600">{o.outputLabel}</span>
                      {o.score > 0 && (
                        <span className="ml-auto shrink-0 text-[8px] text-amber-700/80">match</span>
                      )}
                    </button>
                  ))}
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
}
