import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { requireTenantContext } from "@/modules/auth/tenant-guard";
import { listMembers } from "@/modules/organizations/organization-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.MEMBERS_READ);
    const data = await listMembers(ctx);
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}
