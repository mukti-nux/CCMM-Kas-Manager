import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import {
  getOrInitJoinCode,
  setJoinCodeEnabled,
} from "@/modules/onboarding/onboarding-service";

export async function GET(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.MEMBERS_MANAGE);
    const result = await getOrInitJoinCode(ctx);
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ orgId: string }> }
) {
  try {
    const { orgId } = await context.params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.MEMBERS_MANAGE);
    const body = await request.json();
    const result = await setJoinCodeEnabled(ctx, body, getRequestId(request));
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
