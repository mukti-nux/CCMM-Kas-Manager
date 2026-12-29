import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { requireTenantContext } from "@/modules/auth/tenant-guard";
import { getDashboardSummary } from "@/modules/reports/report-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.DASHBOARD_READ);
    const url = new URL(request.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const rawAccountId = url.searchParams.get("accountId")?.trim();
    const accountId =
      rawAccountId && rawAccountId.toLowerCase() !== "all" ? rawAccountId : null;
    const data = await getDashboardSummary(ctx, { from, to, accountId });
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}
