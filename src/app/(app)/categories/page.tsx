"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Edit3, Loader2, Plus, Power, Tags } from "lucide-react";
import { cn } from "@/lib/cn";
import { apiFetch } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type { CategoryItem, TransactionType } from "@/components/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Label,
  Modal,
  PageHeader,
  Skeleton,
  StatusBadge,
  TypeBadge,
  useToast,
} from "@/components/ui";

export default function CategoriesPage() {
  const { activeOrgId, canWriteFinance } = useOrg();
  const { toast } = useToast();

  const [tab, setTab] = useState<TransactionType>("INCOME");
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<CategoryItem | null>(null);
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const loadCategories = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<CategoryItem[] | { items: CategoryItem[] }>(
        `/api/v1/organizations/${activeOrgId}/categories`
      );
      setCategories(Array.isArray(data) ? data : data?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat kategori.");
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => {
    void loadCategories();
  }, [loadCategories]);

  const filtered = categories.filter((c) => c.type === tab);

  const openCreate = () => {
    setEditing(null);
    setName("");
    setFormError(null);
    setModalOpen(true);
  };

  const openEdit = (cat: CategoryItem) => {
    setEditing(cat);
    setName(cat.name);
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
        await apiFetch(`/api/v1/organizations/${activeOrgId}/categories/${editing.id}`, {
          method: "PATCH",
          body: { name: name.trim() },
        });
        toast("Kategori diperbarui.", "success");
      } else {
        await apiFetch(`/api/v1/organizations/${activeOrgId}/categories`, {
          method: "POST",
          body: { name: name.trim(), type: tab },
        });
        toast("Kategori baru ditambahkan.", "success");
      }
      setModalOpen(false);
      await loadCategories();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal menyimpan kategori.");
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (cat: CategoryItem) => {
    if (!activeOrgId) return;
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/categories/${cat.id}`, {
        method: "PATCH",
        body: { isActive: !cat.isActive },
      });
      toast(
        cat.isActive ? "Kategori dinonaktifkan." : "Kategori diaktifkan kembali.",
        "info"
      );
      await loadCategories();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengubah status kategori.", "error");
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Master Data"
        title="Kategori Transaksi"
        description="Pisahkan pos pemasukan dan pengeluaran agar laporan kategori akurat."
        actions={
          canWriteFinance ? (
            <Button onClick={openCreate}>
              <Plus className="h-4 w-4" />
              Tambah Kategori {tab === "INCOME" ? "Pemasukan" : "Pengeluaran"}
            </Button>
          ) : undefined
        }
      />

      {/* Tabs */}
      <div className="inline-flex rounded-lg border border-[#242429] bg-[#111114] p-1">
        <button
          type="button"
          onClick={() => setTab("INCOME")}
          className={cn(
            "rounded-md px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer",
            tab === "INCOME"
              ? "bg-[#22C55E]/15 text-[#4ADE80] border border-[#22C55E]/35"
              : "text-zinc-400 hover:text-zinc-100 border border-transparent"
          )}
        >
          Pemasukan ({categories.filter((c) => c.type === "INCOME").length})
        </button>
        <button
          type="button"
          onClick={() => setTab("EXPENSE")}
          className={cn(
            "rounded-md px-4 py-1.5 text-xs font-semibold transition-all cursor-pointer",
            tab === "EXPENSE"
              ? "bg-[#F43F5E]/15 text-[#FB7185] border border-[#F43F5E]/35"
              : "text-zinc-400 hover:text-zinc-100 border border-transparent"
          )}
        >
          Pengeluaran ({categories.filter((c) => c.type === "EXPENSE").length})
        </button>
      </div>

      {loading ? (
        <div className="space-y-2.5">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-14 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadCategories()} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Tags className="h-5 w-5" />}
          title={`Belum ada kategori ${tab === "INCOME" ? "pemasukan" : "pengeluaran"}`}
          description="Tambahkan kategori agar pencatatan transaksi lebih terstruktur."
          action={
            canWriteFinance ? (
              <Button size="sm" onClick={openCreate}>
                <Plus className="h-3.5 w-3.5" />
                Tambah Kategori
              </Button>
            ) : undefined
          }
        />
      ) : (
        <Card className="divide-y divide-[#1D1D22] overflow-hidden">
          {filtered.map((cat) => (
            <div
              key={cat.id}
              className={`flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 transition-colors hover:bg-[#16161B] ${
                !cat.isActive ? "opacity-60" : ""
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-zinc-100">{cat.name}</span>
                <TypeBadge type={cat.type} />
                <StatusBadge status={cat.isActive ? "ACTIVE" : "INACTIVE"} />
              </div>
              {canWriteFinance && (
                <div className="flex items-center gap-2">
                  <Button variant="secondary" size="sm" onClick={() => openEdit(cat)}>
                    <Edit3 className="h-3.5 w-3.5" />
                    Edit
                  </Button>
                  <Button variant="outline" size="sm" onClick={() => void toggleActive(cat)}>
                    <Power className="h-3.5 w-3.5" />
                    {cat.isActive ? "Nonaktifkan" : "Aktifkan"}
                  </Button>
                </div>
              )}
            </div>
          ))}
        </Card>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Kategori" : `Tambah Kategori ${tab === "INCOME" ? "Pemasukan" : "Pengeluaran"}`}
      >
        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <Label htmlFor="cat-name">Nama Kategori</Label>
            <Input
              id="cat-name"
              placeholder={tab === "INCOME" ? "Contoh: Iuran Anggota" : "Contoh: Operasional"}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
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
