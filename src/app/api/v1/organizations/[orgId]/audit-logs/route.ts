import { fail, ok } from "@/lib/api-response";
import { listAuditLogs } from "@/modules/audit/audit-service";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { requireTenantContext } from "@/modules/auth/tenant-guard";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.AUDIT_READ);
    const url = new URL(request.url);
    const page = Number(url.searchParams.get("page") ?? "1") || 1;
    const limit = Number(url.searchParams.get("limit") ?? "25") || 25;
    const action = url.searchParams.get("action") ?? undefined;
    const entityType = url.searchParams.get("entityType") ?? undefined;
    const search = url.searchParams.get("search") ?? undefined;

    const data = await listAuditLogs(ctx, { page, limit, action, entityType, search });
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}
