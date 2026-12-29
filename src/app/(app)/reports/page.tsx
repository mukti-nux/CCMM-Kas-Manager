"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { BarChart3, Download, Loader2 } from "lucide-react";
import { cn } from "@/lib/cn";
import { apiFetch, downloadCsv, isAbortError } from "@/components/api-client";
import { useOrg } from "@/components/org-context";
import type {
  ReportCategoryItem,
  ReportSeriesItem,
  ReportSummaryData,
} from "@/components/types";
import {
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  PageHeader,
  Skeleton,
  TypeBadge,
  useToast,
} from "@/components/ui";
import { formatRupiah } from "@/lib/format-money";

const ReportsCategoryChart = dynamic(
  () => import("@/components/reports-charts").then((m) => m.ReportsCategoryChart),
  {
    ssr: false,
    loading: () => <Skeleton className="h-[220px] w-full" />,
  }
);

function getDefaultPeriod() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const lastDay = new Date(y, now.getMonth() + 1, 0).getDate();
  return {
    from: `${y}-${m}-01`,
    to: `${y}-${m}-${String(lastDay).padStart(2, "0")}`,
  };
}

export default function ReportsPage() {
  const { activeOrgId } = useOrg();
  const { toast } = useToast();

  const [defaults] = useState(getDefaultPeriod);
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [appliedFrom, setAppliedFrom] = useState(defaults.from);
  const [appliedTo, setAppliedTo] = useState(defaults.to);
  const [tab, setTab] = useState<"daily" | "monthly">("daily");

  const [summary, setSummary] = useState<ReportSummaryData | null>(null);
  const [daily, setDaily] = useState<ReportSeriesItem[]>([]);
  const [monthly, setMonthly] = useState<ReportSeriesItem[]>([]);
  const [monthlyLoadedKey, setMonthlyLoadedKey] = useState<string | null>(null);
  const [monthlyLoading, setMonthlyLoading] = useState(false);
  const [categories, setCategories] = useState<ReportCategoryItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const reportAbortRef = useRef<AbortController | null>(null);
  const monthlyAbortRef = useRef<AbortController | null>(null);

  const periodKey = activeOrgId ? `${activeOrgId}:${appliedFrom}:${appliedTo}` : null;

  const loadReports = useCallback(
    async (externalSignal?: AbortSignal) => {
      if (!activeOrgId) return;
      let signal = externalSignal;
      if (!signal) {
        reportAbortRef.current?.abort();
        const controller = new AbortController();
        reportAbortRef.current = controller;
        signal = controller.signal;
      }

      setLoading(true);
      setError(null);
      setMonthly([]);
      setMonthlyLoadedKey(null);
      try {
        const qs = new URLSearchParams({ from: appliedFrom, to: appliedTo }).toString();
        const [sum, day, cat] = await Promise.all([
          apiFetch<ReportSummaryData>(
            `/api/v1/organizations/${activeOrgId}/reports/summary?${qs}`,
            { signal }
          ),
          apiFetch<ReportSeriesItem[] | { series?: ReportSeriesItem[]; items?: ReportSeriesItem[] }>(
            `/api/v1/organizations/${activeOrgId}/reports/daily?${qs}`,
            { signal }
          ),
          apiFetch<ReportCategoryItem[] | { items?: ReportCategoryItem[]; type?: "INCOME" | "EXPENSE" }>(
            `/api/v1/organizations/${activeOrgId}/reports/categories?${qs}`,
            { signal }
          ),
        ]);
        if (signal.aborted) return;
        setSummary(sum);
        setDaily(Array.isArray(day) ? day : day?.series ?? day?.items ?? []);
        const catList = Array.isArray(cat) ? cat : cat?.items ?? [];
        setCategories(
          catList.map((c) => ({
            ...c,
            type: c.type ?? (!Array.isArray(cat) ? cat?.type : undefined) ?? "EXPENSE",
          }))
        );
      } catch (err) {
        if (isAbortError(err) || signal.aborted) return;
        setError(err instanceof Error ? err.message : "Gagal memuat laporan keuangan.");
      } finally {
        if (!signal.aborted) {
          setLoading(false);
        }
      }
    },
    [activeOrgId, appliedFrom, appliedTo]
  );

  useEffect(() => {
    const controller = new AbortController();
    reportAbortRef.current?.abort();
    reportAbortRef.current = controller;
    void loadReports(controller.signal);
    return () => controller.abort();
  }, [loadReports]);

  useEffect(() => {
    if (tab !== "monthly" || !activeOrgId || !periodKey || monthlyLoadedKey === periodKey) {
      return;
    }
    monthlyAbortRef.current?.abort();
    const controller = new AbortController();
    monthlyAbortRef.current = controller;
    setMonthlyLoading(true);

    const qs = new URLSearchParams({ from: appliedFrom, to: appliedTo }).toString();
    apiFetch<ReportSeriesItem[] | { series?: ReportSeriesItem[]; items?: ReportSeriesItem[] }>(
      `/api/v1/organizations/${activeOrgId}/reports/monthly?${qs}`,
      { signal: controller.signal }
    )
      .then((mon) => {
        if (controller.signal.aborted) return;
        setMonthly(Array.isArray(mon) ? mon : mon?.series ?? mon?.items ?? []);
        setMonthlyLoadedKey(periodKey);
      })
      .catch((err) => {
        if (isAbortError(err) || controller.signal.aborted) return;
        toast(err instanceof Error ? err.message : "Gagal memuat rekap bulanan.", "error");
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setMonthlyLoading(false);
        }
      });

    return () => controller.abort();
  }, [tab, activeOrgId, appliedFrom, appliedTo, periodKey, monthlyLoadedKey, toast]);

  const handleApplyPeriod = () => {
    if (from === appliedFrom && to === appliedTo) {
      void loadReports();
      return;
    }
    setAppliedFrom(from);
    setAppliedTo(to);
  };

  const handleExport = async () => {
    if (!activeOrgId) return;
    setExporting(true);
    try {
      const qs = new URLSearchParams({ from: appliedFrom, to: appliedTo }).toString();
      await downloadCsv(
        `/api/v1/organizations/${activeOrgId}/transactions/export?${qs}`,
        `laporan-${appliedFrom}-sd-${appliedTo}.csv`
      );
      toast("Ekspor CSV periode berhasil diunduh.", "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Gagal mengekspor CSV.", "error");
    } finally {
      setExporting(false);
    }
  };

  const activeSeries = tab === "daily" ? daily : monthly;
  const catChartData = categories.slice(0, 8).map((c) => ({
    name: c.name ?? c.categoryName ?? "Tanpa Kategori",
    type: c.type ?? "EXPENSE",
    value: Number(c.amount ?? c.total ?? "0"),
    raw: c.amount ?? c.total ?? "0",
  }));

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Analitik & Rekap"
        title="Laporan Keuangan"
        description="Rekap saldo pembukaan, arus masuk/keluar, dan saldo penutupan sesuai zona waktu organisasi."
        actions={
          <Button variant="secondary" onClick={() => void handleExport()} disabled={exporting}>
            {exporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            Ekspor CSV
          </Button>
        }
      />

      {/* Period Filter */}
      <Card className="flex flex-wrap items-center gap-3 p-4">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Dari</span>
          <Input
            type="date"
            className="h-8 w-auto font-mono text-xs"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] uppercase text-zinc-500">Sampai</span>
          <Input
            type="date"
            className="h-8 w-auto font-mono text-xs"
            value={to}
            onChange={(e) => setTo(e.target.value)}
          />
        </div>
        <Button size="sm" onClick={handleApplyPeriod}>
          Terapkan Periode
        </Button>
      </Card>

      {loading ? (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-24 w-full" />
            ))}
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      ) : error || !summary ? (
        <ErrorState
          message={error ?? "Laporan tidak tersedia."}
          onRetry={() => void loadReports()}
        />
      ) : (
        <>
          {/* Summary Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="p-5">
              <p className="text-xs text-zinc-400">Saldo Awal Periode</p>
              <p className="mt-2 font-mono text-xl font-bold text-zinc-100 tabular-nums">
                {formatRupiah(summary.openingBalance ?? "0")}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-zinc-400">Total Pemasukan</p>
              <p className="mt-2 font-mono text-xl font-bold text-[#4ADE80] tabular-nums">
                {formatRupiah(summary.totalIncome ?? "0")}
              </p>
            </Card>
            <Card className="p-5">
              <p className="text-xs text-zinc-400">Total Pengeluaran</p>
              <p className="mt-2 font-mono text-xl font-bold text-[#FB7185] tabular-nums">
                {formatRupiah(summary.totalExpense ?? "0")}
              </p>
            </Card>
            <Card glow className="p-5">
              <p className="text-xs text-zinc-400">Saldo Akhir Periode</p>
              <p className="mt-2 font-mono text-xl font-bold text-[#FACC15] tabular-nums">
                {formatRupiah(summary.closingBalance ?? "0")}
              </p>
            </Card>
          </div>

          <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
            {/* Daily / Monthly Table */}
            <Card className="overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242429] px-5 py-3.5">
                <h2 className="text-sm font-semibold text-zinc-100">Rekap Arus Kas</h2>
                <div className="inline-flex rounded-lg border border-[#242429] bg-[#0B0B0E] p-0.5">
                  <button
                    type="button"
                    onClick={() => setTab("daily")}
                    className={cn(
                      "rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                      tab === "daily"
                        ? "bg-[#FACC15] text-[#09090B] font-semibold"
                        : "text-zinc-400 hover:text-zinc-100"
                    )}
                  >
                    Harian
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("monthly")}
                    className={cn(
                      "rounded-md px-3 py-1 text-xs font-medium transition-colors cursor-pointer",
                      tab === "monthly"
                        ? "bg-[#FACC15] text-[#09090B] font-semibold"
                        : "text-zinc-400 hover:text-zinc-100"
                    )}
                  >
                    Bulanan
                  </button>
                </div>
              </div>

              {tab === "monthly" && monthlyLoading ? (
                <div className="space-y-3 p-5">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <Skeleton key={i} className="h-9 w-full" />
                  ))}
                </div>
              ) : activeSeries.length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    icon={<BarChart3 className="h-5 w-5" />}
                    title="Belum ada data pada periode ini"
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#242429] bg-[#0D0D10] font-mono text-[10px] uppercase tracking-wider text-zinc-500">
                        <th className="px-5 py-3">Periode</th>
                        <th className="px-4 py-3 text-right">Pemasukan</th>
                        <th className="px-4 py-3 text-right">Pengeluaran</th>
                        <th className="px-5 py-3 text-right">Net</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1D1D22] font-mono tabular-nums">
                      {activeSeries.map((row, i) => {
                        const key = row.date ?? row.month ?? row.period ?? row.label ?? String(i);
                        return (
                          <tr key={key} className="hover:bg-[#16161B]">
                            <td className="px-5 py-2.5 text-zinc-200">
                              {row.label ?? row.date ?? row.month ?? row.period}
                            </td>
                            <td className="px-4 py-2.5 text-right text-[#4ADE80]">
                              {formatRupiah(row.income)}
                            </td>
                            <td className="px-4 py-2.5 text-right text-[#FB7185]">
                              {formatRupiah(row.expense)}
                            </td>
                            <td className="px-5 py-2.5 text-right text-zinc-100">
                              {row.net ? formatRupiah(row.net, { showSign: true }) : "-"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Category Breakdown Chart */}
            <Card className="p-5">
              <h2 className="text-sm font-semibold text-zinc-100">Rekap per Kategori</h2>
              <p className="mt-0.5 mb-4 text-xs text-zinc-500">
                Periode {summary.period.from} s/d {summary.period.to}
              </p>

              {catChartData.length === 0 ? (
                <EmptyState title="Belum ada rekap kategori" />
              ) : (
                <>
                  <ReportsCategoryChart data={catChartData} />

                  <div className="mt-4 divide-y divide-[#1D1D22] border-t border-[#242429] pt-2">
                    {categories.map((c, idx) => (
                      <div
                        key={c.categoryId ?? `${c.type ?? "EXPENSE"}-${idx}`}
                        className="flex items-center justify-between gap-2 py-2 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <TypeBadge type={c.type ?? "EXPENSE"} />
                          <span className="truncate text-zinc-200">
                            {c.name ?? c.categoryName ?? "Tanpa Kategori"}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-zinc-100 tabular-nums">
                          {formatRupiah(c.amount ?? c.total ?? "0")}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
