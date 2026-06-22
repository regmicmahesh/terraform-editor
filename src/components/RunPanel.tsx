"use client";

import { useCallback, useRef, useState } from "react";
import { useEditorStore } from "@/store/editor";
import {
  Play,
  Square,
  Loader2,
  ChevronDown,
  ChevronUp,
  Terminal,
  AlertTriangle,
} from "lucide-react";

type ActionId =
  | "init"
  | "validate"
  | "fmt"
  | "plan"
  | "apply"
  | "destroy"
  | "output"
  | "refresh"
  | "show"
  | "state-list"
  | "providers"
  | "graph"
  | "version";

interface ActionMeta {
  id: ActionId;
  label: string;
  destructive?: boolean;
  group: "lifecycle" | "inspect" | "setup";
}

const ACTIONS: ActionMeta[] = [
  { id: "init", label: "Init", group: "setup" },
  { id: "fmt", label: "Fmt", group: "setup" },
  { id: "validate", label: "Validate", group: "setup" },
  { id: "plan", label: "Plan", group: "lifecycle" },
  { id: "apply", label: "Apply", group: "lifecycle" },
  { id: "destroy", label: "Destroy", group: "lifecycle", destructive: true },
  { id: "refresh", label: "Refresh", group: "lifecycle" },
  { id: "output", label: "Output", group: "inspect" },
  { id: "show", label: "Show", group: "inspect" },
  { id: "state-list", label: "State", group: "inspect" },
  { id: "providers", label: "Providers", group: "inspect" },
  { id: "graph", label: "Graph", group: "inspect" },
  { id: "version", label: "Version", group: "inspect" },
];

interface RunLog {
  id: number;
  action: string;
  command: string;
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  at: string;
}

