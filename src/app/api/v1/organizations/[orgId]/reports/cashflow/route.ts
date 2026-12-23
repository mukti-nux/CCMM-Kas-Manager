import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { requireTenantContext } from "@/modules/auth/tenant-guard";
import { getCashflowSeries } from "@/modules/reports/report-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.REPORTS_READ);
    const url = new URL(request.url);
    const granularity = url.searchParams.get("granularity") === "month" ? "month" : "day";
    const data = await getCashflowSeries(ctx, {
      from: url.searchParams.get("from"),
      to: url.searchParams.get("to"),
      accountId: url.searchParams.get("accountId"),
      categoryId: url.searchParams.get("categoryId"),
      granularity,
    });
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}
