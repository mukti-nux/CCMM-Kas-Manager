import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { rejectJoinRequest } from "@/modules/onboarding/onboarding-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string; id: string }> }
) {
  try {
    const { orgId, id } = await context.params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.MEMBERS_MANAGE);
    const body = await request.json().catch(() => ({}));
    const result = await rejectJoinRequest(ctx, id, body, getRequestId(request));
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
