"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Ban,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FileText,
  Loader2,
  Paperclip,
  Plus,
  RotateCcw,
  Search,
  Trash2,
} from "lucide-react";
import {
  apiFetch,
  downloadCsv,
  formatDateId,
  formatShortId,
  isAbortError,
} from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type {
  AttachmentKind,
  CashAccountItem,
  CashTransactionItem,
  CategoryItem,
  EventItem,
  TransactionAttachmentItem,
  TransactionListData,
} from "@/components/types";
import {
  Button,
  Card,
  Drawer,
  EmptyState,
  ErrorState,
  Input,
  Label,
  Modal,
  MonoBadge,
  PageHeader,
  Select,
  Skeleton,
  SourceBadge,
  StatusBadge,
  Textarea,
  TypeBadge,
  useToast,
} from "@/components/ui";
import { formatRupiah } from "@/lib/format-money";

const TransactionModal = dynamic(
  () => import("@/components/transaction-modal").then((m) => m.TransactionModal),
  { ssr: false }
);

export default function TransactionsPage() {
  const { activeOrgId, canWriteFinance } = useOrg();
  const { toast } = useToast();

  const [items, setItems] = useState<CashTransactionItem[]>([]);
  const [accounts, setAccounts] = useState<CashAccountItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [events, setEvents] = useState<EventItem[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [total, setTotal] = useState(0);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [type, setType] = useState("");
  const [status, setStatus] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [selectedTx, setSelectedTx] = useState<CashTransactionItem | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Edit metadata state
  const [editOpen, setEditOpen] = useState(false);
  const [editDesc, setEditDesc] = useState("");
  const [editCategoryId, setEditCategoryId] = useState("");
  const [editReason, setEditReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  // Void, Reverse & Delete dialogs
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [reverseOpen, setReverseOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [uploadingAttKind, setUploadingAttKind] = useState<AttachmentKind | null>(null);
  const [attStorageNotice, setAttStorageNotice] = useState<string | null>(null);
  const listAbortRef = useRef<AbortController | null>(null);
  const detailAbortRef = useRef<AbortController | null>(null);
  const latestDetailIdRef = useRef<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(search);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const buildQueryString = useCallback(
    (includePage = true, searchOverride?: string) => {
      const params = new URLSearchParams();
      if (includePage) {
        params.set("page", String(page));
        params.set("limit", "20");
      }
      const term = (searchOverride ?? debouncedSearch).trim();
      if (term) params.set("search", term);
      if (accountId) params.set("accountId", accountId);
      if (categoryId) params.set("categoryId", categoryId);
      if (type) params.set("type", type);
      if (status) params.set("status", status);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      return params.toString();
    },
    [page, debouncedSearch, accountId, categoryId, type, status, from, to]
  );

  const loadMetadata = useCallback(async () => {
    if (!activeOrgId) return;
    try {
      const [accs, cats, evs] = await Promise.all([
        apiFetch<CashAccountItem[] | { items: CashAccountItem[] }>(
          `/api/v1/organizations/${activeOrgId}/accounts`
        ),
        apiFetch<CategoryItem[] | { items: CategoryItem[] }>(
          `/api/v1/organizations/${activeOrgId}/categories`
        ),
        apiFetch<EventItem[] | { items: EventItem[] }>(
          `/api/v1/organizations/${activeOrgId}/events`
        ).catch(() => ({ items: [] })),
      ]);
      setAccounts(Array.isArray(accs) ? accs : accs?.items ?? []);
      setCategories(Array.isArray(cats) ? cats : cats?.items ?? []);
      setEvents(Array.isArray(evs) ? evs : evs?.items ?? []);
    } catch {
      // handled in main loader
    }
  }, [activeOrgId]);

  const loadTransactions = useCallback(
    async (externalSignal?: AbortSignal) => {
      if (!activeOrgId) return;
      let controller: AbortController | null = null;
      let signal = externalSignal;
      if (!signal) {
        listAbortRef.current?.abort();
        controller = new AbortController();
        listAbortRef.current = controller;
        signal = controller.signal;
      }

      setLoading(true);
      setError(null);
      try {
        const qs = buildQueryString(true);
        const data = await apiFetch<TransactionListData>(
          `/api/v1/organizations/${activeOrgId}/transactions?${qs}`,
          { signal }
        );
        if (signal.aborted) return;
        setItems(data.items ?? []);
        const meta = data.pagination;
        setTotal(meta?.total ?? data.total ?? data.items?.length ?? 0);
        setTotalPages(meta?.totalPages ?? data.totalPages ?? 1);
      } catch (err) {
        if (isAbortError(err) || signal.aborted) return;
        setError(err instanceof Error ? err.message : "Gagal memuat daftar transaksi.");
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [activeOrgId, buildQueryString]
  );

  useEffect(() => {
    void loadMetadata();
  }, [loadMetadata]);

  useEffect(() => {
    const controller = new AbortController();
    listAbortRef.current?.abort();
    listAbortRef.current = controller;
    void loadTransactions(controller.signal);
    return () => controller.abort();
  }, [loadTransactions]);

  useEffect(() => {
    return () => {
      detailAbortRef.current?.abort();
    };
  }, []);

  const openDetail = async (tx: CashTransactionItem) => {
    if (!activeOrgId) return;
    detailAbortRef.current?.abort();
    const controller = new AbortController();
    detailAbortRef.current = controller;
    latestDetailIdRef.current = tx.id;

    setSelectedTx(tx);
    setDetailLoading(true);
    try {
      const detail = await apiFetch<CashTransactionItem | { transaction: CashTransactionItem }>(
        `/api/v1/organizations/${activeOrgId}/transactions/${tx.id}`,
        { signal: controller.signal }
      );
      if (controller.signal.aborted || latestDetailIdRef.current !== tx.id) return;
      const resolved = "transaction" in detail ? detail.transaction : detail;
      setSelectedTx(resolved);
    } catch (err) {
      if (isAbortError(err) || controller.signal.aborted) return;
      // keep summary row visible
    } finally {
      if (!controller.signal.aborted && latestDetailIdRef.current === tx.id) {
        setDetailLoading(false);
      }
    }
  };

  const handleExport = async () => {
    if (!activeOrgId) return;
    setExporting(true);
    try {
      const qs = buildQueryString(false, search);
      await downloadCsv(
        `/api/v1/organizations/${activeOrgId}/transactions/export?${qs}`,
        `transaksi-${new Date().toISOString().slice(0, 10)}.csv`
      );
      toast("Ekspor CSV berhasil diunduh.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengekspor CSV.", "error");
    } finally {
      setExporting(false);
    }
  };

  const handleEditMetadata = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !selectedTx) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/transactions/${selectedTx.id}`, {
        method: "PATCH",
        body: {
          description: editDesc.trim(),
          categoryId: editCategoryId || null,
          reason: editReason.trim() || undefined,
        },
      });
      toast("Metadata transaksi diperbarui.", "success");
      setEditOpen(false);
      setEditReason("");
      await Promise.all([loadTransactions(), openDetail(selectedTx)]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal memperbarui metadata.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleVoid = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !selectedTx) return;
    if (!voidReason.trim()) {
      setActionError("Alasan void wajib diisi.");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/transactions/${selectedTx.id}/void`, {
        method: "POST",
        body: { reason: voidReason.trim() },
      });
      toast("Transaksi berhasil di-VOID.", "success");
      setVoidOpen(false);
      setVoidReason("");
      await Promise.all([loadTransactions(), openDetail(selectedTx)]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal melakukan void transaksi.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleReverse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !selectedTx) return;
    if (!reverseReason.trim()) {
      setActionError("Alasan reversal wajib diisi.");
      return;
    }
    setActionBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/transactions/${selectedTx.id}/reverse`, {
        method: "POST",
        body: { reason: reverseReason.trim() },
      });
      toast("Transaksi reversal berhasil diposting.", "success");
      setReverseOpen(false);
      setReverseReason("");
      await Promise.all([loadTransactions(), openDetail(selectedTx)]);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal melakukan reversal transaksi.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleDeleteTransaction = async () => {
    if (!activeOrgId || !selectedTx) return;
    setActionBusy(true);
    setActionError(null);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/transactions/${selectedTx.id}`, {
        method: "DELETE",
      });
      toast("Transaksi berhasil dihapus dan saldo rekening otomatis dikembalikan.", "success");
      setDeleteOpen(false);
      setSelectedTx(null);
      await loadTransactions();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : "Gagal menghapus transaksi.");
    } finally {
      setActionBusy(false);
    }
  };

  const handleAttachmentUpload = async (
    kind: AttachmentKind,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeOrgId || !selectedTx) return;

    if (file.size > 5 * 1024 * 1024) {
      toast("Ukuran file maksimal 5 MB.", "error");
      return;
    }

    setUploadingAttKind(kind);
    setAttStorageNotice(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("kind", kind);
      const res = await fetch(
        `/api/v1/organizations/${activeOrgId}/transactions/${selectedTx.id}/attachments`,
        {
          method: "POST",
          credentials: "include",
          body: formData,
        }
      );
      const payload = (await res.json()) as {
        success: boolean;
        error?: { code?: string; message?: string };
      };
      if (!res.ok || !payload.success) {
        const msg = payload.error?.message ?? "Gagal mengunggah lampiran.";
        if (res.status === 503 || payload.error?.code === "STORAGE_NOT_CONFIGURED") {
          setAttStorageNotice(msg);
          toast("Storage S3/R2 belum dikonfigurasi.", "info");
          return;
        }
        throw new Error(msg);
      }
      toast(
        kind === "RECEIPT" ? "Foto nota berhasil diunggah." : "Foto barang berhasil diunggah.",
        "success"
      );
      await openDetail(selectedTx);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengunggah lampiran.", "error");
    } finally {
      setUploadingAttKind(null);
    }
  };

  const handleDeleteAttachment = async (att: TransactionAttachmentItem) => {
    if (!activeOrgId || !selectedTx) return;
    try {
      await apiFetch(
        `/api/v1/organizations/${activeOrgId}/transactions/${selectedTx.id}/attachments/${att.id}`,
        { method: "DELETE" }
      );
      toast("Lampiran berhasil dihapus.", "success");
      await openDetail(selectedTx);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal menghapus lampiran.", "error");
    }
  };

  const isVoided = selectedTx?.status === "VOIDED";
  const isReversed = Boolean(selectedTx?.reversedByTransaction);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Ledger Keuangan"
        title="Transaksi"
        description="Seluruh catatan kas masuk dan keluar bersifat audit-safe (tidak ada hapus fisik)."
        actions={
          <>
            <Button variant="secondary" onClick={() => void handleExport()} disabled={exporting}>
              {exporting ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Download className="h-4 w-4" />
              )}
              Ekspor CSV
            </Button>
            {canWriteFinance && (
              <Button onClick={() => setCreateOpen(true)}>
                <Plus className="h-4 w-4" />
                Catat Transaksi
              </Button>
            )}
          </>
        }
      />

      {/* Filter Bar */}
      <Card className="p-4">
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
            <Input
              placeholder="Cari keterangan transaksi..."
              className="pl-9"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <Select
            value={accountId}
            onChange={(e) => {
              setAccountId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Rekening</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </Select>
          <Select
            value={categoryId}
            onChange={(e) => {
              setCategoryId(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Kategori</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </Select>
          <Select
            value={type}
            onChange={(e) => {
              setType(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Tipe</option>
            <option value="INCOME">INCOME</option>
            <option value="EXPENSE">EXPENSE</option>
          </Select>
          <Select
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">Semua Status</option>
            <option value="POSTED">POSTED</option>
            <option value="VOIDED">VOIDED</option>
          </Select>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] uppercase text-zinc-500">Dari</span>
            <Input
              type="date"
              className="h-8 w-auto font-mono text-xs"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] uppercase text-zinc-500">Sampai</span>
            <Input
              type="date"
              className="h-8 w-auto font-mono text-xs"
              value={to}
              onChange={(e) => {
                setTo(e.target.value);
                setPage(1);
              }}
            />
          </div>
          {(search || accountId || categoryId || type || status || from || to) && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => {
                setSearch("");
                setDebouncedSearch("");
                setAccountId("");
                setCategoryId("");
                setType("");
                setStatus("");
                setFrom("");
                setTo("");
                setPage(1);
              }}
            >
              Reset Filter
            </Button>
          )}
        </div>
      </Card>

      {/* Ledger Table */}
      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="p-5">
            <ErrorState message={error} onRetry={() => void loadTransactions()} />
          </div>
        ) : items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Tidak ada transaksi ditemukan"
              description="Coba ubah filter pencarian atau catat transaksi baru."
              action={
                canWriteFinance ? (
                  <Button size="sm" onClick={() => setCreateOpen(true)}>
                    <Plus className="h-3.5 w-3.5" />
                    Catat Transaksi
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-[#242429] bg-[#0D0D10] font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                    <th className="px-5 py-3">ID / Tanggal</th>
                    <th className="px-4 py-3">Keterangan</th>
                    <th className="px-4 py-3">Rekening</th>
                    <th className="px-4 py-3">Tipe</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3">Sumber</th>
                    <th className="px-5 py-3 text-right">Nominal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1D1D22]">
                  {items.map((tx) => (
                    <tr
                      key={tx.id}
                      onClick={() => void openDetail(tx)}
                      className={`cursor-pointer transition-colors hover:bg-[#16161B] ${
                        tx.status === "VOIDED" ? "opacity-55" : ""
                      }`}
                    >
                      <td className="whitespace-nowrap px-5 py-3 font-mono">
                        <div className="text-[11px] font-medium text-[#FACC15]">
                          {formatShortId(tx.id)}
                        </div>
                        <div className="text-[10px] text-zinc-500">
                          {formatDateId(tx.occurredAt, true)}
                        </div>
                      </td>
                      <td className="max-w-[280px] px-4 py-3">
                        <p
                          className={`truncate font-medium text-zinc-100 ${
                            tx.status === "VOIDED" ? "line-through" : ""
                          }`}
                        >
                          {tx.description}
                        </p>
                        <p className="truncate text-[11px] text-zinc-500">
                          {tx.category?.name ?? "Tanpa kategori"}
                          {tx.reversalOfTransactionId && " • REVERSAL"}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-4 py-3 text-zinc-300">
                        {tx.account?.name ?? "-"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <TypeBadge type={tx.type} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <StatusBadge status={tx.status} />
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <SourceBadge source={tx.source} />
                      </td>
                      <td
                        className={`whitespace-nowrap px-5 py-3 text-right font-mono font-semibold tabular-nums ${
                          tx.type === "INCOME" ? "text-[#4ADE80]" : "text-[#FB7185]"
                        }`}
                      >
                        {tx.type === "INCOME" ? "+" : "-"}
                        {formatRupiah(tx.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            <div className="flex items-center justify-between border-t border-[#242429] px-5 py-3 text-xs text-zinc-400">
              <span className="font-mono text-[11px]">
                Total <strong className="text-zinc-200">{total}</strong> transaksi • Hal{" "}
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

      {/* Transaction Detail Drawer */}
      <Drawer
        open={Boolean(selectedTx)}
        onClose={() => {
          detailAbortRef.current?.abort();
          latestDetailIdRef.current = null;
          setSelectedTx(null);
        }}
        title={selectedTx?.description ?? "Detail Transaksi"}
        subtitle={selectedTx ? `ID: ${selectedTx.id}` : undefined}
      >
        {selectedTx && (
          <div className="space-y-5">
            {detailLoading && <Skeleton className="h-16 w-full" />}

            <div className="rounded-xl border border-[#242429] bg-[#0D0D10] p-4">
              <div className="flex flex-wrap items-center gap-2">
                <TypeBadge type={selectedTx.type} />
                <StatusBadge status={selectedTx.status} />
                <SourceBadge source={selectedTx.source} />
              </div>
              <p
                className={`mt-3 font-mono text-2xl font-bold tabular-nums ${
                  selectedTx.type === "INCOME" ? "text-[#4ADE80]" : "text-[#FB7185]"
                }`}
              >
                {selectedTx.type === "INCOME" ? "+" : "-"}
                {formatRupiah(selectedTx.amount)}
              </p>
              <p className="mt-1 font-mono text-xs text-zinc-500">
                {formatDateId(selectedTx.occurredAt, true)}
              </p>
            </div>

            <div className="grid gap-3 rounded-xl border border-[#242429] bg-[#0D0D10] p-4 text-xs sm:grid-cols-2">
              <div>
                <p className="font-mono text-[10px] uppercase text-zinc-500">Rekening</p>
                <p className="mt-0.5 font-medium text-zinc-100">
                  {selectedTx.account?.name ?? "-"}
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase text-zinc-500">Kategori</p>
                <p className="mt-0.5 font-medium text-zinc-100">
                  {selectedTx.category?.name ?? "Tanpa kategori"}
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase text-zinc-500">Dicatat Oleh</p>
                <p className="mt-0.5 font-medium text-zinc-100">
                  {selectedTx.createdBy?.name ?? selectedTx.createdByUserId.slice(0, 8)}
                </p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase text-zinc-500">Sumber</p>
                <p className="mt-0.5 font-mono text-zinc-200">{selectedTx.source}</p>
              </div>
              {selectedTx.event && (
                <div>
                  <p className="font-mono text-[10px] uppercase text-zinc-500">Event</p>
                  <p className="mt-0.5 font-medium text-[#FACC15]">{selectedTx.event.name}</p>
                </div>
              )}
              {selectedTx.quantity && (
                <div>
                  <p className="font-mono text-[10px] uppercase text-zinc-500">Qty / Satuan</p>
                  <p className="mt-0.5 font-mono text-zinc-200">
                    {selectedTx.quantity} {selectedTx.unit ?? ""}
                  </p>
                </div>
              )}
            </div>

            {/* Attachments Section (Foto Nota & Foto Barang) */}
            <div className="space-y-3 border-t border-[#242429] pt-4">
              <div className="flex items-center justify-between">
                <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  <Paperclip className="h-3.5 w-3.5" />
                  Lampiran Nota &amp; Barang ({selectedTx.attachments?.length ?? 0})
                </p>
              </div>

              {canWriteFinance && !isVoided && (
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#242429] bg-[#18181C] px-3 text-[11px] font-medium text-zinc-200 hover:border-[#FACC15]/50 hover:text-[#FACC15]">
                    {uploadingAttKind === "RECEIPT" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Upload Foto Nota
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      className="hidden"
                      disabled={uploadingAttKind !== null}
                      onChange={(e) => void handleAttachmentUpload("RECEIPT", e)}
                    />
                  </label>
                  <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-[#242429] bg-[#18181C] px-3 text-[11px] font-medium text-zinc-200 hover:border-[#FACC15]/50 hover:text-[#FACC15]">
                    {uploadingAttKind === "ITEM" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Plus className="h-3.5 w-3.5" />
                    )}
                    Upload Foto Barang
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      disabled={uploadingAttKind !== null}
                      onChange={(e) => void handleAttachmentUpload("ITEM", e)}
                    />
                  </label>
                </div>
              )}

              {attStorageNotice && (
                <div className="rounded-lg border border-[#FACC15]/30 bg-[#FACC15]/10 px-3 py-2 text-[11px] text-[#FDE047]">
                  {attStorageNotice}
                </div>
              )}

              {selectedTx.attachments && selectedTx.attachments.length > 0 && (
                <div className="grid grid-cols-2 gap-2.5">
                  {selectedTx.attachments.map((att) => {
                    const url = `/api/v1/organizations/${activeOrgId}/transactions/${selectedTx.id}/attachments/${att.id}`;
                    const isPdf = att.mimeType === "application/pdf";
                    return (
                      <div
                        key={att.id}
                        className="overflow-hidden rounded-lg border border-[#242429] bg-[#0D0D10]"
                      >
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-24 items-center justify-center bg-[#09090B]"
                        >
                          {isPdf ? (
                            <div className="flex flex-col items-center gap-1 text-zinc-400">
                              <FileText className="h-6 w-6" />
                              <span className="font-mono text-[9px]">PDF</span>
                            </div>
                          ) : (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={url}
                              alt={att.originalName}
                              width={240}
                              height={96}
                              loading="lazy"
                              className="h-full w-full object-cover"
                            />
                          )}
                        </a>
                        <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                          <MonoBadge className="border-[#242429] bg-[#18181C] text-[9px] text-zinc-400">
                            {att.kind}
                          </MonoBadge>
                          {canWriteFinance && (
                            <button
                              type="button"
                              onClick={() => void handleDeleteAttachment(att)}
                              className="rounded p-1 text-zinc-500 hover:bg-[#F43F5E]/15 hover:text-[#FB7185] cursor-pointer"
                              aria-label="Hapus lampiran"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {isVoided && (
              <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 p-3 text-xs">
                <p className="font-mono text-[10px] font-semibold uppercase text-[#FB7185]">
                  Transaksi Di-VOID
                </p>
                <p className="mt-1 text-zinc-200">
                  Alasan: {selectedTx.voidReason ?? "-"}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-zinc-400">
                  {formatDateId(selectedTx.voidedAt, true)}
                </p>
              </div>
            )}

            {/* Ledger Actions */}
            {canWriteFinance && (
              <div className="space-y-2 border-t border-[#242429] pt-4">
                <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Aksi Transaksi
                </p>
                <div className="flex flex-wrap gap-2">
                  {!isVoided && (
                    <>
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setEditDesc(selectedTx.description);
                          setEditCategoryId(selectedTx.categoryId ?? "");
                          setEditReason("");
                          setActionError(null);
                          setEditOpen(true);
                        }}
                      >
                        <Edit3 className="h-3.5 w-3.5" />
                        Edit Metadata
                      </Button>
                      <Button
                        variant="danger"
                        size="sm"
                        onClick={() => {
                          setVoidReason("");
                          setActionError(null);
                          setVoidOpen(true);
                        }}
                      >
                        <Ban className="h-3.5 w-3.5" />
                        Void Transaksi
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={isReversed}
                        onClick={() => {
                          setReverseReason("");
                          setActionError(null);
                          setReverseOpen(true);
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {isReversed ? "Sudah Di-Reverse" : "Reverse Penuh"}
                      </Button>
                    </>
                  )}
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setActionError(null);
                      setDeleteOpen(true);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Hapus
                  </Button>
                </div>
              </div>
            )}

            {!canWriteFinance && (
              <div className="rounded-lg border border-[#242429] bg-[#0D0D10] px-3 py-2 text-xs text-zinc-500">
                Mode <span className="font-mono text-zinc-300">VIEWER</span> — hanya dapat melihat
                detail transaksi tanpa hak ubah/void/reverse.
              </div>
            )}

            {/* Revision History */}
            {selectedTx.revisions && selectedTx.revisions.length > 0 && (
              <div className="space-y-2 border-t border-[#242429] pt-4">
                <p className="font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  Riwayat Revisi
                </p>
                <div className="space-y-2">
                  {selectedTx.revisions.map((rev) => (
                    <div
                      key={rev.id}
                      className="rounded-lg border border-[#242429] bg-[#0D0D10] p-3 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-semibold text-[#FACC15]">
                          {rev.action}
                        </span>
                        <span className="font-mono text-[10px] text-zinc-500">
                          {formatDateId(rev.createdAt, true)}
                        </span>
                      </div>
                      {rev.reason && (
                        <p className="mt-1 text-zinc-300">Alasan: {rev.reason}</p>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </Drawer>

      {/* Create Transaction Modal */}
      {activeOrgId && createOpen && (
        <TransactionModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          orgId={activeOrgId}
          accounts={accounts}
          categories={categories}
          events={events}
          onCreated={() => void loadTransactions()}
        />
      )}

      {/* Edit Metadata Modal */}
      <Modal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        title="Edit Metadata Transaksi"
        description="Hanya keterangan dan kategori yang dapat diperbarui. Nominal dan rekening terkunci demi integritas ledger."
      >
        <form onSubmit={(e) => void handleEditMetadata(e)} className="space-y-4">
          <div>
            <Label htmlFor="edit-desc">Keterangan</Label>
            <Textarea
              id="edit-desc"
              value={editDesc}
              onChange={(e) => setEditDesc(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="edit-cat">Kategori</Label>
            <Select
              id="edit-cat"
              value={editCategoryId}
              onChange={(e) => setEditCategoryId(e.target.value)}
            >
              <option value="">Tanpa kategori</option>
              {categories
                .filter((c) => !selectedTx || c.type === selectedTx.type)
                .map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="edit-reason">Catatan Revisi (opsional)</Label>
            <Input
              id="edit-reason"
              placeholder="Perbaikan label kategori"
              value={editReason}
              onChange={(e) => setEditReason(e.target.value)}
            />
          </div>
          {actionError && (
            <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
              {actionError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={actionBusy}>
              {actionBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan Perubahan
            </Button>
          </div>
        </form>
      </Modal>

      {/* Void Dialog */}
      <Modal
        open={voidOpen}
        onClose={() => setVoidOpen(false)}
        title="Void Transaksi"
        description="Transaksi akan ditandai VOIDED dan tidak lagi dihitung dalam saldo. Riwayat tetap tersimpan permanen di audit log."
      >
        <form onSubmit={(e) => void handleVoid(e)} className="space-y-4">
          <div>
            <Label htmlFor="void-reason">Alasan Void (wajib)</Label>
            <Textarea
              id="void-reason"
              placeholder="Contoh: Salah input nominal atau duplikasi pencatatan..."
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              required
            />
          </div>
          {actionError && (
            <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
              {actionError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setVoidOpen(false)}>
              Batal
            </Button>
            <Button type="submit" variant="danger" disabled={actionBusy}>
              {actionBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Konfirmasi Void
            </Button>
          </div>
        </form>
      </Modal>

      {/* Reverse Dialog */}
      <Modal
        open={reverseOpen}
        onClose={() => setReverseOpen(false)}
        title="Reverse Transaksi Penuh"
        description="Sistem akan membuat transaksi lawan (POSTED) baru yang menetralkan nominal transaksi asal secara atomik."
      >
        <form onSubmit={(e) => void handleReverse(e)} className="space-y-4">
          <div>
            <Label htmlFor="rev-reason">Alasan Reversal (wajib)</Label>
            <Textarea
              id="rev-reason"
              placeholder="Contoh: Koreksi penuh transaksi yang telah tutup buku..."
              value={reverseReason}
              onChange={(e) => setReverseReason(e.target.value)}
              required
            />
          </div>
          {actionError && (
            <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
              {actionError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setReverseOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={actionBusy}>
              {actionBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Posting Reversal
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Transaction Confirmation Modal */}
      <Modal
        open={deleteOpen}
        onClose={() => !actionBusy && setDeleteOpen(false)}
        title="Hapus Transaksi Permanen"
        description="Tindakan ini tidak dapat dibatalkan."
      >
        {selectedTx && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 p-4 text-xs">
              <p className="font-semibold text-zinc-100">{selectedTx.description}</p>
              <p
                className={`mt-1 font-mono text-base font-bold tabular-nums ${
                  selectedTx.type === "INCOME" ? "text-[#4ADE80]" : "text-[#FB7185]"
                }`}
              >
                {selectedTx.type === "INCOME" ? "+" : "-"}
                {formatRupiah(selectedTx.amount)}
              </p>
              <p className="mt-2 text-zinc-300">
                Menghapus transaksi akan menghapus data beserta lampirannya secara permanen dan
                otomatis mengembalikan saldo rekening{" "}
                <strong className="text-zinc-100">{selectedTx.account?.name ?? "-"}</strong>.
              </p>
            </div>
            {actionError && (
              <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
                {actionError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setDeleteOpen(false)}
                disabled={actionBusy}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                onClick={() => void handleDeleteTransaction()}
                disabled={actionBusy}
              >
                {actionBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Transaksi
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
