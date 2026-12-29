"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CreditCard, Edit3, Landmark, Loader2, Plus, Power, Wallet } from "lucide-react";
import { apiFetch, formatDateId } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type { AccountType, CashAccountItem } from "@/components/types";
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
  Select,
  Skeleton,
  StatusBadge,
  useToast,
} from "@/components/ui";
import { formatRupiah } from "@/lib/format-money";

export default function AccountsPage() {
  const { activeOrgId, canWriteFinance } = useOrg();
  const { toast } = useToast();

  const [accounts, setAccounts] = useState<CashAccountItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CashAccountItem | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<AccountType>("CASH");
  const [openingBalance, setOpeningBalance] = useState("0");
  const [openingDate, setOpeningDate] = useState(new Date().toISOString().slice(0, 10));
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadAccounts = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<CashAccountItem[] | { items: CashAccountItem[] }>(
        `/api/v1/organizations/${activeOrgId}/accounts`
      );
      setAccounts(Array.isArray(data) ? data : data?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar rekening.");
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setType("CASH");
    setOpeningBalance("0");
    setOpeningDate(new Date().toISOString().slice(0, 10));
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (acc: CashAccountItem) => {
    setEditing(acc);
    setName(acc.name);
    setType(acc.type);
    setOpeningBalance(acc.openingBalance);
    setOpeningDate(acc.openingDate.slice(0, 10));
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      if (editing) {
        await apiFetch(`/api/v1/organizations/${activeOrgId}/accounts/${editing.id}`, {
          method: "PATCH",
          body: {
            name: name.trim(),
            type,
          },
        });
        toast("Rekening berhasil diperbarui.", "success");
      } else {
        await apiFetch(`/api/v1/organizations/${activeOrgId}/accounts`, {
          method: "POST",
          body: {
            name: name.trim(),
            type,
            openingBalance: openingBalance.trim().replace(",", ".") || "0",
            openingDate: new Date(`${openingDate}T00:00:00.000Z`).toISOString(),
          },
        });
        toast("Rekening baru berhasil ditambahkan.", "success");
      }
      setModalOpen(false);
      await loadAccounts();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal menyimpan rekening.");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (acc: CashAccountItem) => {
    if (!activeOrgId) return;
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/accounts/${acc.id}`, {
        method: "PATCH",
        body: { isActive: !acc.isActive },
      });
      toast(
        acc.isActive ? "Rekening dinonaktifkan." : "Rekening diaktifkan kembali.",
        "info"
      );
      await loadAccounts();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengubah status rekening.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Master Data"
        title="Rekening Kas & Bank"
        description="Kelola rekening tunai, bank, dan e-wallet organisasi. Rekening dinonaktifkan alih-alih dihapus permanen."
        actions={
          canWriteFinance ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah Rekening
            </Button>
          ) : undefined
        }
      />

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-40 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadAccounts()} />
      ) : accounts.length === 0 ? (
        <EmptyState
          icon={<Wallet className="h-5 w-5" />}
          title="Belum ada rekening"
          description="Tambahkan rekening pertama seperti Kas Utama atau BCA Organisasi."
          action={
            canWriteFinance ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Rekening
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((acc) => {
            const Icon =
              acc.type === "BANK"
                ? Landmark
                : acc.type === "EWALLET"
                ? CreditCard
                : Wallet;
            const currentBalance = acc.currentBalance ?? acc.balance ?? acc.openingBalance;
            return (
              <Card
                key={acc.id}
                className={`flex flex-col justify-between p-5 ${
                  !acc.isActive ? "opacity-65" : ""
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                        <Icon className="h-5 w-5" />
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-zinc-100">{acc.name}</h3>
                        <div className="mt-1 flex items-center gap-1.5">
                          <MonoBadge className="border-[#242429] bg-[#18181C] text-zinc-400">
                            {acc.type}
                          </MonoBadge>
                          <StatusBadge status={acc.isActive ? "ACTIVE" : "INACTIVE"} />
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 space-y-2 border-t border-[#242429] pt-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-500">Saldo Saat Ini</span>
                      <span className="font-mono text-sm font-bold text-[#FACC15] tabular-nums">
                        {formatRupiah(currentBalance)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-500">Saldo Awal</span>
                      <span className="font-mono text-zinc-300 tabular-nums">
                        {formatRupiah(acc.openingBalance)}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-500">Tanggal Pembukaan</span>
                      <span className="font-mono text-zinc-400">
                        {formatDateId(acc.openingDate)}
                      </span>
                    </div>
                  </div>
                </div>

                {canWriteFinance && (
                  <div className="mt-4 flex items-center gap-2 border-t border-[#242429] pt-3">
                    <Button
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => openEdit(acc)}
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="flex-1"
                      onClick={() => void toggleActive(acc)}
                    >
                      <Power className="h-3.5 w-3.5" />
                      {acc.isActive ? "Nonaktifkan" : "Aktifkan"}
                    </Button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Rekening" : "Tambah Rekening Baru"}
        description={
          editing
            ? "Perbarui nama atau tipe rekening."
            : "Tentukan saldo awal dan tanggal pembukaan rekening."
        }
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <Label htmlFor="acc-name">Nama Rekening</Label>
            <Input
              id="acc-name"
              placeholder="Contoh: BCA Organisasi"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="acc-type">Tipe</Label>
            <Select
              id="acc-type"
              value={type}
              onChange={(e) => setType(e.target.value as AccountType)}
            >
              <option value="CASH">CASH (Kas Tunai)</option>
              <option value="BANK">BANK (Rekening Bank)</option>
              <option value="EWALLET">EWALLET (Dompet Digital)</option>
            </Select>
          </div>
          {!editing && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="acc-opening">Saldo Awal (IDR)</Label>
                <Input
                  id="acc-opening"
                  inputMode="decimal"
                  className="font-mono tabular-nums"
                  value={openingBalance}
                  onChange={(e) => setOpeningBalance(e.target.value)}
                  required
                />
              </div>
              <div>
                <Label htmlFor="acc-date">Tanggal Saldo Awal</Label>
                <Input
                  id="acc-date"
                  type="date"
                  className="font-mono text-xs"
                  value={openingDate}
                  onChange={(e) => setOpeningDate(e.target.value)}
                  required
                />
              </div>
            </div>
          )}
          {formError && (
            <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
              {formError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setModalOpen(false)}>
              Batal
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
