import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { resetOrganizationDatabase } from "@/modules/reset/reset-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    // Also enforce OWNER explicitly inside resetOrganizationDatabase
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.SETTINGS_MANAGE);
    const body = await request.json();
    const result = await resetOrganizationDatabase(ctx, body, getRequestId(request));
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
