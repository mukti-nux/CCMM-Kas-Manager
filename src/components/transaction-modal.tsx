"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowUpRight, Camera, Loader2, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { apiFetch, generateIdempotencyKey } from "./api-client";
import type { AttachmentKind, CashAccountItem, CategoryItem, EventItem, TransactionType } from "./types";
import { Button, Input, Label, Modal, Select, Textarea, useToast } from "./ui";

interface TransactionModalProps {
  open: boolean;
  onClose: () => void;
  orgId: string;
  accounts: CashAccountItem[];
  categories: CategoryItem[];
  events?: EventItem[];
  defaultAccountId?: string;
  defaultEventId?: string;
  defaultType?: TransactionType;
  onCreated: () => void;
}

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024;

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function toLocalDateTimeInputValue(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}`;
}

export function TransactionModal({
  open,
  onClose,
  orgId,
  accounts,
  categories,
  events = [],
  defaultAccountId,
  defaultEventId = "",
  defaultType = "INCOME",
  onCreated,
}: TransactionModalProps) {
  const { toast } = useToast();
  const [type, setType] = useState<TransactionType>(defaultType);
  const [accountId, setAccountId] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [eventId, setEventId] = useState(defaultEventId);
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState("");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [occurredAt, setOccurredAt] = useState(toLocalDateTimeInputValue());
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [itemFile, setItemFile] = useState<File | null>(null);
  const [receiptPreviewUrl, setReceiptPreviewUrl] = useState<string | null>(null);
  const [itemPreviewUrl, setItemPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const wasOpenRef = useRef(false);

  const activeAccounts = useMemo(
    () => accounts.filter((a) => a.isActive !== false),
    [accounts]
  );

  const filteredCategories = useMemo(
    () => categories.filter((c) => c.type === type && c.isActive !== false),
    [categories, type]
  );

  const resolvedDefaultAccountId = useMemo(() => {
    const candidate = defaultAccountId?.trim() ?? "";
    if (
      candidate &&
      candidate.toUpperCase() !== "ALL" &&
      activeAccounts.some((acc) => acc.id === candidate)
    ) {
      return candidate;
    }
    return activeAccounts[0]?.id ?? "";
  }, [defaultAccountId, activeAccounts]);

  useEffect(() => {
    if (!receiptFile) {
      setReceiptPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(receiptFile);
    setReceiptPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [receiptFile]);

  useEffect(() => {
    if (!itemFile) {
      setItemPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(itemFile);
    setItemPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [itemFile]);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      setReceiptFile(null);
      setItemFile(null);
      return;
    }
    if (wasOpenRef.current) return;
    wasOpenRef.current = true;
    setType(defaultType);
    setAmount("");
    setCategoryId("");
    setEventId(defaultEventId);
    setQuantity("");
    setUnit("");
    setDescription("");
    setOccurredAt(toLocalDateTimeInputValue());
    setIdempotencyKey(generateIdempotencyKey("tx"));
    setReceiptFile(null);
    setItemFile(null);
    setError(null);
    setAccountId(resolvedDefaultAccountId);
  }, [open, defaultType, defaultEventId, resolvedDefaultAccountId]);

  useEffect(() => {
    if (!open) return;
    if (!accountId && resolvedDefaultAccountId) {
      setAccountId(resolvedDefaultAccountId);
    }
  }, [open, accountId, resolvedDefaultAccountId]);

  useEffect(() => {
    if (!open) return;
    if (categoryId && !filteredCategories.some((c) => c.id === categoryId)) {
      setCategoryId("");
    }
  }, [open, filteredCategories, categoryId]);

  const handleSelectPhoto = (
    kind: AttachmentKind,
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0] ?? null;
    e.target.value = "";
    if (!file) return;
    if (file.size > MAX_ATTACHMENT_BYTES) {
      setError("Ukuran foto maksimal 5 MB.");
      return;
    }
    setError(null);
    if (kind === "RECEIPT") {
      setReceiptFile(file);
    } else {
      setItemFile(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!accountId) {
      setError("Pilih rekening terlebih dahulu.");
      return;
    }

    const cleanedAmount = amount.trim().replace(",", ".");
    if (!/^\d+(\.\d{1,2})?$/.test(cleanedAmount) || cleanedAmount === "0" || cleanedAmount === "0.00") {
      setError("Nominal harus berupa angka positif (maksimal 2 desimal).");
      return;
    }

    if (!description.trim()) {
      setError("Keterangan transaksi wajib diisi.");
      return;
    }

    setSubmitting(true);
    try {
      const isoDate = occurredAt ? new Date(occurredAt).toISOString() : new Date().toISOString();
      const cleanedQty = quantity.trim().replace(",", ".");
      const created = await apiFetch<{
        transaction?: { id: string };
        id?: string;
      }>(`/api/v1/organizations/${orgId}/transactions`, {
        method: "POST",
        idempotencyKey: idempotencyKey || generateIdempotencyKey("tx"),
        body: {
          accountId,
          categoryId: categoryId || null,
          eventId: eventId || null,
          quantity: cleanedQty || null,
          unit: unit.trim() || null,
          type,
          amount: cleanedAmount,
          description: description.trim(),
          occurredAt: isoDate,
        },
      });

      const createdId = created?.transaction?.id ?? created?.id;
      const uploadTasks: Array<{ kind: AttachmentKind; file: File }> = [];
      if (receiptFile) uploadTasks.push({ kind: "RECEIPT", file: receiptFile });
      if (itemFile) uploadTasks.push({ kind: "ITEM", file: itemFile });

      if (uploadTasks.length > 0 && createdId) {
        const results = await Promise.allSettled(
          uploadTasks.map(async ({ kind, file }) => {
            const formData = new FormData();
            formData.append("kind", kind);
            formData.append("file", file);
            const res = await fetch(
              `/api/v1/organizations/${orgId}/transactions/${createdId}/attachments`,
              {
                method: "POST",
                credentials: "include",
                body: formData,
              }
            );
            const payload = (await res.json().catch(() => null)) as {
              success?: boolean;
              error?: { message?: string };
            } | null;
            if (!res.ok || !payload?.success) {
              throw new Error(payload?.error?.message ?? "Gagal mengunggah foto.");
            }
          })
        );

        const failedCount = results.filter((r) => r.status === "rejected").length;
        if (failedCount === 0) {
          toast("Transaksi & dokumentasi berhasil disimpan.", "success");
        } else {
          toast(
            "Transaksi tersimpan, tetapi sebagian foto gagal diunggah. Anda dapat mengunggah foto nanti dari detail transaksi.",
            "info"
          );
        }
      } else {
        toast("Transaksi berhasil dicatat ke ledger.", "success");
      }

      onCreated();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal mencatat transaksi.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Catat Transaksi Baru"
      description="Transaksi dicatat secara atomik sebagai ledger POSTED dengan sumber WEB."
    >
      <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
        {/* Type Toggle */}
        <div className="grid grid-cols-2 gap-2 rounded-lg border border-[#242429] bg-[#0B0B0E] p-1">
          <button
            type="button"
            onClick={() => setType("INCOME")}
            className={cn(
              "flex h-9 items-center justify-center gap-2 rounded-md text-xs font-semibold transition-all cursor-pointer",
              type === "INCOME"
                ? "border border-[#22C55E]/40 bg-[#22C55E]/15 text-[#4ADE80]"
                : "text-zinc-400 hover:text-zinc-200"
            )}
          >
            <ArrowDownLeft className="h-3.5 w-3.5" />
            Pemasukan (INCOME)
          </button>
          <button
            type="button"
            onClick={() => setType("EXPENSE")}
            className={cn(
              "flex h-9 items-center justify-center gap-2 rounded-md text-xs font-semibold transition-all cursor-pointer",
              type === "EXPENSE"
                ? "border border-[#F43F5E]/40 bg-[#F43F5E]/15 text-[#FB7185]"
                : "text-zinc-400 hover:text-zinc-200"
            )}
          >
            <ArrowUpRight className="h-3.5 w-3.5" />
            Pengeluaran (EXPENSE)
          </button>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="tx-account">Rekening</Label>
            <Select
              id="tx-account"
              value={accountId}
              onChange={(e) => setAccountId(e.target.value)}
              required
            >
              <option value="">Pilih rekening...</option>
              {activeAccounts.map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.type})
                </option>
              ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="tx-category">Kategori</Label>
            <Select
              id="tx-category"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">Tanpa kategori</option>
              {filteredCategories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="tx-amount">Nominal (IDR)</Label>
            <Input
              id="tx-amount"
              inputMode="decimal"
              placeholder="150000.00"
              className="font-mono tabular-nums"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="tx-date">Tanggal & Waktu</Label>
            <Input
              id="tx-date"
              type="datetime-local"
              className="font-mono text-xs"
              value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)}
              required
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <Label htmlFor="tx-event">Event (opsional)</Label>
            <Select
              id="tx-event"
              value={eventId}
              onChange={(e) => setEventId(e.target.value)}
            >
              <option value="">Tanpa event</option>
              {events
                .filter((ev) => ev.status !== "ARCHIVED")
                .map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.name}
                  </option>
                ))}
            </Select>
          </div>
          <div>
            <Label htmlFor="tx-qty">Jumlah / Qty</Label>
            <Input
              id="tx-qty"
              inputMode="decimal"
              placeholder="Contoh: 2"
              className="font-mono tabular-nums"
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="tx-unit">Satuan</Label>
            <Input
              id="tx-unit"
              placeholder="pcs / dus / pak"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
            />
          </div>
        </div>

        <div>
          <Label htmlFor="tx-desc">Keterangan</Label>
          <Textarea
            id="tx-desc"
            placeholder="Contoh: Iuran anggota bulan berjalan..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
          />
        </div>

        {/* Camera Documentation (Foto Nota & Foto Barang) — visible for both INCOME & EXPENSE */}
        <div className="space-y-2.5 rounded-lg border border-[#242429] bg-[#0B0B0E] p-3">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Camera className="h-3.5 w-3.5 text-[#FACC15]" />
              Dokumentasi Kamera (Direkomendasikan)
            </span>
            <span className="font-mono text-[10px] text-zinc-500">
              Akan dikompres otomatis maks. 300 KB
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {/* Foto Nota (RECEIPT) */}
            <div className="rounded-lg border border-[#242429] bg-[#111114] p-2.5">
              <div className="mb-2 flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Foto Nota (RECEIPT)
                </span>
                {receiptFile && (
                  <button
                    type="button"
                    onClick={() => setReceiptFile(null)}
                    disabled={submitting}
                    className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-[#F43F5E]/15 hover:text-[#FB7185] cursor-pointer"
                    aria-label="Hapus foto nota"
                  >
                    <X className="h-3 w-3" />
                    Hapus
                  </button>
                )}
              </div>

              {receiptFile && receiptPreviewUrl ? (
                <div className="flex items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={receiptPreviewUrl}
                    alt="Preview Foto Nota"
                    className="h-12 w-12 shrink-0 rounded-md border border-[#242429] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium text-zinc-200">
                      {receiptFile.name}
                    </p>
                    <p className="font-mono text-[10px] text-zinc-500">
                      {formatFileSize(receiptFile.size)}
                    </p>
                    <label className="mt-0.5 inline-block cursor-pointer text-[10px] font-medium text-[#FACC15] hover:text-[#FDE047]">
                      Ambil ulang
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        disabled={submitting}
                        onChange={(e) => handleSelectPhoto("RECEIPT", e)}
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-[#32323A] bg-[#0B0B0E] px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:border-[#FACC15]/50 hover:text-[#FACC15]">
                  <Camera className="h-3.5 w-3.5" />
                  Ambil Foto Nota
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    disabled={submitting}
                    onChange={(e) => handleSelectPhoto("RECEIPT", e)}
                  />
                </label>
              )}
            </div>

            {/* Foto Barang (ITEM) */}
            <div className="rounded-lg border border-[#242429] bg-[#111114] p-2.5">
              <div className="mb-2 flex items-center justify-between gap-1">
                <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
                  Foto Barang (ITEM)
                </span>
                {itemFile && (
                  <button
                    type="button"
                    onClick={() => setItemFile(null)}
                    disabled={submitting}
                    className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 text-[10px] text-zinc-400 hover:bg-[#F43F5E]/15 hover:text-[#FB7185] cursor-pointer"
                    aria-label="Hapus foto barang"
                  >
                    <X className="h-3 w-3" />
                    Hapus
                  </button>
                )}
              </div>

              {itemFile && itemPreviewUrl ? (
                <div className="flex items-center gap-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={itemPreviewUrl}
                    alt="Preview Foto Barang"
                    className="h-12 w-12 shrink-0 rounded-md border border-[#242429] object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[11px] font-medium text-zinc-200">
                      {itemFile.name}
                    </p>
                    <p className="font-mono text-[10px] text-zinc-500">
                      {formatFileSize(itemFile.size)}
                    </p>
                    <label className="mt-0.5 inline-block cursor-pointer text-[10px] font-medium text-[#FACC15] hover:text-[#FDE047]">
                      Ambil ulang
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                        disabled={submitting}
                        onChange={(e) => handleSelectPhoto("ITEM", e)}
                      />
                    </label>
                  </div>
                </div>
              ) : (
                <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-md border border-dashed border-[#32323A] bg-[#0B0B0E] px-2.5 text-xs font-medium text-zinc-300 transition-colors hover:border-[#FACC15]/50 hover:text-[#FACC15]">
                  <Camera className="h-3.5 w-3.5" />
                  Ambil Foto Barang
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    className="hidden"
                    disabled={submitting}
                    onChange={(e) => handleSelectPhoto("ITEM", e)}
                  />
                </label>
              )}
            </div>
          </div>
        </div>

        <div className="rounded-lg border border-[#242429] bg-[#0B0B0E] px-3 py-2">
          <div className="flex items-center justify-between text-[10px] font-mono text-zinc-500">
            <span>IDEMPOTENCY-KEY</span>
            <span className="truncate pl-3 text-zinc-400">{idempotencyKey}</span>
          </div>
        </div>

        {error && (
          <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-2">
          <Button variant="secondary" onClick={onClose} disabled={submitting}>
            Batal
          </Button>
          <Button type="submit" disabled={submitting || activeAccounts.length === 0}>
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Simpan Transaksi
          </Button>
        </div>
      </form>
    </Modal>
  );
}
