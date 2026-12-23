import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { reverseTransaction } from "@/modules/transactions/transaction-service";

interface Params {
  params: Promise<{ orgId: string; id: string }>;
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_REVERSE
    );
    const body = await request.json();
    const result = await reverseTransaction(ctx, id, body, getRequestId(request));
    return ok(result, 201);
  } catch (error) {
    return fail(error);
  }
}
