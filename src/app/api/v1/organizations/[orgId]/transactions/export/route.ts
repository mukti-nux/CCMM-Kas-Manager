import type { TransactionStatus, TransactionType } from "@prisma/client";
import { NextResponse } from "next/server";
import { fail } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { requireTenantContext } from "@/modules/auth/tenant-guard";
import { exportTransactionsCsv } from "@/modules/reports/report-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.REPORTS_READ);
    const url = new URL(request.url);

    const accountId = url.searchParams.get("accountId") || undefined;
    const categoryId = url.searchParams.get("categoryId") || undefined;
    const typeParam = url.searchParams.get("type");
    const statusParam = url.searchParams.get("status");
    const fromParam = url.searchParams.get("from");
    const toParam = url.searchParams.get("to");
    const search = url.searchParams.get("search") || undefined;

    const type =
      typeParam === "INCOME" || typeParam === "EXPENSE"
        ? (typeParam as TransactionType)
        : undefined;
    const status =
      statusParam === "POSTED" || statusParam === "VOIDED"
        ? (statusParam as TransactionStatus)
        : undefined;
    const from = fromParam ? new Date(`${fromParam}T00:00:00.000Z`) : undefined;
    const to = toParam ? new Date(`${toParam}T23:59:59.999Z`) : undefined;

    const csv = await exportTransactionsCsv(ctx, {
      accountId,
      categoryId,
      type,
      status,
      from: from && !Number.isNaN(from.getTime()) ? from : undefined,
      to: to && !Number.isNaN(to.getTime()) ? to : undefined,
      search,
    });

    const filename = `transaksi-${ctx.organization.slug}-${new Date().toISOString().slice(0, 10)}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return fail(error);
  }
}
