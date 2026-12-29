"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  ArrowLeftRight,
  BarChart3,
  Building2,
  CalendarDays,
  ChevronDown,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  ScrollText,
  Settings,
  Tags,
  UserCircle,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { useOrg } from "./org-context";
import { MuktilabsCredit } from "./muktilabs-credit";
import { BrandMark, Button, ErrorState, RoleBadge, Skeleton } from "./ui";

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/transactions", label: "Transaksi", icon: ArrowLeftRight },
  { href: "/events", label: "Event & Belanja", icon: CalendarDays },
  { href: "/accounts", label: "Rekening", icon: Wallet },
  { href: "/categories", label: "Kategori", icon: Tags },
  { href: "/reports", label: "Laporan", icon: BarChart3 },
  { href: "/members", label: "Anggota", icon: Users, adminOnly: true },
  { href: "/audit-logs", label: "Audit Log", icon: ScrollText, adminOnly: true },
  { href: "/settings", label: "Pengaturan", icon: Settings, adminOnly: true },
  { href: "/profile", label: "Profil Saya", icon: UserCircle },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const {
    user,
    memberships,
    activeMembership,
    activeOrgId,
    activeRole,
    loading,
    error,
    switchOrg,
    refreshMe,
    logout,
    canManageAdmin,
  } = useOrg();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [orgMenuOpen, setOrgMenuOpen] = useState(false);
  const [logoFailed, setLogoFailed] = useState(false);

  const activeSlug = activeMembership?.organization.slug ?? null;
  const activeOrgName = activeMembership?.organization.name ?? "CCMM";
  const activeHasLogo = Boolean(activeMembership?.organization.hasLogo);
  const activeHasFavicon = Boolean(activeMembership?.organization.hasFavicon);
  const activeLogoVersion = activeMembership?.organization.logoVersion ?? null;
  const activeFaviconVersion =
    activeMembership?.organization.faviconVersion ?? activeLogoVersion;

  useEffect(() => {
    setLogoFailed(false);
  }, [activeSlug, activeHasLogo, activeLogoVersion]);

  useEffect(() => {
    if (!activeSlug || typeof document === "undefined") return;
    document.title = `${activeOrgName} — Kas Manager`;
    if (!activeHasFavicon && !activeHasLogo) return;
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"][data-org-favicon="true"]');
    if (!link) {
      link = document.createElement("link");
      link.rel = "icon";
      link.setAttribute("data-org-favicon", "true");
      document.head.appendChild(link);
    }
    link.href = `/api/public/branding/favicon?org=${encodeURIComponent(activeSlug)}${activeFaviconVersion ? `&v=${encodeURIComponent(activeFaviconVersion)}` : ""}`;
  }, [activeSlug, activeOrgName, activeHasFavicon, activeHasLogo, activeFaviconVersion]);

  useEffect(() => {
    if (!loading && !error && user && memberships.length === 0) {
      router.replace("/onboarding");
    }
  }, [loading, error, user, memberships.length, router]);

  const visibleNavItems = NAV_ITEMS.filter((item) => !item.adminOnly || canManageAdmin);

  if (loading) {
    return (
      <div className="flex min-h-screen bg-[#09090B]">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-[#242429] bg-[#0D0D10] p-4 lg:block">
          <Skeleton className="mb-6 h-10 w-40" />
          <Skeleton className="mb-6 h-11 w-full" />
          <div className="space-y-2">
            {Array.from({ length: 6 }).map((_, idx) => (
              <Skeleton key={idx} className="h-9 w-full" />
            ))}
          </div>
        </aside>
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#242429] bg-[#09090B]/90 px-4 backdrop-blur-md lg:px-8">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-5 w-24" />
          </header>
          <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
            <Skeleton className="mb-4 h-8 w-56" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, idx) => (
                <Skeleton key={idx} className="h-28 w-full" />
              ))}
            </div>
          </main>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090B] p-6">
        <div className="w-full max-w-md">
          <ErrorState message={error} onRetry={() => void refreshMe()} />
        </div>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  const sidebarContent = (
    <div className="flex h-full flex-col">
      {/* Brand */}
      <div className="flex h-16 items-center justify-between border-b border-[#242429] px-4">
        <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="min-w-0">
          {activeSlug && activeHasLogo && !logoFailed ? (
            <div className="flex items-center gap-2.5 select-none">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/public/branding/logo?org=${encodeURIComponent(activeSlug)}${activeLogoVersion ? `&v=${encodeURIComponent(activeLogoVersion)}` : ""}`}
                alt={activeOrgName}
                width={36}
                height={36}
                className="h-9 w-9 shrink-0 rounded-lg border border-[#242429] bg-[#141418] object-cover"
                onError={() => setLogoFailed(true)}
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-bold tracking-tight text-zinc-100">
                  {activeOrgName}
                </p>
                <p className="truncate font-mono text-[10px] uppercase tracking-widest text-[#FACC15]">
                  Kas Manager
                </p>
              </div>
            </div>
          ) : (
            <BrandMark />
          )}
        </Link>
        <button
          type="button"
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-[#18181C] hover:text-zinc-100 lg:hidden cursor-pointer"
          onClick={() => setMobileOpen(false)}
          aria-label="Tutup menu"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Organization Switcher */}
      <div className="border-b border-[#242429] p-3">
        <p className="mb-1.5 px-1 font-mono text-[10px] uppercase tracking-widest text-zinc-500">
          Organisasi Aktif
        </p>
        <div className="relative">
          <button
            type="button"
            onClick={() => setOrgMenuOpen((prev) => !prev)}
            className="flex w-full items-center justify-between gap-2 rounded-lg border border-[#242429] bg-[#141418] px-3 py-2 text-left transition-colors hover:border-[#FACC15]/40 cursor-pointer"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                <Building2 className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold text-zinc-100">
                  {activeMembership?.organization.name ?? "Pilih Organisasi"}
                </p>
                <p className="truncate font-mono text-[10px] text-zinc-500">
                  {activeMembership?.organization.currency ?? "IDR"} •{" "}
                  {activeMembership?.organization.slug ?? "-"}
                </p>
              </div>
            </div>
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 shrink-0 text-zinc-400 transition-transform",
                orgMenuOpen && "rotate-180"
              )}
            />
          </button>

          {orgMenuOpen && (
            <div className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-lg border border-[#242429] bg-[#141418] shadow-2xl">
              {memberships.length === 0 ? (
                <div className="px-3 py-2 text-xs text-zinc-500">Belum ada organisasi</div>
              ) : (
                memberships.map((m) => {
                  const selected = m.organizationId === activeOrgId;
                  return (
                    <button
                      key={m.organizationId}
                      type="button"
                      onClick={() => {
                        switchOrg(m.organizationId);
                        setOrgMenuOpen(false);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors hover:bg-[#1E1E24] cursor-pointer",
                        selected && "bg-[#FACC15]/10 text-[#FACC15]"
                      )}
                    >
                      <span className="truncate font-medium">{m.organization.name}</span>
                      <RoleBadge role={m.role} />
                    </button>
                  );
                })
              )}
              <Link
                href="/onboarding"
                prefetch={false}
                onClick={() => setOrgMenuOpen(false)}
                className="flex w-full items-center gap-2 border-t border-[#242429] px-3 py-2 text-left text-xs font-medium text-[#FACC15] transition-colors hover:bg-[#1E1E24]"
              >
                <Plus className="h-3.5 w-3.5" />
                Buat / Gabung Organisasi
              </Link>
            </div>
          )}
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto p-3">
        {visibleNavItems.map((item) => {
          const Icon = item.icon;
          const active =
            pathname === item.href ||
            (item.href !== "/dashboard" && pathname.startsWith(`${item.href}/`));

          const isPrimaryNav = item.href === "/dashboard" || item.href === "/transactions";

          return (
            <Link
              key={item.href}
              href={item.href}
              prefetch={isPrimaryNav ? undefined : false}
              onClick={() => setMobileOpen(false)}
              className={cn(
                "group relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-all",
                active
                  ? "bg-[#FACC15]/12 text-[#FACC15] border border-[#FACC15]/30 shadow-[0_0_20px_rgba(250,204,21,0.08)]"
                  : "border border-transparent text-zinc-400 hover:bg-[#18181C] hover:text-zinc-100"
              )}
            >
              {active && (
                <span className="absolute left-0 top-1.5 bottom-1.5 w-0.5 rounded-full bg-[#FACC15]" />
              )}
              <Icon
                className={cn(
                  "h-4 w-4 shrink-0 transition-colors",
                  active ? "text-[#FACC15]" : "text-zinc-500 group-hover:text-zinc-300"
                )}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {/* User Footer */}
      <div className="border-t border-[#242429] p-3">
        <div className="mb-2.5 flex items-center gap-2.5 rounded-lg border border-[#242429] bg-[#141418] p-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-[#FACC15]/15 font-mono text-xs font-bold text-[#FACC15] border border-[#FACC15]/30">
            {user.name.slice(0, 2).toUpperCase()}
          </div>
          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-zinc-100">{user.name}</p>
            <p className="truncate font-mono text-[10px] text-zinc-500">{user.email}</p>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          {activeRole ? <RoleBadge role={activeRole} /> : <span />}
          <Button
            variant="ghost"
            size="sm"
            onClick={() => void logout()}
            className="text-zinc-400 hover:text-[#FB7185]"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#09090B] text-zinc-100">
      {/* Desktop Sidebar */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 border-r border-[#242429] bg-[#0D0D10] lg:block">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 h-full w-64 border-r border-[#242429] bg-[#0D0D10]">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Top bar for mobile + subtle desktop context strip */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-[#242429] bg-[#09090B]/90 px-4 backdrop-blur-md lg:px-8">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-lg border border-[#242429] bg-[#111114] p-2 text-zinc-300 hover:border-[#FACC15]/40 lg:hidden cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="hidden items-center gap-2 text-xs text-zinc-400 sm:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-[#22C55E] shadow-[0_0_8px_#22C55E]" />
              <span className="font-mono uppercase tracking-wider text-zinc-500">
                Tenant:
              </span>
              <span className="font-medium text-zinc-200">
                {activeMembership?.organization.name ?? "-"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {activeRole && <RoleBadge role={activeRole} />}
            <span className="hidden rounded border border-[#242429] bg-[#111114] px-2 py-0.5 font-mono text-[10px] text-zinc-500 md:inline-block">
              {activeMembership?.organization.timezone ?? "Asia/Jakarta"}
            </span>
          </div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 lg:px-8 lg:py-8">
          {!activeOrgId ? (
            <ErrorState message="Akun Anda belum memiliki keanggotaan organisasi aktif." />
          ) : (
            children
          )}
        </main>

        <footer className="border-t border-[#242429]/60 px-4 py-4 lg:px-8">
          <div className="mx-auto flex max-w-7xl items-center justify-center sm:justify-end">
            <MuktilabsCredit />
          </div>
        </footer>
      </div>
    </div>
  );
}
