"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Building2, Clock, MessageSquare, ShieldCheck, Workflow } from "lucide-react";
import { apiFetch } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type { OrganizationSettingsData } from "@/components/types";
import {
  Card,
  ErrorState,
  MonoBadge,
  PageHeader,
  Skeleton,
} from "@/components/ui";

export default function SettingsPage() {
  const { activeOrgId, canManageAdmin } = useOrg();
  const [data, setData] = useState<OrganizationSettingsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<OrganizationSettingsData>(
        `/api/v1/organizations/${activeOrgId}/settings`
      );
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat pengaturan organisasi.");
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  if (!canManageAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Konfigurasi" title="Pengaturan" />
        <ErrorState message="Hanya OWNER dan ADMIN yang dapat mengakses pengaturan organisasi." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Konfigurasi Tenant"
        title="Pengaturan Organisasi"
        description="Informasi profil organisasi, adapter autentikasi, dan roadmap integrasi tahap berikutnya."
      />

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-40 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : error || !data ? (
        <ErrorState
          message={error ?? "Pengaturan tidak tersedia."}
          onRetry={() => void loadSettings()}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Organization Profile */}
          <Card className="p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">Profil Organisasi</h2>
                <p className="text-xs text-zinc-500">Konteks tenant aktif</p>
              </div>
            </div>

            <dl className="divide-y divide-[#1D1D22] text-xs">
              <div className="flex items-center justify-between py-3">
                <dt className="text-zinc-500">Nama Organisasi</dt>
                <dd className="font-semibold text-zinc-100">{data.organization.name}</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-zinc-500">Slug</dt>
                <dd className="font-mono text-zinc-300">{data.organization.slug}</dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="text-zinc-500">Mata Uang Default</dt>
                <dd>
                  <MonoBadge className="border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                    {data.organization.currency}
                  </MonoBadge>
                </dd>
              </div>
              <div className="flex items-center justify-between py-3">
                <dt className="flex items-center gap-1.5 text-zinc-500">
                  <Clock className="h-3.5 w-3.5" />
                  Zona Waktu Laporan
                </dt>
                <dd className="font-mono text-zinc-200">{data.organization.timezone}</dd>
              </div>
            </dl>
          </Card>

          {/* Auth Adapter Info */}
          <Card className="p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 text-[#22C55E]">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">Autentikasi &amp; Keamanan</h2>
                <p className="text-xs text-zinc-500">Status adapter identitas</p>
              </div>
            </div>

            <div className="space-y-3 text-xs leading-relaxed text-zinc-400">
              <div className="flex items-center justify-between rounded-lg border border-[#242429] bg-[#0B0B0E] px-3 py-2.5">
                <span>Adapter Aktif</span>
                <MonoBadge className="border-[#22C55E]/35 bg-[#22C55E]/10 text-[#4ADE80]">
                  LOCAL_HMAC_COOKIE
                </MonoBadge>
              </div>
              <p>
                Seluruh domain service dan RBAC membaca identitas melalui abstraction{" "}
                <code className="rounded bg-[#18181C] px-1.5 py-0.5 font-mono text-zinc-200">
                  auth-adapter.ts
                </code>
                . Migrasi ke <strong className="text-[#FACC15]">Clerk</strong> pada fase
                berikutnya cukup mengganti adapter autentikasi tanpa mengubah skema ledger.
              </p>
            </div>
          </Card>

          {/* Deferred Roadmap Notice */}
          <Card className="p-6 lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-100">
                Roadmap Integrasi (Read-Only)
              </h2>
              <MonoBadge className="border-zinc-700 bg-zinc-800/70 text-zinc-300">
                WAVE 2
              </MonoBadge>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-dashed border-[#242429] bg-[#0D0D10] p-4">
                <div className="mb-2 flex items-center gap-2 text-zinc-200">
                  <MessageSquare className="h-4 w-4 text-[#FACC15]" />
                  <h3 className="text-xs font-semibold">WhatsApp Bot (Evolution API)</h3>
                </div>
                <p className="text-xs leading-relaxed text-zinc-500">
                  Pencatatan draft transaksi via pesan WhatsApp dengan konfirmasi eksplisit
                  dijadwalkan pada wave berikutnya setelah fondasi ledger web stabil.
                </p>
              </div>

              <div className="rounded-xl border border-dashed border-[#242429] bg-[#0D0D10] p-4">
                <div className="mb-2 flex items-center gap-2 text-zinc-200">
                  <Workflow className="h-4 w-4 text-[#FACC15]" />
                  <h3 className="text-xs font-semibold">Workflow Builder Otomatis</h3>
                </div>
                <p className="text-xs leading-relaxed text-zinc-500">
                  Otomasi aturan persetujuan dan notifikasi kas akan dibangun di atas API
                  ledger yang sudah terisolasi per tenant.
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
