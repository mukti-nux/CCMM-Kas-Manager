import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { createShareLink, listShareLinks } from "@/modules/share/share-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.REPORTS_READ);
    const data = await listShareLinks(ctx);
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_CREATE
    );
    const body = await request.json();
    const created = await createShareLink(ctx, body, getRequestId(request));
    return ok(created, 201);
  } catch (error) {
    return fail(error);
  }
}
