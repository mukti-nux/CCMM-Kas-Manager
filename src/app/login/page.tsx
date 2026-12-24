"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2, ShieldCheck, Sparkles, Terminal } from "lucide-react";
import { apiFetch } from "@/components/api-client";
import type { DevAccount } from "@/components/types";
import { BrandMark, Button, Card, Input, Label, RoleBadge, Skeleton } from "@/components/ui";

const CLERK_ENABLED = Boolean(process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY);

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [devAccounts, setDevAccounts] = useState<DevAccount[]>([]);
  const [loadingDev, setLoadingDev] = useState(true);
  const [quickLoadingEmail, setQuickLoadingEmail] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function fetchDevAccounts() {
      try {
        const data = await apiFetch<DevAccount[] | { accounts: DevAccount[] }>(
          "/api/v1/auth/dev-accounts"
        );
        if (!active) return;
        const list = Array.isArray(data) ? data : data?.accounts ?? [];
        setDevAccounts(list);
      } catch {
        // dev login may be disabled in production
        if (active) setDevAccounts([]);
      } finally {
        if (active) setLoadingDev(false);
      }
    }
    void fetchDevAccounts();
    return () => {
      active = false;
    };
  }, []);

  const performLogin = async (loginEmail: string, loginPassword: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await apiFetch("/api/v1/auth/login", {
        method: "POST",
        body: { email: loginEmail, password: loginPassword },
      });
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Email atau kata sandi tidak valid.");
    } finally {
      setSubmitting(false);
      setQuickLoadingEmail(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await performLogin(email.trim(), password);
  };

  const handleDevLogin = async (account: DevAccount) => {
    setQuickLoadingEmail(account.email);
    setEmail(account.email);
    setPassword("password123");
    await performLogin(account.email, "password123");
  };

  return (
    <div className="relative flex min-h-screen flex-col justify-center overflow-hidden bg-[#09090B] px-4 py-10 bg-tech-grid">
      {/* Subtle electric yellow radial glow */}
      <div
        className="pointer-events-none absolute left-1/2 top-0 h-[360px] w-[720px] -translate-x-1/2 rounded-full opacity-20 blur-3xl"
        style={{
          background: "radial-gradient(circle, rgba(250,204,21,0.35) 0%, rgba(9,9,11,0) 70%)",
        }}
      />

      <div className="relative z-10 mx-auto w-full max-w-4xl">
        <div className="grid gap-6 lg:grid-cols-[1.05fr_1fr] lg:items-start">
          {/* Left: Login Form */}
          <Card glow className="p-6 sm:p-8">
            <div className="mb-8 flex items-center justify-between">
              <BrandMark />
              <span className="rounded border border-[#242429] bg-[#18181C] px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                v1.0
              </span>
            </div>

            <div className="mb-6">
              <h1 className="text-xl font-bold tracking-tight text-zinc-100">
                Masuk ke Ledger Organisasi
              </h1>
              <p className="mt-1 text-sm text-zinc-400">
                Kelola kas masuk, keluar, dan laporan multi-tenant secara aman dan teraudit.
              </p>
            </div>

            {CLERK_ENABLED && (
              <div className="mb-5 rounded-lg border border-[#FACC15]/40 bg-[#FACC15]/10 p-3.5">
                <p className="text-xs font-medium text-[#FACC15]">
                  Autentikasi Clerk sudah aktif
                </p>
                <p className="mt-1 text-[11px] text-zinc-300">
                  Masuk atau daftar menggunakan akun Clerk terverifikasi Anda.
                </p>
                <div className="mt-3 flex gap-2">
                  <Link
                    href="/sign-in"
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#FACC15] px-3 py-1.5 text-xs font-semibold text-[#09090B] transition-colors hover:bg-[#EAB308]"
                  >
                    Masuk dengan Clerk
                    <ArrowRight className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href="/sign-up"
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#242429] bg-[#18181C] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-[#FACC15]/40"
                  >
                    Daftar
                  </Link>
                </div>
              </div>
            )}

            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              <div>
                <Label htmlFor="login-email">Email</Label>
                <Input
                  id="login-email"
                  type="email"
                  placeholder="nama@ccmm.local"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div>
                <Label htmlFor="login-password">Kata Sandi</Label>
                <Input
                  id="login-password"
                  type="password"
                  placeholder="••••••••"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              {error && (
                <div className="rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 px-3 py-2 text-xs text-[#FB7185]">
                  {error}
                </div>
              )}

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting && !quickLoadingEmail ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <ArrowRight className="h-4 w-4" />
                )}
                Masuk ke Dashboard
              </Button>
            </form>

            <div className="mt-6 flex items-start gap-2.5 rounded-lg border border-[#242429] bg-[#0B0B0E] p-3">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#FACC15]" />
              <p className="text-[11px] leading-relaxed text-zinc-400">
                Autentikasi berjalan melalui{" "}
                <span className="font-mono text-zinc-200">local auth adapter</span>{" "}
                (HMAC HTTP-only cookie) yang dirancang siap dimigrasikan ke{" "}
                <span className="font-semibold text-[#FACC15]">Clerk</span> tanpa mengubah
                domain service atau RBAC.
              </p>
            </div>
          </Card>

          {/* Right: Dev Quick Login */}
          <Card className="p-6">
            <div className="mb-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="h-4 w-4 text-[#FACC15]" />
                <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
                  Dev Quick Login
                </h2>
              </div>
              <span className="inline-flex items-center gap-1 rounded border border-[#FACC15]/30 bg-[#FACC15]/10 px-2 py-0.5 font-mono text-[10px] font-semibold text-[#FACC15]">
                <Sparkles className="h-3 w-3" />
                SANDBOX
              </span>
            </div>
            <p className="mb-4 text-xs text-zinc-400">
              Pilih akun demo untuk menguji hak akses RBAC dan isolasi multi-organisasi dengan
              satu klik. Password dev:{" "}
              <code className="rounded bg-[#18181C] px-1.5 py-0.5 font-mono text-zinc-200">
                password123
              </code>
            </p>

            {loadingDev ? (
              <div className="space-y-2.5">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-14 w-full" />
                ))}
              </div>
            ) : devAccounts.length === 0 ? (
              <div className="rounded-lg border border-dashed border-[#242429] bg-[#0B0B0E] p-5 text-center text-xs text-zinc-500">
                Dev quick login tidak aktif pada lingkungan ini. Gunakan form email &amp; kata
                sandi di samping.
              </div>
            ) : (
              <div className="space-y-2">
                {devAccounts.map((acc) => {
                  const isBusy = quickLoadingEmail === acc.email;
                  const primaryMembership = acc.memberships?.[0];
                  const role = primaryMembership?.role ?? acc.role ?? "VIEWER";
                  const orgLabel =
                    primaryMembership?.organizationName ?? acc.organizationName ?? "Organisasi";
                  return (
                    <button
                      key={acc.email}
                      type="button"
                      disabled={submitting}
                      onClick={() => void handleDevLogin(acc)}
                      className="group flex w-full items-center justify-between gap-3 rounded-lg border border-[#242429] bg-[#0D0D10] p-3 text-left transition-all hover:border-[#FACC15]/50 hover:bg-[#141418] disabled:opacity-50 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="truncate text-xs font-semibold text-zinc-100 group-hover:text-[#FACC15]">
                            {acc.name}
                          </span>
                          <RoleBadge role={role} />
                        </div>
                        <p className="mt-0.5 truncate font-mono text-[10px] text-zinc-500">
                          {acc.email} • {orgLabel}
                        </p>
                      </div>
                      {isBusy ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[#FACC15]" />
                      ) : (
                        <ArrowRight className="h-4 w-4 shrink-0 text-zinc-600 transition-transform group-hover:translate-x-0.5 group-hover:text-[#FACC15]" />
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
