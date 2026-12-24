import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { regenerateJoinCode } from "@/modules/onboarding/onboarding-service";

export async function POST(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.MEMBERS_MANAGE);
    const result = await regenerateJoinCode(ctx, getRequestId(request));
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
