"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CreditCard,
  Landmark,
  Plus,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { apiFetch, formatDateId, formatShortId, isAbortError } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type {
  AccountType,
  CashAccountItem,
  CategoryItem,
  DashboardData,
} from "@/components/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  MonoBadge,
  PageHeader,
  Select,
  Skeleton,
  SourceBadge,
  StatusBadge,
  TypeBadge,
} from "@/components/ui";
import { formatRupiah, isNegativeAmount } from "@/lib/format-money";

const DashboardCashflowChart = dynamic(
  () => import("@/components/dashboard-charts").then((m) => m.DashboardCashflowChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[280px] w-full" />,
  }
);

const TransactionModal = dynamic(
  () => import("@/components/transaction-modal").then((m) => m.TransactionModal),
  { ssr: false }
);

function AccountIcon({ type }: { type: AccountType }) {
  if (type === "BANK") return <Landmark className="h-4 w-4 text-[#FACC15]" />;
  if (type === "EWALLET") return <CreditCard className="h-4 w-4 text-[#FACC15]" />;
  return <Wallet className="h-4 w-4 text-[#FACC15]" />;
}

function getDashboardAccountStorageKey(orgId: string) {
  return `ccmm_dashboard_account_${orgId}`;
}

function readStoredDashboardAccount(orgId: string | null): string {
  if (!orgId || typeof window === "undefined") return "";
  try {
    return window.localStorage.getItem(getDashboardAccountStorageKey(orgId)) ?? "";
  } catch {
    return "";
  }
}

