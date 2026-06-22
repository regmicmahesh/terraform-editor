"use client";

import { useEditorStore } from "@/store/editor";
import { RefPicker } from "./RefPicker";
import { getOutputsForType, buildRefAddress } from "@/lib/references";

export function Inspector() {
  const selectedNodeId = useEditorStore((s) => s.selectedNodeId);
  const selectedInstanceId = useEditorStore((s) => s.selectedInstanceId);
  const nodes = useEditorStore((s) => s.nodes);
  const modules = useEditorStore((s) => s.modules);
  const moduleInstances = useEditorStore((s) => s.moduleInstances);
  const providers = useEditorStore((s) => s.providers);
  const hclParseError = useEditorStore((s) => s.hclParseError);
  const updateNode = useEditorStore((s) => s.updateNode);
  const updateNodeArg = useEditorStore((s) => s.updateNodeArg);
  const updateNodeMeta = useEditorStore((s) => s.updateNodeMeta);
  const updateNodeLifecycle = useEditorStore((s) => s.updateNodeLifecycle);
  const updateNodeTimeouts = useEditorStore((s) => s.updateNodeTimeouts);
  const setNodeNestedBlocksHcl = useEditorStore((s) => s.setNodeNestedBlocksHcl);
  const deleteNode = useEditorStore((s) => s.deleteNode);
  const updateInstance = useEditorStore((s) => s.updateInstance);
  const updateInstanceInput = useEditorStore((s) => s.updateInstanceInput);
  const deleteInstance = useEditorStore((s) => s.deleteInstance);
  const enterModule = useEditorStore((s) => s.enterModule);
  const ungroupModule = useEditorStore((s) => s.ungroupModule);
  const editingModuleId = useEditorStore((s) => s.editingModuleId);
  const rootVariables = useEditorStore((s) => s.rootVariables);
  const rootLocals = useEditorStore((s) => s.rootLocals);

  const selected = selectedNodeId
    ? nodes.find((n) => n.id === selectedNodeId) ?? null
    : null;

  const selectedInst = selectedInstanceId
    ? moduleInstances.find((i) => i.id === selectedInstanceId) ?? null
    : null;
  const instMod = selectedInst
    ? modules.find((m) => m.id === selectedInst.moduleDefId)
    : null;

  // Module instance inspector
  if (!selected && selectedInst) {
    const vars = instMod?.variables ?? [];
    return (
      <aside
        className="flex h-full w-60 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="border-b border-zinc-800 px-3 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Module instance
          </div>
          <div className="mt-1 truncate text-xs font-medium text-cyan-200/90">
            module.{selectedInst.instanceName}
          </div>
          <div className="truncate font-mono text-[9px] text-zinc-600">
            source = ./modules/{instMod?.name ?? "?"}
          </div>
        </div>

        <div className="flex-1 space-y-3 overflow-y-auto p-3">
          <label className="block">
            <span className="mb-1 block text-[10px] text-zinc-500">Instance name</span>
            <input
              value={selectedInst.instanceName}
              onChange={(e) =>
                updateInstance(selectedInst.id, {
                  instanceName: e.target.value.replace(/[^a-zA-Z0-9_]/g, "_"),
                })
              }
              className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-[11px] text-zinc-200 focus:border-zinc-600 focus:outline-none"
            />
          </label>

          <div className="space-y-2">
            <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-600">
              Inputs
            </div>
            {vars.length === 0 && (
              <p className="text-[9px] text-zinc-700">
                No variables on this module yet. Open the module and add inputs in the I/O panel.
              </p>
            )}
            {vars.map((v) => (
              <label key={v.name} className="block">
                <span className="mb-1 flex items-center gap-1 text-[10px] text-zinc-500">
                  {v.name}
                  {v.type && <span className="font-mono text-[8px] text-zinc-700">{v.type}</span>}
                </span>
                <RefPicker
                  nodes={nodes.filter((n) => !n.moduleDefId)}
                  currentNodeId=""
                  argName={v.name}
                  value={String(selectedInst.inputs[v.name] ?? v.default ?? "")}
                  onChange={(val) => updateInstanceInput(selectedInst.id, v.name, val)}
                  placeholder={v.default !== undefined ? `default: ${v.default}` : "value or ref…"}
                />
                {v.description && (
                  <span className="mt-0.5 block text-[9px] text-zinc-700">{v.description}</span>
                )}
              </label>
            ))}
          </div>

          {instMod?.outputs && instMod.outputs.length > 0 && (
            <div className="border-t border-zinc-800/80 pt-3">
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
                Module outputs
              </div>
              <div className="space-y-0.5">
                {instMod.outputs.map((o) => {
                  const addr = `module.${selectedInst.instanceName}.${o.name}`;
                  return (
                    <button
                      key={o.name}
                      type="button"
                      title="Copy address"
                      onClick={() => navigator.clipboard.writeText(addr)}
                      className="flex w-full flex-col rounded px-1.5 py-1 text-left hover:bg-zinc-900"
                    >
                      <span className="font-mono text-[10px] text-violet-400/90">{addr}</span>
                      {o.description && (
                        <span className="truncate text-[9px] text-zinc-600">{o.description}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-1 border-t border-zinc-800 p-2">
          {instMod && (
            <button
              type="button"
              onClick={() => enterModule(instMod.id)}
              className="w-full rounded py-1 text-[11px] text-cyan-400/80 hover:bg-cyan-950/40"
            >
              Edit module internals
            </button>
          )}
          {instMod && (
            <button
              type="button"
              onClick={() => {
                if (confirm("Explode module back to root resources?")) ungroupModule(instMod.id);
              }}
              className="w-full rounded py-1 text-[11px] text-amber-400/70 hover:bg-amber-950/30"
            >
              Ungroup module
            </button>
          )}
          <button
            type="button"
            onClick={() => deleteInstance(selectedInst.id)}
            className="w-full rounded py-1 text-[11px] text-red-400/80 hover:bg-red-950/40 hover:text-red-300"
          >
            Remove instance
          </button>
        </div>
      </aside>
    );
  }

  if (!selected) {
    const editMod = editingModuleId ? modules.find((m) => m.id === editingModuleId) : null;
    const quickVars = editMod?.variables ?? rootVariables;
    const quickLocals = editMod?.locals ?? rootLocals;
    return (
      <aside className="flex h-full w-60 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950">
        <div className="border-b border-zinc-800 px-3 py-2.5">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
            Inspector
          </div>
        </div>
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-4">
          <p className="text-center text-[11px] text-zinc-600">
            Select a resource or module instance
          </p>
          {(quickVars.length > 0 || Object.keys(quickLocals).length > 0) && (
            <div className="space-y-2 rounded border border-zinc-800/60 bg-zinc-900/30 p-2">
              <div className="text-[9px] font-semibold uppercase text-zinc-600">Quick refs</div>
              {quickVars.slice(0, 6).map((v) => (
                <button
                  key={v.name}
                  type="button"
                  onClick={() => navigator.clipboard.writeText(`var.${v.name}`)}
                  className="block w-full truncate text-left font-mono text-[9px] text-sky-500/80 hover:text-sky-400"
                >
                  var.{v.name}
                </button>
              ))}
              {Object.keys(quickLocals)
                .slice(0, 6)
                .map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => navigator.clipboard.writeText(`local.${k}`)}
                    className="block w-full truncate text-left font-mono text-[9px] text-amber-500/80 hover:text-amber-400"
                  >
                    local.{k}
                  </button>
                ))}
            </div>
          )}
        </div>
      </aside>
    );
  }

  const provider = providers.find((p) => p.id === selected.providerId);
  const def = provider?.resources.find((r) => r.type === selected.resourceType);
  const outputs = getOutputsForType(selected.resourceType);
  const otherNodes = nodes.filter((n) => n.id !== selected.id);

  return (
    <aside
      className="flex h-full w-60 shrink-0 flex-col border-l border-zinc-800 bg-zinc-950"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="border-b border-zinc-800 px-3 py-2.5">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
          Inspector
        </div>
        <div className="mt-1 truncate text-xs font-medium text-zinc-200">
          {selected.kind === "data" ? "data · " : ""}
          {def?.label ?? selected.resourceType}
        </div>
        <div className="truncate font-mono text-[9px] text-zinc-600">
          {selected.kind === "data" ? "data" : "resource"} &quot;{selected.resourceType}&quot;
        </div>
        {hclParseError && (
          <p className="mt-1 text-[9px] text-amber-600/90">HCL has errors — fix main.tf to re-sync</p>
        )}
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3">
        <label className="block">
          <span className="mb-1 block text-[10px] text-zinc-500">Resource name</span>
          <input
            value={selected.name}
            onChange={(e) =>
              updateNode(selected.id, {
                name: e.target.value.replace(/[^a-zA-Z0-9_]/g, "_"),
              })
            }
            className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 font-mono text-[11px] text-zinc-200 focus:border-zinc-600 focus:outline-none"
          />
        </label>

        {/* Terraform meta-arguments */}
        <div className="space-y-2 rounded border border-zinc-800/80 bg-zinc-900/40 p-2">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-600">
            Meta
          </div>
          <label className="block">
            <span className="mb-1 flex items-center gap-1 text-[10px] text-zinc-500">
              count
              <span className="font-normal text-zinc-700">meta-arg</span>
            </span>
            <input
              type="text"
              inputMode="numeric"
              placeholder="e.g. 3 or length(var.azs)"
              value={
                selected.meta?.count === undefined || selected.meta?.count === null
                  ? ""
                  : String(selected.meta.count)
              }
              onChange={(e) => {
                const raw = e.target.value.trim();
                if (!raw) {
                  updateNodeMeta(selected.id, { count: "" });
                  return;
                }
                // Numeric literals stored as numbers; expressions as strings
                if (/^-?\d+$/.test(raw)) {
                  updateNodeMeta(selected.id, { count: Number(raw) });
                } else {
                  updateNodeMeta(selected.id, { count: raw });
                }
              }}
              className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-violet-200/90 placeholder:text-zinc-700 focus:border-violet-800 focus:outline-none"
            />
            {selected.meta?.count !== undefined && selected.meta.count !== "" && (
              <span className="mt-0.5 block text-[9px] text-zinc-600">
                Refs use index:{" "}
                <code className="text-violet-500/80">
                  {selected.resourceType}.{selected.name}[0].id
                </code>
                {" · "}
                splat:{" "}
                <code className="text-violet-500/80">
                  {selected.resourceType}.{selected.name}[*].id
                </code>
              </span>
            )}
          </label>
          <label className="block">
            <span className="mb-1 flex items-center gap-1 text-[10px] text-zinc-500">
              for_each
              <span className="font-normal text-zinc-700">optional</span>
            </span>
            <input
              type="text"
              placeholder='toset(["a","b"]) or var.map'
              value={selected.meta?.forEach ?? ""}
              onChange={(e) => updateNodeMeta(selected.id, { forEach: e.target.value })}
              className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[11px] text-zinc-200 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
            />
            <span className="mt-0.5 block text-[9px] text-zinc-700">
              Don&apos;t set both count and for_each (Terraform rejects it).
            </span>
          </label>
          <label className="block">
            <span className="mb-1 text-[10px] text-zinc-500">depends_on</span>
            <input
              type="text"
              placeholder="[aws_vpc.main, module.x]"
              value={selected.meta?.dependsOn ?? ""}
              onChange={(e) => updateNodeMeta(selected.id, { dependsOn: e.target.value })}
              className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[10px] text-zinc-200 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 text-[10px] text-zinc-500">provider</span>
            <input
              type="text"
              placeholder="aws.us_west"
              value={selected.meta?.provider ?? ""}
              onChange={(e) => updateNodeMeta(selected.id, { provider: e.target.value })}
              className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[10px] text-zinc-200 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
            />
          </label>
        </div>

        {/* lifecycle */}
        <div className="space-y-2 rounded border border-amber-900/30 bg-amber-950/10 p-2">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-amber-700/80">
            lifecycle
          </div>
          <label className="flex items-center gap-2 text-[10px] text-zinc-400">
            <input
              type="checkbox"
              checked={!!selected.meta?.lifecycle?.createBeforeDestroy}
              onChange={(e) =>
                updateNodeLifecycle(selected.id, { createBeforeDestroy: e.target.checked })
              }
              className="rounded border-zinc-700"
            />
            create_before_destroy
          </label>
          <label className="flex items-center gap-2 text-[10px] text-zinc-400">
            <input
              type="checkbox"
              checked={!!selected.meta?.lifecycle?.preventDestroy}
              onChange={(e) =>
                updateNodeLifecycle(selected.id, { preventDestroy: e.target.checked })
              }
              className="rounded border-zinc-700"
            />
            prevent_destroy
          </label>
          <label className="block">
            <span className="mb-1 text-[10px] text-zinc-500">ignore_changes</span>
            <input
              type="text"
              placeholder="[tags, ami] or all"
              value={selected.meta?.lifecycle?.ignoreChanges ?? ""}
              onChange={(e) => updateNodeLifecycle(selected.id, { ignoreChanges: e.target.value })}
              className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[10px] text-zinc-200 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 text-[10px] text-zinc-500">replace_triggered_by</span>
            <input
              type="text"
              placeholder="[null_resource.x.id]"
              value={selected.meta?.lifecycle?.replaceTriggeredBy ?? ""}
              onChange={(e) =>
                updateNodeLifecycle(selected.id, { replaceTriggeredBy: e.target.value })
              }
              className="w-full rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[10px] text-zinc-200 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
            />
          </label>
          <label className="block">
            <span className="mb-1 text-[10px] text-zinc-500">precondition / postcondition</span>
            <textarea
              rows={3}
              placeholder={'precondition {\n  condition     = var.x != ""\n  error_message = "x required"\n}'}
              value={selected.meta?.lifecycle?.extraHcl ?? ""}
              onChange={(e) => updateNodeLifecycle(selected.id, { extraHcl: e.target.value })}
              className="w-full resize-y rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[9px] leading-relaxed text-zinc-300 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
            />
          </label>
        </div>

        {/* timeouts */}
        <div className="space-y-2 rounded border border-zinc-800/80 bg-zinc-900/40 p-2">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-600">
            timeouts
          </div>
          {(["create", "update", "delete", "read"] as const).map((k) => (
            <label key={k} className="flex items-center gap-2">
              <span className="w-12 shrink-0 text-[9px] text-zinc-600">{k}</span>
              <input
                type="text"
                placeholder='"30m"'
                value={selected.meta?.timeouts?.[k] ?? ""}
                onChange={(e) => updateNodeTimeouts(selected.id, { [k]: e.target.value })}
                className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-950 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
              />
            </label>
          ))}
        </div>

        {def?.args.map((arg) => (
          <div key={arg.name} className="block">
            <span className="mb-1 flex items-center gap-1 text-[10px] text-zinc-500">
              {arg.name}
              {arg.required && <span className="text-amber-700">*</span>}
              {arg.sensitive && <span className="text-zinc-700">sensitive</span>}
            </span>
            {arg.type === "bool" ? (
              <select
                value={String(selected.args[arg.name] ?? arg.default ?? "false")}
                onChange={(e) => updateNodeArg(selected.id, arg.name, e.target.value === "true")}
                className="w-full rounded border border-zinc-800 bg-zinc-900 px-2 py-1 text-[11px] text-zinc-200 focus:border-zinc-600 focus:outline-none"
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : arg.type === "number" ? (
              <RefPicker
                nodes={nodes}
                currentNodeId={selected.id}
                argName={arg.name}
                value={String(selected.args[arg.name] ?? arg.default ?? "")}
                onChange={(v) => {
                  // Keep numeric literals as numbers; refs as strings
                  if (/^-?\d+(\.\d+)?$/.test(v.trim())) {
                    updateNodeArg(selected.id, arg.name, Number(v));
                  } else {
                    updateNodeArg(selected.id, arg.name, v);
                  }
                }}
                placeholder="number or ref…"
              />
            ) : (
              <RefPicker
                nodes={nodes}
                currentNodeId={selected.id}
                argName={arg.name}
                value={String(selected.args[arg.name] ?? "")}
                onChange={(v) => updateNodeArg(selected.id, arg.name, v)}
                asList={arg.type === "list"}
                sensitive={arg.sensitive}
                placeholder={
                  arg.type === "map"
                    ? '{ key = "val" }'
                    : arg.type === "list"
                      ? '["a"] or [ref]'
                      : ""
                }
              />
            )}
            {arg.description && (
              <span className="mt-0.5 block text-[9px] text-zinc-700">{arg.description}</span>
            )}
          </div>
        ))}

        {/* Preserved nested blocks + advanced HCL (dynamic, provisioner, connection, …) */}
        <div className="space-y-2 border-t border-zinc-800/80 pt-3">
          <div className="text-[9px] font-semibold uppercase tracking-wider text-zinc-600">
            Nested / advanced HCL
          </div>
          <p className="text-[9px] leading-snug text-zinc-700">
            dynamic, provisioner, connection, and other blocks are preserved from files. Edit extra
            blocks here or in the Files panel.
          </p>
          {(selected.nestedBlocks?.length ?? 0) > 0 && (
            <div className="max-h-24 overflow-y-auto rounded border border-zinc-800/60 bg-zinc-950/60 p-1.5 font-mono text-[8px] leading-relaxed text-emerald-700/90">
              {selected.nestedBlocks!.map((b, i) => (
                <div key={i} className="mb-1 whitespace-pre-wrap border-b border-zinc-900 pb-1 last:border-0">
                  {b.hcl}
                </div>
              ))}
            </div>
          )}
          <textarea
            rows={5}
            placeholder={'dynamic "tag" {\n  for_each = var.tags\n  content {\n    key = dynamic.tag.key\n  }\n}\n\nprovisioner "local-exec" {\n  command = "echo hi"\n}'}
            value={selected.extraBodyHcl ?? ""}
            onChange={(e) => setNodeNestedBlocksHcl(selected.id, e.target.value)}
            className="w-full resize-y rounded border border-zinc-800 bg-zinc-950 px-2 py-1 font-mono text-[9px] leading-relaxed text-zinc-300 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
          />
        </div>

        {/* This resource's outputs — copyable addresses for other nodes */}
        <div className="border-t border-zinc-800/80 pt-3">
          <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
            Outputs
          </div>
          <p className="mb-2 text-[9px] leading-relaxed text-zinc-700">
            Other resources can reference these via the{" "}
            <span className="text-violet-600">link</span> button on string fields.
          </p>
          <div className="space-y-0.5">
            {outputs.slice(0, 24).map((out) => {
              const addr = buildRefAddress(selected, out.name);
              return (
                <button
                  key={out.name}
                  type="button"
                  title="Copy address"
                  onClick={() => navigator.clipboard.writeText(addr)}
                  className="flex w-full items-center gap-1.5 rounded px-1.5 py-1 text-left hover:bg-zinc-900"
                >
                  <span className="font-mono text-[10px] text-violet-400/90">{out.name}</span>
                  <span className="truncate text-[9px] text-zinc-600">{out.label}</span>
                </button>
              );
            })}
            {outputs.length > 24 && (
              <p className="px-1.5 text-[9px] text-zinc-700">+{outputs.length - 24} more outputs</p>
            )}
          </div>
          {otherNodes.length === 0 && (
            <p className="mt-2 text-[9px] text-zinc-700">
              Add another resource to wire references between them.
            </p>
          )}
        </div>
      </div>

      <div className="border-t border-zinc-800 p-2">
        <button
          type="button"
          onClick={() => deleteNode(selected.id)}
          className="w-full rounded py-1 text-[11px] text-red-400/80 hover:bg-red-950/40 hover:text-red-300"
        >
          Delete resource
        </button>
      </div>
    </aside>
  );
}
