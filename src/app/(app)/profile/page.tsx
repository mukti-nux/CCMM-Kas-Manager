"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Camera, Loader2, Save, ShieldCheck, UserCircle } from "lucide-react";
import { apiFetch, ApiClientError } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type { UserSummary } from "@/components/types";
import {
  Button,
  Card,
  ErrorState,
  Input,
  Label,
  PageHeader,
  Skeleton,
  Textarea,
  useToast,
} from "@/components/ui";

export default function ProfilePage() {
  const { refreshMe } = useOrg();
  const { toast } = useToast();

  const [profile, setProfile] = useState<UserSummary | null>(null);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [jobTitle, setJobTitle] = useState("");
  const [bio, setBio] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [avatarVersion, setAvatarVersion] = useState(0);
  const [avatarFailed, setAvatarFailed] = useState(false);
  const [storageNotice, setStorageNotice] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<{ user?: UserSummary } & Partial<UserSummary>>(
        "/api/v1/me/profile"
      );
      const u = data.user ?? (data as UserSummary);
      setProfile(u);
      setName(u.name ?? "");
      setPhone(u.phone ?? "");
      setJobTitle(u.jobTitle ?? "");
      setBio(u.bio ?? "");
      setAvatarFailed(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat profil pengguna.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch("/api/v1/me/profile", {
        method: "PATCH",
        body: {
          name: name.trim(),
          phone: phone.trim() || null,
          jobTitle: jobTitle.trim() || null,
          bio: bio.trim() || null,
        },
      });
      toast("Profil pribadi berhasil diperbarui.", "success");
      await Promise.all([loadProfile(), refreshMe()]);
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal menyimpan profil.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      toast("Ukuran foto maksimal 5 MB.", "error");
      return;
    }

    setUploading(true);
    setStorageNotice(null);
    try {
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch("/api/v1/me/avatar", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const payload = (await res.json()) as {
        success: boolean;
        error?: { code?: string; message?: string };
      };
      if (!res.ok || !payload.success) {
        const code = payload.error?.code;
        const msg = payload.error?.message ?? "Gagal mengunggah foto profil.";
        if (res.status === 503 || code === "STORAGE_NOT_CONFIGURED") {
          setStorageNotice(msg);
          toast("Penyimpanan file (S3/R2) belum dikonfigurasi di server.", "info");
          return;
        }
        throw new ApiClientError(code ?? "INTERNAL_ERROR", msg, res.status);
      }
      toast("Foto profil berhasil diperbarui.", "success");
      setAvatarVersion((v) => v + 1);
      setAvatarFailed(false);
      await loadProfile();
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengunggah foto profil.", "error");
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Akun Pribadi"
        title="Profil Saya"
        description="Kelola identitas pribadi Anda yang tampil pada daftar anggota, transaksi, dan audit log."
      />

      {loading ? (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          <Skeleton className="h-64 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      ) : error || !profile ? (
        <ErrorState
          message={error ?? "Profil tidak tersedia."}
          onRetry={() => void loadProfile()}
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-[300px_1fr]">
          {/* Avatar Card */}
          <Card className="flex flex-col items-center p-6 text-center">
            <div className="relative mb-4 h-28 w-28 overflow-hidden rounded-2xl border border-[#FACC15]/35 bg-[#18181C]">
              {profile.hasAvatar && !avatarFailed ? (
                <img
                  src={
                    profile.avatarUrl
                      ? avatarVersion > 0
                        ? `${profile.avatarUrl}-${avatarVersion}`
                        : profile.avatarUrl
                      : `/api/v1/me/avatar?v=${avatarVersion}`
                  }
                  alt={profile.name}
                  className="h-full w-full object-cover"
                  onError={() => setAvatarFailed(true)}
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center font-mono text-2xl font-bold text-[#FACC15]">
                  {profile.name.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>

            <h2 className="text-base font-semibold text-zinc-100">{profile.name}</h2>
            <p className="mt-0.5 font-mono text-xs text-zinc-500">{profile.email}</p>
            {profile.jobTitle && (
              <p className="mt-2 rounded-full border border-[#FACC15]/30 bg-[#FACC15]/10 px-3 py-0.5 text-[11px] font-medium text-[#FACC15]">
                {profile.jobTitle}
              </p>
            )}

            <label className="mt-5 inline-flex h-9 w-full cursor-pointer items-center justify-center gap-2 rounded-lg border border-[#242429] bg-[#18181C] px-3 text-xs font-medium text-zinc-200 transition-colors hover:border-[#FACC15]/50 hover:text-[#FACC15]">
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Camera className="h-3.5 w-3.5" />
              )}
              {uploading ? "Mengunggah..." : "Ubah Foto Profil"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={uploading}
                onChange={(e) => void handleAvatarUpload(e)}
              />
            </label>
            <p className="mt-2 text-[10px] text-zinc-500">JPG, PNG, atau WebP • Maks 5 MB</p>
            {profile.avatarFileName && (
              <p className="mt-1.5 max-w-full truncate rounded border border-[#242429] bg-[#0B0B0E] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                File: {profile.avatarFileName}
              </p>
            )}

            {storageNotice && (
              <div className="mt-3 w-full rounded-lg border border-[#FACC15]/30 bg-[#FACC15]/10 p-2.5 text-left text-[11px] text-[#FDE047]">
                {storageNotice}
              </div>
            )}
          </Card>

          {/* Profile Form */}
          <Card className="p-6">
            <div className="mb-5 flex items-center gap-2.5">
              <UserCircle className="h-5 w-5 text-[#FACC15]" />
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">Informasi Pribadi</h2>
                <p className="text-xs text-zinc-500">
                  Perubahan akan langsung terlihat di seluruh organisasi yang Anda ikuti.
                </p>
              </div>
            </div>

            <form onSubmit={(e) => void handleSave(e)} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="prof-name">Nama Lengkap</Label>
                  <Input
                    id="prof-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>
                <div>
                  <Label htmlFor="prof-email">Email Akun</Label>
                  <Input
                    id="prof-email"
                    value={profile.email}
                    disabled
                    className="font-mono text-xs"
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label htmlFor="prof-phone">Nomor HP / WhatsApp</Label>
                  <Input
                    id="prof-phone"
                    placeholder="0812xxxxxxxx"
                    className="font-mono"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                  />
                </div>
                <div>
                  <Label htmlFor="prof-job">Jabatan / Posisi</Label>
                  <Input
                    id="prof-job"
                    placeholder="Contoh: Bendahara Umum"
                    value={jobTitle}
                    onChange={(e) => setJobTitle(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="prof-bio">Bio Singkat</Label>
                <Textarea
                  id="prof-bio"
                  placeholder="Catatan singkat tentang peran Anda..."
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                />
              </div>

              <div className="flex items-center justify-between border-t border-[#242429] pt-4">
                <div className="flex items-center gap-2 text-[11px] text-zinc-500">
                  <ShieldCheck className="h-3.5 w-3.5 text-[#22C55E]" />
                  Siap dimigrasikan ke Clerk pada Tahap 2
                </div>
                <Button type="submit" disabled={saving}>
                  {saving ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Simpan Profil
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}
    </div>
  );
}
