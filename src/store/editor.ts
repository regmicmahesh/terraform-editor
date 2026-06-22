"use client";

import { create } from "zustand";
import { v4 as uuid } from "uuid";
import type {
  CanvasNode,
  LocalsMap,
  ModuleDefinition,
  ModuleInstance,
  OutputDef,
  ProviderDef,
  VariableDef,
} from "@/lib/types";
import { suggestResourceName } from "@/lib/hcl";
import {
  parseHcl,
  mergeParsedToNodes,
  parseModuleCalls,
  mergeParsedToModuleInstances,
} from "@/lib/hcl-parse";
import { parseIoFromHcl, uniqueIoName } from "@/lib/hcl-io";
import { setSchemaOutputsFromProviders } from "@/lib/references";
import {
  extractToModule,
  explodeModule,
  getRootNodes,
} from "@/lib/modules";
import {
  ROOT_MAIN,
  addFileToMap,
  deleteFileFromMap,
  filesToLegacyHcl,
  generateProjectFiles,
  isRootTfPath,
  legacyHclToFiles,
  mergePreservingCustom,
  moduleHclBundle,
  moduleNameFromPath,
  rootHclBundle,
  type ProjectFiles,
} from "@/lib/project-files";

/** Who last drove the model — prevents feedback loops */
export type SyncOrigin = "canvas" | "code" | "init";

interface EditorStore {
  nodes: CanvasNode[];
  modules: ModuleDefinition[];
  moduleInstances: ModuleInstance[];
  /** Root main.tf variables / outputs / locals */
  rootVariables: VariableDef[];
  rootOutputs: OutputDef[];
  rootLocals: LocalsMap;
  selectedNodeId: string | null;
  /** Multi-select for grouping into modules (Shift+click) */
  selectedIds: string[];
  selectedInstanceId: string | null;
  /** When set, canvas shows inside this module's resources */
  editingModuleId: string | null;
  providers: ProviderDef[];
  providersLoaded: boolean;
  providersLoading: boolean;
  providersError: string | null;
  terraformVersion: string | null;
  showCode: boolean;
  showInstall: boolean;
  showRun: boolean;
  showChat: boolean;
  showIo: boolean;
  zoom: number;

  /** Virtual project: path → .tf contents (main.tf, modules/foo/main.tf, …) */
  files: ProjectFiles;
  /** Currently open file in the code panel */
  openFilePath: string;
  /** @deprecated derived from files[main.tf] / legacy — prefer files */
  hclText: string;
  hclParseError: string | null;
  hclParseWarnings: string[];
  _syncLock: boolean;

  setProviders: (p: ProviderDef[]) => void;
  setProvidersLoaded: (v: boolean) => void;
  setProvidersLoading: (v: boolean) => void;
  setProvidersError: (e: string | null) => void;
  setTerraformVersion: (v: string | null) => void;
  setShowCode: (v: boolean) => void;
  setShowInstall: (v: boolean) => void;
  setShowRun: (v: boolean) => void;
  setShowChat: (v: boolean) => void;
  setShowIo: (v: boolean) => void;
  setZoom: (z: number) => void;

  addNode: (resourceType: string, providerId: string, x: number, y: number) => void;
  updateNode: (id: string, patch: Partial<CanvasNode>) => void;
  updateNodeArg: (id: string, key: string, value: string | number | boolean) => void;
  updateNodeMeta: (id: string, meta: Partial<NonNullable<CanvasNode["meta"]>>) => void;
  updateNodeLifecycle: (
    id: string,
    life: Partial<NonNullable<NonNullable<CanvasNode["meta"]>["lifecycle"]>>
  ) => void;
  updateNodeTimeouts: (
    id: string,
    t: Partial<NonNullable<NonNullable<CanvasNode["meta"]>["timeouts"]>>
  ) => void;
  setNodeNestedBlocksHcl: (id: string, hcl: string) => void;
  moveNode: (id: string, x: number, y: number) => void;
  selectNode: (id: string | null, opts?: { multi?: boolean }) => void;
  selectInstance: (id: string | null) => void;
  deleteNode: (id: string) => void;
  clearCanvas: () => void;

