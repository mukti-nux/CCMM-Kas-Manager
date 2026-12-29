import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import {
  deleteTransaction,
  getTransactionDetail,
  updateTransactionMetadata,
} from "@/modules/transactions/transaction-service";

interface Params {
  params: Promise<{ orgId: string; id: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.TRANSACTIONS_READ);
    const tx = await getTransactionDetail(ctx, id);
    return ok(tx);
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_UPDATE_METADATA
    );
    const body = await request.json();
    const updated = await updateTransactionMetadata(
      ctx,
      id,
      body,
      getRequestId(request)
    );
    return ok(updated);
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_VOID
    );
    const result = await deleteTransaction(ctx, id, getRequestId(request));
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
