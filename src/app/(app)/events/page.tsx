"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, CalendarDays, Loader2, Plus, Trash2 } from "lucide-react";
import { apiFetch, formatDateId } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type { EventItem, EventStatus } from "@/components/types";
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
  Textarea,
  useToast,
} from "@/components/ui";
import { formatRupiah, isPositiveAmount, parseAmountNumber } from "@/lib/format-money";

function EventStatusBadge({ status }: { status: EventStatus }) {
  if (status === "ACTIVE") {
    return (
      <MonoBadge className="border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]">
        ACTIVE
      </MonoBadge>
    );
  }
  if (status === "COMPLETED") {
    return (
      <MonoBadge className="border-[#FACC15]/35 bg-[#FACC15]/10 text-[#FACC15]">
        COMPLETED
      </MonoBadge>
    );
  }
  return (
    <MonoBadge className="border-zinc-700 bg-zinc-800/70 text-zinc-400">
      ARCHIVED
    </MonoBadge>
  );
}

export default function EventsPage() {
  const { activeOrgId, canWriteFinance } = useOrg();
  const { toast } = useToast();

  const [events, setEvents] = useState<EventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [modalOpen, setModalOpen] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [budget, setBudget] = useState("");
  const [status, setStatus] = useState<EventStatus>("ACTIVE");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [deleteTarget, setDeleteTarget] = useState<EventItem | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const loadEvents = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<EventItem[] | { items: EventItem[] }>(
        `/api/v1/organizations/${activeOrgId}/events`
      );
      setEvents(Array.isArray(data) ? data : data?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar event.");
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const cleanedBudget = budget.trim().replace(",", ".");
      await apiFetch(`/api/v1/organizations/${activeOrgId}/events`, {
        method: "POST",
        body: {
          name: name.trim(),
          description: description.trim() || null,
          startDate: startDate ? new Date(`${startDate}T00:00:00.000Z`).toISOString() : null,
          endDate: endDate ? new Date(`${endDate}T23:59:59.999Z`).toISOString() : null,
          budget: cleanedBudget || null,
          status,
        },
      });
      toast("Event berhasil dibuat.", "success");
      setModalOpen(false);
      setName("");
      setDescription("");
      setStartDate("");
      setEndDate("");
      setBudget("");
      setStatus("ACTIVE");
      await loadEvents();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Gagal membuat event.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEvent = async () => {
    if (!activeOrgId || !deleteTarget) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/events/${deleteTarget.id}`, {
        method: "DELETE",
      });
      toast("Event beserta seluruh transaksinya berhasil dihapus.", "success");
      setDeleteTarget(null);
      await loadEvents();
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : "Gagal menghapus event.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Belanja Kegiatan"
        title="Event & Anggaran"
        description="Kelompokkan pengeluaran per kegiatan beserta anggaran, nota/foto barang, dan tautan laporan publik."
        actions={
          canWriteFinance ? (
            <Button
              onClick={() => {
                setFormError(null);
                setModalOpen(true);
              }}
            >
              <Plus className="h-4 w-4" />
              Buat Event
            </Button>
          ) : undefined
        }
      />

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-48 w-full" />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error} onRetry={() => void loadEvents()} />
      ) : events.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="h-5 w-5" />}
          title="Belum ada event"
          description="Buat event untuk melacak realisasi belanja, nota, dan link laporan publik per kegiatan."
          action={
            canWriteFinance ? (
              <Button size="sm" onClick={() => setModalOpen(true)}>
                <Plus className="h-3.5 w-3.5" />
                Buat Event Pertama
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {events.map((ev) => {
            const spent = ev.totalExpense ?? "0";
            const hasBudget = ev.budget !== null && ev.budget !== undefined && isPositiveAmount(ev.budget);
            const budgetNum = hasBudget ? parseAmountNumber(ev.budget!) : 0;
            const spentNum = parseAmountNumber(spent);
            const pct = hasBudget && budgetNum > 0
              ? Math.min(100, Number(((spentNum / budgetNum) * 100).toFixed(1)))
              : 0;
            return (
              <Card
                key={ev.id}
                className="flex flex-col justify-between p-5 transition-colors hover:border-[#FACC15]/40"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-semibold text-zinc-100">{ev.name}</h3>
                    <EventStatusBadge status={ev.status} />
                  </div>
                  {ev.description && (
                    <p className="mt-1.5 line-clamp-2 text-xs text-zinc-400">
                      {ev.description}
                    </p>
                  )}
                  <p className="mt-2 font-mono text-[10px] text-zinc-500">
                    {ev.startDate ? formatDateId(ev.startDate) : "-"}
                    {ev.endDate ? ` — ${formatDateId(ev.endDate)}` : ""}
                  </p>

                  <div className="mt-4 space-y-2 border-t border-[#242429] pt-3">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-zinc-500">Total Pengeluaran</span>
                      <span className="font-mono font-semibold text-[#FB7185] tabular-nums">
                        {formatRupiah(spent)}
                      </span>
                    </div>
                    {hasBudget && (
                      <>
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-zinc-500">Anggaran</span>
                          <span className="font-mono text-zinc-300 tabular-nums">
                            {formatRupiah(ev.budget!)}
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#18181C]">
                          <div
                            className={`h-full rounded-full ${
                              pct >= 100 ? "bg-[#F43F5E]" : "bg-[#FACC15]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </>
                    )}
                    <div className="flex items-center justify-between text-[11px] text-zinc-500">
                      <span>Transaksi</span>
                      <span className="font-mono text-zinc-300">
                        {ev.transactionCount ?? 0} item
                      </span>
                    </div>
                  </div>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <Link
                    href={`/events/${ev.id}`}
                    className="inline-flex flex-1 items-center justify-between rounded-lg border border-[#242429] bg-[#18181C] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-[#FACC15]/50 hover:text-[#FACC15]"
                  >
                    Detail &amp; Laporan Event
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  {canWriteFinance && (
                    <Button
                      variant="danger"
                      size="sm"
                      onClick={() => {
                        setDeleteError(null);
                        setDeleteTarget(ev);
                      }}
                      aria-label={`Hapus event ${ev.name}`}
                      title="Hapus Event"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Buat Event Baru"
        description="Total realisasi belanja Event dihitung otomatis dari transaksi POSTED."
      >
        <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
          <div>
            <Label htmlFor="ev-name">Nama Event</Label>
            <Input
              id="ev-name"
              placeholder="Contoh: Baksos Ramadhan 2026"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="ev-desc">Deskripsi (opsional)</Label>
            <Textarea
              id="ev-desc"
              placeholder="Ringkasan kegiatan dan tujuan belanja..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="ev-start">Tanggal Mulai</Label>
              <Input
                id="ev-start"
                type="date"
                className="font-mono text-xs"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="ev-end">Tanggal Selesai</Label>
              <Input
                id="ev-end"
                type="date"
                className="font-mono text-xs"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <Label htmlFor="ev-budget">Anggaran / Budget (IDR)</Label>
              <Input
                id="ev-budget"
                inputMode="decimal"
                placeholder="5000000.00"
                className="font-mono tabular-nums"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="ev-status">Status</Label>
              <Select
                id="ev-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as EventStatus)}
              >
                <option value="ACTIVE">ACTIVE</option>
                <option value="COMPLETED">COMPLETED</option>
                <option value="ARCHIVED">ARCHIVED</option>
              </Select>
            </div>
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
              Simpan Event
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Event Confirmation Modal */}
      <Modal
        open={Boolean(deleteTarget)}
        onClose={() => !deleting && setDeleteTarget(null)}
        title="Hapus Event"
        description="Tindakan ini tidak dapat dibatalkan."
      >
        {deleteTarget && (
          <div className="space-y-4">
            <div className="rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 p-4 text-xs">
              <p className="text-sm font-semibold text-zinc-100">{deleteTarget.name}</p>
              <p className="mt-1 font-mono text-[11px] text-zinc-400">
                Jumlah transaksi: <strong className="text-zinc-200">{deleteTarget.transactionCount ?? 0}</strong> item
              </p>
              <p className="mt-2 text-zinc-300">
                Semua transaksi di dalam event ini akan ikut dihapus dan saldo rekening akan
                otomatis dikembalikan.
              </p>
            </div>
            {deleteError && (
              <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
                {deleteError}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button
                variant="secondary"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
              >
                Batal
              </Button>
              <Button
                variant="danger"
                onClick={() => void handleDeleteEvent()}
                disabled={deleting}
              >
                {deleting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                <Trash2 className="h-3.5 w-3.5" />
                Hapus Event
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