  groupSelectionIntoModule: (name?: string) => boolean;
  ungroupModule: (moduleDefId: string) => void;
  enterModule: (moduleDefId: string | null) => void;
  moveInstance: (id: string, x: number, y: number) => void;
  updateInstance: (id: string, patch: Partial<ModuleInstance>) => void;
  updateInstanceInput: (id: string, key: string, value: string | number | boolean) => void;
  deleteInstance: (id: string) => void;
  updateModule: (id: string, patch: Partial<ModuleDefinition>) => void;

  // Root I/O
  addRootVariable: (partial?: Partial<VariableDef>) => void;
  updateRootVariable: (name: string, patch: Partial<VariableDef>) => void;
  removeRootVariable: (name: string) => void;
  addRootOutput: (partial?: Partial<OutputDef>) => void;
  updateRootOutput: (name: string, patch: Partial<OutputDef>) => void;
  removeRootOutput: (name: string) => void;
  setRootLocal: (key: string, value: string | number | boolean) => void;
  removeRootLocal: (key: string) => void;
  renameRootLocal: (oldKey: string, newKey: string) => void;

  // Module I/O (when editing a module definition)
  addModuleVariable: (moduleDefId: string, partial?: Partial<VariableDef>) => void;
  updateModuleVariable: (moduleDefId: string, name: string, patch: Partial<VariableDef>) => void;
  removeModuleVariable: (moduleDefId: string, name: string) => void;
  addModuleOutput: (moduleDefId: string, partial?: Partial<OutputDef>) => void;
  updateModuleOutput: (moduleDefId: string, name: string, patch: Partial<OutputDef>) => void;
  removeModuleOutput: (moduleDefId: string, name: string) => void;
  setModuleLocal: (moduleDefId: string, key: string, value: string | number | boolean) => void;
  removeModuleLocal: (moduleDefId: string, key: string) => void;
  renameModuleLocal: (moduleDefId: string, oldKey: string, newKey: string) => void;

  pushHclFromCanvas: () => void;
  pushFilesFromCanvas: () => void;
  applyHclFromCode: (hcl: string) => void;
  applyOpenFileToDiagram: (path: string, content: string) => void;
  setHclText: (hcl: string) => void;
  setFileContent: (path: string, content: string, opts?: { skipDiagramSync?: boolean }) => void;
  openFile: (path: string) => void;
  addProjectFile: (path: string, content?: string) => void;
  removeProjectFile: (path: string) => void;

  getHcl: () => string;
  getProjectFiles: () => ProjectFiles;
  getSelectedNode: () => CanvasNode | null;
  getResourceDef: (node: CanvasNode) => { label: string; args: ProviderDef["resources"][0]["args"] } | null;
  getVisibleNodes: () => CanvasNode[];
  /** Active scope for IoPanel: root or module being edited */
  getActiveIoScope: () => {
    kind: "root" | "module";
    moduleDefId?: string;
    variables: VariableDef[];
    outputs: OutputDef[];
    locals: LocalsMap;
  };
}

function regenFiles(
  nodes: CanvasNode[],
  providers: ProviderDef[],
  modules: ModuleDefinition[],
  instances: ModuleInstance[],
  rootVariables: VariableDef[],
  rootOutputs: OutputDef[],
  rootLocals: LocalsMap,
  previous?: ProjectFiles
): ProjectFiles {
  const generated = generateProjectFiles(nodes, providers, modules, instances, {
    rootVariables,
    rootOutputs,
    rootLocals,
  });
  if (!previous) return generated;
  return mergePreservingCustom(generated, previous, modules, {
    rootVariables,
    rootOutputs,
    rootLocals,
  });
}

function commitHcl(
  set: (p: Partial<EditorStore>) => void,
  get: () => EditorStore,
  patch: Partial<EditorStore>
) {
  const state = { ...get(), ...patch };
  const files = regenFiles(
    state.nodes ?? get().nodes,
    state.providers ?? get().providers,
    state.modules ?? get().modules,
    state.moduleInstances ?? get().moduleInstances,
    state.rootVariables ?? get().rootVariables,
    state.rootOutputs ?? get().rootOutputs,
    state.rootLocals ?? get().rootLocals,
    get().files
  );
  const hclText = files[ROOT_MAIN] ?? "";
  const openFilePath = state.openFilePath ?? get().openFilePath;
  const nextOpen = files[openFilePath] !== undefined ? openFilePath : ROOT_MAIN;
  set({ ...patch, files, hclText, openFilePath: nextOpen, hclParseError: null });
}

