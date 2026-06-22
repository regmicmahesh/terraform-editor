"use client";

import { useCallback, useEffect, useState } from "react";
import { useEditorStore } from "@/store/editor";
import type { InstallableProvider } from "@/lib/types";
import { X, Search, Download, Loader2, Check, Trash2 } from "lucide-react";

export function InstallProviderModal() {
  const show = useEditorStore((s) => s.showInstall);
  const setShow = useEditorStore((s) => s.setShowInstall);
  const providers = useEditorStore((s) => s.providers);
  const setProviders = useEditorStore((s) => s.setProviders);

  const [tab, setTab] = useState<"paste" | "browse">("browse");
  const [pasteValue, setPasteValue] = useState("");
  const [search, setSearch] = useState("");
  const [catalog, setCatalog] = useState<InstallableProvider[]>([]);
  const [loading, setLoading] = useState(false);
  const [installing, setInstalling] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const installedIds = new Set(providers.map((p) => p.id));

  const loadCatalog = useCallback(async (q = "") => {
    setLoading(true);
    try {
      const res = await fetch(`/api/providers?mode=catalog&q=${encodeURIComponent(q)}`);
      const data = await res.json();
      setCatalog(data.catalog ?? []);
    } catch {
      setError("Failed to load catalog");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (show) {
      loadCatalog();
      setError(null);
      setSuccess(null);
    }
  }, [show, loadCatalog]);

  useEffect(() => {
    if (!show || tab !== "browse") return;
    const t = setTimeout(() => loadCatalog(search), 200);
    return () => clearTimeout(t);
  }, [search, show, tab, loadCatalog]);

  const install = async (query: string) => {
    setInstalling(query);
    setError(null);
    setSuccess(null);
    try {
      const res = await fetch("/api/providers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Install failed");
        return;
      }
      setProviders(data.providers);
      setSuccess(`Installed ${data.provider.name}`);
      setPasteValue("");
    } catch {
      setError("Network error");
    } finally {
      setInstalling(null);
    }
  };

  const uninstall = async (id: string) => {
    setInstalling(id);
    setError(null);
    try {
      const res = await fetch(`/api/providers?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Uninstall failed");
        return;
      }
      setProviders(data.providers);
      setSuccess("Provider removed");
    } catch {
      setError("Network error");
    } finally {
      setInstalling(null);
    }
  };

  if (!show) return null;

  const categories = [...new Set(catalog.map((c) => c.category))].sort();

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[80vh] w-full max-w-lg flex-col rounded-lg border border-zinc-800 bg-zinc-950 shadow-2xl">
        <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-3">
          <div>
            <h2 className="text-sm font-medium text-zinc-100">Install provider</h2>
            <p className="text-[10px] text-zinc-600">Add Terraform providers to your palette</p>
          </div>
          <button
            type="button"
            onClick={() => setShow(false)}
            className="rounded p-1 text-zinc-600 hover:bg-zinc-900 hover:text-zinc-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-1 border-b border-zinc-800 px-4 pt-2">
          {(["browse", "paste"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`border-b-2 px-3 pb-2 text-[11px] capitalize ${
                tab === t
                  ? "border-zinc-300 text-zinc-200"
                  : "border-transparent text-zinc-600 hover:text-zinc-400"
              }`}
            >
              {t === "browse" ? "Browse catalog" : "Paste name"}
            </button>
          ))}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {error && (
            <div className="mb-3 rounded border border-red-900/50 bg-red-950/30 px-3 py-2 text-[11px] text-red-400">
              {error}
            </div>
          )}
          {success && (
            <div className="mb-3 flex items-center gap-1.5 rounded border border-emerald-900/50 bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-400">
              <Check className="h-3 w-3" />
              {success}
            </div>
          )}

          {tab === "paste" ? (
            <div className="space-y-3">
              <p className="text-[11px] text-zinc-500">
                Enter a provider name or full source. Examples:{" "}
                <code className="text-zinc-400">azurerm</code>,{" "}
                <code className="text-zinc-400">hashicorp/google</code>,{" "}
                <code className="text-zinc-400">kreuzwerker/docker</code>
              </p>
              <div className="flex gap-2">
                <input
                  value={pasteValue}
                  onChange={(e) => setPasteValue(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && pasteValue.trim() && install(pasteValue.trim())}
                  placeholder="hashicorp/azurerm"
                  className="flex-1 rounded border border-zinc-800 bg-zinc-900 px-3 py-2 font-mono text-xs text-zinc-200 placeholder:text-zinc-700 focus:border-zinc-600 focus:outline-none"
                />
                <button
                  type="button"
                  disabled={!pasteValue.trim() || installing === pasteValue.trim()}
                  onClick={() => install(pasteValue.trim())}
                  className="flex items-center gap-1.5 rounded bg-zinc-100 px-3 py-2 text-xs font-medium text-zinc-900 hover:bg-white disabled:opacity-40"
                >
                  {installing === pasteValue.trim() ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  Install
                </button>
              </div>

              <div className="pt-2">
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
                  Installed
                </div>
                <div className="space-y-1">
                  {providers.map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center gap-2 rounded border border-zinc-800/80 px-2.5 py-1.5"
                    >
                      <span className="text-[11px] text-zinc-300">{p.name}</span>
                      <span className="font-mono text-[9px] text-zinc-600">{p.source}</span>
                      <button
                        type="button"
                        onClick={() => uninstall(p.id)}
                        disabled={installing === p.id}
                        className="ml-auto rounded p-1 text-zinc-700 hover:bg-zinc-900 hover:text-red-400"
                        title="Uninstall (built-ins cannot be removed)"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-600" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search providers…"
                  className="w-full rounded border border-zinc-800 bg-zinc-900 py-2 pl-8 pr-3 text-xs text-zinc-200 placeholder:text-zinc-600 focus:border-zinc-600 focus:outline-none"
                />
              </div>

              {loading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-5 w-5 animate-spin text-zinc-600" />
                </div>
              ) : (
                categories.map((cat) => {
                  const items = catalog.filter((c) => c.category === cat);
                  if (!items.length) return null;
                  return (
                    <div key={cat}>
                      <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-600">
                        {cat}
                      </div>
                      <div className="space-y-1">
                        {items.map((item) => {
                          const isInstalled = installedIds.has(item.id);
                          return (
                            <div
                              key={item.id}
                              className="flex items-center gap-3 rounded border border-zinc-800/60 px-2.5 py-2 hover:border-zinc-700 hover:bg-zinc-900/50"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2">
                                  <span className="text-[12px] font-medium text-zinc-200">{item.name}</span>
                                  <span className="font-mono text-[9px] text-zinc-600">{item.source}</span>
                                </div>
                                <p className="truncate text-[10px] text-zinc-600">{item.description}</p>
                                <p className="text-[9px] text-zinc-700">
                                  {item.resources.length} resource{item.resources.length !== 1 ? "s" : ""}
                                </p>
                              </div>
                              {isInstalled ? (
                                <span className="flex shrink-0 items-center gap-1 rounded bg-zinc-900 px-2 py-1 text-[10px] text-zinc-500">
                                  <Check className="h-3 w-3" />
                                  Installed
                                </span>
                              ) : (
                                <button
                                  type="button"
                                  disabled={installing === item.id || installing === item.name}
                                  onClick={() => install(item.id)}
                                  className="flex shrink-0 items-center gap-1 rounded bg-zinc-100 px-2.5 py-1 text-[10px] font-medium text-zinc-900 hover:bg-white disabled:opacity-40"
                                >
                                  {installing === item.id || installing === item.name ? (
                                    <Loader2 className="h-3 w-3 animate-spin" />
                                  ) : (
                                    <Download className="h-3 w-3" />
                                  )}
                                  Install
                                </button>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
