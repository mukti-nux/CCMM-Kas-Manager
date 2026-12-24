import type { TransactionStatus, TransactionType } from "@prisma/client";
import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import {
  createTransaction,
  listTransactions,
} from "@/modules/transactions/transaction-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.TRANSACTIONS_READ);
    const url = new URL(request.url);

    const page = Number(url.searchParams.get("page") ?? "1") || 1;
    const limit = Number(url.searchParams.get("limit") ?? "20") || 20;
    const accountId = url.searchParams.get("accountId") || undefined;
    const categoryId = url.searchParams.get("categoryId") || undefined;
    const eventId = url.searchParams.get("eventId") || undefined;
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

    const data = await listTransactions(ctx, {
      page,
      limit,
      accountId,
      categoryId,
      eventId,
      type,
      status,
      from: from && !Number.isNaN(from.getTime()) ? from : undefined,
      to: to && !Number.isNaN(to.getTime()) ? to : undefined,
      search,
    });
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_CREATE
    );
    const body = await request.json();
    const idempotencyKey = request.headers.get("idempotency-key");

    // Server explicitly enforces source: "WEB" — client cannot override source/userId/orgId
    const result = await createTransaction(ctx, body, {
      idempotencyKey,
      requestId: getRequestId(request),
      source: "WEB",
    });

    return ok(result.data, result.status);
  } catch (error) {
    return fail(error);
  }
}
