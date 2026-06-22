"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useEditorStore } from "@/store/editor";
import {
  buildFileTree,
  type FileTreeNode,
  ROOT_MAIN,
} from "@/lib/project-files";
import {
  Check,
  Copy,
  ChevronDown,
  ChevronUp,
  ChevronRight,
  AlertCircle,
  GitMerge,
  FileCode2,
  Folder,
  FolderOpen,
  Plus,
  Trash2,
} from "lucide-react";

const DEBOUNCE_MS = 450;

function TreeItem({
  node,
  depth,
  openPath,
  onOpen,
  expandedDirs,
  toggleDir,
}: {
  node: FileTreeNode;
  depth: number;
  openPath: string;
  onOpen: (path: string) => void;
  expandedDirs: Set<string>;
  toggleDir: (path: string) => void;
}) {
  if (node.kind === "dir") {
    const open = expandedDirs.has(node.path);
    return (
      <div>
        <button
          type="button"
          onClick={() => toggleDir(node.path)}
          className="flex w-full items-center gap-1 rounded px-1 py-0.5 text-left text-[10px] text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
          style={{ paddingLeft: 4 + depth * 10 }}
        >
          {open ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
          {open ? <FolderOpen className="h-3 w-3 shrink-0 text-amber-700/80" /> : <Folder className="h-3 w-3 shrink-0 text-amber-800/60" />}
          <span className="truncate">{node.name}/</span>
        </button>
        {open &&
          node.children?.map((c) => (
            <TreeItem
              key={c.path + c.name}
              node={c}
              depth={depth + 1}
              openPath={openPath}
              onOpen={onOpen}
              expandedDirs={expandedDirs}
              toggleDir={toggleDir}
            />
          ))}
      </div>
    );
  }

  const active = openPath === node.path;
  return (
    <button
      type="button"
      onClick={() => onOpen(node.path)}
      className={`flex w-full items-center gap-1 rounded px-1 py-0.5 text-left font-mono text-[10px] ${
        active
          ? "bg-emerald-950/50 text-emerald-300"
          : "text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
      }`}
      style={{ paddingLeft: 4 + depth * 10 }}
      title={node.path}
    >
      <FileCode2 className="h-3 w-3 shrink-0 opacity-70" />
      <span className="truncate">{node.name}</span>
    </button>
  );
}

export function CodePanel() {
  const showCode = useEditorStore((s) => s.showCode);
  const setShowCode = useEditorStore((s) => s.setShowCode);
  const files = useEditorStore((s) => s.files);
  const openFilePath = useEditorStore((s) => s.openFilePath);
  const openFile = useEditorStore((s) => s.openFile);
  const setFileContent = useEditorStore((s) => s.setFileContent);
  const addProjectFile = useEditorStore((s) => s.addProjectFile);
  const removeProjectFile = useEditorStore((s) => s.removeProjectFile);
  const applyOpenFileToDiagram = useEditorStore((s) => s.applyOpenFileToDiagram);
  const pushFilesFromCanvas = useEditorStore((s) => s.pushFilesFromCanvas);
  const hclParseError = useEditorStore((s) => s.hclParseError);
  const hclParseWarnings = useEditorStore((s) => s.hclParseWarnings);
  const nodes = useEditorStore((s) => s.nodes);
  const modules = useEditorStore((s) => s.modules);

  const fileContent = files[openFilePath] ?? "";
  const [localDraft, setLocalDraft] = useState(fileContent);
  const [focused, setFocused] = useState(false);
  const [copied, setCopied] = useState(false);
  const [expandedDirs, setExpandedDirs] = useState<Set<string>>(() => new Set(["modules"]));
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const editingRef = useRef(false);
  const prevPathRef = useRef(openFilePath);

  const tree = useMemo(() => buildFileTree(files), [files]);
  const fileCount = Object.keys(files).length;

  // When switching files or store updates file from canvas, refresh draft
  useEffect(() => {
    if (prevPathRef.current !== openFilePath) {
      prevPathRef.current = openFilePath;
      editingRef.current = false;
      setLocalDraft(files[openFilePath] ?? "");
      return;
    }
    if (editingRef.current || focused) return;
    setLocalDraft(files[openFilePath] ?? "");
  }, [openFilePath, files, focused]);

  const flushToDiagram = useCallback(
    (path: string, text: string) => {
      applyOpenFileToDiagram(path, text);
    },
    [applyOpenFileToDiagram]
  );

  const onChange = (value: string) => {
    editingRef.current = true;
    setLocalDraft(value);
    setFileContent(openFilePath, value, { skipDiagramSync: true });

    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      flushToDiagram(openFilePath, value);
      editingRef.current = false;
    }, DEBOUNCE_MS);
  };

  const onBlur = () => {
    setFocused(false);
    if (debounceRef.current) {
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    flushToDiagram(openFilePath, localDraft);
    editingRef.current = false;
  };

  const copy = async () => {
    await navigator.clipboard.writeText(localDraft);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const resetFromCanvas = () => {
    pushFilesFromCanvas();
    editingRef.current = false;
    const t = useEditorStore.getState().files[useEditorStore.getState().openFilePath] ?? "";
    setLocalDraft(t);
  };

  const onAddFile = () => {
    const path = prompt(
      "New .tf path (e.g. data.tf or modules/network/versions.tf)",
      "extra.tf"
    );
    if (!path) return;
    addProjectFile(path);
  };

  const onDeleteFile = () => {
    if (openFilePath === ROOT_MAIN) {
      alert("main.tf is required and cannot be deleted.");
      return;
    }
    if (!confirm(`Delete ${openFilePath}?`)) return;
    removeProjectFile(openFilePath);
  };

  const toggleDir = (path: string) => {
    setExpandedDirs((prev) => {
      const next = new Set(prev);
      if (next.has(path)) next.delete(path);
      else next.add(path);
      return next;
    });
  };

  if (!showCode) {
    return (
      <button
        type="button"
        onClick={() => setShowCode(true)}
        className="flex items-center gap-1 border-t border-zinc-800 bg-zinc-950 px-3 py-1.5 text-[10px] text-zinc-500 hover:text-zinc-300"
      >
        <ChevronUp className="h-3 w-3" />
        Files ({fileCount}) · {openFilePath}
        {hclParseError && <AlertCircle className="h-3 w-3 text-amber-500" />}
      </button>
    );
  }

  return (
    <div className="flex h-64 shrink-0 flex-col border-t border-zinc-800 bg-zinc-950">
      <div className="flex items-center gap-2 border-b border-zinc-800/80 px-3 py-1">
        <span className="font-mono text-[10px] text-zinc-400">{openFilePath}</span>
        <span className="rounded bg-zinc-900 px-1 py-0.5 text-[8px] uppercase tracking-wide text-zinc-600">
          project
        </span>
        <span className="text-[9px] text-zinc-700">
          {nodes.length} resources · {modules.length} module def{modules.length !== 1 ? "s" : ""} ·{" "}
          {fileCount} files
        </span>
        <div className="ml-auto flex items-center gap-1">
          <button
            type="button"
            onClick={resetFromCanvas}
            title="Regenerate diagram-owned files from canvas (keeps extra .tf you added)"
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
          >
            <GitMerge className="h-3 w-3" />
            Sync from diagram
          </button>
          <button
            type="button"
            onClick={copy}
            className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-zinc-500 hover:bg-zinc-900 hover:text-zinc-300"
          >
            {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3" />}
            {copied ? "Copied" : "Copy"}
          </button>
          <button
            type="button"
            onClick={() => setShowCode(false)}
            className="rounded p-0.5 text-zinc-600 hover:text-zinc-300"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {(hclParseError || hclParseWarnings.length > 0) && (
        <div className="flex items-start gap-1.5 border-b border-amber-900/30 bg-amber-950/20 px-3 py-1 text-[9px] text-amber-200/90">
          <AlertCircle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>
            {hclParseError ?? hclParseWarnings.join(" · ")}
            {hclParseError && " — diagram not fully updated until HCL parses."}
          </span>
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* File tree */}
        <div className="flex w-40 shrink-0 flex-col border-r border-zinc-800/80 bg-zinc-950/80">
          <div className="flex items-center justify-between border-b border-zinc-800/60 px-2 py-1">
            <span className="text-[9px] font-semibold uppercase tracking-wider text-zinc-600">
              Project
            </span>
            <button
              type="button"
              onClick={onAddFile}
              title="Add .tf file"
              className="rounded p-0.5 text-zinc-600 hover:bg-zinc-900 hover:text-emerald-400"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>
          <div className="flex-1 overflow-y-auto p-1">
            {tree.map((n) => (
              <TreeItem
                key={n.path + n.name}
                node={n}
                depth={0}
                openPath={openFilePath}
                onOpen={(p) => {
                  if (debounceRef.current) {
                    clearTimeout(debounceRef.current);
                    debounceRef.current = null;
                  }
                  flushToDiagram(openFilePath, localDraft);
                  editingRef.current = false;
                  openFile(p);
                }}
                expandedDirs={expandedDirs}
                toggleDir={toggleDir}
              />
            ))}
          </div>
          {openFilePath !== ROOT_MAIN && (
            <button
              type="button"
              onClick={onDeleteFile}
              className="flex items-center gap-1 border-t border-zinc-800/60 px-2 py-1 text-[9px] text-zinc-600 hover:bg-red-950/30 hover:text-red-400"
            >
              <Trash2 className="h-3 w-3" />
              Delete file
            </button>
          )}
        </div>

        {/* Editor */}
        <textarea
          value={localDraft}
          onChange={(e) => onChange(e.target.value)}
          onFocus={() => setFocused(true)}
          onBlur={onBlur}
          spellCheck={false}
          className="min-w-0 flex-1 resize-none bg-transparent p-3 font-mono text-[11px] leading-relaxed text-zinc-300 caret-emerald-400 outline-none placeholder:text-zinc-700"
          placeholder={`# ${openFilePath}\n# Edit this file — resource / variable / output / locals blocks sync to the diagram when applicable`}
        />
      </div>
    </div>
  );
}