export function RunPanel() {
  const showRun = useEditorStore((s) => s.showRun);
  const setShowRun = useEditorStore((s) => s.setShowRun);
  const getHcl = useEditorStore((s) => s.getHcl);
  const getProjectFiles = useEditorStore((s) => s.getProjectFiles);
  const nodes = useEditorStore((s) => s.nodes);

  const [running, setRunning] = useState<ActionId | null>(null);
  const [logs, setLogs] = useState<RunLog[]>([]);
  const [activeLogId, setActiveLogId] = useState<number | null>(null);
  const logSeq = useRef(0);
  const scrollerRef = useRef<HTMLDivElement>(null);

  const run = useCallback(
    async (action: ActionId) => {
      if (running) return;

      if (action === "destroy") {
        const ok = confirm(
          "Destroy all resources in the run workspace?\n\nThis runs `terraform destroy -auto-approve` against data/run-workspace."
        );
        if (!ok) return;
      }
      if (action === "apply") {
        const ok = confirm(
          "Apply this configuration?\n\nRuns `terraform apply -auto-approve` in data/run-workspace.\nCredentials come from your local environment (AWS_PROFILE, etc.)."
        );
        if (!ok) return;
      }

      setRunning(action);
      setShowRun(true);

      try {
        const hcl = getHcl();
        const files = getProjectFiles();
        const res = await fetch("/api/terraform", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, hcl, files }),
        });
        const data = await res.json();

        if (!res.ok && !data.result) {
          const entry: RunLog = {
            id: ++logSeq.current,
            action,
            command: `terraform ${action}`,
            ok: false,
            exitCode: 1,
            stdout: "",
            stderr: data.error ?? "Request failed",
            durationMs: 0,
            at: new Date().toLocaleTimeString(),
          };
          setLogs((prev) => [...prev, entry]);
          setActiveLogId(entry.id);
        } else {
          const r = data.result;
          const entry: RunLog = {
            id: ++logSeq.current,
            action: r.action,
            command: r.command,
            ok: r.ok,
            exitCode: r.exitCode,
            stdout: r.stdout ?? "",
            stderr: r.stderr ?? "",
            durationMs: r.durationMs ?? 0,
            at: new Date().toLocaleTimeString(),
          };
          setLogs((prev) => [...prev, entry]);
          setActiveLogId(entry.id);
        }
      } catch (e) {
        const entry: RunLog = {
          id: ++logSeq.current,
          action,
          command: `terraform ${action}`,
          ok: false,
          exitCode: 1,
          stdout: "",
          stderr: String(e),
          durationMs: 0,
          at: new Date().toLocaleTimeString(),
        };
        setLogs((prev) => [...prev, entry]);
        setActiveLogId(entry.id);
      } finally {
        setRunning(null);
        requestAnimationFrame(() => {
          scrollerRef.current?.scrollTo({ top: scrollerRef.current.scrollHeight });
        });
      }
    },
    [running, getHcl, getProjectFiles, setShowRun]
  );

  const active = logs.find((l) => l.id === activeLogId) ?? logs[logs.length - 1];

  if (!showRun) {
    return (
      <button
        type="button"
        onClick={() => setShowRun(true)}
        className="flex items-center gap-1 border-t border-zinc-800 bg-zinc-950 px-3 py-1.5 text-[10px] text-zinc-500 hover:text-zinc-300"
      >
        <ChevronUp className="h-3 w-3" />
        <Terminal className="h-3 w-3" />
        Terraform CLI
      </button>
    );
  }

  return (
    <div className="flex h-56 shrink-0 flex-col border-t border-zinc-800 bg-zinc-950">
      {/* Action bar */}
      <div className="flex flex-wrap items-center gap-1 border-b border-zinc-800/80 px-2 py-1">
        <Terminal className="mr-1 h-3 w-3 text-zinc-600" />
        <span className="mr-2 text-[10px] font-medium text-zinc-500">CLI</span>

        {(["setup", "lifecycle", "inspect"] as const).map((group, gi) => (
          <div key={group} className="flex items-center gap-0.5">
            {gi > 0 && <div className="mx-1 h-4 w-px bg-zinc-800" />}
            {ACTIONS.filter((a) => a.group === group).map((a) => {
              const isRun = running === a.id;
              const disabled = !!running;
              return (
                <button
                  key={a.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => run(a.id)}
                  className={`rounded px-2 py-0.5 text-[10px] font-medium transition disabled:opacity-40 ${
                    a.destructive
                      ? "text-red-400/90 hover:bg-red-950/50 hover:text-red-300"
                      : a.group === "lifecycle"
                        ? "text-emerald-400/90 hover:bg-emerald-950/40 hover:text-emerald-300"
                        : "text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200"
                  } ${isRun ? "ring-1 ring-zinc-600" : ""}`}
                  title={`terraform ${a.id}`}
                >
                  {isRun ? (
                    <span className="inline-flex items-center gap-1">
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                      {a.label}
                    </span>
                  ) : a.group === "lifecycle" && !a.destructive ? (
                    <span className="inline-flex items-center gap-1">
                      <Play className="h-2.5 w-2.5" />
                      {a.label}
                    </span>
                  ) : a.destructive ? (
                    <span className="inline-flex items-center gap-1">
                      <Square className="h-2.5 w-2.5" />
                      {a.label}
                    </span>
                  ) : (
                    a.label
                  )}
                </button>
              );
            })}
          </div>
        ))}

        <div className="ml-auto flex items-center gap-2">
          {nodes.length === 0 && (
            <span className="hidden items-center gap-1 text-[9px] text-amber-700/80 sm:inline-flex">
              <AlertTriangle className="h-2.5 w-2.5" />
              Empty canvas — plan/apply use generated HCL
            </span>
          )}
          <span className="font-mono text-[9px] text-zinc-700">data/run-workspace</span>
          <button
            type="button"
            onClick={() => setShowRun(false)}
            className="rounded p-0.5 text-zinc-600 hover:text-zinc-300"
          >
            <ChevronDown className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Log tabs */}
      {logs.length > 0 && (
        <div className="flex gap-0.5 overflow-x-auto border-b border-zinc-800/50 px-2 py-0.5">
          {logs.slice(-12).map((l) => (
            <button
              key={l.id}
              type="button"
              onClick={() => setActiveLogId(l.id)}
              className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9px] ${
                active?.id === l.id
                  ? "bg-zinc-800 text-zinc-200"
                  : "text-zinc-600 hover:text-zinc-400"
              }`}
            >
              <span className={l.ok ? "text-emerald-600" : "text-red-500"}>●</span> {l.action}
            </button>
          ))}
        </div>
      )}

      {/* Output */}
      <div
        ref={scrollerRef}
        className="flex-1 overflow-auto bg-black/40 p-2 font-mono text-[10px] leading-relaxed"
      >
        {running && !active && (
          <div className="flex items-center gap-2 text-zinc-500">
            <Loader2 className="h-3 w-3 animate-spin" />
            Running terraform {running}…
          </div>
        )}
        {!running && !active && (
          <p className="text-zinc-600">
            Run Init → Plan → Apply. Output streams here. Uses your local credentials (env vars / AWS profile).
          </p>
        )}
        {active && (
          <div>
            <div className="mb-1 flex flex-wrap gap-2 text-zinc-600">
              <span className="text-zinc-400">$ {active.command}</span>
              <span>·</span>
              <span className={active.ok ? "text-emerald-600" : "text-red-500"}>
                exit {active.exitCode}
              </span>
              <span>·</span>
              <span>{(active.durationMs / 1000).toFixed(1)}s</span>
              <span>·</span>
              <span>{active.at}</span>
            </div>
            {active.stdout && (
              <pre className="whitespace-pre-wrap break-words text-zinc-400">{active.stdout}</pre>
            )}
            {active.stderr && (
              <pre className="mt-1 whitespace-pre-wrap break-words text-red-400/80">{active.stderr}</pre>
            )}
            {!active.stdout && !active.stderr && (
              <span className="text-zinc-600">(no output)</span>
            )}
          </div>
        )}
        {running && active && (
          <div className="mt-2 flex items-center gap-2 text-amber-600/80">
            <Loader2 className="h-3 w-3 animate-spin" />
            Running terraform {running}…
          </div>
        )}
      </div>
    </div>
  );
}
