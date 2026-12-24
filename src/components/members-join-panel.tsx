"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Check,
  CheckCircle2,
  Clock,
  Copy,
  KeyRound,
  Loader2,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { apiFetch, formatDateId } from "./api-client";
import type { OrgRole } from "./types";
import {
  Button,
  Card,
  Input,
  Select,
  Skeleton,
  useToast,
} from "./ui";

interface JoinCodeState {
  joinCode: string;
  joinEnabled: boolean;
}

interface OrgJoinRequest {
  id: string;
  status: "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
  note: string | null;
  assignedRole: OrgRole | null;
  assignedTitle: string | null;
  rejectReason: string | null;
  createdAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
}

export function MembersJoinPanel({
  orgId,
  onMemberApproved,
}: {
  orgId: string;
  onMemberApproved: () => Promise<void>;
}) {
  const { toast } = useToast();

  const [joinCodeState, setJoinCodeState] = useState<JoinCodeState | null>(null);
  const [requests, setRequests] = useState<OrgJoinRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [copied, setCopied] = useState(false);
  const [busyCode, setBusyCode] = useState(false);
  const [busyReqId, setBusyReqId] = useState<string | null>(null);

  // Per-request role & title draft selection before clicking Approve
  const [roleDrafts, setRoleDrafts] = useState<Record<string, OrgRole>>({});
  const [titleDrafts, setTitleDrafts] = useState<Record<string, string>>({});

  const loadPanel = useCallback(async () => {
    setLoading(true);
    try {
      const [codeRes, reqRes] = await Promise.all([
        apiFetch<JoinCodeState>(`/api/v1/organizations/${orgId}/join-code`),
        apiFetch<{ items: OrgJoinRequest[] }>(
          `/api/v1/organizations/${orgId}/join-requests`
        ),
      ]);
      setJoinCodeState(codeRes);
      setRequests(reqRes.items ?? []);
    } catch {
      // handled gracefully by keeping previous state
    } finally {
      setLoading(false);
    }
  }, [orgId]);

  useEffect(() => {
    void loadPanel();
  }, [loadPanel]);

  const handleCopyCode = async () => {
    if (!joinCodeState?.joinCode) return;
    await navigator.clipboard.writeText(joinCodeState.joinCode);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleRegenerate = async () => {
    setBusyCode(true);
    try {
      const res = await apiFetch<JoinCodeState>(
        `/api/v1/organizations/${orgId}/join-code/regenerate`,
        { method: "POST" }
      );
      setJoinCodeState(res);
      toast("Kode gabung baru dibuat. Kode lama sudah tidak berlaku.", "success");
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Gagal mengacak ulang kode.",
        "error"
      );
    } finally {
      setBusyCode(false);
    }
  };

  const handleToggleEnabled = async () => {
    if (!joinCodeState) return;
    setBusyCode(true);
    try {
      const res = await apiFetch<JoinCodeState>(
        `/api/v1/organizations/${orgId}/join-code`,
        {
          method: "PATCH",
          body: { joinEnabled: !joinCodeState.joinEnabled },
        }
      );
      setJoinCodeState(res);
      toast(
        res.joinEnabled
          ? "Pengajuan gabung diaktifkan."
          : "Pengajuan gabung dinonaktifkan.",
        "info"
      );
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Gagal mengubah status kode.",
        "error"
      );
    } finally {
      setBusyCode(false);
    }
  };

  const handleApprove = async (req: OrgJoinRequest) => {
    setBusyReqId(req.id);
    const chosenRole = roleDrafts[req.id] ?? "VIEWER";
    const chosenTitle = (titleDrafts[req.id] ?? "").trim() || null;
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/join-requests/${req.id}/approve`,
        {
          method: "POST",
          body: { role: chosenRole, displayTitle: chosenTitle },
        }
      );
      toast(
        `${req.user.name} disetujui sebagai ${chosenRole}.`,
        "success"
      );
      await Promise.all([loadPanel(), onMemberApproved()]);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Gagal menyetujui pengajuan.",
        "error"
      );
    } finally {
      setBusyReqId(null);
    }
  };

  const handleReject = async (req: OrgJoinRequest) => {
    setBusyReqId(req.id);
    try {
      await apiFetch(
        `/api/v1/organizations/${orgId}/join-requests/${req.id}/reject`,
        { method: "POST", body: {} }
      );
      toast(`Pengajuan ${req.user.name} ditolak.`, "info");
      await loadPanel();
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Gagal menolak pengajuan.",
        "error"
      );
    } finally {
      setBusyReqId(null);
    }
  };

  const pending = requests.filter((r) => r.status === "PENDING");

  if (loading) {
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-32 w-full" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Join Code Card */}
      <Card glow className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
              <KeyRound className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Kode Gabung Organisasi
              </h2>
              <p className="text-xs text-zinc-400">
                Bagikan kode ini kepada calon anggota. Setiap pengajuan tetap wajib
                disetujui OWNER/ADMIN.
              </p>
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <span className="rounded-lg border border-[#FACC15]/40 bg-[#0B0B0E] px-3 py-1.5 font-mono text-sm font-bold tracking-widest text-[#FACC15]">
                  {joinCodeState?.joinCode ?? "-"}
                </span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold ${
                    joinCodeState?.joinEnabled
                      ? "bg-[#22C55E]/15 text-[#4ADE80]"
                      : "bg-[#F43F5E]/15 text-[#FB7185]"
                  }`}
                >
                  {joinCodeState?.joinEnabled ? "AKTIF" : "NONAKTIF"}
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void handleCopyCode()}
            >
              {copied ? (
                <Check className="h-3.5 w-3.5 text-[#4ADE80]" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              {copied ? "Tersalin" : "Salin Kode"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              disabled={busyCode}
              onClick={() => void handleRegenerate()}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${busyCode ? "animate-spin" : ""}`} />
              Acak Ulang
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={busyCode}
              onClick={() => void handleToggleEnabled()}
            >
              {joinCodeState?.joinEnabled ? "Nonaktifkan" : "Aktifkan"}
            </Button>
          </div>
        </div>
      </Card>

      {/* Pending Join Requests */}
      {pending.length > 0 && (
        <Card className="p-5">
          <div className="mb-3 flex items-center gap-2">
            <Clock className="h-4 w-4 text-[#FACC15]" />
            <h3 className="text-sm font-semibold text-zinc-100">
              Pengajuan Menunggu Persetujuan ({pending.length})
            </h3>
          </div>

          <div className="space-y-3">
            {pending.map((req) => {
              const isBusy = busyReqId === req.id;
              return (
                <div
                  key={req.id}
                  className="flex flex-col gap-3 rounded-lg border border-[#242429] bg-[#0B0B0E] p-3.5 lg:flex-row lg:items-center lg:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-zinc-100">
                      {req.user.name}
                    </p>
                    <p className="font-mono text-[10px] text-zinc-400">
                      {req.user.email} • {formatDateId(req.createdAt)}
                    </p>
                    {req.note && (
                      <p className="mt-1 text-[11px] text-zinc-300">
                        Catatan: &ldquo;{req.note}&rdquo;
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="w-36">
                      <Select
                        aria-label="Pilih role anggota"
                        value={roleDrafts[req.id] ?? "VIEWER"}
                        onChange={(e) =>
                          setRoleDrafts((prev) => ({
                            ...prev,
                            [req.id]: e.target.value as OrgRole,
                          }))
                        }
                      >
                        <option value="VIEWER">VIEWER</option>
                        <option value="TREASURER">TREASURER</option>
                        <option value="ADMIN">ADMIN</option>
                      </Select>
                    </div>
                    <div className="w-40">
                      <Input
                        placeholder="Jabatan (opsional)"
                        className="h-9 text-xs"
                        value={titleDrafts[req.id] ?? ""}
                        onChange={(e) =>
                          setTitleDrafts((prev) => ({
                            ...prev,
                            [req.id]: e.target.value,
                          }))
                        }
                      />
                    </div>
                    <Button
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleApprove(req)}
                    >
                      {isBusy ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      )}
                      Setujui
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={isBusy}
                      onClick={() => void handleReject(req)}
                    >
                      <XCircle className="h-3.5 w-3.5 text-[#F43F5E]" />
                      Tolak
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
