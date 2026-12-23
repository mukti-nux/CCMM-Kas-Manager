import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { updateMember } from "@/modules/organizations/organization-service";

interface Params {
  params: Promise<{ orgId: string; userId: string }>;
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { orgId, userId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.MEMBERS_MANAGE);
    const body = await request.json();
    const updated = await updateMember(ctx, userId, body, getRequestId(request));
    return ok(updated);
  } catch (error) {
    return fail(error);
  }
}
