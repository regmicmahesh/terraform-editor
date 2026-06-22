"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useEditorStore } from "@/store/editor";
import { Send, Loader2, Sparkles, X, Check, Plus, Pencil, Trash2 } from "lucide-react";

interface ChangeSummary {
  added?: string[];
  removed?: string[];
  updated?: string[];
  unchanged?: number;
}

interface ChatMsg {
  id: number;
  role: "user" | "assistant" | "system";
  content: string;
  hcl?: string | null;
  changes?: ChangeSummary | null;
  error?: boolean;
  durationMs?: number;
}

const SUGGESTIONS_EMPTY = [
  "Add a VPC with public subnet and security group",
  "Create 3 local_file resources with count",
  "Add a random_password written to a local_file",
];

const SUGGESTIONS_EXISTING = [
  "Rename the first resource to main",
  "Set count = 2 on the local_file (or first) resource",
  "Delete the security group if present, or the last resource",
  "Update tags / content attributes with a clearer name",
];

function ChangesBadge({ changes }: { changes: ChangeSummary }) {
  const a = changes.added?.length ?? 0;
  const u = changes.updated?.length ?? 0;
  const r = changes.removed?.length ?? 0;
  if (!a && !u && !r) return null;
  return (
    <div className="mt-2 flex flex-wrap gap-1">
      {a > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded bg-emerald-950/50 px-1.5 py-0.5 text-[9px] text-emerald-400">
          <Plus className="h-2.5 w-2.5" />
          +{a} {changes.added!.slice(0, 2).join(", ")}
          {a > 2 ? "…" : ""}
        </span>
      )}
      {u > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded bg-amber-950/40 px-1.5 py-0.5 text-[9px] text-amber-400/90">
          <Pencil className="h-2.5 w-2.5" />
          ~{u} updated
        </span>
      )}
      {r > 0 && (
        <span className="inline-flex items-center gap-0.5 rounded bg-red-950/40 px-1.5 py-0.5 text-[9px] text-red-400/90">
          <Trash2 className="h-2.5 w-2.5" />
          −{r} removed
        </span>
      )}
    </div>
  );
}

