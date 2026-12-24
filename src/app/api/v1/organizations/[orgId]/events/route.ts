import type { EventStatus } from "@prisma/client";
import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import { createEvent, listEvents } from "@/modules/events/event-service";

interface Params {
  params: Promise<{ orgId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.TRANSACTIONS_READ);
    const url = new URL(request.url);
    const statusParam = url.searchParams.get("status");
    const status =
      statusParam === "ACTIVE" ||
      statusParam === "COMPLETED" ||
      statusParam === "ARCHIVED"
        ? (statusParam as EventStatus)
        : undefined;
    const search = url.searchParams.get("search") || undefined;

    const data = await listEvents(ctx, { status, search });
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
    const created = await createEvent(ctx, body, getRequestId(request));
    return ok(created, 201);
  } catch (error) {
    return fail(error);
  }
}
