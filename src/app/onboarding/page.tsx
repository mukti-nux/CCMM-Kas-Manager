"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  KeyRound,
  Loader2,
  LogOut,
  Plus,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { apiFetch, formatDateId } from "@/components/api-client";
import type { MeData } from "@/components/types";
import {
  BrandMark,
  Button,
  Card,
  Input,
  Label,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";

interface MyJoinRequest {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  note: string | null;
  assignedRole: string | null;
  assignedTitle: string | null;
  rejectReason: string | null;
  reviewedAt: string | null;
  createdAt: string;
  organization: {
    id: string;
    name: string;
    slug: string;
  };
}

function slugifyOrgName(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export default function OnboardingPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [me, setMe] = useState<MeData | null>(null);
  const [requests, setRequests] = useState<MyJoinRequest[]>([]);
  const [mode, setMode] = useState<"choose" | "create" | "join">("choose");

  // Create org form
  const [orgName, setOrgName] = useState("");
  const [orgSlug, setOrgSlug] = useState("");
  const [slugEdited, setSlugEdited] = useState(false);
  const [currency, setCurrency] = useState("IDR");
  const [timezone, setTimezone] = useState("Asia/Jakarta");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Join org form
  const [joinCode, setJoinCode] = useState("");
  const [joinNote, setJoinNote] = useState("");
  const [joining, setJoining] = useState(false);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [joinSuccess, setJoinSuccess] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meData, reqRes] = await Promise.all([
        apiFetch<MeData>("/api/v1/me"),
        apiFetch<{ items: MyJoinRequest[] }>("/api/v1/onboarding/requests").catch(() => ({
          items: [],
        })),
      ]);
      setMe(meData);
      setRequests(reqRes.items ?? []);
    } catch {
      router.replace("/login");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleLogout = async () => {
    try {
      await apiFetch("/api/v1/auth/logout", { method: "POST" });
    } catch {
      // ignore
    }
    try {
      const clerkGlobal = (window as unknown as {
        Clerk?: { signOut?: () => Promise<void> };
      }).Clerk;
      if (clerkGlobal?.signOut) {
        await clerkGlobal.signOut();
      }
    } catch {
      // ignore
    }
    window.localStorage.removeItem("ccmm_active_org_id");
    router.replace("/login");
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreating(true);
    setCreateError(null);
    try {
      const res = await apiFetch<{
        organization?: { id: string };
        id?: string;
      }>("/api/v1/organizations", {
        method: "POST",
        body: {
          name: orgName.trim(),
          slug: (orgSlug || slugifyOrgName(orgName)).trim(),
          currency,
          timezone,
        },
      });
      const newOrgId = res?.organization?.id ?? res?.id;
      if (newOrgId) {
        window.localStorage.setItem("ccmm_active_org_id", newOrgId);
      }
      router.replace("/dashboard");
    } catch (err) {
      setCreateError(
        err instanceof Error ? err.message : "Gagal membuat organisasi."
      );
    } finally {
      setCreating(false);
    }
  };

  const handleJoinOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoining(true);
    setJoinError(null);
    setJoinSuccess(null);
    try {
      const res = await apiFetch<MyJoinRequest>("/api/v1/onboarding/join", {
        method: "POST",
        body: {
          joinCode: joinCode.trim().toUpperCase(),
          note: joinNote.trim() || undefined,
        },
      });
      setJoinCode("");
      setJoinNote("");
      setJoinSuccess(
        `Pengajuan ke ${res.organization.name} berhasil dikirim! Menunggu persetujuan OWNER/ADMIN.`
      );
      await loadData();
    } catch (err) {
      setJoinError(
        err instanceof Error ? err.message : "Gagal mengirim pengajuan gabung."
      );
    } finally {
      setJoining(false);
    }
  };

  const handleCancelRequest = async (id: string) => {
    setCancellingId(id);
    try {
      await apiFetch(`/api/v1/onboarding/requests/${id}`, {
        method: "DELETE",
      });
      await loadData();
    } finally {
      setCancellingId(null);
    }
  };

  const hasOrgs = (me?.memberships?.length ?? 0) > 0;
  const pendingRequests = requests.filter((r) => r.status === "PENDING");

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#09090B] px-4 py-10 bg-tech-grid">
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[360px] w-[720px] -translate-x-1/2 rounded-full opacity-20 blur-3xl"
        style={{
          background:
            "radial-gradient(circle, rgba(250,204,21,0.35) 0%, rgba(9,9,11,0) 70%)",
        }}
      />

      <div className="relative z-10 w-full max-w-3xl space-y-6">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-4">
          <BrandMark />
          <div className="flex items-center gap-2">
            {hasOrgs && (
              <Link
                href="/dashboard"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[#242429] bg-[#141418] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-[#FACC15]/40 hover:text-[#FACC15]"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Dashboard
              </Link>
            )}
            <Button variant="ghost" size="sm" onClick={() => void handleLogout()}>
              <LogOut className="h-3.5 w-3.5" />
              Keluar
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <Skeleton className="h-52 w-full" />
            <Skeleton className="h-52 w-full" />
          </div>
        ) : (
          <>
            {/* Welcome Header */}
            <div className="space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-widest text-[#FACC15]">
                Onboarding Organisasi
              </p>
              <h1 className="text-2xl font-bold tracking-tight text-zinc-100">
                Selamat datang, {me?.user.name}
              </h1>
              <p className="text-sm text-zinc-400">
                {hasOrgs
                  ? "Buat organisasi baru sebagai OWNER atau ajukan bergabung ke organisasi lain."
                  : "Pilih langkah awal Anda untuk mulai menggunakan CCMM Kas Manager."}
              </p>
            </div>

            {/* Mode: Choose */}
            {mode === "choose" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Card
                  glow
                  className="flex flex-col justify-between p-6 transition-all hover:border-[#FACC15]/60"
                >
                  <div>
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-[#FACC15]/35 bg-[#FACC15]/10 text-[#FACC15]">
                      <Building2 className="h-5 w-5" />
                    </div>
                    <h2 className="text-base font-semibold text-zinc-100">
                      Buat Organisasi Baru
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      Anda akan otomatis menjadi{" "}
                      <span className="font-mono text-[#FACC15]">OWNER</span> dengan
                      rekening <strong>Kas Utama</strong> &amp; kategori dasar siap pakai.
                    </p>
                  </div>
                  <Button
                    className="mt-6 w-full"
                    onClick={() => {
                      setCreateError(null);
                      setMode("create");
                    }}
                  >
                    <Plus className="h-4 w-4" />
                    Jadi Owner Organisasi
                  </Button>
                </Card>

                <Card className="flex flex-col justify-between p-6 transition-all hover:border-[#FACC15]/40">
                  <div>
                    <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-xl border border-[#242429] bg-[#18181C] text-zinc-200">
                      <KeyRound className="h-5 w-5 text-[#FACC15]" />
                    </div>
                    <h2 className="text-base font-semibold text-zinc-100">
                      Gabung ke Organisasi
                    </h2>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                      Masukkan <strong>kode unik</strong> dari Owner/Admin organisasi.
                      Akses aktif setelah pengajuan disetujui &amp; jabatan ditetapkan.
                    </p>
                  </div>
                  <Button
                    variant="secondary"
                    className="mt-6 w-full"
                    onClick={() => {
                      setJoinError(null);
                      setJoinSuccess(null);
                      setMode("join");
                    }}
                  >
                    Masukkan Kode Gabung
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Card>
              </div>
            )}

            {/* Mode: Create Org */}
            {mode === "create" && (
              <Card glow className="p-6">
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-zinc-100">
                      Buat Organisasi Baru
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Anda akan otomatis menjadi OWNER organisasi ini.
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setMode("choose")}>
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Kembali
                  </Button>
                </div>

                <form onSubmit={(e) => void handleCreateOrg(e)} className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="onb-org-name">Nama Organisasi</Label>
                      <Input
                        id="onb-org-name"
                        placeholder="Contoh: CCMM Pusat"
                        value={orgName}
                        onChange={(e) => {
                          setOrgName(e.target.value);
                          if (!slugEdited) {
                            setOrgSlug(slugifyOrgName(e.target.value));
                          }
                        }}
                        required
                      />
                    </div>
                    <div>
                      <Label htmlFor="onb-org-slug">Slug URL Unik</Label>
                      <Input
                        id="onb-org-slug"
                        placeholder="ccmm-pusat"
                        className="font-mono text-xs"
                        value={orgSlug}
                        onChange={(e) => {
                          setSlugEdited(true);
                          setOrgSlug(slugifyOrgName(e.target.value));
                        }}
                        required
                      />
                    </div>
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <Label htmlFor="onb-currency">Mata Uang</Label>
                      <Select
                        id="onb-currency"
                        value={currency}
                        onChange={(e) => setCurrency(e.target.value)}
                      >
                        <option value="IDR">IDR — Rupiah</option>
                        <option value="USD">USD — US Dollar</option>
                      </Select>
                    </div>
                    <div>
                      <Label htmlFor="onb-timezone">Zona Waktu</Label>
                      <Select
                        id="onb-timezone"
                        value={timezone}
                        onChange={(e) => setTimezone(e.target.value)}
                      >
                        <option value="Asia/Jakarta">WIB (Asia/Jakarta)</option>
                        <option value="Asia/Makassar">WITA (Asia/Makassar)</option>
                        <option value="Asia/Jayapura">WIT (Asia/Jayapura)</option>
                      </Select>
                    </div>
                  </div>

                  {createError && (
                    <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
                      {createError}
                    </div>
                  )}

                  <Button type="submit" className="w-full" disabled={creating}>
                    {creating ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Building2 className="h-4 w-4" />
                    )}
                    Buat Organisasi &amp; Masuk Dashboard
                  </Button>
                </form>
              </Card>
            )}

            {/* Mode: Join Org */}
            {mode === "join" && (
              <Card glow className="p-6">
                <div className="mb-5 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-semibold text-zinc-100">
                      Gabung dengan Kode Organisasi
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Minta kode gabung unik dari Owner/Admin organisasi tujuan.
                    </p>
                  </div>
                  <Button variant="ghost" size="sm" onClick={() => setMode("choose")}>
                    <ArrowLeft className="h-3.5 w-3.5" />
                    Kembali
                  </Button>
                </div>

                <form onSubmit={(e) => void handleJoinOrg(e)} className="space-y-4">
                  <div>
                    <Label htmlFor="onb-join-code">Kode Gabung</Label>
                    <Input
                      id="onb-join-code"
                      placeholder="Contoh: CCMM-8X2K4P"
                      className="font-mono uppercase tracking-widest"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                      required
                    />
                  </div>

                  <div>
                    <Label htmlFor="onb-join-note">Catatan / Perkenalan (opsional)</Label>
                    <Textarea
                      id="onb-join-note"
                      placeholder="Mis. Bendahara divisi logistik..."
                      value={joinNote}
                      onChange={(e) => setJoinNote(e.target.value)}
                      rows={3}
                    />
                  </div>

                  {joinError && (
                    <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
                      {joinError}
                    </div>
                  )}

                  {joinSuccess && (
                    <div className="rounded-lg border border-[#22C55E]/40 bg-[#22C55E]/10 px-3 py-2 text-xs text-[#4ADE80]">
                      {joinSuccess}
                    </div>
                  )}

                  <Button type="submit" className="w-full" disabled={joining}>
                    {joining ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <KeyRound className="h-4 w-4" />
                    )}
                    Kirim Pengajuan Gabung
                  </Button>
                </form>
              </Card>
            )}

            {/* Join Requests Status Panel */}
            {requests.length > 0 && (
              <Card className="p-5">
                <div className="mb-3 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#FACC15]" />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
                      Status Pengajuan Anda ({pendingRequests.length} Menunggu)
                    </h3>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => void loadData()}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Refresh
                  </Button>
                </div>

                <div className="space-y-2.5">
                  {requests.map((r) => (
                    <div
                      key={r.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-[#242429] bg-[#0B0B0E] p-3"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          {r.status === "PENDING" && (
                            <Clock className="h-3.5 w-3.5 text-[#FACC15]" />
                          )}
                          {r.status === "APPROVED" && (
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#22C55E]" />
                          )}
                          {(r.status === "REJECTED" || r.status === "CANCELLED") && (
                            <XCircle className="h-3.5 w-3.5 text-[#F43F5E]" />
                          )}
                          <span className="truncate text-xs font-semibold text-zinc-100">
                            {r.organization.name}
                          </span>
                          <span className="rounded border border-[#242429] bg-[#18181C] px-1.5 py-0.5 font-mono text-[10px] text-zinc-300">
                            {r.status}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] text-zinc-500">
                          Diajukan {formatDateId(r.createdAt)}
                          {r.assignedRole ? ` • Role: ${r.assignedRole}` : ""}
                          {r.assignedTitle ? ` (${r.assignedTitle})` : ""}
                          {r.rejectReason ? ` • Alasan: ${r.rejectReason}` : ""}
                        </p>
                      </div>

                      {r.status === "PENDING" && (
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={cancellingId === r.id}
                          onClick={() => void handleCancelRequest(r.id)}
                        >
                          Batalkan
                        </Button>
                      )}
                      {r.status === "APPROVED" && (
                        <Button
                          size="sm"
                          onClick={() => {
                            window.localStorage.setItem(
                              "ccmm_active_org_id",
                              r.organization.id
                            );
                            router.replace("/dashboard");
                          }}
                        >
                          Masuk Dashboard
                        </Button>
                      )}
                    </div>
                  ))}
                </div>
              </Card>
            )}
          </>
        )}
      </div>
    </div>
  );
}
