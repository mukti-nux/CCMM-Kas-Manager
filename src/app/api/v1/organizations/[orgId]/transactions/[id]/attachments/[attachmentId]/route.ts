import { NextResponse } from "next/server";
import { fail, ok } from "@/lib/api-response";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { getRequestId, requireTenantContext } from "@/modules/auth/tenant-guard";
import {
  deleteTransactionAttachment,
  getTransactionAttachmentObject,
} from "@/modules/transactions/transaction-service";

interface Params {
  params: Promise<{ orgId: string; id: string; attachmentId: string }>;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { orgId, id, attachmentId } = await params;
    const ctx = await requireTenantContext(request, orgId, PERMISSIONS.TRANSACTIONS_READ);
    const file = await getTransactionAttachmentObject(ctx, id, attachmentId);

    return new NextResponse(Buffer.from(file.body), {
      status: 200,
      headers: {
        "Content-Type": file.contentType,
        "Content-Disposition": `inline; filename="${file.filename}"`,
        "Cache-Control": "private, max-age=86400, immutable",
      },
    });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request, { params }: Params) {
  try {
    const { orgId, id, attachmentId } = await params;
    const ctx = await requireTenantContext(
      request,
      orgId,
      PERMISSIONS.TRANSACTIONS_UPDATE_METADATA
    );
    const result = await deleteTransactionAttachment(
      ctx,
      id,
      attachmentId,
      getRequestId(request)
    );
    return ok(result);
  } catch (error) {
    return fail(error);
  }
}
