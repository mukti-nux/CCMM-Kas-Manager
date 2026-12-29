"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, ScrollText, Search } from "lucide-react";
import { apiFetch, formatDateId, formatShortId, isAbortError } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type { AuditLogItem, AuditLogListData } from "@/components/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  MonoBadge,
  PageHeader,
  Skeleton,
} from "@/components/ui";

export default function AuditLogsPage() {
  const { activeOrgId, canManageAdmin } = useOrg();

  const [items, setItems] = useState<AuditLogItem[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const loadLogs = useCallback(
    async (externalSignal?: AbortSignal) => {
      if (!activeOrgId) return;
      let signal = externalSignal;
      if (!signal) {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        signal = controller.signal;
      }

      setLoading(true);
      setError(null);
      try {
        const qs = new URLSearchParams({
          page: String(page),
          limit: "25",
        });
        if (debouncedSearch.trim()) qs.set("search", debouncedSearch.trim());

        const data = await apiFetch<AuditLogListData>(
          `/api/v1/organizations/${activeOrgId}/audit-logs?${qs.toString()}`,
          { signal }
        );
        if (signal.aborted) return;
        setItems(data.items ?? []);
        const meta = data.pagination;
        setTotal(meta?.total ?? data.total ?? data.items?.length ?? 0);
        setTotalPages(meta?.totalPages ?? data.totalPages ?? 1);
      } catch (err) {
        if (isAbortError(err) || signal.aborted) return;
        setError(err instanceof Error ? err.message : "Gagal memuat audit log.");
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [activeOrgId, page, debouncedSearch]
  );

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    void loadLogs(controller.signal);
    return () => controller.abort();
  }, [loadLogs]);

  if (!canManageAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Kepatuhan & Jejak" title="Audit Log" />
        <ErrorState message="Hanya OWNER dan ADMIN yang dapat membaca audit log organisasi." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Immutable Log"
        title="Audit Log"
        description="Jejak permanen seluruh perubahan sensitif pada organisasi ini (metadata telah disanitasi)."
      />

      <Card className="p-4">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
          <Input
            placeholder="Cari aksi atau entitas (contoh: TRANSACTION_VOIDED)..."
            className="pl-9 font-mono text-xs"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
      </Card>

      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="p-5">
            <ErrorState message={error} onRetry={() => void loadLogs()} />
          </div>
        ) : items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<ScrollText className="h-5 w-5" />}
              title="Belum ada catatan audit log"
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#242429] bg-[#0D0D10] font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    <th className="px-5 py-3">Waktu</th>
                    <th className="px-4 py-3">Aksi</th>
                    <th className="px-4 py-3">Entitas</th>
                    <th className="px-4 py-3">Aktor</th>
                    <th className="px-5 py-3 text-right">Metadata</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D1D22]">
                  {items.map((log) => {
                    const expanded = expandedId === log.id;
                    return (
                      <React.Fragment key={log.id}>
                        <tr className="hover:bg-[#16161B]">
                          <td className="whitespace-nowrap px-5 py-3 font-mono text-[11px] text-zinc-400">
                            {formatDateId(log.createdAt, true)}
                          </td>
                          <td className="whitespace-nowrap px-4 py-3">
                            <MonoBadge className="border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                              {log.action}
                            </MonoBadge>
                          </td>
                          <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px]">
                            <span className="text-zinc-200">{log.entityType}</span>
                            <span className="ml-2 text-zinc-500">
                              #{formatShortId(log.entityId)}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-zinc-300">
                            {log.actor?.name ?? log.actorType}
                            {log.actor?.email && (
                              <span className="block font-mono text-[10px] text-zinc-500">
                                {log.actor.email}
                              </span>
                            )}
                          </td>
                          <td className="whitespace-nowrap px-5 py-3 text-right">
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setExpandedId(expanded ? null : log.id)}
                            >
                              {expanded ? (
                                <>
                                  Tutup <ChevronUp className="h-3.5 w-3.5" />
                                </>
                              ) : (
                                <>
                                  JSON <ChevronDown className="h-3.5 w-3.5" />
                                </>
                              )}
                            </Button>
                          </td>
                        </tr>
                        {expanded && (
                          <tr className="bg-[#0B0B0E]">
                            <td colSpan={5} className="px-5 py-3">
                              <pre className="overflow-x-auto rounded-lg border border-[#242429] bg-[#09090B] p-3 font-mono text-[11px] text-zinc-300">
                                {JSON.stringify(log.metadata ?? {}, null, 2)}
                              </pre>
                            </td>
                          </tr>
                        )}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between border-t border-[#242429] px-5 py-3 text-xs text-zinc-400">
              <span className="font-mono text-[11px]">
                Total <strong className="text-zinc-200">{total}</strong> log • Hal{" "}
                <strong className="text-zinc-200">{page}</strong> / {Math.max(1, totalPages)}
              </span>
              <div className="flex items-center gap-2">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                  Prev
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                  <ChevronRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
