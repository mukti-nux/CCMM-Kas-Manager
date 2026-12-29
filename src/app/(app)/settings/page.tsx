"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Check,
  Clock,
  Copy,
  Download,
  ExternalLink,
  ImagePlus,
  Link2,
  Loader2,
  MessageSquare,
  Save,
  ShieldCheck,
  Workflow,
} from "lucide-react";
import { apiFetch, downloadCsv, formatDateId } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type {
  OrganizationSettingsData,
  PublicReportLinkItem,
} from "@/components/types";
import {
  Button,
  Card,
  ErrorState,
  Input,
  Label,
  Modal,
  MonoBadge,
  PageHeader,
  Skeleton,
  StatusBadge,
  useToast,
} from "@/components/ui";

export default function SettingsPage() {
  const { activeOrgId, activeRole, canManageAdmin, refreshMe } = useOrg();
  const { toast } = useToast();

  const [data, setData] = useState<OrganizationSettingsData | null>(null);
  const [shareLinks, setShareLinks] = useState<PublicReportLinkItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Branding form
  const [orgName, setOrgName] = useState("");
  const [savingBranding, setSavingBranding] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<"logo" | "favicon" | null>(null);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);
  const [assetVersion, setAssetVersion] = useState(0);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // Danger Zone: Reset Database (OWNER ONLY)
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState("");
  const [resetPhrase, setResetPhrase] = useState("");
  const [deleteStorageFiles, setDeleteStorageFiles] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setError(null);
    try {
      const [res, links] = await Promise.all([
        apiFetch<OrganizationSettingsData>(
          `/api/v1/organizations/${activeOrgId}/settings`
        ),
        apiFetch<PublicReportLinkItem[] | { items: PublicReportLinkItem[] }>(
          `/api/v1/organizations/${activeOrgId}/share-links`
        ).catch(() => ({ items: [] })),
      ]);
      setData(res);
      setOrgName(res.organization.name);
      setShareLinks(Array.isArray(links) ? links : links?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat pengaturan organisasi.");
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleSaveOrgName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) return;
    setSavingBranding(true);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/settings`, {
        method: "PATCH",
        body: { name: orgName.trim() },
      });
      toast("Nama organisasi berhasil diperbarui.", "success");
      await Promise.all([loadSettings(), refreshMe()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal memperbarui nama organisasi.", "error");
    } finally {
      setSavingBranding(false);
    }
  };

  const handleBrandingUpload = async (
    kind: "logo" | "favicon",
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !activeOrgId) return;

    setUploadingAsset(kind);
    setStorageNotice(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(
        `/api/v1/organizations/${activeOrgId}/branding/${kind}`,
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
        const msg = payload.error?.message ?? `Gagal mengunggah ${kind}.`;
        if (res.status === 503 || payload.error?.code === "STORAGE_NOT_CONFIGURED") {
          setStorageNotice(msg);
          toast("Penyimpanan file (S3/R2) belum dikonfigurasi.", "info");
          return;
        }
        throw new Error(msg);
      }
      toast(`${kind === "logo" ? "Logo" : "Favicon"} organisasi diperbarui.`, "success");
      setAssetVersion((v) => v + 1);
      await Promise.all([loadSettings(), refreshMe()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : `Gagal mengunggah ${kind}.`, "error");
    } finally {
      setUploadingAsset(null);
    }
  };

  const handleToggleShareLink = async (link: PublicReportLinkItem) => {
    if (!activeOrgId) return;
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/share-links/${link.id}`, {
        method: "PATCH",
        body: { isActive: !link.isActive },
      });
      toast(
        link.isActive ? "Link share berhasil dicabut (nonaktif)." : "Link share diaktifkan.",
        "info"
      );
      await loadSettings();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal memperbarui link share.", "error");
    }
  };

  const handleCopyLink = async (link: PublicReportLinkItem) => {
    const url = `${window.location.origin}/share/${link.codeDisplay}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(link.id);
    window.setTimeout(() => setCopiedId(null), 1800);
  };

  const handleResetDatabase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId || !data) return;
    const expected = `RESET ${data.organization.slug}`;
    if (resetPhrase.trim() !== expected) {
      setResetError(`Frasa konfirmasi harus persis: ${expected}`);
      return;
    }

    setResetting(true);
    setResetError(null);
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/reset`, {
        method: "POST",
        body: {
          password: resetPassword,
          confirmPhrase: resetPhrase.trim(),
          deleteStorageFiles,
        },
      });
      toast("Data organisasi berhasil direset. Akun OWNER tetap aman.", "success");
      setResetOpen(false);
      setResetPassword("");
      setResetPhrase("");
      await loadSettings();
    } catch (err) {
      setResetError(err instanceof Error ? err.message : "Gagal mereset data organisasi.");
    } finally {
      setResetting(false);
    }
  };

  if (!canManageAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Konfigurasi" title="Pengaturan" />
        <ErrorState message="Hanya OWNER dan ADMIN yang dapat mengakses pengaturan organisasi." />
      </div>
    );
  }

  const expectedResetPhrase = data ? `RESET ${data.organization.slug}` : "";

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Konfigurasi Tenant"
        title="Pengaturan & Branding"
        description="Kelola nama, logo, favicon, link share publik, keamanan, dan reset data organisasi."
      />

      {loading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full" />
          <Skeleton className="h-32 w-full" />
        </div>
      ) : error || !data ? (
        <ErrorState
          message={error ?? "Pengaturan tidak tersedia."}
          onRetry={() => void loadSettings()}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Branding & Profile */}
          <Card className="p-6">
            <div className="mb-4 flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                <Building2 className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">Branding Organisasi</h2>
                <p className="text-xs text-zinc-500">Nama, logo, dan favicon dinamis</p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSaveOrgName(e)} className="space-y-4">
              <div>
                <Label htmlFor="org-name">Nama Organisasi</Label>
                <div className="flex gap-2">
                  <Input
                    id="org-name"
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    required
                  />
                  <Button type="submit" disabled={savingBranding}>
                    {savingBranding ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Simpan
                  </Button>
                </div>
              </div>
            </form>

            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rounded-lg border border-[#242429] bg-[#0B0B0E] p-3">
                <div className="mb-2.5 flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#242429] bg-[#141418]">
                    {data.organization.hasLogo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={
                          data.organization.logoUrl
                            ? assetVersion > 0
                              ? `${data.organization.logoUrl}-${assetVersion}`
                              : data.organization.logoUrl
                            : `/api/public/branding/logo?org=${encodeURIComponent(data.organization.slug)}&v=${assetVersion}`
                        }
                        alt="Logo organisasi"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImagePlus className="h-4 w-4 text-zinc-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-200">Logo Organisasi</p>
                    <p className="truncate font-mono text-[10px] text-zinc-400">
                      {data.organization.logoFileName ?? "Belum ada file"}
                    </p>
                  </div>
                </div>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#32323A] bg-[#111114] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-[#FACC15]/50 hover:text-[#FACC15]">
                  {uploadingAsset === "logo" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="h-4 w-4 text-[#FACC15]" />
                  )}
                  {data.organization.hasLogo ? "Ganti Logo" : "Upload Logo"}
                  <input
                    key={`logo-${assetVersion}`}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={uploadingAsset !== null}
                    onChange={(e) => void handleBrandingUpload("logo", e)}
                  />
                </label>
              </div>

              <div className="rounded-lg border border-[#242429] bg-[#0B0B0E] p-3">
                <div className="mb-2.5 flex items-center gap-2.5">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-[#242429] bg-[#141418]">
                    {data.organization.hasFavicon || data.organization.hasLogo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={
                          data.organization.faviconUrl
                            ? assetVersion > 0
                              ? `${data.organization.faviconUrl}-${assetVersion}`
                              : data.organization.faviconUrl
                            : `/api/public/branding/favicon?org=${encodeURIComponent(data.organization.slug)}&v=${assetVersion}`
                        }
                        alt="Favicon organisasi"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <ImagePlus className="h-4 w-4 text-zinc-600" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-zinc-200">Favicon Tab</p>
                    <p className="truncate font-mono text-[10px] text-zinc-400">
                      {data.organization.faviconFileName ??
                        (data.organization.hasLogo ? "Fallback ke Logo" : "Belum ada file")}
                    </p>
                  </div>
                </div>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-lg border border-dashed border-[#32323A] bg-[#111114] px-3 py-2 text-xs font-medium text-zinc-200 transition-colors hover:border-[#FACC15]/50 hover:text-[#FACC15]">
                  {uploadingAsset === "favicon" ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="h-4 w-4 text-[#FACC15]" />
                  )}
                  {data.organization.hasFavicon ? "Ganti Favicon" : "Upload Favicon"}
                  <input
                    key={`fav-${assetVersion}`}
                    type="file"
                    accept="image/png,image/webp,image/jpeg"
                    className="hidden"
                    disabled={uploadingAsset !== null}
                    onChange={(e) => void handleBrandingUpload("favicon", e)}
                  />
                </label>
              </div>
            </div>

            {storageNotice && (
              <div className="mt-3 rounded-lg border border-[#FACC15]/30 bg-[#FACC15]/10 px-3 py-2 text-[11px] text-[#FDE047]">
                {storageNotice}
              </div>
            )}

            <dl className="mt-5 divide-y divide-[#1D1D22] border-t border-[#242429] text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-zinc-500">Slug</dt>
                <dd className="font-mono text-zinc-300">{data.organization.slug}</dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-zinc-500">Mata Uang Default</dt>
                <dd>
                  <MonoBadge className="border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                    {data.organization.currency}
                  </MonoBadge>
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="flex items-center gap-1.5 text-zinc-500">
                  <Clock className="h-3.5 w-3.5" />
                  Zona Waktu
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
                . Migrasi ke <strong className="text-[#FACC15]">Clerk</strong> dijadwalkan pada
                Wave 2 Tahap 2 setelah seluruh fitur Tahap 1 hijau.
              </p>
            </div>
          </Card>

          {/* Public Share Links Manager */}
          <Card className="p-6 lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Link2 className="h-4 w-4 text-[#FACC15]" />
                <h2 className="text-sm font-semibold text-zinc-100">
                  Link Share Laporan Publik ({shareLinks.length})
                </h2>
              </div>
              <span className="text-[11px] text-zinc-500">
                Buat link baru dari halaman Detail Event
              </span>
            </div>

            {shareLinks.length === 0 ? (
              <p className="rounded-lg border border-dashed border-[#242429] bg-[#0D0D10] p-4 text-center text-xs text-zinc-500">
                Belum ada link laporan publik. Buka menu Event &amp; Belanja untuk membagikan
                laporan.
              </p>
            ) : (
              <div className="divide-y divide-[#1D1D22] rounded-lg border border-[#242429]">
                {shareLinks.map((link) => (
                  <div
                    key={link.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="truncate font-semibold text-zinc-100">{link.title}</span>
                        <StatusBadge status={link.isActive ? "ACTIVE" : "INACTIVE"} />
                      </div>
                      <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                        /share/{link.codeDisplay}
                        {link.expiresAt ? ` • Exp: ${formatDateId(link.expiresAt)}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() => void handleCopyLink(link)}
                      >
                        {copiedId === link.id ? (
                          <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        Salin
                      </Button>
                      <a
                        href={`/share/${link.codeDisplay}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-8 items-center gap-1 rounded-lg border border-[#242429] bg-[#18181C] px-2.5 text-xs text-zinc-200 hover:border-[#FACC15]/50 hover:text-[#FACC15]"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void handleToggleShareLink(link)}
                      >
                        {link.isActive ? "Cabut" : "Aktifkan"}
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>

          {/* Danger Zone: Reset Database (OWNER ONLY) */}
          {activeRole === "OWNER" && (
            <Card className="border-[#F43F5E]/40 bg-[#F43F5E]/5 p-6 lg:col-span-2">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/15 text-[#FB7185]">
                    <AlertTriangle className="h-5 w-5" />
                  </div>
                  <div>
                    <h2 className="text-sm font-semibold text-[#FB7185]">
                      Danger Zone — Reset Data Organisasi
                    </h2>
                    <p className="mt-1 max-w-2xl text-xs text-zinc-400">
                      Menghapus seluruh transaksi, rekening, kategori, event, lampiran, dan link
                      share milik organisasi ini. Record organisasi &amp; akun{" "}
                      <span className="font-mono text-zinc-200">OWNER</span> tetap dipertahankan
                      dan 1 entri <span className="font-mono text-zinc-200">DATABASE_RESET</span>{" "}
                      dicatat ke Audit Log.
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      void downloadCsv(
                        `/api/v1/organizations/${activeOrgId}/transactions/export`,
                        `backup-${data.organization.slug}-${new Date().toISOString().slice(0, 10)}.csv`
                      )
                    }
                  >
                    <Download className="h-3.5 w-3.5" />
                    Backup CSV
                  </Button>
                  <Button
                    variant="danger"
                    size="sm"
                    onClick={() => {
                      setResetError(null);
                      setResetPassword("");
                      setResetPhrase("");
                      setResetOpen(true);
                    }}
                  >
                    Reset Database Org
                  </Button>
                </div>
              </div>
            </Card>
          )}

          {/* Deferred Roadmap Notice */}
          <Card className="p-6 lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-zinc-100">
                Roadmap Integrasi (Read-Only)
              </h2>
              <MonoBadge className="border-zinc-700 bg-zinc-800/70 text-zinc-300">
                LATER
              </MonoBadge>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-dashed border-[#242429] bg-[#0D0D10] p-4">
                <div className="mb-2 flex items-center gap-2 text-zinc-200">
                  <MessageSquare className="h-4 w-4 text-[#FACC15]" />
                  <h3 className="text-xs font-semibold">WhatsApp Bot (Evolution API)</h3>
                </div>
                <p className="text-xs leading-relaxed text-zinc-500">
                  Pencatatan draft transaksi via pesan WhatsApp dengan konfirmasi eksplisit.
                </p>
              </div>
              <div className="rounded-xl border border-dashed border-[#242429] bg-[#0D0D10] p-4">
                <div className="mb-2 flex items-center gap-2 text-zinc-200">
                  <Workflow className="h-4 w-4 text-[#FACC15]" />
                  <h3 className="text-xs font-semibold">Workflow Builder Otomatis</h3>
                </div>
                <p className="text-xs leading-relaxed text-zinc-500">
                  Otomasi aturan persetujuan dan notifikasi kas di atas API ledger.
                </p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Reset Database Confirmation Modal */}
      <Modal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        title="Konfirmasi Reset Database Organisasi"
        description="Tindakan ini tidak dapat dibatalkan. Pastikan Anda sudah mengunduh Backup CSV."
      >
        <form onSubmit={(e) => void handleResetDatabase(e)} className="space-y-4">
          <div>
            <Label htmlFor="rst-pw">Verifikasi Password OWNER</Label>
            <Input
              id="rst-pw"
              type="password"
              placeholder="Masukkan password akun Anda"
              value={resetPassword}
              onChange={(e) => setResetPassword(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="rst-phrase">
              Ketik <code className="font-mono text-[#FB7185]">{expectedResetPhrase}</code> untuk
              konfirmasi
            </Label>
            <Input
              id="rst-phrase"
              className="font-mono"
              placeholder={expectedResetPhrase}
              value={resetPhrase}
              onChange={(e) => setResetPhrase(e.target.value)}
              required
            />
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={deleteStorageFiles}
              onChange={(e) => setDeleteStorageFiles(e.target.checked)}
              className="accent-[#FACC15]"
            />
            Hapus juga file lampiran &amp; branding milik organisasi di storage (jika aktif)
          </label>
          {resetError && (
            <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
              {resetError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setResetOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={resetting || resetPhrase.trim() !== expectedResetPhrase}
            >
              {resetting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Reset Permanen
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
