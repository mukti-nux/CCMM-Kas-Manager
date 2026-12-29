import React from "react";
import { AlertCircle } from "lucide-react";
import { PublicShareView } from "@/components/public-share-view";
import { Card } from "@/components/ui-static";
import { AppError } from "@/lib/errors";
import { getPublicShareReport } from "@/modules/share/share-service";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ code: string }>;
}

export default async function PublicShareReportPage({ params }: PageProps) {
  const { code } = await params;

  try {
    const data = await getPublicShareReport(code);
    return <PublicShareView code={code} initialData={data} />;
  } catch (err) {
    const message =
      err instanceof AppError
        ? err.message
        : "Laporan tidak ditemukan, telah dinonaktifkan, atau kedaluwarsa.";

    return (
      <div className="flex min-h-screen items-center justify-center bg-[#09090B] px-4">
        <Card className="w-full max-w-md p-8 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl border border-[#F43F5E]/35 bg-[#F43F5E]/10 text-[#FB7185]">
            <AlertCircle className="h-5 w-5" />
          </div>
          <h1 className="text-base font-semibold text-zinc-100">
            Laporan Tidak Tersedia
          </h1>
          <p className="mt-1.5 text-xs text-zinc-400">{message}</p>
        </Card>
      </div>
    );
  }
}
