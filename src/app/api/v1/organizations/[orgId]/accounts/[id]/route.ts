import { fail, ok } from "@/lib/api-response";
import { updateAccount } from "@/modules/accounts/account-service";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";

interface Params {
  params: Promise<{ orgId: string; id: string }>;
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.ACCOUNTS_MANAGE);
    const body = await request.json();
    const updated = await updateAccount(ctx, id, body, getRequestId(request));
    return ok(updated);
  } catch (error) {
    return fail(error);
  }
}
