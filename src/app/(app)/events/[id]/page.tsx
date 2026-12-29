"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  Copy,
  ExternalLink,
  Loader2,
  Plus,
  Share2,
  Trash2,
} from "lucide-react";
import { apiFetch, formatDateId, formatShortId, isAbortError } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type {
  CashAccountItem,
  CashTransactionItem,
  CategoryItem,
  EventDetail,
} from "@/components/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Label,
  Modal,
  MonoBadge,
  PageHeader,
  Skeleton,
  StatusBadge,
  TypeBadge,
  useToast,
} from "@/components/ui";
import { formatRupiah, isNegativeAmount } from "@/lib/format-money";

const TransactionModal = dynamic(
  () => import("@/components/transaction-modal").then((m) => m.TransactionModal),
  { ssr: false }
);

export default function EventDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const eventId = params?.id;
  const { activeOrgId, canWriteFinance, canManageAdmin } = useOrg();
  const { toast } = useToast();

  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [accounts, setAccounts] = useState<CashAccountItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [txModalOpen, setTxModalOpen] = useState(false);

  // Delete event & delete transaction dialogs
  const [deleteEventOpen, setDeleteEventOpen] = useState(false);
  const [deletingEvent, setDeletingEvent] = useState(false);
  const [deleteEventError, setDeleteEventError] = useState<string | null>(null);
  const [deleteTxTarget, setDeleteTxTarget] = useState<CashTransactionItem | null>(null);
  const [deletingTx, setDeletingTx] = useState(false);
  const [deleteTxError, setDeleteTxError] = useState<string | null>(null);

  // Share link modal
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTitle, setShareTitle] = useState("");
  const [shareCode, setShareCode] = useState("");
  const [shareExpires, setShareExpires] = useState("");
  const [creatingShare, setCreatingShare] = useState(false);
  const [shareError, setShareError] = useState<string | null>(null);
  const [createdShareUrl, setCreatedShareUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const activeOrgIdRef = useRef(activeOrgId);
  activeOrgIdRef.current = activeOrgId;

  const loadDetail = useCallback(
    async (externalSignal?: AbortSignal) => {
      if (!activeOrgId || !eventId) return;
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
        const ev = await apiFetch<EventDetail & { event?: EventDetail }>(
          `/api/v1/organizations/${activeOrgId}/events/${eventId}`,
          { signal }
        );
        if (signal.aborted) return;
        const resolved = ev.event
          ? { ...ev.event, summary: ev.summary, transactions: ev.transactions }
          : ev;
        setDetail(resolved);
        setShareTitle(`Laporan ${resolved.name}`);
      } catch (err) {
        if (isAbortError(err) || signal.aborted) return;
        setError(err instanceof Error ? err.message : "Gagal memuat detail event.");
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [activeOrgId, eventId]
  );

  const loadModalMetadata = useCallback(async () => {
    if (!activeOrgId) return;
    const requestedOrgId = activeOrgId;
    try {
      const [accs, cats] = await Promise.all([
        apiFetch<CashAccountItem[] | { items: CashAccountItem[] }>(
          `/api/v1/organizations/${requestedOrgId}/accounts`
        ),
        apiFetch<CategoryItem[] | { items: CategoryItem[] }>(
          `/api/v1/organizations/${requestedOrgId}/categories`
        ),
      ]);
      if (activeOrgIdRef.current !== requestedOrgId) return;
      setAccounts(Array.isArray(accs) ? accs : accs?.items ?? []);
      setCategories(Array.isArray(cats) ? cats : cats?.items ?? []);
    } catch {
      // modal handles empty account list gracefully
    }
  }, [activeOrgId]);

  const openTxModal = useCallback(() => {
    setTxModalOpen(true);
    void loadModalMetadata();
  }, [loadModalMetadata]);

  useEffect(() => {
    setAccounts([]);
    setCategories([]);
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    void loadDetail(controller.signal);
    return () => controller.abort();
  }, [loadDetail]);

  const handleCreateShareLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !eventId) return;
    const normalizedCode = shareCode.trim().toLowerCase();
    if (!/^[a-z0-9-]{4,32}$/.test(normalizedCode)) {
      setShareError("Kode harus 4–32 karakter (huruf kecil, angka, atau strip `-`).");
      return;
    }

    setCreatingShare(true);
    setShareError(null);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/share-links`, {
        method: "POST",
        body: {
          title: shareTitle.trim(),
          code: normalizedCode,
          scope: "EVENT",
          eventId,
          expiresAt: shareExpires ? new Date(`${shareExpires}T23:59:59.000Z`).toISOString() : null,
        },
      });
      const url = `${window.location.origin}/share/${normalizedCode}`;
      setCreatedShareUrl(url);
      toast("Link laporan publik berhasil dibuat.", "success");
    } catch (err) {
      setShareError(err instanceof Error ? err.message : "Gagal membuat link share.");
    } finally {
      setCreatingShare(false);
    }
  };

  const handleCopy = async () => {
    if (!createdShareUrl) return;
    await navigator.clipboard.writeText(createdShareUrl);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleDeleteEvent = async () => {
    if (!activeOrgId || !detail) return;
    setDeletingEvent(true);
    setDeleteEventError(null);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/events/${detail.id}`, {
        method: "DELETE",
      });
      toast("Event beserta seluruh transaksinya berhasil dihapus.", "success");
      setDeleteEventOpen(false);
      router.push("/events");
    } catch (err) {
      setDeleteEventError(err instanceof Error ? err.message : "Gagal menghapus event.");
    } finally {
      setDeletingEvent(false);
    }
  };

  const handleDeleteTransaction = async () => {
    if (!activeOrgId || !deleteTxTarget) return;
    setDeletingTx(true);
    setDeleteTxError(null);
    try {
      await apiFetch(
        `/api/v1/organizations/${activeOrgId}/transactions/${deleteTxTarget.id}`,
        { method: "DELETE" }
      );
      toast("Transaksi berhasil dihapus dan saldo rekening diperbarui.", "success");
      setDeleteTxTarget(null);
      await loadDetail();
    } catch (err) {
      setDeleteTxError(err instanceof Error ? err.message : "Gagal menghapus transaksi.");
    } finally {
      setDeletingTx(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-24 w-full" />
          ))}
        </div>
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-6">
        <Link
          href="/events"
          className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-[#FACC15]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Event
        </Link>
        <ErrorState
          message={error ?? "Event tidak ditemukan."}
          onRetry={() => void loadDetail()}
        />
      </div>
    );
  }

  const totalExpense = detail.summary?.totalExpense ?? detail.totalExpense ?? "0";
  const budget = detail.summary?.budget ?? detail.budget ?? null;
  const remaining = detail.summary?.remainingBudget ?? detail.remainingBudget ?? null;
  const txCount = detail.summary?.transactionCount ?? detail.transactions?.length ?? 0;
  const remainingNeg = remaining !== null && isNegativeAmount(remaining);

  return (
    <div className="space-y-6">
      <div>
        <Link
          href="/events"
          className="mb-3 inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-[#FACC15]"
        >
          <ArrowLeft className="h-3.5 w-3.5" /> Kembali ke Daftar Event
        </Link>
        <PageHeader
          eyebrow={`EVENT • ${detail.status}`}
          title={detail.name}
          description={detail.description ?? "Ringkasan realisasi belanja dan lampiran kegiatan."}
          actions={
            <>
              {(canWriteFinance || canManageAdmin) && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setShareError(null);
                    setCreatedShareUrl(null);
                    setShareCode("");
                    setShareOpen(true);
                  }}
                >
                  <Share2 className="h-4 w-4" />
                  Bagikan Laporan
                </Button>
              )}
              {canWriteFinance && (
                <>
                  <Button
                    variant="danger"
                    onClick={() => {
                      setDeleteEventError(null);
                      setDeleteEventOpen(true);
                    }}
                  >
                    <Trash2 className="h-4 w-4" />
                    Hapus Event
                  </Button>
                  <Button onClick={openTxModal}>
                    <Plus className="h-4 w-4" />
                    Catat Belanja
                  </Button>
                </>
              )}
            </>
          }
        />
      </div>

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="p-5">
          <p className="text-xs text-zinc-400">Total Pengeluaran</p>
          <p className="mt-2 font-mono text-xl font-bold text-[#FB7185] tabular-nums">
            {formatRupiah(totalExpense)}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-zinc-400">Anggaran</p>
          <p className="mt-2 font-mono text-xl font-bold text-zinc-100 tabular-nums">
            {budget ? formatRupiah(budget) : "-"}
          </p>
        </Card>
        <Card glow className="p-5">
          <p className="text-xs text-zinc-400">Sisa Anggaran</p>
          <p
            className={`mt-2 font-mono text-xl font-bold tabular-nums ${
              remainingNeg ? "text-[#FB7185]" : "text-[#FACC15]"
            }`}
          >
            {remaining !== null ? formatRupiah(remaining) : "-"}
          </p>
        </Card>
        <Card className="p-5">
          <p className="text-xs text-zinc-400">Jumlah Item</p>
          <p className="mt-2 font-mono text-xl font-bold text-zinc-100 tabular-nums">
            {txCount}
          </p>
        </Card>
      </div>

      {/* Transactions List */}
      <Card className="overflow-hidden">
        <div className="border-b border-[#242429] px-5 py-4">
          <h2 className="text-sm font-semibold text-zinc-100">Item Transaksi Event</h2>
          <p className="mt-0.5 text-xs text-zinc-500">
            Lampiran foto nota &amp; barang dapat dikelola dari halaman Transaksi.
          </p>
        </div>

        {!detail.transactions || detail.transactions.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title="Belum ada transaksi di event ini"
              description="Catat pengeluaran atau pemasukan untuk event ini."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#242429] bg-[#0D0D10] font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="px-5 py-3">ID / Tanggal</th>
                  <th className="px-4 py-3">Item</th>
                  <th className="px-4 py-3">Qty</th>
                  <th className="px-4 py-3">Rekening</th>
                  <th className="px-4 py-3">Tipe</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                  {canWriteFinance && <th className="px-4 py-3 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D22]">
                {detail.transactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className={`hover:bg-[#16161B] ${tx.status === "VOIDED" ? "opacity-55" : ""}`}
                  >
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-zinc-400">
                      <div className="text-[11px] text-[#FACC15]">{formatShortId(tx.id)}</div>
                      <div className="text-[10px] text-zinc-500">{formatDateId(tx.occurredAt)}</div>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-zinc-100">{tx.description}</p>
                      <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-zinc-500">
                        <span>{tx.category?.name ?? "Tanpa kategori"}</span>
                        {tx.attachments && tx.attachments.length > 0 && (
                          <MonoBadge className="border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                            {tx.attachments.length} LAMPIRAN
                          </MonoBadge>
                        )}
                      </div>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-300">
                      {tx.quantity ? `${tx.quantity} ${tx.unit ?? ""}`.trim() : "-"}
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
                    <td
                      className={`whitespace-nowrap px-5 py-3 text-right font-mono font-semibold tabular-nums ${
                        tx.type === "INCOME" ? "text-[#4ADE80]" : "text-[#FB7185]"
                      }`}
                    >
                      {tx.type === "INCOME" ? "+" : "-"}
                      {formatRupiah(tx.amount)}
                    </td>
                    {canWriteFinance && (
                      <td className="whitespace-nowrap px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTxError(null);
                            setDeleteTxTarget(tx);
                          }}
                          className="inline-flex rounded-md p-1.5 text-zinc-500 transition-colors hover:bg-[#F43F5E]/15 hover:text-[#FB7185] cursor-pointer"
                          aria-label={`Hapus transaksi ${tx.description}`}
                          title="Hapus transaksi"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {activeOrgId && txModalOpen && (
        <TransactionModal
          open={txModalOpen}
          onClose={() => setTxModalOpen(false)}
          orgId={activeOrgId}
          accounts={accounts}
          categories={categories}
          events={[detail]}
          defaultEventId={detail.id}
          defaultType="EXPENSE"
          onCreated={() => void loadDetail()}
        />
      )}

      {/* Share Link Modal */}
      <Modal
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        title="Bagikan Laporan Belanja Publik"
        description="Buat tautan publik tanpa login untuk event ini dengan kode pendek custom."
      >
        {createdShareUrl ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#FACC15]/35 bg-[#FACC15]/10 p-4">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FACC15]">
                Link Share Aktif
              </p>
              <p className="mt-1.5 break-all font-mono text-xs text-zinc-100">
                {createdShareUrl}
              </p>
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="secondary" onClick={() => void handleCopy()}>
                {copied ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? "Tersalin" : "Salin URL"}
              </Button>
              <a
                href={createdShareUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-9 items-center gap-2 rounded-lg bg-[#FACC15] px-3.5 text-sm font-semibold text-[#09090B] hover:bg-[#FDE047]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka Laporan
              </a>
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleCreateShareLink(e)} className="space-y-4">
            <div>
              <Label htmlFor="sh-title">Judul Laporan</Label>
              <Input
                id="sh-title"
                value={shareTitle}
                onChange={(e) => setShareTitle(e.target.value)}
                required
              />
            </div>
            <div>
              <Label htmlFor="sh-code">Kode Pendek Custom (4–32 karakter)</Label>
              <Input
                id="sh-code"
                placeholder="baksos-ramadhan-26"
                className="font-mono"
                value={shareCode}
                onChange={(e) => setShareCode(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))}
                required
              />
              <p className="mt-1 font-mono text-[10px] text-zinc-500">
                URL: /share/{shareCode || "kode-custom"}
              </p>
            </div>
            <div>
              <Label htmlFor="sh-exp">Kedaluwarsa (opsional)</Label>
              <Input
                id="sh-exp"
                type="date"
                className="font-mono text-xs"
                value={shareExpires}
                onChange={(e) => setShareExpires(e.target.value)}
              />
            </div>
            {shareError && (
              <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
                {shareError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => setShareOpen(false)}>
                Batal
              </Button>
              <Button type="submit" disabled={creatingShare}>
                {creatingShare && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Buat Link Share
              </Button>
            </div>
          </form>
        )}
      </Modal>

      {/* Delete Event Confirmation Modal */}
      <Modal
        open={deleteEventOpen}
        onClose={() => !deletingEvent && setDeleteEventOpen(false)}
        title="Hapus Event"
        description="Tindakan ini tidak dapat dibatalkan."
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 p-4 text-xs">
            <p className="text-sm font-semibold text-zinc-100">{detail.name}</p>
            <p className="mt-1 font-mono text-[11px] text-zinc-400">
              Jumlah transaksi: <strong className="text-zinc-200">{txCount}</strong> item
            </p>
            <p className="mt-2 text-zinc-300">
              Semua transaksi di dalam event ini akan ikut dihapus dan saldo rekening akan
              otomatis dikembalikan.
            </p>
          </div>
          {deleteEventError && (
            <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
              {deleteEventError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              onClick={() => setDeleteEventOpen(false)}
              disabled={deletingEvent}
            >
              Batal
            </Button>
            <Button
              variant="danger"
              onClick={() => void handleDeleteEvent()}
              disabled={deletingEvent}
            >
              {deletingEvent && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              <Trash2 className="h-3.5 w-3.5" />
              Hapus Event
            </Button>
          </div>
        </div>
      </Modal>

      {/* Delete Transaction Confirmation Modal */}
      <Modal
        open={Boolean(deleteTxTarget)}
        onClose={() => !deletingTx && setDeleteTxTarget(null)}
        title="Hapus Transaksi Permanen"
        description="Tindakan ini tidak dapat dibatalkan."
      >
        {deleteTxTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 p-4 text-xs">
              <p className="font-semibold text-zinc-100">{deleteTxTarget.description}</p>
              <p
                className={`mt-1 font-mono text-base font-bold tabular-nums ${
                  deleteTxTarget.type === "INCOME" ? "text-[#4ADE80]" : "text-[#FB7185]"
                }`}
              >
                {deleteTxTarget.type === "INCOME" ? "+" : "-"}
                {formatRupiah(deleteTxTarget.amount)}
              </p>
              <p className="mt-2 text-zinc-300">
                Menghapus transaksi akan menghapus data secara permanen dan otomatis mengembalikan
                saldo rekening{" "}
                <strong className="text-zinc-100">{deleteTxTarget.account?.name ?? "-"}</strong>.
              </p>
            </div>
            {deleteTxError && (
              <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
                {deleteTxError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setDeleteTxTarget(null)}
                disabled={deletingTx}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                onClick={() => void handleDeleteTransaction()}
                disabled={deletingTx}
              >
                {deletingTx && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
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
