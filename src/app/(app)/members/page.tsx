"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Check, Copy, Edit3, Loader2, UserPlus, Users } from "lucide-react";
import { apiFetch, formatDateId } from "@/components/api-client";
import { MembersJoinPanel } from "@/components/members-join-panel";
import { useOrg } from "@/components/org-context";
import type { MemberItem, MemberStatus, OrgRole } from "@/components/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Label,
  Modal,
  PageHeader,
  RoleBadge,
  Select,
  Skeleton,
  StatusBadge,
  useToast,
} from "@/components/ui";

export default function MembersPage() {
  const { activeOrgId, canManageAdmin, user } = useOrg();
  const { toast } = useToast();

  const [members, setMembers] = useState<MemberItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<OrgRole>("TREASURER");
  const [inviting, setInviting] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);
  const [inviteResultToken, setInviteResultToken] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [editingMember, setEditingMember] = useState<MemberItem | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDivision, setEditDivision] = useState("");
  const [savingMember, setSavingMember] = useState(false);

  const loadMembers = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<MemberItem[] | { members?: MemberItem[]; items?: MemberItem[] }>(
        `/api/v1/organizations/${activeOrgId}/members`
      );
      setMembers(Array.isArray(data) ? data : data?.members ?? data?.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat daftar anggota.");
    } finally {
      setLoading(false);
    }
  }, [activeOrgId]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrgId) return;
    setInviting(true);
    setInviteError(null);
    setInviteResultToken(null);
    try {
      const res = await apiFetch<{ token?: string; inviteToken?: string; invitation?: { token?: string } }>(
        `/api/v1/organizations/${activeOrgId}/invitations`,
        {
          method: "POST",
          body: {
            email: inviteEmail.trim(),
            role: inviteRole,
          },
        }
      );
      const token = res?.token ?? res?.inviteToken ?? res?.invitation?.token ?? null;
      setInviteResultToken(token);
      toast("Undangan anggota berhasil dibuat.", "success");
      setInviteEmail("");
      await loadMembers();
    } catch (err) {
      setInviteError(err instanceof Error ? err.message : "Gagal mengundang anggota.");
    } finally {
      setInviting(false);
    }
  };

  const handleUpdateMember = async (
    targetUserId: string,
    patch: { role?: OrgRole; status?: MemberStatus; displayTitle?: string | null; division?: string | null }
  ) => {
    if (!activeOrgId) return;
    try {
      await apiFetch(`/api/v1/organizations/${activeOrgId}/members/${targetUserId}`, {
        method: "PATCH",
        body: patch,
      });
      toast("Data anggota diperbarui.", "success");
      await loadMembers();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal memperbarui anggota.", "error");
    }
  };

  const handleSaveMemberProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMember) return;
    setSavingMember(true);
    try {
      await handleUpdateMember(editingMember.userId, {
        displayTitle: editTitle.trim() || null,
        division: editDivision.trim() || null,
      });
      setEditingMember(null);
    } finally {
      setSavingMember(false);
    }
  };

  const copyToken = async () => {
    if (!inviteResultToken) return;
    await navigator.clipboard.writeText(inviteResultToken);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  if (!canManageAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader eyebrow="Akses Organisasi" title="Anggota" />
        <ErrorState message="Hanya OWNER dan ADMIN yang dapat mengelola anggota organisasi." />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Akses & RBAC"
        title="Anggota Organisasi"
        description="Kelola peran OWNER, ADMIN, TREASURER, dan VIEWER pada tenant aktif."
        actions={
          <Button
            onClick={() => {
              setInviteError(null);
              setInviteResultToken(null);
              setInviteOpen(true);
            }}
          >
            <UserPlus className="h-4 w-4" />
            Undang Anggota
          </Button>
        }
      />

      {activeOrgId && (
        <MembersJoinPanel
          orgId={activeOrgId}
          onMemberApproved={loadMembers}
        />
      )}

      {inviteResultToken && (
        <Card glow className="p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FACC15]">
                Token Undangan Dibuat
              </p>
              <p className="mt-1 truncate font-mono text-xs text-zinc-200">
                {inviteResultToken}
              </p>
            </div>
            <Button variant="secondary" size="sm" onClick={() => void copyToken()}>
              {copied ? <Check className="h-3.5 w-3.5 text-[#4ADE80]" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Tersalin" : "Salin Token"}
            </Button>
          </div>
        </Card>
      )}

      <Card className="overflow-hidden">
        {loading ? (
          <div className="space-y-3 p-5">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : error ? (
          <div className="p-5">
            <ErrorState message={error} onRetry={() => void loadMembers()} />
          </div>
        ) : members.length === 0 ? (
          <div className="p-5">
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="Belum ada anggota"
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#242429] bg-[#0D0D10] font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="px-5 py-3">Pengguna</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Bergabung</th>
                  <th className="px-5 py-3 text-right">Ubah Akses</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D22]">
                {members.map((m) => {
                  const isSelf = m.userId === user?.id;
                  return (
                    <tr key={m.id} className="hover:bg-[#16161B]">
                      <td className="px-5 py-3">
                        <p className="font-medium text-zinc-100">
                          {m.user?.name ?? m.name ?? "-"}
                          {isSelf && (
                            <span className="ml-2 font-mono text-[10px] text-[#FACC15]">
                              (ANDA)
                            </span>
                          )}
                        </p>
                        <p className="font-mono text-[11px] text-zinc-500">
                          {m.user?.email ?? m.email ?? "-"}
                        </p>
                        {(m.displayTitle || m.division) && (
                          <p className="mt-0.5 text-[11px] text-zinc-400">
                            {[m.displayTitle, m.division].filter(Boolean).join(" • ")}
                          </p>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <RoleBadge role={m.role} />
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={m.status} />
                      </td>
                      <td className="px-4 py-3 font-mono text-[11px] text-zinc-400">
                        {formatDateId(m.createdAt)}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex items-center justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingMember(m);
                              setEditTitle(m.displayTitle ?? "");
                              setEditDivision(m.division ?? "");
                            }}
                            title="Ubah jabatan / divisi"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </Button>
                          <Select
                            className="h-8 w-32 text-xs"
                            value={m.role}
                            disabled={isSelf}
                            onChange={(e) =>
                              void handleUpdateMember(m.userId, {
                                role: e.target.value as OrgRole,
                              })
                            }
                          >
                            <option value="OWNER">OWNER</option>
                            <option value="ADMIN">ADMIN</option>
                            <option value="TREASURER">TREASURER</option>
                            <option value="VIEWER">VIEWER</option>
                          </Select>
                          <Select
                            className="h-8 w-28 text-xs"
                            value={m.status}
                            disabled={isSelf}
                            onChange={(e) =>
                              void handleUpdateMember(m.userId, {
                                status: e.target.value as MemberStatus,
                              })
                            }
                          >
                            <option value="ACTIVE">ACTIVE</option>
                            <option value="INACTIVE">INACTIVE</option>
                          </Select>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Modal
        open={Boolean(editingMember)}
        onClose={() => setEditingMember(null)}
        title="Kustomisasi Jabatan & Divisi"
        description={`Perbarui label tampilan untuk ${editingMember?.user?.name ?? editingMember?.name ?? "anggota"}.`}
      >
        <form onSubmit={(e) => void handleSaveMemberProfile(e)} className="space-y-4">
          <div>
            <Label htmlFor="mem-title">Jabatan Tampilan (displayTitle)</Label>
            <Input
              id="mem-title"
              placeholder="Contoh: Bendahara 1"
              value={editTitle}
              onChange={(e) => setEditTitle(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="mem-div">Divisi / Bidang</Label>
            <Input
              id="mem-div"
              placeholder="Contoh: Keuangan & Logistik"
              value={editDivision}
              onChange={(e) => setEditDivision(e.target.value)}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setEditingMember(null)}>
              Batal
            </Button>
            <Button type="submit" disabled={savingMember}>
              {savingMember && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Simpan
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title="Undang Anggota Baru"
        description="Server akan membuat token undangan satu kali yang aman (disimpan dalam bentuk hash)."
      >
        <form onSubmit={(e) => void handleInvite(e)} className="space-y-4">
          <div>
            <Label htmlFor="inv-email">Email Anggota</Label>
            <Input
              id="inv-email"
              type="email"
              placeholder="bendahara@organisasi.id"
              value={inviteEmail}
              onChange={(e) => setInviteEmail(e.target.value)}
              required
            />
          </div>
          <div>
            <Label htmlFor="inv-role">Role</Label>
            <Select
              id="inv-role"
              value={inviteRole}
              onChange={(e) => setInviteRole(e.target.value as OrgRole)}
            >
              <option value="TREASURER">TREASURER (Catat kas, kelola rekening/kategori)</option>
              <option value="ADMIN">ADMIN (Manajemen anggota &amp; pengaturan)</option>
              <option value="VIEWER">VIEWER (Hanya lihat laporan &amp; transaksi)</option>
              <option value="OWNER">OWNER (Akses penuh organisasi)</option>
            </Select>
          </div>
          {inviteError && (
            <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
              {inviteError}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setInviteOpen(false)}>
              Tutup
            </Button>
            <Button type="submit" disabled={inviting}>
              {inviting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Buat Undangan
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
