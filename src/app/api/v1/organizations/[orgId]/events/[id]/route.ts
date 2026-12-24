import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { getEventDetail, updateEvent } from "@/modules/events/event-service";

interface Params {
  params: Promise<{ orgId: string; id: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.TRANSACTIONS_READ);
    const data = await getEventDetail(ctx, id);
    return ok(data);
  } catch (error) {
    return fail(error);
  }
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_UPDATE_METADATA
    );
    const body = await request.json();
    const updated = await updateEvent(ctx, id, body, getRequestId(request));
    return ok(updated);
  } catch (error) {
    return fail(error);
  }
}