function patchModule(
  modules: ModuleDefinition[],
  moduleDefId: string,
  fn: (m: ModuleDefinition) => ModuleDefinition
): ModuleDefinition[] {
  return modules.map((m) => (m.id === moduleDefId ? fn(m) : m));
}

export const useEditorStore = create<EditorStore>((set, get) => ({
  nodes: [],
  modules: [],
  moduleInstances: [],
  rootVariables: [],
  rootOutputs: [],
  rootLocals: {},
  selectedNodeId: null,
  selectedIds: [],
  selectedInstanceId: null,
  editingModuleId: null,
  providers: [],
  providersLoaded: false,
  providersLoading: true,
  providersError: null,
  terraformVersion: null,
  showCode: true,
  showInstall: false,
  showRun: true,
  showChat: false,
  showIo: true,
  zoom: 1,
  files: { [ROOT_MAIN]: "" },
  openFilePath: ROOT_MAIN,
  hclText: "",
  hclParseError: null,
  hclParseWarnings: [],
  _syncLock: false,

  setProviders: (providers) => {
    setSchemaOutputsFromProviders(providers);
    const s = get();
    const shouldRegen =
      s.nodes.length > 0 ||
      s.modules.length > 0 ||
      s.rootVariables.length > 0 ||
      !Object.values(s.files).some((f) => f.trim());
    if (shouldRegen) {
      const files = regenFiles(
        s.nodes,
        providers,
        s.modules,
        s.moduleInstances,
        s.rootVariables,
        s.rootOutputs,
        s.rootLocals,
        s.files
      );
      set({ providers, files, hclText: files[ROOT_MAIN] ?? "" });
    } else {
      set({ providers });
    }
  },
  setProvidersLoaded: (providersLoaded) => set({ providersLoaded }),
  setProvidersLoading: (providersLoading) => set({ providersLoading }),
  setProvidersError: (providersError) => set({ providersError }),
  setTerraformVersion: (terraformVersion) => set({ terraformVersion }),
  setShowCode: (showCode) => set({ showCode }),
  setShowInstall: (showInstall) => set({ showInstall }),
  setShowRun: (showRun) => set({ showRun }),
  setShowChat: (showChat) => set({ showChat }),
  setShowIo: (showIo) => set({ showIo }),
  setZoom: (zoom) => set({ zoom: Math.min(2, Math.max(0.4, zoom)) }),

  addNode: (resourceType, providerId, x, y) => {
    const { nodes, providers, modules, editingModuleId } = get();
    const provider = providers.find((p) => p.id === providerId || p.source === providerId);
    const def = provider?.resources.find((r) => r.type === resourceType);
    const args: Record<string, string | number | boolean> = {};
    if (def) {
      for (const a of def.args) {
        if (a.default !== undefined) args[a.name] = a.default;
      }
    }
    const node: CanvasNode = {
      id: uuid(),
      resourceType,
      providerId,
      name: suggestResourceName(resourceType, nodes),
      x,
      y,
      args,
      moduleDefId: editingModuleId ?? undefined,
    };
    let nextModules = modules;
    if (editingModuleId) {
      nextModules = modules.map((m) =>
        m.id === editingModuleId ? { ...m, resourceIds: [...m.resourceIds, node.id] } : m
      );
    }
    const nextNodes = [...nodes, node];
    commitHcl(set, get, {
      nodes: nextNodes,
      modules: nextModules,
      selectedNodeId: node.id,
      selectedIds: [node.id],
      selectedInstanceId: null,
    });
  },

  updateNode: (id, patch) => {
    const { nodes, _syncLock } = get();
    const nextNodes = nodes.map((n) => (n.id === id ? { ...n, ...patch } : n));
    if (_syncLock) {
      set({ nodes: nextNodes });
      return;
    }
    commitHcl(set, get, { nodes: nextNodes });
  },

  updateNodeArg: (id, key, value) => {
    const { nodes, _syncLock } = get();
    const nextNodes = nodes.map((n) =>
      n.id === id ? { ...n, args: { ...n.args, [key]: value } } : n
    );
    if (_syncLock) {
      set({ nodes: nextNodes });
      return;
    }
    commitHcl(set, get, { nodes: nextNodes });
  },

  updateNodeMeta: (id, metaPatch) => {
    const { nodes, _syncLock } = get();
    const nextNodes = nodes.map((n) => {
      if (n.id !== id) return n;
      const meta = { ...n.meta, ...metaPatch };
      if (meta.count === "" || meta.count === undefined) delete meta.count;
      if (!meta.forEach || !String(meta.forEach).trim()) delete meta.forEach;
      if (!meta.dependsOn || !String(meta.dependsOn).trim()) delete meta.dependsOn;
      if (!meta.provider || !String(meta.provider).trim()) delete meta.provider;
      const hasMeta =
        meta.count !== undefined ||
        meta.forEach ||
        meta.dependsOn ||
        meta.provider ||
        meta.lifecycle ||
        meta.timeouts;
      return { ...n, meta: hasMeta ? meta : undefined };
    });
    if (_syncLock) {
      set({ nodes: nextNodes });
      return;
    }
    commitHcl(set, get, { nodes: nextNodes });
  },

  updateNodeLifecycle: (id, lifePatch) => {
    const node = get().nodes.find((n) => n.id === id);
    if (!node) return;
    const lifecycle = { ...node.meta?.lifecycle, ...lifePatch };
    // drop empty lifecycle
    const empty =
      !lifecycle.createBeforeDestroy &&
      !lifecycle.preventDestroy &&
      !lifecycle.ignoreChanges?.trim() &&
      !lifecycle.replaceTriggeredBy?.trim() &&
      !lifecycle.extraHcl?.trim();
    get().updateNodeMeta(id, { lifecycle: empty ? undefined : lifecycle } as Partial<
      NonNullable<CanvasNode["meta"]>
    >);
    if (empty) {
      const { nodes } = get();
      const nextNodes = nodes.map((n) => {
        if (n.id !== id || !n.meta) return n;
        const meta = { ...n.meta };
        delete meta.lifecycle;
        const hasMeta =
          meta.count !== undefined || meta.forEach || meta.dependsOn || meta.provider || meta.timeouts;
        return { ...n, meta: hasMeta ? meta : undefined };
      });
      commitHcl(set, get, { nodes: nextNodes });
    }
  },

  updateNodeTimeouts: (id, tPatch) => {
    const node = get().nodes.find((n) => n.id === id);
    if (!node) return;
    const timeouts = { ...node.meta?.timeouts, ...tPatch };
    const empty =
      !timeouts.create?.trim() &&
      !timeouts.update?.trim() &&
      !timeouts.delete?.trim() &&
      !timeouts.read?.trim() &&
      !timeouts.extraHcl?.trim();
    if (empty) {
      const nextNodes = get().nodes.map((n) => {
        if (n.id !== id || !n.meta) return n;
        const meta = { ...n.meta };
        delete meta.timeouts;
        const hasMeta =
          meta.count !== undefined ||
          meta.forEach ||
          meta.dependsOn ||
          meta.provider ||
          meta.lifecycle;
        return { ...n, meta: hasMeta ? meta : undefined };
      });
      commitHcl(set, get, { nodes: nextNodes });
      return;
    }
    get().updateNodeMeta(id, { timeouts });
  },

  setNodeNestedBlocksHcl: (id, hcl) => {
    // Additional HCL inside the resource (dynamic, provisioner, connection, …)
    const trimmed = hcl.trim();
    const nextNodes = get().nodes.map((n) =>
      n.id === id ? { ...n, extraBodyHcl: trimmed || undefined } : n
    );
    commitHcl(set, get, { nodes: nextNodes });
  },

  moveNode: (id, x, y) =>
    set({ nodes: get().nodes.map((n) => (n.id === id ? { ...n, x, y } : n)) }),

  moveInstance: (id, x, y) =>
    set({
      moduleInstances: get().moduleInstances.map((i) => (i.id === id ? { ...i, x, y } : i)),
    }),

  updateInstance: (id, patch) => {
    const next = get().moduleInstances.map((i) => (i.id === id ? { ...i, ...patch } : i));
    commitHcl(set, get, { moduleInstances: next });
  },

  updateInstanceInput: (id, key, value) => {
    const next = get().moduleInstances.map((i) =>
      i.id === id ? { ...i, inputs: { ...i.inputs, [key]: value } } : i
    );
    commitHcl(set, get, { moduleInstances: next });
  },

  deleteInstance: (id) => {
    const inst = get().moduleInstances.find((i) => i.id === id);
    if (!inst) return;
    const next = get().moduleInstances.filter((i) => i.id !== id);
    commitHcl(set, get, {
      moduleInstances: next,
      selectedInstanceId: get().selectedInstanceId === id ? null : get().selectedInstanceId,
    });
  },

  updateModule: (id, patch) => {
    const next = get().modules.map((m) => (m.id === id ? { ...m, ...patch } : m));
    commitHcl(set, get, { modules: next });
  },

  selectNode: (id, opts) => {
    if (!id) {
      set({ selectedNodeId: null, selectedIds: [], selectedInstanceId: null });
      return;
    }
    if (opts?.multi) {
      const cur = get().selectedIds;
      const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
      set({ selectedNodeId: id, selectedIds: next, selectedInstanceId: null });
    } else {
      set({ selectedNodeId: id, selectedIds: [id], selectedInstanceId: null });
    }
  },

  selectInstance: (id) =>
    set({ selectedInstanceId: id, selectedNodeId: null, selectedIds: [] }),

  deleteNode: (id) => {
    const { nodes, modules, selectedNodeId, selectedIds } = get();
    const nextNodes = nodes.filter((n) => n.id !== id);
    const nextModules = modules.map((m) => ({
      ...m,
      resourceIds: m.resourceIds.filter((rid) => rid !== id),
    }));
    commitHcl(set, get, {
      nodes: nextNodes,
      modules: nextModules,
      selectedNodeId: selectedNodeId === id ? null : selectedNodeId,
      selectedIds: selectedIds.filter((x) => x !== id),
    });
  },

  clearCanvas: () => {
    commitHcl(set, get, {
      nodes: [],
      modules: [],
      moduleInstances: [],
      rootVariables: [],
      rootOutputs: [],
      rootLocals: {},
      selectedNodeId: null,
      selectedIds: [],
      selectedInstanceId: null,
      editingModuleId: null,
    });
  },

  groupSelectionIntoModule: (name) => {
    const { selectedIds, nodes, modules, moduleInstances, editingModuleId } = get();
    if (editingModuleId) return false;
    const ids = selectedIds.length ? selectedIds : get().selectedNodeId ? [get().selectedNodeId!] : [];
    const result = extractToModule(ids, nodes, modules, moduleInstances, { moduleName: name });
    if (!result) return false;
    commitHcl(set, get, {
      nodes: result.nodes,
      modules: result.modules,
      moduleInstances: result.instances,
      selectedIds: [],
      selectedNodeId: null,
      selectedInstanceId: result.instance.id,
    });
    return true;
  },

  ungroupModule: (moduleDefId) => {
    const { nodes, modules, moduleInstances } = get();
    const result = explodeModule(moduleDefId, nodes, modules, moduleInstances);
    commitHcl(set, get, {
      nodes: result.nodes,
      modules: result.modules,
      moduleInstances: result.instances,
      editingModuleId: get().editingModuleId === moduleDefId ? null : get().editingModuleId,
      selectedInstanceId: null,
    });
  },

  enterModule: (moduleDefId) => set({ editingModuleId: moduleDefId, selectedIds: [], selectedNodeId: null }),

  // ── Root I/O ────────────────────────────────────────────────────────────
  addRootVariable: (partial) => {
    const vars = get().rootVariables;
    const name = uniqueIoName(partial?.name ?? "input", vars.map((v) => v.name));
    commitHcl(set, get, {
      rootVariables: [
        ...vars,
        { name, type: partial?.type ?? "string", description: partial?.description, default: partial?.default },
      ],
    });
  },
  updateRootVariable: (name, patch) => {
    const vars = get().rootVariables.map((v) => {
      if (v.name !== name) return v;
      const next = { ...v, ...patch };
      if (patch.name && patch.name !== name) next.name = patch.name.replace(/[^a-zA-Z0-9_]/g, "_");
      return next;
    });
    commitHcl(set, get, { rootVariables: vars });
  },
  removeRootVariable: (name) => {
    commitHcl(set, get, { rootVariables: get().rootVariables.filter((v) => v.name !== name) });
  },
  addRootOutput: (partial) => {
    const outs = get().rootOutputs;
    const name = uniqueIoName(partial?.name ?? "result", outs.map((o) => o.name));
    commitHcl(set, get, {
      rootOutputs: [...outs, { name, value: partial?.value ?? "", description: partial?.description }],
    });
  },
  updateRootOutput: (name, patch) => {
    const outs = get().rootOutputs.map((o) => {
      if (o.name !== name) return o;
      const next = { ...o, ...patch };
      if (patch.name && patch.name !== name) next.name = patch.name.replace(/[^a-zA-Z0-9_]/g, "_");
      return next;
    });
    commitHcl(set, get, { rootOutputs: outs });
  },
  removeRootOutput: (name) => {
    commitHcl(set, get, { rootOutputs: get().rootOutputs.filter((o) => o.name !== name) });
  },
  setRootLocal: (key, value) => {
    const k = key.replace(/[^a-zA-Z0-9_]/g, "_") || "local";
    commitHcl(set, get, { rootLocals: { ...get().rootLocals, [k]: value } });
  },
  removeRootLocal: (key) => {
    const next = { ...get().rootLocals };
    delete next[key];
    commitHcl(set, get, { rootLocals: next });
  },
  renameRootLocal: (oldKey, newKey) => {
    const nk = newKey.replace(/[^a-zA-Z0-9_]/g, "_");
    if (!nk || nk === oldKey) return;
    const locals = { ...get().rootLocals };
    const val = locals[oldKey];
    delete locals[oldKey];
    locals[nk] = val;
    commitHcl(set, get, { rootLocals: locals });
  },

  // ── Module I/O ──────────────────────────────────────────────────────────
  addModuleVariable: (moduleDefId, partial) => {
    const mods = patchModule(get().modules, moduleDefId, (m) => {
      const vars = m.variables ?? [];
      const name = uniqueIoName(partial?.name ?? "input", vars.map((v) => v.name));
      return {
        ...m,
        variables: [
          ...vars,
          { name, type: partial?.type ?? "string", description: partial?.description, default: partial?.default },
        ],
      };
    });
    commitHcl(set, get, { modules: mods });
  },
  updateModuleVariable: (moduleDefId, name, patch) => {
    const mods = patchModule(get().modules, moduleDefId, (m) => ({
      ...m,
      variables: (m.variables ?? []).map((v) => {
        if (v.name !== name) return v;
        const next = { ...v, ...patch };
        if (patch.name && patch.name !== name) next.name = patch.name.replace(/[^a-zA-Z0-9_]/g, "_");
        return next;
      }),
    }));
    commitHcl(set, get, { modules: mods });
  },
  removeModuleVariable: (moduleDefId, name) => {
    const mods = patchModule(get().modules, moduleDefId, (m) => ({
      ...m,
      variables: (m.variables ?? []).filter((v) => v.name !== name),
    }));
    commitHcl(set, get, { modules: mods });
  },
  addModuleOutput: (moduleDefId, partial) => {
    const mods = patchModule(get().modules, moduleDefId, (m) => {
      const outs = m.outputs ?? [];
      const name = uniqueIoName(partial?.name ?? "result", outs.map((o) => o.name));
      return {
        ...m,
        outputs: [...outs, { name, value: partial?.value ?? "", description: partial?.description }],
      };
    });
    commitHcl(set, get, { modules: mods });
  },
  updateModuleOutput: (moduleDefId, name, patch) => {
    const mods = patchModule(get().modules, moduleDefId, (m) => ({
      ...m,
      outputs: (m.outputs ?? []).map((o) => {
        if (o.name !== name) return o;
        const next = { ...o, ...patch };
        if (patch.name && patch.name !== name) next.name = patch.name.replace(/[^a-zA-Z0-9_]/g, "_");
        return next;
      }),
    }));
    commitHcl(set, get, { modules: mods });
  },
  removeModuleOutput: (moduleDefId, name) => {
    const mods = patchModule(get().modules, moduleDefId, (m) => ({
      ...m,
      outputs: (m.outputs ?? []).filter((o) => o.name !== name),
    }));
    commitHcl(set, get, { modules: mods });
  },
  setModuleLocal: (moduleDefId, key, value) => {
    const k = key.replace(/[^a-zA-Z0-9_]/g, "_") || "local";
    const mods = patchModule(get().modules, moduleDefId, (m) => ({
      ...m,
      locals: { ...(m.locals ?? {}), [k]: value },
    }));
    commitHcl(set, get, { modules: mods });
  },
  removeModuleLocal: (moduleDefId, key) => {
    const mods = patchModule(get().modules, moduleDefId, (m) => {
      const locals = { ...(m.locals ?? {}) };
      delete locals[key];
      return { ...m, locals };
    });
    commitHcl(set, get, { modules: mods });
  },
  renameModuleLocal: (moduleDefId, oldKey, newKey) => {
    const nk = newKey.replace(/[^a-zA-Z0-9_]/g, "_");
    if (!nk || nk === oldKey) return;
    const mods = patchModule(get().modules, moduleDefId, (m) => {
      const locals = { ...(m.locals ?? {}) };
      const val = locals[oldKey];
      delete locals[oldKey];
      locals[nk] = val;
      return { ...m, locals };
    });
    commitHcl(set, get, { modules: mods });
  },

  pushHclFromCanvas: () => {
    get().pushFilesFromCanvas();
  },

  pushFilesFromCanvas: () => {
    const s = get();
    if (s._syncLock) return;
    const files = regenFiles(
      s.nodes,
      s.providers,
      s.modules,
      s.moduleInstances,
      s.rootVariables,
      s.rootOutputs,
      s.rootLocals,
      s.files
    );
    set({
      files,
      hclText: files[ROOT_MAIN] ?? "",
      hclParseError: null,
    });
  },

  setHclText: (hclText) => {
    // Legacy: treat as main.tf only unless multi-file markers
    if (hclText.includes("# === FILE:")) {
      const files = legacyHclToFiles(hclText);
      set({ files, hclText: files[ROOT_MAIN] ?? hclText, openFilePath: ROOT_MAIN });
    } else {
      set({
        files: { ...get().files, [ROOT_MAIN]: hclText },
        hclText,
      });
    }
  },

  setFileContent: (path, content, opts) => {
    const files = { ...get().files, [path]: content };
    set({
      files,
      hclText: path === ROOT_MAIN ? content : get().hclText,
    });
    if (!opts?.skipDiagramSync) {
      get().applyOpenFileToDiagram(path, content);
    }
  },

  openFile: (path) => {
    if (!get().files[path]) return;
    set({ openFilePath: path });
  },

  addProjectFile: (path, content) => {
    const files = addFileToMap(get().files, path, content);
    set({ files, openFilePath: path.replace(/^\/+/, "") });
  },

  removeProjectFile: (path) => {
    if (path === ROOT_MAIN) return;
    const files = deleteFileFromMap(get().files, path);
    const openFilePath = get().openFilePath === path ? ROOT_MAIN : get().openFilePath;
    set({ files, openFilePath });
  },

  applyOpenFileToDiagram: (path, content) => {
    const { nodes, providers, selectedNodeId, modules, moduleInstances, files: prevFiles } = get();
    const files = { ...prevFiles, [path]: content };

    /**
     * Terraform merges every .tf in the root module (and every .tf in each child module dir).
     * Always re-parse the full folder bundle so moving blocks between main.tf / extra.tf / … works.
     */
    const applyRootBundle = (bundle: string) => {
      const parsed = parseHcl(bundle);
      const io = parseIoFromHcl(bundle);
      const modCalls = parseModuleCalls(bundle);

      if (parsed.errors.length > 0) {
        set({ files, hclText: files[ROOT_MAIN] ?? "", hclParseError: parsed.errors.join("; ") });
        return;
      }

      const moduleNodes = nodes.filter((n) => n.moduleDefId);
      const rootExisting = getRootNodes(nodes);
      const nextRoot = mergeParsedToNodes(parsed.resources, rootExisting, providers);
      const nextNodes = [...moduleNodes, ...nextRoot];
      const nextInstances = mergeParsedToModuleInstances(modCalls, moduleInstances, modules);

      const stillSelected =
        selectedNodeId && nextNodes.some((n) => n.id === selectedNodeId) ? selectedNodeId : null;

      set({
        _syncLock: true,
        files,
        hclText: files[ROOT_MAIN] ?? "",
        nodes: nextNodes,
        moduleInstances: nextInstances,
        selectedNodeId: stillSelected,
        hclParseError: null,
        hclParseWarnings: [],
        rootVariables: io.variables,
        rootOutputs: io.outputs,
        rootLocals: io.locals,
      });
      queueMicrotask(() => set({ _syncLock: false }));
    };

    const applyModuleBundle = (moduleName: string, bundle: string) => {
      const mio = parseIoFromHcl(bundle);
      const parsed = parseHcl(bundle);
      if (parsed.errors.length > 0) {
        set({ files, hclParseError: `${moduleName}: ${parsed.errors.join("; ")}` });
        return;
      }
      const mod = modules.find((m) => m.name === moduleName);
      if (!mod) {
        set({ files });
        return;
      }
      const modNodes = nodes.filter((n) => n.moduleDefId === mod.id);
      const otherNodes = nodes.filter((n) => n.moduleDefId !== mod.id);
      const nextModNodes = mergeParsedToNodes(parsed.resources, modNodes, providers).map((n) => ({
        ...n,
        moduleDefId: mod.id,
      }));
      const nextModules = modules.map((m) =>
        m.id === mod.id
          ? {
              ...m,
              resourceIds: nextModNodes.map((n) => n.id),
              variables: mio.variables.length ? mio.variables : m.variables,
              outputs: mio.outputs.length ? mio.outputs : m.outputs,
              locals: Object.keys(mio.locals).length ? mio.locals : m.locals,
            }
          : m
      );
      set({
        _syncLock: true,
        files,
        nodes: [...otherNodes, ...nextModNodes],
        modules: nextModules,
        hclParseError: null,
      });
      queueMicrotask(() => set({ _syncLock: false }));
    };

    // Any root-level .tf (main.tf, extra.tf, variables.tf, …) → full root folder parse
    if (isRootTfPath(path)) {
      applyRootBundle(rootHclBundle(files));
      return;
    }

    // Any file under modules/<name>/ → full module folder parse
    const modName = moduleNameFromPath(path);
    if (modName) {
      applyModuleBundle(modName, moduleHclBundle(files, modName));
      return;
    }

    // Non-.tf or unexpected path — store only
    set({ files, hclText: files[ROOT_MAIN] ?? "" });
  },

  applyHclFromCode: (hcl) => {
    // Grok / legacy: full project as one buffer or main.tf only
    const files = hcl.includes("# === FILE:") ? legacyHclToFiles(hcl) : { ...get().files, [ROOT_MAIN]: hcl };
    set({ files, hclText: files[ROOT_MAIN] ?? hcl, openFilePath: ROOT_MAIN });
    // One root pass (all root .tf) then each module folder once
    get().applyOpenFileToDiagram(ROOT_MAIN, files[ROOT_MAIN] ?? hcl);
    const seenMods = new Set<string>();
    for (const p of Object.keys(files)) {
      const mn = moduleNameFromPath(p);
      if (mn && !seenMods.has(mn)) {
        seenMods.add(mn);
        get().applyOpenFileToDiagram(p, files[p]);
      }
    }
  },

  getHcl: () => {
    const s = get();
    const files = Object.keys(s.files).length ? s.files : regenFiles(
      s.nodes, s.providers, s.modules, s.moduleInstances,
      s.rootVariables, s.rootOutputs, s.rootLocals
    );
    // Prefer multi-file export for Grok; RunPanel uses getProjectFiles
    if (Object.keys(files).length > 1) return filesToLegacyHcl(files);
    return files[ROOT_MAIN] ?? s.hclText ?? "";
  },

  getProjectFiles: () => {
    const s = get();
    if (Object.keys(s.files).length) return s.files;
    return regenFiles(
      s.nodes, s.providers, s.modules, s.moduleInstances,
      s.rootVariables, s.rootOutputs, s.rootLocals
    );
  },

  getSelectedNode: () => {
    const { nodes, selectedNodeId } = get();
    return nodes.find((n) => n.id === selectedNodeId) ?? null;
  },

  getResourceDef: (node) => {
    const provider = get().providers.find((p) => p.id === node.providerId);
    const def = provider?.resources.find((r) => r.type === node.resourceType);
    return def ? { label: def.label, args: def.args } : null;
  },

  getVisibleNodes: () => {
    const { nodes, editingModuleId } = get();
    if (editingModuleId) return nodes.filter((n) => n.moduleDefId === editingModuleId);
    return getRootNodes(nodes);
  },

  getActiveIoScope: () => {
    const { editingModuleId, modules, rootVariables, rootOutputs, rootLocals } = get();
    if (editingModuleId) {
      const m = modules.find((x) => x.id === editingModuleId);
      if (m) {
        return {
          kind: "module" as const,
          moduleDefId: m.id,
          variables: m.variables ?? [],
          outputs: m.outputs ?? [],
          locals: m.locals ?? {},
        };
      }
    }
    return {
      kind: "root" as const,
      variables: rootVariables,
      outputs: rootOutputs,
      locals: rootLocals,
    };
  },
}));
