import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import {
  getOrganizationSettings,
  updateOrganizationSettings,
} from "@/modules/organizations/organization-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.SETTINGS_READ);
    const data = await getOrganizationSettings(ctx);
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.SETTINGS_MANAGE);
    const body = await request.json();
    const data = await updateOrganizationSettings(ctx, body, getRequestId(request));
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}
