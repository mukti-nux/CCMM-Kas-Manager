import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { requireTenantContext } from "@/modules/auth/tenant-guard";
import { getOrganizationDetail } from "@/modules/organizations/organization-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.DASHBOARD_READ);
    const detail = await getOrganizationDetail(ctx);
    return ok(detail);
  } catch (error) {
    return fail(error);
  }
}
