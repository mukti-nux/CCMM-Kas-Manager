import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { createInvitation } from "@/modules/organizations/organization-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.INVITATIONS_MANAGE
    );
    const body = await request.json();
    const invitation = await createInvitation(ctx, body, getRequestId(request));
    return ok(invitation, 201);
  } catch (error) {
    return fail(error);
  }
}
