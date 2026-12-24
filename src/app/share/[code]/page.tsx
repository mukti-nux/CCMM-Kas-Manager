"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import {
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Download,
  FileText,
  Image as ImageIcon,
  Printer,
  Receipt,
  X,
} from "lucide-react";
import { apiFetch, downloadCsv, formatDateId } from "@/components/api-client";
import type { PublicShareReportData, TransactionAttachmentItem } from "@/components/types";
import { BrandMark, Button, Card, MonoBadge, Skeleton } from "@/components/ui";
import { MuktilabsCredit } from "@/components/muktilabs-credit";
import { formatRupiah } from "@/lib/money";

export default function PublicShareReportPage() {
  const params = useParams<{ code: string }>();
  const code = params?.code ?? "";

  const [data, setData] = useState<PublicShareReportData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [logoFailed, setLogoFailed] = useState(false);
  const [expandedItemId, setExpandedItemId] = useState<string | null>(null);
  const [lightbox, setLightbox] = useState<{
    attachment: TransactionAttachmentItem;
    itemDescription: string;
  } | null>(null);

  const loadReport = useCallback(async () => {
    if (!code) return;
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<PublicShareReportData>(
        `/api/public/share/${encodeURIComponent(code)}`
      );
      setData(res);
      // Auto-expand when there is only 1 item so the user immediately sees its details
      if (res.items.length === 1 && res.items[0]) {
        setExpandedItemId(res.items[0].id);
      }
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

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 print:bg-white print:text-black">
      <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:py-10">
        {/* Header */}
        <Card className="mb-6 p-6 print:border-zinc-300 print:bg-white">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex items-start gap-4">
              {!logoFailed && data.organization.slug ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={`/api/public/branding/logo?org=${encodeURIComponent(data.organization.slug)}`}
                  alt={data.organization.name}
                  loading="lazy"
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

        {/* Table of Items (By-Item Expandable Details + Evidence) */}
        <Card className="mb-6 overflow-hidden print:border-zinc-300 print:bg-white">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#242429] px-5 py-3.5 print:border-zinc-300">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100 print:text-black">
                Rincian Pengeluaran ({data.items.length} item)
              </h2>
              <p className="mt-0.5 text-[11px] text-zinc-500 print:hidden">
                Klik baris item untuk melihat informasi lengkap serta foto nota &amp; barangnya.
              </p>
            </div>
          </div>

          <div className="overflow-x-auto print:overflow-visible">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#242429] bg-[#0D0D10] font-mono text-[10px] uppercase tracking-wider text-zinc-500 print:border-zinc-300 print:bg-zinc-100">
                  <th className="w-8 px-3 py-3 print:hidden" />
                  <th className="px-4 py-3">Tanggal</th>
                  <th className="px-4 py-3">Deskripsi Item</th>
                  <th className="px-4 py-3">Qty</th>
                  <th className="px-4 py-3">Sumber Dana</th>
                  <th className="px-4 py-3">Bukti</th>
                  <th className="px-5 py-3 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1D1D22] print:divide-zinc-200">
                {data.items.map((item) => {
                  const isExpanded = expandedItemId === item.id;
                  const itemAttachments = item.attachments ?? [];
                  const itemReceipts = itemAttachments.filter((a) => a.kind === "RECEIPT");
                  const itemPhotos = itemAttachments.filter((a) => a.kind === "ITEM");

                  return (
                    <React.Fragment key={item.id}>
                      <tr
                        onClick={() =>
                          setExpandedItemId((prev) => (prev === item.id ? null : item.id))
                        }
                        className={`cursor-pointer transition-colors hover:bg-[#16161B] ${
                          isExpanded ? "bg-[#141418]" : ""
                        }`}
                      >
                        <td className="px-3 py-3 text-zinc-500 print:hidden">
                          {isExpanded ? (
                            <ChevronDown className="h-4 w-4 text-[#FACC15]" />
                          ) : (
                            <ChevronRight className="h-4 w-4" />
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-[11px] text-zinc-400 print:text-zinc-700">
                          {formatDateId(item.occurredAt)}
                        </td>
                        <td className="px-4 py-3 font-medium text-zinc-100 print:text-black">
                          <div>{item.description}</div>
                          {item.categoryName && (
                            <div className="mt-0.5 text-[10px] font-normal text-zinc-500">
                              {item.categoryName}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-zinc-300 print:text-zinc-700">
                          {item.quantity ? `${item.quantity} ${item.unit ?? ""}`.trim() : "-"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-zinc-400 print:text-zinc-700">
                          {item.accountName ?? "-"}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3">
                          {itemAttachments.length === 0 ? (
                            <span className="font-mono text-[10px] text-zinc-600">-</span>
                          ) : (
                            <div className="flex flex-wrap gap-1">
                              {itemReceipts.length > 0 && (
                                <span className="inline-flex items-center gap-1 rounded border border-[#FACC15]/30 bg-[#FACC15]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#FACC15]">
                                  <Receipt className="h-3 w-3" />
                                  {itemReceipts.length} Nota
                                </span>
                              )}
                              {itemPhotos.length > 0 && (
                                <span className="inline-flex items-center gap-1 rounded border border-[#22C55E]/30 bg-[#22C55E]/10 px-1.5 py-0.5 font-mono text-[10px] text-[#4ADE80]">
                                  <ImageIcon className="h-3 w-3" />
                                  {itemPhotos.length} Barang
                                </span>
                              )}
                            </div>
                          )}
                        </td>
                        <td className="whitespace-nowrap px-5 py-3 text-right font-mono font-semibold text-[#FB7185] tabular-nums print:text-black">
                          {formatRupiah(item.amount)}
                        </td>
                      </tr>

                      {/* Expanded By-Item Details & Attachments */}
                      <tr
                        className={`${
                          isExpanded ? "table-row" : "hidden print:table-row"
                        } bg-[#0B0B0E] print:bg-zinc-50 print:break-inside-avoid`}
                      >
                        <td colSpan={7} className="px-5 py-4">
                          <div className="space-y-4">
                            {/* Metadata summary */}
                            <div className="grid gap-3 rounded-lg border border-[#242429] bg-[#111114] p-3 text-xs sm:grid-cols-4 print:border-zinc-300 print:bg-white">
                              <div>
                                <p className="font-mono text-[10px] uppercase text-zinc-500">
                                  Kategori
                                </p>
                                <p className="mt-0.5 text-zinc-200 print:text-black">
                                  {item.categoryName ?? "-"}
                                </p>
                              </div>
                              <div>
                                <p className="font-mono text-[10px] uppercase text-zinc-500">
                                  Sumber Dana
                                </p>
                                <p className="mt-0.5 text-zinc-200 print:text-black">
                                  {item.accountName ?? "-"}
                                </p>
                              </div>
                              <div>
                                <p className="font-mono text-[10px] uppercase text-zinc-500">
                                  Jumlah
                                </p>
                                <p className="mt-0.5 font-mono text-zinc-200 print:text-black">
                                  {item.quantity
                                    ? `${item.quantity} ${item.unit ?? ""}`.trim()
                                    : "-"}
                                </p>
                              </div>
                              <div>
                                <p className="font-mono text-[10px] uppercase text-zinc-500">
                                  Total Item
                                </p>
                                <p className="mt-0.5 font-mono font-semibold text-[#FACC15] print:text-black">
                                  {formatRupiah(item.amount)}
                                </p>
                              </div>
                            </div>

                            {itemAttachments.length === 0 ? (
                              <p className="text-xs italic text-zinc-500">
                                Belum ada foto nota atau dokumentasi barang untuk item ini.
                              </p>
                            ) : (
                              <div className="grid gap-4 md:grid-cols-2">
                                {/* Receipt photos for THIS item */}
                                <div className="space-y-2">
                                  <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#FACC15] print:text-black">
                                    <Receipt className="h-3.5 w-3.5" />
                                    Foto Nota / Struk ({itemReceipts.length})
                                  </p>
                                  {itemReceipts.length === 0 ? (
                                    <p className="rounded-lg border border-dashed border-[#242429] p-3 text-[11px] text-zinc-500">
                                      Tidak ada lampiran nota.
                                    </p>
                                  ) : (
                                    <div className="grid gap-2.5 sm:grid-cols-2">
                                      {itemReceipts.map((att) => {
                                        const url = `/api/public/share/${encodeURIComponent(code)}/attachments/${att.id}`;
                                        const isPdf = att.mimeType === "application/pdf";
                                        return (
                                          <div
                                            key={att.id}
                                            className="overflow-hidden rounded-lg border border-[#242429] bg-[#111114]"
                                          >
                                            {isPdf ? (
                                              <a
                                                href={url}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="flex h-32 flex-col items-center justify-center gap-2 text-zinc-400 hover:text-[#FACC15]"
                                              >
                                                <FileText className="h-7 w-7" />
                                                <span className="font-mono text-[10px]">
                                                  PDF NOTA
                                                </span>
                                              </a>
                                            ) : (
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  setLightbox({
                                                    attachment: att,
                                                    itemDescription: item.description,
                                                  })
                                                }
                                                className="block h-32 w-full overflow-hidden cursor-pointer"
                                              >
                                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                                <img
                                                  src={url}
                                                  alt={att.originalName}
                                                  loading="lazy"
                                                  className="h-full w-full object-cover transition-transform hover:scale-105"
                                                />
                                              </button>
                                            )}
                                            <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[10px]">
                                              <span className="truncate text-zinc-400">
                                                {formatFileSize(att.sizeBytes)}
                                              </span>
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
                                  )}
                                </div>

                                {/* Item photos for THIS item */}
                                <div className="space-y-2">
                                  <p className="flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-[#4ADE80] print:text-black">
                                    <ImageIcon className="h-3.5 w-3.5" />
                                    Foto Barang / Dokumentasi ({itemPhotos.length})
                                  </p>
                                  {itemPhotos.length === 0 ? (
                                    <p className="rounded-lg border border-dashed border-[#242429] p-3 text-[11px] text-zinc-500">
                                      Tidak ada foto barang.
                                    </p>
                                  ) : (
                                    <div className="grid gap-2.5 sm:grid-cols-2">
                                      {itemPhotos.map((att) => {
                                        const url = `/api/public/share/${encodeURIComponent(code)}/attachments/${att.id}`;
                                        return (
                                          <div
                                            key={att.id}
                                            className="overflow-hidden rounded-lg border border-[#242429] bg-[#111114]"
                                          >
                                            <button
                                              type="button"
                                              onClick={() =>
                                                setLightbox({
                                                  attachment: att,
                                                  itemDescription: item.description,
                                                })
                                              }
                                              className="block h-32 w-full overflow-hidden cursor-pointer"
                                            >
                                              {/* eslint-disable-next-line @next/next/no-img-element */}
                                              <img
                                                src={url}
                                                alt={att.originalName}
                                                loading="lazy"
                                                className="h-full w-full object-cover transition-transform hover:scale-105"
                                              />
                                            </button>
                                            <div className="flex items-center justify-between gap-2 px-2.5 py-2 text-[10px]">
                                              <span className="truncate text-zinc-400">
                                                {formatFileSize(att.sizeBytes)}
                                              </span>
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
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Total block rendered OUTSIDE <tfoot> so print/PDF displays it ONCE at the very end */}
          <div className="border-t border-[#FACC15]/30 bg-[#141418] px-5 py-4 print:break-inside-avoid print:border-zinc-400 print:bg-zinc-100">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="font-mono text-xs font-semibold uppercase tracking-wider text-zinc-300 print:text-black">
                Total Pengeluaran
              </span>
              <span className="font-mono text-lg font-bold text-[#FACC15] tabular-nums print:text-black">
                {formatRupiah(data.summary.totalExpense)}
              </span>
            </div>
            {data.summary.budget && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3 border-t border-[#242429] pt-2.5 text-xs print:border-zinc-300">
                <span className="text-zinc-400 print:text-zinc-700">
                  Anggaran: {formatRupiah(data.summary.budget)} • Sisa Anggaran
                </span>
                <span className="font-mono font-semibold text-zinc-100 tabular-nums print:text-black">
                  {data.summary.remainingBudget
                    ? formatRupiah(data.summary.remainingBudget)
                    : "-"}
                </span>
              </div>
            )}
          </div>
        </Card>

        <footer className="mt-8 flex flex-col items-center justify-center gap-2 border-t border-[#242429]/60 pt-5 text-center font-mono text-[10px] text-zinc-600 print:border-zinc-300 print:text-zinc-700">
          <span>
            Diterbitkan melalui {data.organization.name} • Muktilabs Kas Manager
          </span>
          <MuktilabsCredit printLight />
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
              <div className="flex min-w-0 items-center gap-2">
                <MonoBadge className="border-[#FACC15]/30 bg-[#FACC15]/10 text-[#FACC15]">
                  {lightbox.attachment.kind === "RECEIPT" ? "NOTA" : "BARANG"}
                </MonoBadge>
                <span className="truncate text-xs font-medium text-zinc-200">
                  {lightbox.itemDescription}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setLightbox(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-[#18181C] hover:text-zinc-100 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={`/api/public/share/${encodeURIComponent(code)}/attachments/${lightbox.attachment.id}`}
              alt={lightbox.attachment.originalName}
              className="max-h-[78vh] w-auto object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
