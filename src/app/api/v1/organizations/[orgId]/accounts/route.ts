import { fail, ok } from "@/lib/api-response";
import { createAccount, listAccounts } from "@/modules/accounts/account-service";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.ACCOUNTS_READ);
    const url = new URL(request.url);
    const includeInactive = url.searchParams.get("includeInactive") !== "false";
    const data = await listAccounts(ctx, { includeInactive });
    return ok(data, {
      headers: {
        "Cache-Control": "private, max-age=30, stale-while-revalidate=120",
      },
    });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.ACCOUNTS_MANAGE);
    const body = await request.json();
    const account = await createAccount(ctx, body, getRequestId(request));
    return ok(account, 201);
  } catch (error) {
    return fail(error);
  }
}