function writeStoredDashboardAccount(orgId: string | null, accountId: string) {
  if (!orgId || typeof window === "undefined") return;
  try {
    const key = getDashboardAccountStorageKey(orgId);
    if (accountId) {
      window.localStorage.setItem(key, accountId);
    } else {
      window.localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors in restricted environments
  }
}

export default function DashboardPage() {
  const { activeOrgId, activeMembership, canWriteFinance } = useOrg();
  const [data, setData] = useState<DashboardData | null>(null);
  const [accounts, setAccounts] = useState<CashAccountItem[]>([]);
  const [categories, setCategories] = useState<CategoryItem[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState<string>(() =>
    readStoredDashboardAccount(activeOrgId)
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const abortRef = useRef<AbortController | null>(null);
  const activeOrgIdRef = useRef(activeOrgId);
  activeOrgIdRef.current = activeOrgId;

  useEffect(() => {
    setAccounts([]);
    setCategories([]);
    setSelectedAccountId(readStoredDashboardAccount(activeOrgId));
  }, [activeOrgId]);

  const handleAccountFilterChange = useCallback(
    (nextAccountId: string) => {
      setSelectedAccountId(nextAccountId);
      writeStoredDashboardAccount(activeOrgId, nextAccountId);
    },
    [activeOrgId]
  );

  const loadDashboard = useCallback(
    async (externalSignal?: AbortSignal) => {
      if (!activeOrgId) return;
      let signal = externalSignal;
      if (!signal) {
        abortRef.current?.abort();
        const controller = new AbortController();
        abortRef.current = controller;
        signal = controller.signal;
      }

      setLoading(true);
      setError(null);
      try {
        const qs = selectedAccountId
          ? `?accountId=${encodeURIComponent(selectedAccountId)}`
          : "";
        const dash = await apiFetch<DashboardData>(
          `/api/v1/organizations/${activeOrgId}/dashboard${qs}`,
          { signal }
        );
        if (signal.aborted) return;
        if (
          selectedAccountId &&
          dash.accounts &&
          !dash.accounts.some((acc) => acc.id === selectedAccountId)
        ) {
          writeStoredDashboardAccount(activeOrgId, "");
          setSelectedAccountId("");
          return;
        }
        setData(dash);
      } catch (err) {
        if (isAbortError(err) || signal.aborted) return;
        if (selectedAccountId) {
          // Stored or deleted accountId from another org/session -> safely recover to Semua Rekening
          writeStoredDashboardAccount(activeOrgId, "");
          setSelectedAccountId("");
          return;
        }
        setError(err instanceof Error ? err.message : "Gagal memuat ringkasan dashboard.");
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [activeOrgId, selectedAccountId]
  );

  const loadModalMetadata = useCallback(async () => {
    if (!activeOrgId) return;
    const requestedOrgId = activeOrgId;
    try {
      const [accs, cats] = await Promise.all([
        apiFetch<CashAccountItem[] | { items: CashAccountItem[] }>(
          `/api/v1/organizations/${requestedOrgId}/accounts`
        ),
        apiFetch<CategoryItem[] | { items: CategoryItem[] }>(
          `/api/v1/organizations/${requestedOrgId}/categories`
        ),
      ]);
      if (activeOrgIdRef.current !== requestedOrgId) return;
      setAccounts(Array.isArray(accs) ? accs : accs?.items ?? []);
      setCategories(Array.isArray(cats) ? cats : cats?.items ?? []);
    } catch {
      // modal handles empty account list gracefully
    }
  }, [activeOrgId]);

  const openTransactionModal = useCallback(() => {
    setModalOpen(true);
    void loadModalMetadata();
  }, [loadModalMetadata]);

  useEffect(() => {
    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;
    void loadDashboard(controller.signal);
    return () => controller.abort();
  }, [loadDashboard]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="flex items-end justify-between">
          <div className="space-y-2">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-8 w-52" />
          </div>
          <Skeleton className="h-9 w-36" />
        </div>
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-28 w-full" />
          ))}
        </div>
        <Skeleton className="h-24 w-full" />
        <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
          <Skeleton className="h-80 w-full" />
          <Skeleton className="h-80 w-full" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Overview"
          title="Dashboard Kas"
          description={activeMembership?.organization.name}
        />
        <ErrorState
          message={error ?? "Data dashboard belum tersedia."}
          onRetry={() => void loadDashboard()}
        />
      </div>
    );
  }

  const chartData = (data.cashflow ?? []).map((point) => ({
    label: point.label,
    incomeValue: Number(point.income),
    expenseValue: Number(point.expense),
    incomeRaw: point.income,
    expenseRaw: point.expense,
  }));

  const monthlyIncome = data.periodSummary?.totalIncome ?? data.monthlyIncome ?? "0";
  const monthlyExpense = data.periodSummary?.totalExpense ?? data.monthlyExpense ?? "0";
  const netCashflow = data.periodSummary?.netCashflow ?? data.netCashflow ?? "0";
  const currency = data.organization?.currency ?? data.periodSummary?.currency ?? data.currency ?? "IDR";
  const netIsPositive = !isNegativeAmount(netCashflow);
  const selectedAccount = selectedAccountId
    ? data.accounts?.find((acc) => acc.id === selectedAccountId) ?? null
    : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Ringkasan Keuangan"
        title="Dashboard Kas"
        description={`Posisi kas dan arus ledger untuk ${activeMembership?.organization.name ?? "organisasi"}`}
        actions={
          <div className="flex flex-col items-end gap-2">
            {canWriteFinance && (
              <Button onClick={openTransactionModal}>
                <Plus className="h-4 w-4" />
                Catat Transaksi
              </Button>
            )}
            <Select
              aria-label="Filter rekening dashboard"
              className="h-8 w-48 text-xs"
              value={selectedAccountId}
              onChange={(e) => handleAccountFilterChange(e.target.value)}
            >
              <option value="">Semua Rekening</option>
              {(data.accounts ?? []).map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {acc.name} ({acc.type})
                </option>
              ))}
            </Select>
          </div>
        }
      />

      {/* KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card glow className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">
              {selectedAccount ? `Saldo ${selectedAccount.name}` : "Total Saldo"}
            </span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-zinc-100 tabular-nums">
            {formatRupiah(data.totalBalance ?? "0")}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            {selectedAccount
              ? `${selectedAccount.name} (${selectedAccount.type}) • ${currency}`
              : `${data.accounts?.length ?? 0} rekening • ${currency}`}
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Pemasukan Bulan Ini</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#22C55E]/30 bg-[#22C55E]/10 text-[#22C55E]">
              <ArrowDownLeft className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-[#4ADE80] tabular-nums">
            {formatRupiah(monthlyIncome)}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            Hanya status POSTED
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Pengeluaran Bulan Ini</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#F43F5E]/30 bg-[#F43F5E]/10 text-[#F43F5E]">
              <ArrowUpRight className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-3 font-mono text-2xl font-bold tracking-tight text-[#FB7185] tabular-nums">
            {formatRupiah(monthlyExpense)}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            Hanya status POSTED
          </p>
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-400">Arus Bersih</span>
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#242429] bg-[#18181C] text-zinc-300">
              <TrendingUp className="h-4 w-4" />
            </span>
          </div>
          <p
            className={`mt-3 font-mono text-2xl font-bold tracking-tight tabular-nums ${
              netIsPositive ? "text-[#FACC15]" : "text-[#FB7185]"
            }`}
          >
            {formatRupiah(netCashflow, { showSign: true })}
          </p>
          <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-zinc-500">
            Masuk − Keluar periode ini
          </p>
        </Card>
      </div>

      {/* Saldo per Rekening Strip */}
      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold tracking-tight text-zinc-200">
            Saldo per Rekening
          </h2>
          <Link
            href="/accounts"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#FACC15] hover:text-[#FDE047]"
          >
            Kelola Rekening
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
        {(!data.accounts || data.accounts.length === 0) ? (
          <EmptyState
            icon={<Wallet className="h-5 w-5" />}
            title="Belum ada rekening kas"
            description="Tambahkan rekening kas, bank, atau e-wallet untuk mulai mencatat transaksi."
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {data.accounts.map((acc) => {
              const isSelected = selectedAccountId === acc.id;
              return (
                <Card
                  key={acc.id}
                  className={`flex items-center justify-between gap-3 p-4 transition-colors ${
                    isSelected
                      ? "border-[#FACC15]/60 bg-[#FACC15]/5"
                      : "hover:border-[#32323A]"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#242429] bg-[#18181C]">
                      <AccountIcon type={acc.type} />
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-semibold text-zinc-100">{acc.name}</p>
                      <MonoBadge className="mt-1 border-[#242429] bg-[#18181C] text-zinc-400">
                        {acc.type}
                      </MonoBadge>
                    </div>
                  </div>
                  <p className="shrink-0 font-mono text-xs font-semibold text-zinc-100 tabular-nums">
                    {formatRupiah(acc.currentBalance ?? acc.balance ?? "0")}
                  </p>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Chart + Category Breakdown */}
      <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card className="p-5">
          <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
                Arus Kas (Pemasukan vs Pengeluaran)
              </h2>
              <p className="mt-0.5 text-xs text-zinc-500">
                Ringkasan transaksi POSTED pada periode berjalan
              </p>
            </div>
            <div className="flex items-center gap-3 text-[11px] text-zinc-400">
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#22C55E]" />
                Masuk
              </span>
              <span className="flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#F43F5E]" />
                Keluar
              </span>
            </div>
          </div>

          {chartData.length === 0 ? (
            <EmptyState
              title="Belum ada data grafik"
              description="Grafik arus kas akan tampil setelah ada transaksi POSTED."
            />
          ) : (
            <DashboardCashflowChart data={chartData} />
          )}
        </Card>

        <Card className="p-5">
          <div className="mb-4">
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
              Pengeluaran per Kategori
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Distribusi beban bulan berjalan
            </p>
          </div>

          {(!data.expenseByCategory || data.expenseByCategory.length === 0) ? (
            <EmptyState
              title="Belum ada pengeluaran"
              description="Kategori pengeluaran akan muncul di sini."
            />
          ) : (
            <div className="space-y-4">
              {data.expenseByCategory.map((item, idx) => {
                const rawPct = typeof item.percentage === "string" ? parseFloat(item.percentage) : (item.percentage ?? 0);
                const pct = Number.isFinite(rawPct) ? Math.min(100, Math.max(0, rawPct)) : 0;
                const catName = item.name ?? item.categoryName ?? "Tanpa Kategori";
                return (
                  <div key={item.categoryId ?? `uncat-${idx}`}>
                    <div className="mb-1.5 flex items-center justify-between gap-2 text-xs">
                      <span className="truncate font-medium text-zinc-200">
                        {catName}
                      </span>
                      <span className="shrink-0 font-mono text-zinc-300 tabular-nums">
                        {formatRupiah(item.amount)}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#18181C]">
                      <div
                        className="h-full rounded-full bg-[#F43F5E] transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <p className="mt-1 text-right font-mono text-[10px] text-zinc-500 tabular-nums">
                      {pct.toFixed(1)}%
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      {/* Recent Transactions */}
      <Card className="overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#242429] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold tracking-tight text-zinc-100">
              Transaksi Terbaru
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Mutasi ledger terakhir pada organisasi aktif
            </p>
          </div>
          <Link
            href="/transactions"
            className="inline-flex items-center gap-1 text-xs font-medium text-[#FACC15] hover:text-[#FDE047]"
          >
            Lihat Semua
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        {(!data.recentTransactions || data.recentTransactions.length === 0) ? (
          <div className="p-5">
            <EmptyState
              title="Belum ada transaksi"
              description="Catat pemasukan atau pengeluaran pertama Anda."
              action={
                canWriteFinance ? (
                  <Button size="sm" onClick={openTransactionModal}>
                    <Plus className="h-3.5 w-3.5" />
                    Catat Transaksi
                  </Button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#242429] bg-[#0D0D10] font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                  <th className="px-5 py-3">ID / Tanggal</th>
                  <th className="px-4 py-3">Keterangan</th>
                  <th className="px-4 py-3">Rekening</th>
                  <th className="px-4 py-3">Tipe</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Sumber</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D22]">
                {data.recentTransactions.map((tx) => (
                  <tr
                    key={tx.id}
                    className={`transition-colors hover:bg-[#16161B] ${
                      tx.status === "VOIDED" ? "opacity-55" : ""
                    }`}
                  >
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-zinc-400">
                      <div className="text-[11px] text-zinc-200">{formatShortId(tx.id)}</div>
                      <div className="text-[10px] text-zinc-500">{formatDateId(tx.occurredAt)}</div>
                    </td>
                    <td className="max-w-[260px] px-4 py-3">
                      <p
                        className={`truncate font-medium text-zinc-100 ${
                          tx.status === "VOIDED" ? "line-through" : ""
                        }`}
                      >
                        {tx.description}
                      </p>
                      <p className="truncate text-[11px] text-zinc-500">
                        {tx.category?.name ?? "Tanpa kategori"}
                      </p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-zinc-300">
                      {tx.account?.name ?? "-"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <TypeBadge type={tx.type} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <StatusBadge status={tx.status} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3">
                      <SourceBadge source={tx.source} />
                    </td>
                    <td
                      className={`whitespace-nowrap px-5 py-3 text-right font-mono font-semibold tabular-nums ${
                        tx.type === "INCOME" ? "text-[#4ADE80]" : "text-[#FB7185]"
                      }`}
                    >
                      {tx.type === "INCOME" ? "+" : "-"}
                      {formatRupiah(tx.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {activeOrgId && modalOpen && (
        <TransactionModal
          open={modalOpen}
          onClose={() => setModalOpen(false)}
          orgId={activeOrgId}
          accounts={accounts}
          categories={categories}
          defaultAccountId={selectedAccountId || undefined}
          onCreated={() => void loadDashboard()}
        />
      )}
    </div>
  );
}
