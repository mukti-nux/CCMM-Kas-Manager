"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BarChart3, Download, Loader2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "@/lib/cn";
import { apiFetch, downloadCsv } from "@/components/api-client";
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
import { formatRupiah } from "@/lib/money";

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

  const defaults = getDefaultPeriod();
  const [from, setFrom] = useState(defaults.from);
  const [to, setTo] = useState(defaults.to);
  const [tab, setTab] = useState<"daily" | "monthly">("daily");

  const [summary, setSummary] = useState<ReportSummaryData | null>(null);
  const [daily, setDaily] = useState<ReportSeriesItem[]>([]);
  const [monthly, setMonthly] = useState<ReportSeriesItem[]>([]);
  const [categories, setCategories] = useState<ReportCategoryItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const loadReports = useCallback(async () => {
    if (!activeOrgId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ from, to }).toString();
      const [sum, day, mon, cat] = await Promise.all([
        apiFetch<ReportSummaryData>(
          `/api/v1/organizations/${activeOrgId}/reports/summary?${qs}`
        ),
        apiFetch<ReportSeriesItem[] | { series?: ReportSeriesItem[]; items?: ReportSeriesItem[] }>(
          `/api/v1/organizations/${activeOrgId}/reports/daily?${qs}`
        ),
        apiFetch<ReportSeriesItem[] | { series?: ReportSeriesItem[]; items?: ReportSeriesItem[] }>(
          `/api/v1/organizations/${activeOrgId}/reports/monthly?${qs}`
        ),
        apiFetch<ReportCategoryItem[] | { items?: ReportCategoryItem[]; type?: "INCOME" | "EXPENSE" }>(
          `/api/v1/organizations/${activeOrgId}/reports/categories?${qs}`
        ),
      ]);
      setSummary(sum);
      setDaily(Array.isArray(day) ? day : day?.series ?? day?.items ?? []);
      setMonthly(Array.isArray(mon) ? mon : mon?.series ?? mon?.items ?? []);
      const catList = Array.isArray(cat) ? cat : cat?.items ?? [];
      setCategories(
        catList.map((c) => ({
          ...c,
          type: c.type ?? (!Array.isArray(cat) ? cat?.type : undefined) ?? "EXPENSE",
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Gagal memuat laporan keuangan.");
    } finally {
      setLoading(false);
    }
  }, [activeOrgId, from, to]);

  useEffect(() => {
    void loadReports();
  }, [loadReports]);

  const handleExport = async () => {
    if (!activeOrgId) return;
    setExporting(true);
    try {
      const qs = new URLSearchParams({ from, to }).toString();
      await downloadCsv(
        `/api/v1/organizations/${activeOrgId}/transactions/export?${qs}`,
        `laporan-${from}-sd-${to}.csv`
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
        <Button size="sm" onClick={() => void loadReports()}>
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

              {activeSeries.length === 0 ? (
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
                  <div className="h-[220px] w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={catChartData}
                        layout="vertical"
                        margin={{ top: 0, right: 12, left: 0, bottom: 0 }}
                      >
                        <CartesianGrid strokeDasharray="3 3" stroke="#242429" horizontal={false} />
                        <XAxis
                          type="number"
                          tick={{ fill: "#71717A", fontSize: 10, fontFamily: "var(--font-mono)" }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          type="category"
                          dataKey="name"
                          width={100}
                          tick={{ fill: "#A1A1AA", fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <Tooltip
                          cursor={{ fill: "rgba(250,204,21,0.06)" }}
                          content={({ active, payload }) => {
                            if (!active || !payload?.length) return null;
                            const d = payload[0]?.payload as {
                              name: string;
                              raw: string;
                            };
                            return (
                              <div className="rounded-lg border border-[#32323A] bg-[#0B0B0E] px-3 py-2 text-xs shadow-xl">
                                <p className="font-medium text-zinc-200">{d.name}</p>
                                <p className="mt-0.5 font-mono text-[#FACC15] tabular-nums">
                                  {formatRupiah(d.raw)}
                                </p>
                              </div>
                            );
                          }}
                        />
                        <Bar dataKey="value" fill="#FACC15" radius={[0, 4, 4, 0]} maxBarSize={18} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>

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
