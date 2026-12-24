"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  Download,
  FileText,
  Printer,
  X,
} from "lucide-react";
import { apiFetch, downloadCsv, formatDateId } from "@/components/api-client";
import type { PublicShareReportData, TransactionAttachmentItem } from "@/components/types";
import { BrandMark, Button, Card, MonoBadge, Skeleton } from "@/components/ui";
import { formatRupiah } from "@/lib/money";

export default function PublicShareReportPage() {
  const params = useParams<{ code: string }>();
  const code = params?.code ?? "";

  const [data, setData] = useState<PublicShareReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [lightbox, setLightbox] = useState<TransactionAttachmentItem | null>(null);

  const loadReport = useCallback(async () => {
    if (!code) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PublicShareReportData>(
        `/api/public/share/${encodeURIComponent(code)}`
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Laporan tidak ditemukan, telah dinonaktifkan, atau kedaluwarsa."
      );
    } finally {
      setLoading(false);
    }
  }, [code]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#09090B] px-4 py-10">
        <div className="mx-auto max-w-4xl space-y-6">
          <Skeleton className="h-24 w-full" />
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090B] px-4">
        <Card className="w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 text-[#FB7185]">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h1 className="text-base font-semibold text-zinc-100">
            Laporan Tidak Tersedia
          </h1>
          <p className="mt-1.5 text-xs text-zinc-400">
            {error ?? "Link share tidak valid atau telah dicabut oleh administrator."}
          </p>
        </Card>
      </div>
    );
  }

  const allAttachments: TransactionAttachmentItem[] =
    data.attachments ??
    data.items.flatMap((it) => it.attachments ?? []);
  const receipts = allAttachments.filter((a) => a.kind === "RECEIPT");
  const itemPhotos = allAttachments.filter((a) => a.kind === "ITEM");

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 print:bg-white print:text-black">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
        {/* Header */}
        <Card className="mb-6 p-6 print:border-zinc-300 print:bg-white">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              {!logoFailed && data.organization.slug ? (
                <img
                  src={`/api/public/branding/logo?org=${encodeURIComponent(data.organization.slug)}`}
                  alt={data.organization.name}
                  className="h-12 w-12 shrink-0 rounded-xl border border-[#242429] bg-[#141418] object-cover"
                  onError={() => setLogoFailed(true)}
                />
              ) : (
                <BrandMark compact />
              )}
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-widest text-[#FACC15] print:text-zinc-600">
                  {data.organization.name} • Laporan Publik
                </p>
                <h1 className="mt-1 text-xl font-bold tracking-tight text-zinc-100 print:text-black">
                  {data.link.title}
                </h1>
                {data.event?.description && (
                  <p className="mt-1 text-xs text-zinc-400 print:text-zinc-600">
                    {data.event.description}
                  </p>
                )}
                <p className="mt-2 font-mono text-[10px] text-zinc-500">
                  Kode: {data.link.codeDisplay}
                  {data.event?.startDate
                    ? ` • ${formatDateId(data.event.startDate)}`
                    : ""}
                  {data.event?.endDate
                    ? ` s/d ${formatDateId(data.event.endDate)}`
                    : ""}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2 print:hidden">
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  void downloadCsv(
                    `/api/public/share/${encodeURIComponent(code)}/export`,
                    `laporan-${code}.csv`
                  )
                }
              >
                <Download className="h-3.5 w-3.5" />
                Download CSV
              </Button>
              <Button size="sm" onClick={() => window.print()}>
                <Printer className="h-3.5 w-3.5" />
                Cetak / PDF
              </Button>
            </div>
          </div>
        </Card>

        {/* Table of Items */}
        <Card className="mb-6 overflow-hidden print:border-zinc-300 print:bg-white">
          <div className="border-b border-[#242429] px-5 py-3.5 print:border-zinc-300">
            <h2 className="text-sm font-semibold text-zinc-100 print:text-black">
              Rincian Pengeluaran ({data.items.length} item)
            </h2>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#242429] bg-[#0D0D10] font-mono text-[10px] uppercase tracking-wider text-zinc-500 print:border-zinc-300 print:bg-zinc-100">
                  <th className="px-5 py-3">Tanggal</th>
                  <th className="px-4 py-3">Deskripsi Item</th>
                  <th className="px-4 py-3">Qty</th>
                  <th className="px-4 py-3">Kategori</th>
                  <th className="px-4 py-3">Sumber Dana</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D22] print:divide-zinc-200">
                {data.items.map((item) => (
                  <tr key={item.id}>
                    <td className="whitespace-nowrap px-5 py-3 font-mono text-[11px] text-zinc-400 print:text-zinc-700">
                      {formatDateId(item.occurredAt)}
                    </td>
                    <td className="px-4 py-3 font-medium text-zinc-100 print:text-black">
                      {item.description}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-300 print:text-zinc-700">
                      {item.quantity ? `${item.quantity} ${item.unit ?? ""}`.trim() : "-"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-zinc-400 print:text-zinc-700">
                      {item.categoryName ?? "-"}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-zinc-400 print:text-zinc-700">
                      {item.accountName ?? "-"}
                    </td>
                    <td className="whitespace-nowrap px-5 py-3 text-right font-mono font-semibold text-[#FB7185] tabular-nums print:text-black">
                      {formatRupiah(item.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-[#FACC15]/30 bg-[#141418] print:border-zinc-400 print:bg-zinc-100">
                  <td
                    colSpan={5}
                    className="px-5 py-4 text-right font-mono text-xs font-semibold uppercase tracking-wider text-zinc-300 print:text-black"
                  >
                    Total Pengeluaran
                  </td>
                  <td className="whitespace-nowrap px-5 py-4 text-right font-mono text-lg font-bold text-[#FACC15] tabular-nums print:text-black">
                    {formatRupiah(data.summary.totalExpense)}
                  </td>
                </tr>
                {data.summary.budget && (
                  <tr className="border-t border-[#242429] bg-[#0D0D10] text-xs print:border-zinc-300 print:bg-white">
                    <td colSpan={5} className="px-5 py-2.5 text-right text-zinc-400">
                      Anggaran: {formatRupiah(data.summary.budget)} • Sisa Anggaran
                    </td>
                    <td className="px-5 py-2.5 text-right font-mono font-semibold text-zinc-100 tabular-nums print:text-black">
                      {data.summary.remainingBudget
                        ? formatRupiah(data.summary.remainingBudget)
                        : "-"}
                    </td>
                  </tr>
                )}
              </tfoot>
            </table>
          </div>
        </Card>

        {/* Attachments Gallery */}
        {allAttachments.length > 0 && (
          <div className="space-y-6">
            {receipts.length > 0 && (
              <Card className="p-5 print:border-zinc-300 print:bg-white">
                <h2 className="mb-3 text-sm font-semibold text-zinc-100 print:text-black">
                  Lampiran Nota / Struk ({receipts.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {receipts.map((att) => {
                    const url = `/api/public/share/${encodeURIComponent(code)}/attachments/${att.id}`;
                    const isPdf = att.mimeType === "application/pdf";
                    return (
                      <div
                        key={att.id}
                        className="group overflow-hidden rounded-lg border border-[#242429] bg-[#0D0D10]"
                      >
                        {isPdf ? (
                          <a
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex h-32 flex-col items-center justify-center gap-2 text-zinc-400 hover:text-[#FACC15]"
                          >
                            <FileText className="h-7 w-7" />
                            <span className="font-mono text-[10px]">PDF NOTA</span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setLightbox(att)}
                            className="block h-32 w-full overflow-hidden cursor-pointer"
                          >
                            <img
                              src={url}
                              alt={att.originalName}
                              className="h-full w-full object-cover transition-transform group-hover:scale-105"
                            />
                          </button>
                        )}
                        <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[10px]">
                          <span className="truncate text-zinc-400">{att.originalName}</span>
                          <a
                            href={url}
                            download={att.originalName}
                            className="shrink-0 font-mono text-[#FACC15] hover:underline print:hidden"
                          >
                            Unduh
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}

            {itemPhotos.length > 0 && (
              <Card className="p-5 print:border-zinc-300 print:bg-white">
                <h2 className="mb-3 text-sm font-semibold text-zinc-100 print:text-black">
                  Foto Barang / Dokumentasi ({itemPhotos.length})
                </h2>
                <div className="grid gap-3 sm:grid-cols-3 md:grid-cols-4">
                  {itemPhotos.map((att) => {
                    const url = `/api/public/share/${encodeURIComponent(code)}/attachments/${att.id}`;
                    return (
                      <div
                        key={att.id}
                        className="group overflow-hidden rounded-lg border border-[#242429] bg-[#0D0D10]"
                      >
                        <button
                          type="button"
                          onClick={() => setLightbox(att)}
                          className="block h-32 w-full overflow-hidden cursor-pointer"
                        >
                          <img
                            src={url}
                            alt={att.originalName}
                            className="h-full w-full object-cover transition-transform group-hover:scale-105"
                          />
                        </button>
                        <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[10px]">
                          <span className="truncate text-zinc-400">{att.originalName}</span>
                          <a
                            href={url}
                            download={att.originalName}
                            className="shrink-0 font-mono text-[#FACC15] hover:underline print:hidden"
                          >
                            Unduh
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </Card>
            )}
          </div>
        )}

        <footer className="mt-8 text-center font-mono text-[10px] text-zinc-600">
          Diterbitkan melalui {data.organization.name} • CCMM Kas Manager
        </footer>
      </div>

      {/* Lightbox Modal */}
      {lightbox && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm print:hidden"
          onClick={() => setLightbox(null)}
        >
          <div
            className="relative max-h-[90vh] max-w-4xl overflow-hidden rounded-xl border border-[#242429] bg-[#111114]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#242429] px-4 py-3">
              <div className="flex items-center gap-2">
                <MonoBadge className="border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                  {lightbox.kind}
                </MonoBadge>
                <span className="truncate text-xs text-zinc-200">{lightbox.originalName}</span>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-[#18181C] hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <img
              src={`/api/public/share/${encodeURIComponent(code)}/attachments/${lightbox.id}`}
              alt={lightbox.originalName}
              className="max-h-[78vh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
