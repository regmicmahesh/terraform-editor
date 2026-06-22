"use client";

import { useMemo, useState } from "react";
import { Plus, Trash2, ChevronDown, ChevronRight, Variable, ArrowUpFromLine, Braces } from "lucide-react";
import { useEditorStore } from "@/store/editor";
import type { LocalsMap, OutputDef, VariableDef } from "@/lib/types";

const TYPE_OPTIONS = ["string", "number", "bool", "any", "list(string)", "map(string)"];

function SectionHeader({
  title,
  icon,
  count,
  open,
  onToggle,
  onAdd,
}: {
  title: string;
  icon: React.ReactNode;
  count: number;
  open: boolean;
  onToggle: () => void;
  onAdd: () => void;
}) {
  return (
    <div className="flex items-center gap-1 border-b border-zinc-800/80 px-2 py-1.5">
      <button
        type="button"
        onClick={onToggle}
        className="flex flex-1 items-center gap-1.5 text-left text-[10px] font-semibold uppercase tracking-wider text-zinc-500 hover:text-zinc-300"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {icon}
        {title}
        <span className="ml-1 rounded bg-zinc-800 px-1 font-mono text-[9px] text-zinc-600">{count}</span>
      </button>
      <button
        type="button"
        onClick={onAdd}
        title={`Add ${title.slice(0, -1)}`}
        className="rounded p-0.5 text-zinc-600 hover:bg-zinc-800 hover:text-emerald-400"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

function VariableRow({
  v,
  onUpdate,
  onRemove,
}: {
  v: VariableDef;
  onUpdate: (patch: Partial<VariableDef>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-1.5 rounded border border-zinc-800/60 bg-zinc-900/40 p-2">
      <div className="flex items-center gap-1">
        <input
          value={v.name}
          onChange={(e) => onUpdate({ name: e.target.value.replace(/[^a-zA-Z0-9_]/g, "_") })}
          className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-sky-300 focus:border-zinc-600 focus:outline-none"
          placeholder="name"
        />
        <select
          value={v.type ?? "string"}
          onChange={(e) => onUpdate({ type: e.target.value })}
          className="rounded border border-zinc-800 bg-zinc-950 px-1 py-0.5 text-[9px] text-zinc-400 focus:outline-none"
        >
          {TYPE_OPTIONS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={onRemove}
          className="shrink-0 rounded p-0.5 text-zinc-700 hover:bg-red-950/50 hover:text-red-400"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
      <input
        value={v.description ?? ""}
        onChange={(e) => onUpdate({ description: e.target.value })}
        placeholder="description"
        className="w-full rounded border border-zinc-800/80 bg-zinc-950/50 px-1.5 py-0.5 text-[10px] text-zinc-400 focus:border-zinc-600 focus:outline-none"
      />
      <div className="flex items-center gap-1">
        <span className="shrink-0 text-[9px] text-zinc-600">default</span>
        <input
          value={v.default === undefined || v.default === null ? "" : String(v.default)}
          onChange={(e) => onUpdate({ default: e.target.value })}
          placeholder={'"string" or expr'}
          title='Use "hello" for a string, hello for an identifier/expression'
          className="min-w-0 flex-1 rounded border border-zinc-800/80 bg-zinc-950/50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-300 focus:border-zinc-600 focus:outline-none"
        />
        <label className="flex shrink-0 items-center gap-0.5 text-[9px] text-zinc-600">
          <input
            type="checkbox"
            checked={!!v.sensitive}
            onChange={(e) => onUpdate({ sensitive: e.target.checked })}
            className="rounded border-zinc-700"
          />
          sens
        </label>
      </div>
    </div>
  );
}

function OutputRow({
  o,
  onUpdate,
  onRemove,
}: {
  o: OutputDef;
  onUpdate: (patch: Partial<OutputDef>) => void;
  onRemove: () => void;
}) {
  return (
    <div className="space-y-1.5 rounded border border-zinc-800/60 bg-zinc-900/40 p-2">
      <div className="flex items-center gap-1">
        <input
          value={o.name}
          onChange={(e) => onUpdate({ name: e.target.value.replace(/[^a-zA-Z0-9_]/g, "_") })}
          className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-violet-300 focus:border-zinc-600 focus:outline-none"
          placeholder="name"
        />
        <button
          type="button"
          onClick={onRemove}
          className="shrink-0 rounded p-0.5 text-zinc-700 hover:bg-red-950/50 hover:text-red-400"
        >
          <Trash2 className="h-3 w-3" />
        </button>
      </div>
      <input
        value={o.value}
        onChange={(e) => onUpdate({ value: e.target.value })}
        placeholder="aws_vpc.main.id  |  var.x  |  local.y"
        className="w-full rounded border border-zinc-800/80 bg-zinc-950/50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 focus:border-zinc-600 focus:outline-none"
      />
      <input
        value={o.description ?? ""}
        onChange={(e) => onUpdate({ description: e.target.value })}
        placeholder="description"
        className="w-full rounded border border-zinc-800/80 bg-zinc-950/50 px-1.5 py-0.5 text-[10px] text-zinc-400 focus:border-zinc-600 focus:outline-none"
      />
    </div>
  );
}

function LocalRow({
  name,
  value,
  onRename,
  onValue,
  onRemove,
}: {
  name: string;
  value: string | number | boolean;
  onRename: (newName: string) => void;
  onValue: (v: string) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex items-start gap-1 rounded border border-zinc-800/60 bg-zinc-900/40 p-2">
      <div className="min-w-0 flex-1 space-y-1">
        <input
          value={name}
          onChange={(e) => onRename(e.target.value.replace(/[^a-zA-Z0-9_]/g, "_"))}
          className="w-full rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-amber-300/90 focus:border-zinc-600 focus:outline-none"
          placeholder="key"
        />
        <input
          value={String(value ?? "")}
          onChange={(e) => onValue(e.target.value)}
          placeholder={'"string" or unquoted expr'}
          title='Type "hello" for a string literal, hello for a bare identifier (they are not the same in Terraform)'
          className="w-full rounded border border-zinc-800/80 bg-zinc-950/50 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 focus:border-zinc-600 focus:outline-none"
        />
      </div>
      <button
        type="button"
        onClick={onRemove}
        className="shrink-0 rounded p-0.5 text-zinc-700 hover:bg-red-950/50 hover:text-red-400"
      >
        <Trash2 className="h-3 w-3" />
      </button>
    </div>
  );
}

export function IoPanel() {
  const showIo = useEditorStore((s) => s.showIo);
  const editingModuleId = useEditorStore((s) => s.editingModuleId);
  const modules = useEditorStore((s) => s.modules);
  const rootVariables = useEditorStore((s) => s.rootVariables);
  const rootOutputs = useEditorStore((s) => s.rootOutputs);
  const rootLocals = useEditorStore((s) => s.rootLocals);

  // Derive scope in render — never call getActiveIoScope() inside a zustand selector
  // (it returns a new object every time → infinite loop with getServerSnapshot)
  const scope = useMemo(() => {
    if (editingModuleId) {
      const m = modules.find((x) => x.id === editingModuleId);
      if (m) {
        return {
          kind: "module" as const,
          moduleDefId: m.id,
          variables: m.variables ?? [],
          outputs: m.outputs ?? [],
          locals: (m.locals ?? {}) as LocalsMap,
        };
      }
    }
    return {
      kind: "root" as const,
      variables: rootVariables,
      outputs: rootOutputs,
      locals: rootLocals,
    };
  }, [editingModuleId, modules, rootVariables, rootOutputs, rootLocals]);

  const addRootVariable = useEditorStore((s) => s.addRootVariable);
  const updateRootVariable = useEditorStore((s) => s.updateRootVariable);
  const removeRootVariable = useEditorStore((s) => s.removeRootVariable);
  const addRootOutput = useEditorStore((s) => s.addRootOutput);
  const updateRootOutput = useEditorStore((s) => s.updateRootOutput);
  const removeRootOutput = useEditorStore((s) => s.removeRootOutput);
  const setRootLocal = useEditorStore((s) => s.setRootLocal);
  const removeRootLocal = useEditorStore((s) => s.removeRootLocal);
  const renameRootLocal = useEditorStore((s) => s.renameRootLocal);

  const addModuleVariable = useEditorStore((s) => s.addModuleVariable);
  const updateModuleVariable = useEditorStore((s) => s.updateModuleVariable);
  const removeModuleVariable = useEditorStore((s) => s.removeModuleVariable);
  const addModuleOutput = useEditorStore((s) => s.addModuleOutput);
  const updateModuleOutput = useEditorStore((s) => s.updateModuleOutput);
  const removeModuleOutput = useEditorStore((s) => s.removeModuleOutput);
  const setModuleLocal = useEditorStore((s) => s.setModuleLocal);
  const removeModuleLocal = useEditorStore((s) => s.removeModuleLocal);
  const renameModuleLocal = useEditorStore((s) => s.renameModuleLocal);

  const [openVars, setOpenVars] = useState(true);
  const [openLocals, setOpenLocals] = useState(true);
  const [openOuts, setOpenOuts] = useState(true);

  if (!showIo) return null;

  const mod = editingModuleId ? modules.find((m) => m.id === editingModuleId) : null;
  const scopeLabel = scope.kind === "module" ? `module.${mod?.name ?? "?"}` : "root";

  const mid = scope.moduleDefId;

  const addVar = () => {
    if (mid) addModuleVariable(mid);
    else addRootVariable();
  };
  const updVar = (name: string, patch: Partial<VariableDef>) => {
    if (mid) updateModuleVariable(mid, name, patch);
    else updateRootVariable(name, patch);
  };
  const delVar = (name: string) => {
    if (mid) removeModuleVariable(mid, name);
    else removeRootVariable(name);
  };

  const addOut = () => {
    if (mid) addModuleOutput(mid);
    else addRootOutput();
  };
  const updOut = (name: string, patch: Partial<OutputDef>) => {
    if (mid) updateModuleOutput(mid, name, patch);
    else updateRootOutput(name, patch);
  };
  const delOut = (name: string) => {
    if (mid) removeModuleOutput(mid, name);
    else removeRootOutput(name);
  };

  const addLocal = () => {
    const keys = Object.keys(scope.locals);
    let n = "name";
    let i = 1;
    while (keys.includes(n)) n = `name_${++i}`;
    if (mid) setModuleLocal(mid, n, "");
    else setRootLocal(n, "");
  };
  const setLocal = (key: string, val: string) => {
    if (mid) setModuleLocal(mid, key, val);
    else setRootLocal(key, val);
  };
  const renLocal = (oldK: string, newK: string) => {
    if (!newK || newK === oldK) return;
    if (mid) renameModuleLocal(mid, oldK, newK);
    else renameRootLocal(oldK, newK);
  };
  const delLocal = (key: string) => {
    if (mid) removeModuleLocal(mid, key);
    else removeRootLocal(key);
  };

  const localEntries = Object.entries(scope.locals);

  return (
    <aside
      className="flex h-full w-56 shrink-0 flex-col border-r border-zinc-800 bg-zinc-950"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="border-b border-zinc-800 px-3 py-2.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Inputs / Outputs
        </div>
        <div className="mt-0.5 truncate font-mono text-[9px] text-zinc-600">{scopeLabel}</div>
        <p className="mt-1 text-[9px] leading-snug text-zinc-700">
          {scope.kind === "module"
            ? "Module variables become instance inputs; outputs via module.name.out"
            : "Root variables, locals, and outputs in main.tf"}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Variables / Inputs */}
        <SectionHeader
          title="Inputs"
          icon={<Variable className="h-3 w-3 text-sky-600" />}
          count={scope.variables.length}
          open={openVars}
          onToggle={() => setOpenVars(!openVars)}
          onAdd={addVar}
        />
        {openVars && (
          <div className="space-y-1.5 p-2">
            {scope.variables.length === 0 && (
              <p className="px-1 text-[9px] text-zinc-700">No variables — + adds variable &quot;…&quot; {}</p>
            )}
            {scope.variables.map((v) => (
              <VariableRow
                key={v.name}
                v={v}
                onUpdate={(p) => updVar(v.name, p)}
                onRemove={() => delVar(v.name)}
              />
            ))}
          </div>
        )}

        {/* Locals */}
        <SectionHeader
          title="Locals"
          icon={<Braces className="h-3 w-3 text-amber-700" />}
          count={localEntries.length}
          open={openLocals}
          onToggle={() => setOpenLocals(!openLocals)}
          onAdd={addLocal}
        />
        {openLocals && (
          <div className="space-y-1.5 p-2">
            {localEntries.length === 0 && (
              <p className="px-1 text-[9px] text-zinc-700">No locals — reference as local.key</p>
            )}
            {localEntries.map(([k, val]) => (
              <LocalRow
                key={k}
                name={k}
                value={val}
                onRename={(nk) => renLocal(k, nk)}
                onValue={(v) => setLocal(k, v)}
                onRemove={() => delLocal(k)}
              />
            ))}
          </div>
        )}

        {/* Outputs */}
        <SectionHeader
          title="Outputs"
          icon={<ArrowUpFromLine className="h-3 w-3 text-violet-600" />}
          count={scope.outputs.length}
          open={openOuts}
          onToggle={() => setOpenOuts(!openOuts)}
          onAdd={addOut}
        />
        {openOuts && (
          <div className="space-y-1.5 p-2">
            {scope.outputs.length === 0 && (
              <p className="px-1 text-[9px] text-zinc-700">No outputs — expose values from this scope</p>
            )}
            {scope.outputs.map((o) => (
              <OutputRow
                key={o.name}
                o={o}
                onUpdate={(p) => updOut(o.name, p)}
                onRemove={() => delOut(o.name)}
              />
            ))}
          </div>
        )}
      </div>
    </aside>
  );
}
