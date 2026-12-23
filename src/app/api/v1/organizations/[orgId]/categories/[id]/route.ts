import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { updateCategory } from "@/modules/categories/category-service";

interface Params {
  params: Promise<{ orgId: string; id: string }>;
}

export async function PATCH(request: Request, { params }: Params) {
  try {
    const { orgId, id } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.CATEGORIES_MANAGE);
    const body = await request.json();
    const updated = await updateCategory(ctx, id, body, getRequestId(request));
    return ok(updated);
  } catch (error) {
    return fail(error);
  }
}
