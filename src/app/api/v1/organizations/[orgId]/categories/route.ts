import type { TransactionType } from "@prisma/client";
import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { createCategory, listCategories } from "@/modules/categories/category-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.CATEGORIES_READ);
    const url = new URL(request.url);
    const typeParam = url.searchParams.get("type");
    const type =
      typeParam === "INCOME" || typeParam === "EXPENSE"
        ? (typeParam as TransactionType)
        : undefined;
    const includeInactive = url.searchParams.get("includeInactive") !== "false";

    const data = await listCategories(ctx, { type, includeInactive });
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
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.CATEGORIES_MANAGE);
    const body = await request.json();
    const category = await createCategory(ctx, body, getRequestId(request));
    return ok(category, 201);
  } catch (error) {
    return fail(error);
  }
}