export function ChatPanel() {
  const showChat = useEditorStore((s) => s.showChat);
  const setShowChat = useEditorStore((s) => s.setShowChat);
  const getHcl = useEditorStore((s) => s.getHcl);
  const applyHclFromCode = useEditorStore((s) => s.applyHclFromCode);
  const setHclText = useEditorStore((s) => s.setHclText);
  const nodes = useEditorStore((s) => s.nodes);
  const providers = useEditorStore((s) => s.providers);

  const [input, setInput] = useState("");
  const [msgs, setMsgs] = useState<ChatMsg[]>([
    {
      id: 0,
      role: "system",
      content:
        "Grok can add, update, rename, or delete resources. Changes apply to main.tf and the diagram together. Examples: “delete the VPC”, “rename web to api”, “set count=3 on workers”.",
    },
  ]);
  const [loading, setLoading] = useState(false);
  const [grokOk, setGrokOk] = useState<boolean | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const seq = useRef(1);

  useEffect(() => {
    fetch("/api/chat")
      .then((r) => r.json())
      .then((d) => setGrokOk(!!d.grok?.ok))
      .catch(() => setGrokOk(false));
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [msgs, loading]);

  const applyHcl = useCallback(
    (hcl: string) => {
      setHclText(hcl);
      applyHclFromCode(hcl);
    },
    [setHclText, applyHclFromCode]
  );

  const send = useCallback(
    async (text?: string) => {
      const message = (text ?? input).trim();
      if (!message || loading) return;
      setInput("");

      const userMsg: ChatMsg = { id: seq.current++, role: "user", content: message };
      setMsgs((m) => [...m, userMsg]);
      setLoading(true);

      try {
        const nodesSummary = nodes
          .map((n) => {
            const c =
              n.meta?.count !== undefined && n.meta.count !== ""
                ? ` count=${n.meta.count}`
                : "";
            const fe = n.meta?.forEach ? ` for_each` : "";
            const argKeys = Object.keys(n.args).slice(0, 6).join(", ");
            return `- ${n.resourceType}.${n.name}${c}${fe}${argKeys ? ` [${argKeys}]` : ""}`;
          })
          .join("\n");

        const history = msgs
          .filter((m) => m.role === "user" || m.role === "assistant")
          .slice(-6)
          .map((m) => ({ role: m.role as "user" | "assistant", content: m.content.slice(0, 2000) }));

        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            message,
            hcl: getHcl(),
            nodesSummary,
            providers: providers.map((p) => ({
              name: p.name,
              source: p.source,
              resourceCount: p.resources.length,
            })),
            history,
          }),
        });

        const data = await res.json();

        if (!res.ok || (data.error && !data.reply && !data.hcl)) {
          setMsgs((m) => [
            ...m,
            {
              id: seq.current++,
              role: "assistant",
              content: data.error ?? "Chat request failed",
              error: true,
            },
          ]);
          return;
        }

        const hcl = data.hcl as string | null;
        const changes = data.changes as ChangeSummary | undefined;
        let content = (data.reply as string) || "";
        if (hcl) {
          content = content
            .replace(/```(?:hcl|terraform|tf)?\s*\n[\s\S]*?```/gi, "\n_[Config updated in editor]_\n")
            .trim();
        }

        setMsgs((m) => [
          ...m,
          {
            id: seq.current++,
            role: "assistant",
            content: content || (hcl ? "Updated Terraform configuration." : "(empty reply)"),
            hcl,
            changes,
            durationMs: data.durationMs,
            error: !data.ok && !hcl,
          },
        ]);

        if (hcl) {
          applyHcl(hcl);
        }
      } catch (e) {
        setMsgs((m) => [
          ...m,
          {
            id: seq.current++,
            role: "assistant",
            content: String(e),
            error: true,
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [input, loading, nodes, providers, msgs, getHcl, applyHcl]
  );

  const suggestions = nodes.length > 0 ? SUGGESTIONS_EXISTING : SUGGESTIONS_EMPTY;

  if (!showChat) {
    return (
      <button
        type="button"
        onClick={() => setShowChat(true)}
        className="fixed bottom-4 right-4 z-40 flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900 px-3 py-2 text-[11px] text-zinc-300 shadow-lg hover:border-violet-700 hover:text-violet-200"
      >
        <Sparkles className="h-3.5 w-3.5 text-violet-400" />
        Grok chat
      </button>
    );
  }

  return (
    <div className="fixed bottom-4 right-4 z-40 flex h-[min(480px,70vh)] w-[min(380px,92vw)] flex-col overflow-hidden rounded-lg border border-zinc-700 bg-zinc-950 shadow-2xl">
      <div className="flex items-center gap-2 border-b border-zinc-800 px-3 py-2">
        <Sparkles className="h-3.5 w-3.5 text-violet-400" />
        <span className="text-xs font-medium text-zinc-200">Grok · Terraform</span>
        <span className="text-[9px] text-zinc-600">add · edit · delete</span>
        {grokOk === false && (
          <span className="rounded bg-amber-950/50 px-1.5 py-0.5 text-[8px] text-amber-400">
            grok not found
          </span>
        )}
        {grokOk === true && (
          <span className="rounded bg-emerald-950/40 px-1.5 py-0.5 text-[8px] text-emerald-600">ready</span>
        )}
        <button
          type="button"
          onClick={() => setShowChat(false)}
          className="ml-auto rounded p-1 text-zinc-600 hover:bg-zinc-900 hover:text-zinc-300"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div ref={listRef} className="flex-1 space-y-2 overflow-y-auto p-3">
        {msgs.map((m) => (
          <div
            key={m.id}
            className={`rounded-md px-2.5 py-2 text-[11px] leading-relaxed ${
              m.role === "user"
                ? "ml-6 bg-violet-950/40 text-zinc-200"
                : m.role === "system"
                  ? "border border-zinc-800/80 text-zinc-500"
                  : m.error
                    ? "mr-4 border border-red-900/40 bg-red-950/20 text-red-300"
                    : "mr-4 bg-zinc-900/80 text-zinc-300"
            }`}
          >
            {m.role !== "system" && (
              <div className="mb-1 text-[8px] font-semibold uppercase tracking-wide text-zinc-600">
                {m.role === "user" ? "you" : "grok"}
                {m.durationMs != null && ` · ${(m.durationMs / 1000).toFixed(1)}s`}
              </div>
            )}
            <div className="whitespace-pre-wrap">{m.content}</div>
            {m.changes && <ChangesBadge changes={m.changes} />}
            {m.hcl && (
              <div className="mt-2 flex flex-wrap gap-1">
                <span className="inline-flex items-center gap-1 rounded bg-emerald-950/50 px-1.5 py-0.5 text-[9px] text-emerald-400">
                  <Check className="h-2.5 w-2.5" />
                  Applied to diagram + main.tf
                </span>
                <button
                  type="button"
                  onClick={() => applyHcl(m.hcl!)}
                  className="rounded bg-zinc-800 px-1.5 py-0.5 text-[9px] text-zinc-400 hover:text-zinc-200"
                >
                  Re-apply
                </button>
              </div>
            )}
          </div>
        ))}
        {loading && (
          <div className="mr-4 flex items-center gap-2 rounded-md bg-zinc-900/80 px-2.5 py-2 text-[11px] text-zinc-500">
            <Loader2 className="h-3 w-3 animate-spin text-violet-400" />
            Grok is editing your Terraform…
          </div>
        )}
      </div>

      {!loading && msgs.length < 5 && (
        <div className="flex flex-wrap gap-1 border-t border-zinc-800/50 px-2 py-1.5">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => send(s)}
              className="rounded-full border border-zinc-800 px-2 py-0.5 text-[9px] text-zinc-500 hover:border-violet-800 hover:text-violet-300"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      <div className="flex gap-1 border-t border-zinc-800 p-2">
        <input
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && send()}
          placeholder="Add, update, rename, or delete resources…"
          disabled={loading}
          className="min-w-0 flex-1 rounded border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-200 placeholder:text-zinc-600 focus:border-violet-800 focus:outline-none disabled:opacity-50"
        />
        <button
          type="button"
          disabled={loading || !input.trim()}
          onClick={() => send()}
          className="rounded bg-violet-600 p-2 text-white hover:bg-violet-500 disabled:opacity-40"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        </button>
      </div>
    </div>
  );
}
