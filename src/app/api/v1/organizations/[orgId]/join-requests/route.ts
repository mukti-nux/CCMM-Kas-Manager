import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { requireTenantContext } from "@/modules/auth/tenant-guard";
import { listOrgJoinRequests } from "@/modules/onboarding/onboarding-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.MEMBERS_MANAGE);
    const items = await listOrgJoinRequests(ctx);
    return ok({ items });
  } catch (error) {
    return fail(error);
  }
}
